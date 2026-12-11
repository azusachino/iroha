/** Shell-style glob matching for the exception scopes recorded in CONSTRAINTS.md. */

import { escapeRegex } from "./regex.ts";

function fnmatchToRegex(pattern: string): RegExp {
  let i = 0;
  let regex = "^";
  while (i < pattern.length) {
    const ch = pattern[i];
    i += 1;
    if (ch === "*") {
      regex += ".*";
    } else if (ch === "?") {
      regex += ".";
    } else if (ch === "[") {
      let j = i;
      if (j < pattern.length && pattern[j] === "!") {
        j += 1;
      }
      if (j < pattern.length && pattern[j] === "]") {
        j += 1;
      }
      while (j < pattern.length && pattern[j] !== "]") {
        j += 1;
      }
      if (j >= pattern.length) {
        regex += "\\[";
      } else {
        let stuff = pattern.slice(i, j).replace(/\\/g, "\\\\");
        i = j + 1;
        if (stuff.startsWith("!")) {
          stuff = "^" + stuff.slice(1);
        } else if (stuff.startsWith("^")) {
          stuff = "\\" + stuff;
        }
        regex += `[${stuff}]`;
      }
    } else {
      regex += escapeRegex(ch);
    }
  }
  regex += "$";
  return new RegExp(regex, "s");
}

function fnmatch(value: string, pattern: string): boolean {
  return fnmatchToRegex(pattern).test(value);
}

export function pathMatchesScope(filePath: string, scope: string): boolean {
  if (filePath === scope) {
    return true;
  }
  if (fnmatch(filePath, scope)) {
    return true;
  }
  const normalized = scope.replace(/\*\*+/g, "*");
  return fnmatch(filePath, normalized);
}
