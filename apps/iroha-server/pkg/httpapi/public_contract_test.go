package httpapi

import (
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

// yamlKey returns the value node of one mapping key, or nil when the node is
// not a mapping or does not hold that key.
func yamlKey(node *yaml.Node, key string) *yaml.Node {
	if node == nil || node.Kind != yaml.MappingNode {
		return nil
	}
	for index := 0; index+1 < len(node.Content); index += 2 {
		if node.Content[index].Value == key {
			return node.Content[index+1]
		}
	}
	return nil
}

// yamlPath walks a chain of mapping keys from node, failing the test with the
// path it could not follow.
func yamlPath(t *testing.T, node *yaml.Node, path ...string) *yaml.Node {
	t.Helper()
	current := node
	for _, key := range path {
		next := yamlKey(current, key)
		if next == nil {
			t.Fatalf("OpenAPI node %q is missing under %v", key, path)
		}
		current = next
	}
	return current
}

// resolveSchemaRef follows one components/schemas reference. A node that is not
// a sole $ref is returned as it stands, so callers can read inline schemas and
// references the same way.
func resolveSchemaRef(t *testing.T, document openAPIDocument, node *yaml.Node) *yaml.Node {
	t.Helper()
	if node == nil || node.Kind != yaml.MappingNode || len(node.Content) != 2 {
		return node
	}
	ref := yamlKey(node, "$ref")
	if ref == nil {
		return node
	}
	const prefix = "#/components/schemas/"
	if !strings.HasPrefix(ref.Value, prefix) {
		return node
	}
	name := strings.TrimPrefix(ref.Value, prefix)
	schema, ok := document.Components.Schemas[name]
	if !ok {
		t.Fatalf("OpenAPI reference %q names no component schema", ref.Value)
	}
	return &schema
}

// nodeValue renders a schema scalar for an assertion message.
func nodeValue(node *yaml.Node) string {
	if node == nil {
		return "nothing"
	}
	return node.Value
}

// assertBucketCountsSchema pins one family's bucket array: ten non-negative
// integer counts, whatever scope key holds it.
func assertBucketCountsSchema(t *testing.T, document openAPIDocument, node *yaml.Node, where string) {
	t.Helper()
	array := resolveSchemaRef(t, document, node)
	items := yamlPath(t, array, "items")
	if kind := yamlKey(items, "type"); nodeValue(kind) != "integer" {
		t.Fatalf("%s items type = %s, want integer", where, nodeValue(kind))
	}
	if minimum := yamlKey(items, "minimum"); nodeValue(minimum) != "0" {
		t.Fatalf("%s items minimum = %s, want 0", where, nodeValue(minimum))
	}
	for _, bound := range []string{"minItems", "maxItems"} {
		if value := yamlKey(array, bound); nodeValue(value) != "10" {
			t.Fatalf("%s %s = %s, want 10 buckets", where, bound, nodeValue(value))
		}
	}
}

// assertUnratedSchema pins one family's unrated count: a non-negative integer
// per scope, keyed exactly like that family's buckets.
func assertUnratedSchema(t *testing.T, document openAPIDocument, node *yaml.Node, where string) {
	t.Helper()
	count := resolveSchemaRef(t, document, node)
	if count == nil {
		t.Fatalf("%s has no schema", where)
	}
	if kind := yamlKey(count, "type"); nodeValue(kind) != "integer" {
		t.Fatalf("%s scope count type = %s, want integer", where, nodeValue(kind))
	}
	if minimum := yamlKey(count, "minimum"); nodeValue(minimum) != "0" {
		t.Fatalf("%s scope count minimum = %s, want 0", where, nodeValue(minimum))
	}
}

// TestPublicOpenAPIDocumentsAggregateScoresOnly holds the published contract to
// the score decision of 2026-12-11: meta documents the aggregate distribution
// (ten buckets and an unrated count per family, per year and for all years),
// and no public schema documents a per-entry score, rating or rating scale.
func TestPublicOpenAPIDocumentsAggregateScoresOnly(t *testing.T) {
	document := loadOpenAPI(t)

	operation := document.Paths["/public/v1/meta"]["get"]
	meta := yamlPath(t, &operation,
		"responses", "200", "content", "application/json", "schema", "properties")
	families := []string{"books", "anime", "games", "manga"}
	buckets := yamlPath(t, meta, "score_buckets")
	unrated := yamlPath(t, meta, "score_unrated")
	for _, key := range []string{"score_buckets", "score_unrated"} {
		required := yamlKey(yamlKey(meta, key), "required")
		if required == nil || len(required.Content) != len(families) {
			t.Fatalf("meta.%s does not name every published family: %v", key, required)
		}
		for index, family := range families {
			if required.Content[index].Value != family {
				t.Fatalf("meta.%s.required = %v, want %v", key, required.Content[index].Value, families)
			}
		}
	}
	for _, family := range families {
		familyBuckets := resolveSchemaRef(t, document, yamlPath(t, buckets, "properties", family))
		all := yamlPath(t, familyBuckets, "properties", "all")
		assertBucketCountsSchema(t, document, all, "score_buckets."+family+".all")
		if scopes := yamlKey(familyBuckets, "additionalProperties"); scopes == nil {
			t.Fatalf("score_buckets.%s documents no year scopes", family)
		} else {
			assertBucketCountsSchema(t, document, scopes, "score_buckets."+family+".<year>")
		}
		familyUnrated := resolveSchemaRef(t, document, yamlPath(t, unrated, "properties", family))
		assertUnratedSchema(t, document, yamlPath(t, familyUnrated, "properties", "all"), "score_unrated."+family+".all")
		assertUnratedSchema(t, document, yamlKey(familyUnrated, "additionalProperties"), "score_unrated."+family+".<year>")
	}

	// No public operation documents a per-entry score: the distributed badges
	// are the aggregate buckets, and an entry field would be the sanitizer's
	// regression written into the contract.
	forbidden := []string{"score", "rating", "rating_scale"}
	for path, operations := range document.Paths {
		if !strings.HasPrefix(path, "/public/v1") {
			continue
		}
		for method, operation := range operations {
			if method == "parameters" {
				continue
			}
			keys := map[string]bool{}
			collectSchemaKeys(t, document, &operation, keys, map[string]bool{})
			for _, key := range forbidden {
				if keys[key] {
					t.Fatalf("public contract %s %s documents a per-entry %q", strings.ToUpper(method), path, key)
				}
			}
		}
	}
}

// collectSchemaKeys gathers every mapping key reachable from node, following
// component-schema references once so a shared entry schema is checked in the
// place it is defined.
func collectSchemaKeys(t *testing.T, document openAPIDocument, node *yaml.Node, keys, visited map[string]bool) {
	t.Helper()
	if node == nil {
		return
	}
	if node.Kind == yaml.MappingNode {
		if ref := yamlKey(node, "$ref"); ref != nil && strings.HasPrefix(ref.Value, "#/components/schemas/") {
			if !visited[ref.Value] {
				visited[ref.Value] = true
				resolved := resolveSchemaRef(t, document, node)
				collectSchemaKeys(t, document, resolved, keys, visited)
			}
			// A $ref sits beside nothing in these schemas, but keep walking in
			// case it is one key of a larger node.
		}
		for index := 0; index+1 < len(node.Content); index += 2 {
			keys[node.Content[index].Value] = true
			collectSchemaKeys(t, document, node.Content[index+1], keys, visited)
		}
		return
	}
	for _, child := range node.Content {
		collectSchemaKeys(t, document, child, keys, visited)
	}
}
