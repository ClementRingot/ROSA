# Changelog

## 1.16.2

### Patch Changes

- 33af774: Update runtime dependencies: `@arc-mcp/xsuaa-auth` 1.2.4 (an MCP client may come back to its registered loopback address on another port; principal propagation no longer makes an extra token request), `@modelcontextprotocol/sdk` 1.32.3, `express-rate-limit` 8.7.6 and `jose` 6.3.1. Security fixes in transitive packages: `body-parser`, `path-to-regexp`, `hono`, `@hono/node-server`, `fast-uri`, `ip-address`, `node-forge`, `cross-spawn`, `axios` and `semver`.
- 78fb489: SAP product names: SAP BTP is now SAP BAIP (SAP Business AI Platform), SAP S/4HANA Cloud Public and Private Edition are SAP Cloud ERP Public and SAP Cloud ERP Private, SAP S/4HANA on-premise is SAP ERP, in the tool descriptions, messages and documentation.
- 98c4006: Upgrade `zod` from 3 to 4 (fixes GHSA-mrhx-c7xc-m3w5, memory exhaustion while validating large arrays) and `helmet` from 8 to 9. The tools, their parameters, defaults and limits are unchanged; the messages about invalid arguments are worded differently, and the published input schemas no longer carry `additionalProperties: false` (unknown arguments are still ignored).

## 1.16.1

### Patch Changes

- e5fd29a: Update runtime dependencies (production closure): `@arc-mcp/xsuaa-auth` 1.2.2
  (patches transitive Hono vulnerabilities), `express-rate-limit` 8.7.5 and `jose`
  6.2.19 (patch bumps).

## 1.16.0

### Minor Changes

- 3023488: Better search with SAP abbreviations. A one-word query now finds the objects that carry the word only in abbreviated form: "purchasing" finds 1,194 of the 1,197 level A names that hold PURG/PUR (it found none before), and "currency" finds names that end in CURR. Full-word names still rank above abbreviation-only ones. Matches inside a longer word are ignored through a new `abbreviation_confounders` list in the dictionary (EXT inside TEXT, CAL inside FISCAL, DEL inside DELETED…): "internal" no longer returns 1,800 unrelated names. The dictionary itself was checked against every released name: about 40 abbreviations that never occur in SAP names were removed (INT, MOD and SPL caused noise), and about 40 forms SAP actually uses were added (SLS, CRCY, AMT, CHARC, CLFN, PURG, SETTLMT, SCHEDG, INSP, PAYT, QLTY, PRODN, ACTY, RQMT…), as well as compounds such as SLSORD, PURREQN, SUPLRINV, BILLGDOC, JRNLENTR and WRKCTR.

### Patch Changes

- 1c8a63e: Clearer object details. The `source` field no longer reads "Released APIs (Tier 1)" for objects that are not released: it names the SAP file instead (`SAP Cloudification Repository (object release info)` or `(Classic API classifications)`). The "not found" message now depends on the system type: for `btp` it says SAP BAIP, ABAP Environment has no S/4HANA application objects and points to `public_cloud`; for `public_cloud` it says the object is not released and has no published successor. The `system_type` descriptions no longer claim `public_cloud` and `btp` hold Level A objects only.
- b28cd5c: On `private_cloud` and `on_premise`, an object is now classified by where it is listed: a Classic API is Level B, an object marked noAPI ("not to be used") is Level D, and an object listed nowhere is Level C. `sap_get_object_details` always looks in SAP's classification file (Classic APIs and noAPI objects) before giving up, whatever `clean_core_level` was asked (BAPI_PO_CREATE1 queried at level A used to come back "not found"; it now comes back as Level B). The not-found message says Level C instead of "Level C or Level D", since Level D (noAPI) objects are listed in the classification file. `sap_check_clean_core_compliance` gives unlisted objects `cleanCoreLevel: "C"` on these systems. SAP Cloud ERP Public and SAP BAIP are unchanged: there, an unlisted object is simply not available for ABAP Cloud.

## 1.15.0

### Minor Changes

