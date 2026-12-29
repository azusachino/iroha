# ADR-0014: Almanac is the public archive's default design language

- Status: Accepted (owner decided D1–D4 on 2026-12-15; amended later the same day — D3 reversed, Briefing removed; amended 2026-12-28 — the cockpit defaults to Almanac too, see below)
- Date: 2026-12-15
- Scope: the first-paint default on the public archive routes, the public theme registry, and the stored-choice preview

## Context

Grapher has been Iroha's only design language since the 2026-09-28 amendment retired the other five registered languages.
The Almanac work began as three throwaway prototypes of contrasting directions on Today and the showcase ([iroha #285](https://github.com/azusachino/iroha/issues/285), slice 34).
The owner picked Almanac, the editorial broadsheet direction, on 2026-12-15.
Until this decision the first-paint script set Grapher whenever nothing was stored, so a visitor never saw Almanac on any route, and Almanac rendered only where a stored choice said so.
The public archive (`/`, `/showcase`, `/?activity=…`) is the one surface a visitor sees without signing in; the cockpit is the owner's workspace.

## Decision

The owner decided D1–D4 on 2026-12-15.

- D1: the showcase defaults to Almanac first. Today is a selectable preview.
- D2: self-hosted Lora with an italic file; CJK uses the system serif stack.
- D3: ruled figures replace the rings.
- D4: the masthead keeps the prototype copy.

This ADR records D1–D4 and lands D1 as the public archive's first-paint default.

## 2026-12-15 amendment: the rings stay, the Briefing goes

Owner feedback on the live rc10 Today preview, the same day D1–D4 were decided:

- **D3 is reversed.** The ruled figures' hairline progress rules give way to the rings again: Today draws the day's three rings as a gauge on the Almanac tokens — a soft-rule track, each arc in the ring's own mark colour — with the value / goal numbers readable beside it in the legend. The goal/baseline shaping stays the shared `activityRings`/`ringShape`, so Today and Patterns cannot drift.
- **The Briefing is removed.** It restated what the figures and columns already said; the media ledger takes the full row, and the drop-cap lede (`briefingLede`, `DropCap.svelte`) is gone with it.
- **The "goal from <date>" provenance wording is removed** in both languages (Almanac's figure notes and Grapher's ring legend): a goal reads as the goal. The median and missing-goal notes stay.

D1, D2 and D4 are unchanged.

## 2026-12-28 amendment: Almanac is the cockpit default too

The owner moved the cockpit to Almanac, so every route has one default.

- **Why:** the default was chosen from the path, but only on a full page load. "Open cockpit" is a client navigation, so it carried the public page's Almanac into the cockpit, and the next reload of the same page showed Grapher.
- **What changed:** the first-paint script no longer reads the path or keeps a public route list. Its default is pinned to `design-language.ts` by `theme-registry.test.ts`. Almanac is registered as `curated`, because it owns every page route, and the user menu drops its "(preview)" label.
- **What did not:** a stored choice still wins on every route, so a browser that saved Grapher keeps it. The choice is stored per browser and per address.

This replaces the per-surface default, the pinned public routes and the preview status described below, and reverses D1's "Today is a selectable preview".

## How it works

- **Per-surface default at first paint.** The inline script in `app.html` picks the default from the path before anything paints: a route the `(public)` group serves defaults to `almanac`, every other route defaults to `grapher`.
- **A stored choice still wins.** A stored `iroha-design-language` that names a known id is kept on every route, on the public archive and in the cockpit, so the owner can preview Almanac or opt out.
- **The public routes are pinned.** The script's route list is pinned to `src/routes/(public)` by `theme-registry.test.ts`, the same way its known-language list is pinned to `THEME_IDS`, so a new public route cannot silently open in the cockpit's default.
- **The public registry maps languages to public compositions.** `theme-ui/public-registry.ts` maps each language to its public shell, showcase frame, media, reading and run compositions, importing only public components so the public first load never pulls a cockpit chunk.
- **Almanac is a preview with a Grapher fallback for what it does not own.** The registry holds Almanac as a `preview` definition; since round 8 it owns the cockpit shell and every cockpit page composition, Expenses included, and a route a preview does not own falls back to Grapher's renderer.
- **The theme boundary holds.** Design identities, the registries and the per-language compositions live under `packages/iroha-shared/src/theme-ui/`; the apps adapt data and routes but never fork a theme composition.

## Alternatives considered

### A CSS switch over Grapher

Rejected.
Re-skinning Grapher with Almanac's tokens would keep one composition and present it under two names, which is exactly the web-local copy or wrapper that changes the design language the theme boundary forbids.
Almanac's masthead, rules, figures and serif composition are its own registry entries, not a Grapher mode.

### Making Today the default too

Rejected by D1.
D1 defaults the showcase first and keeps Today a selectable preview, so the cockpit stays on Grapher until the owner moves it deliberately.

## Consequences

- A visitor with no stored choice sees the public archive in Almanac; the cockpit still opens in Grapher everywhere except the Today preview switch, which writes a stored choice.
- Round 8 ported the whole cockpit: every cockpit route now has an Almanac composition beside Grapher's, selected by the stored choice. The cockpit's default stays Grapher until the owner switches it.
- Grapher's public specs opt into Grapher explicitly through the shared `useDesignLanguage` e2e helper, and the default itself is pinned by a spec that proves nothing stored renders Almanac on `/` and `/showcase` and Grapher on `/today`.
- CJK titles render in the system serif stack per D2; no CJK webfont is bundled and no request leaves the app's origin for one.

## References

- [Issue #285](https://github.com/azusachino/iroha/issues/285), the round that prototyped the directions and recorded D1–D4
- [ADR 0009](0009-native-frontend-workspace.md), the native frontend workspace the registry lives in
- `docs/frontend-theme-architecture.md`, the implementation contract this default amends
