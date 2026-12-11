package auth

import (
	"crypto/rand"
	"encoding/base64"
	"sync"
	"time"

	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"
)

// ceremonyStore holds short-lived, single-use WebAuthn ceremony state in
// memory (exact for the single iroha-server replica).
type ceremony struct {
	kind    string
	userID  uuid.UUID
	session webauthn.SessionData
	expires time.Time
}

type ceremonyStore struct {
	mu    sync.Mutex
	now   func() time.Time
	items map[string]ceremony
}

func newCeremonyStore(now func() time.Time) *ceremonyStore {
	return &ceremonyStore{now: now, items: map[string]ceremony{}}
}

func (c *ceremonyStore) put(item ceremony) (string, error) {
	raw := make([]byte, 24)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	id := base64.RawURLEncoding.EncodeToString(raw)
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	for key, existing := range c.items {
		if now.After(existing.expires) {
			delete(c.items, key)
		}
	}
	if len(c.items) >= maxCeremonies {
		return "", ErrCeremony
	}
	item.expires = now.Add(ceremonyTTL)
	c.items[id] = item
	return id, nil
}

func (c *ceremonyStore) take(id, kind string) (ceremony, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	item, ok := c.items[id]
	delete(c.items, id)
	if !ok || item.kind != kind || c.now().After(item.expires) {
		return ceremony{}, false
	}
	return item, true
}