- cf2c6c0: Public instances now send `Cache-Control: public, max-age=0, s-maxage=3600,
  stale-while-revalidate=86400` on successful `/api/*` GET responses, so a CDN
  (Vercel, a reverse proxy) serves repeated REST calls without invoking ROSA.
  Tune with `API_CACHE_SECONDS` (`0` disables). Never sent when OIDC or XSUAA
  authentication is enabled; errors are never marked cacheable.
- 2232ff4: Deploy ROSA on Vercel: a root `server.ts` exports the Express app for Vercel's
  zero-config Express support (see `docs/DEPLOYMENT.md` → Vercel). The HTTP app is
  now built by `src/http-app.ts` (no behaviour change for npm, Docker, binaries or
  SAP BAIP). The `/mcp` endpoint now creates one MCP server per request, so concurrent
  requests no longer fail with "Already connected to a transport".
  
  `engines.node` is now `^22 || ^24` (was `>=22`), matching the Node.js majors the
  runtime dependencies support (`@sap/xsenv`); on Vercel it pins Node.js 24.

### Patch Changes

- b31ec85: Fix `API_KEYS` authentication:
  
  - **`API_KEYS` alone now protects the instance.** Without OIDC or XSUAA, ROSA
    used to start in public mode and ignore the keys, leaving `/mcp` and `/api`
    open. It now starts in `api-keys` mode and requires a key on every call.
  - **Each `key:profile` entry is now its own key.** The variable was passed
    through as one string, so `API_KEYS="ci-key:viewer,admin-key:admin"` only
    accepted the literal token `ci-key:viewer,admin-key:admin`. Callers now send
    just the key (`Authorization: Bearer ci-key`); a client that worked around the
    bug by sending the whole string must switch to the key alone.

## 1.14.2

### Patch Changes

- 2e027ee: Update runtime dependencies (production closure): `@arc-mcp/xsuaa-auth` 1.2.1,
  `@modelcontextprotocol/sdk` 1.32.2, `express` 5.3.0, `express-rate-limit`, `jose`,
  and transitive SAP Cloud SDK / `@sap/xssec`, `axios`, `qs`, `node-forge`,
  `follow-redirects` (minor/patch bumps).
- 9f2558e: Update runtime dependencies (production closure): `@modelcontextprotocol/sdk`,
  `express-rate-limit`, `helmet`, and `jose` (minor/patch bumps).
- 842d68f: Upgrade @arc-mcp/xsuaa-auth to 1.2.0 for browser-bound OAuth client approval (GHSA-6935-r3wv-f646). Upgrade all instances together and restart in-flight sign-ins. Existing tokens are not revoked.
  
  Node.js 22 or newer is required, including deployment and standalone executable builds.

## 1.14.1

### Patch Changes

- e08fa24: Report the real version from the native executables and the esbuild bundle. The
  version is now injected at build time (esbuild `define`) instead of falling back
  to a stale hard-coded literal, so `node bundle/index.cjs` and the published
  binaries no longer report an outdated version.

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
From the next release onward, entries are maintained automatically by
[release-please](./docs/RELEASE.md).

## [1.14.0](https://github.com/ClementRingot/ROSA/compare/v1.13.2...v1.14.0) (2026-07-06)


### Features

