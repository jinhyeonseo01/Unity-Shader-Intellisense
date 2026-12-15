---
title: Site Counter Spec
description: Cloudflare Pages + D1 site-wide counter contract.
updated: 2026-12-02
spec_version: 6
---

# Site Counter

## 1. Scope

- API route: `GET /api/site-counter`
- Runtime file: `functions/api/site-counter.js`
- DB schema: `tools/sql/cloudflare-d1-site-counter.sql`
- UI/runtime surfaces (the IDE topbar is the only counter UI):
  - `apps/site/src/scripts/shader-ide/ui/layout-markup.ts` (IDE topbar counter element `data-ide-topbar-counter`)
  - `apps/site/src/scripts/shader-ide/ui/layout-query.ts` (`topbarCounterEl`)
  - `apps/site/src/scripts/shader-ide/ui/topbar-counter.ts` (IDE topbar counter fetch + formatting + failure fallback)
  - `apps/site/src/scripts/shader-ide/bootstrap/startup-flow.ts` (IDE boot-time refresh trigger)
  - `apps/site/src/scripts/shader-ide/bootstrap.ts` (composition-root wiring of the refresh helper into startup flow)
  - `apps/site/src/styles/shader-ide.css` (IDE topbar counter style)

## 2. Behavior Contract

- Site-wide counter keyed by fixed `site_key`.
- Write rule:
  - same IP counts at most once per 1 hour.
- Read rule:
  - same IP reuses cached read for 10 minutes.
- Day boundary: KST (`UTC+9`) date.

## 3. Binding Resolution

D1 binding lookup priority:

1. `CLERIN_SITE`
2. `SITE_COUNTER`
3. `DB`
4. `site_counter`
5. `site-counter`

## 4. Cache Model

- Platform cache: `caches.default` (edge-local).
- Write cache TTL: 1 hour.
- Read cache TTL: 10 minutes.
- Site-id metadata cache TTL: 24 hours.

## 5. Response Contract

Success payload includes:

- `siteKey`
- `day`
- `dailyVisits`
- `totalVisits`
- `counted`
- `cache.write`, `cache.read`
- `updatedAt`

HTTP behavior:

- non-GET => `405` + `Allow: GET`
- binding/process failure => `500`
- success => `Cache-Control: no-store`

## 6. UI Contract

- Every IDE page (code, workspaces, index, graph, docs, in every locale) calls the API once at startup to count the visit.
- IDE topbar right group shows plain text in English format for every locale: `total: <n> today: <n>` (numbers formatted `en-US`).
- IDE helper behavior is intentionally soft-fail:
  - it first renders placeholder text `total: - today: -`
  - on fetch failure it keeps that placeholder and does not surface an error popup because the counter is non-critical UX

## 7. Operational Guardrails

When policy changes, update these together:

1. `functions/api/site-counter.js`
2. `tools/sql/cloudflare-d1-site-counter.sql`
3. `apps/site/src/scripts/shader-ide/ui/layout-markup.ts`
4. `apps/site/src/scripts/shader-ide/ui/topbar-counter.ts`
5. `apps/site/src/scripts/shader-ide/bootstrap/startup-flow.ts`
6. `apps/site/src/styles/shader-ide.css`