* publish as @rosa-mcp/server on npmjs ([b8c5bf4](https://github.com/ClementRingot/ROSA/commit/b8c5bf4cdadebbf40d93efdd21ed6c97459c39e6))

## [1.13.2](https://github.com/ClementRingot/ROSA/compare/v1.13.1...v1.13.2) (2026-07-06)


### Bug Fixes

* **ci:** use explicit --output in pkg:all to produce rosa-* filenames ([45f9261](https://github.com/ClementRingot/ROSA/commit/45f92617c6deb8563ededf8d0ae8bfa4d436a9b2))

## [1.13.1](https://github.com/ClementRingot/ROSA/compare/v1.13.0...v1.13.1) (2026-07-06)


### Bug Fixes

* rename npm package to @rosa-mcp/server ([54a2bb5](https://github.com/ClementRingot/ROSA/commit/54a2bb576535c3ab9a1a2b49cefd71f958a4507d))
* rename npm package to @rosa-mcp/server ([a85fd26](https://github.com/ClementRingot/ROSA/commit/a85fd26eb711d0d65082d1b97f793774083b1f04))
* resolve merge conflict - keep @rosa-mcp/server name with v1.13.0 ([0d91c7f](https://github.com/ClementRingot/ROSA/commit/0d91c7ff672869bf1a26f427d4edb8d359793835))

## [1.13.0](https://github.com/ClementRingot/ROSA/compare/v1.12.6...v1.13.0) (2026-07-06)


### Features

* add Docker, SAP BAIP/MTA deployment, OAuth 2.1 auth, and documentation ([#4](https://github.com/ClementRingot/ROSA/issues/4)) ([da9a577](https://github.com/ClementRingot/ROSA/commit/da9a5778707369bc46d50c9e815e566c93a48fdc))
* add npm-based Cloud Foundry / SAP BAIP deployment wrapper ([b5fae0d](https://github.com/ClementRingot/ROSA/commit/b5fae0d21d92346e4d77a65f7497a72d348cf98f))
* rebrand to ROSA and ship as scoped npm package @clementringot/rosa ([51d4beb](https://github.com/ClementRingot/ROSA/commit/51d4bebb60000ab462bf1ce9eb37a61a33747d5e))
* ROSA rebrand, npm package, unified release pipeline & docs overhaul ([2ff6ca4](https://github.com/ClementRingot/ROSA/commit/2ff6ca49a838e06bb47af9b6f8c3855684e0a8b8))

## [Unreleased]

### Added

- **npm package** `@clementringot/rosa` — run via `npx @clementringot/rosa`
  (stdio by default); `--http` / `--port <n>` CLI flags for the HTTP server.
- **GitHub Packages** mirror of the npm package.
- **Multi-arch Docker image** on GHCR (`ghcr.io/clementringot/rosa`,
  `linux/amd64` + `linux/arm64`), tagged `{version}` / `{major}.{minor}` / `latest`.
- **Unified release workflow** — one tag publishes npm (npmjs via Trusted
  Publishing + GitHub Packages), the Docker image, and native executables with
  `SHA256SUMS.txt`, gated by an anti-drift version check.
- **Release train** via release-please, with version sync for `mta.yaml`.
- **npm-based Cloud Foundry / SAP BAIP deployment** wrapper (`deploy/btp-npm/`).
- **`scripts/sync-version.js`** wired to the npm `version` hook.
- **Self-hosted REST skill template** (`skills/rosa-global/`) with a
  configurable `ROSA_BASE_URL`, alongside the turnkey public skill
  (`skills/sap-released-objects/`) that targets the hosted instance.
- **Documentation overhaul**: rewritten README with badges and a
  "Choose your deployment" table; new `docs/ARCHITECTURE.md`,
  `docs/DEPLOYMENT.md`, `docs/RELEASE.md`, and `docs/cloud-foundry-classic.md`;
  `CONTRIBUTING.md`.

### Changed

- **Rebrand** from `sap-released-objects-server` to **ROSA** across the runtime,
  infrastructure identifiers (XSUAA `xsappname`, MTA ID/module/resource, CF app
  name), and docs. The MCP server version is now sourced from `package.json`.
- Docker base images `node:20-alpine` → `node:22` (build) / `node:22-slim`
  (runtime) with a pure-node health check; CI runs on Node 22 and executes tests.
- Consolidated the previous per-topic docs into the new structure (no
  duplicates, no orphaned links).

## [1.12.6] - 2026-03-31

Baseline release prior to the changes above (native executables only). See the
[GitHub Releases](https://github.com/ClementRingot/ROSA/releases) for the full
history up to 1.12.6.

[Unreleased]: https://github.com/ClementRingot/ROSA/compare/v1.12.6...HEAD
[1.12.6]: https://github.com/ClementRingot/ROSA/releases/tag/v1.12.6
