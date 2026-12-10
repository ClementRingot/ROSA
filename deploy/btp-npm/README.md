# npm-based Cloud Foundry / SAP BAIP deployment

Deploy ROSA to Cloud Foundry **without cloning the repo or building anything
locally**. This folder is a thin wrapper: it declares a pinned dependency on
[`@rosa-mcp/server`](https://www.npmjs.com/package/@rosa-mcp/server) and
lets the Node.js buildpack install it at staging. Everything it needs —
`manifest.yml`, `package.json` and `xs-security.json` — is in this folder, so
you can copy it on its own.

## Deploy

Use Node.js 22 or later.

```bash
cd deploy/btp-npm
npm install --package-lock-only   # recommended: pin the full dependency tree
cf push
```

The buildpack installs the dependencies (pulling `@rosa-mcp/server` from npm),
then runs `npm start`, which launches the server in HTTP mode on the port CF
injects. Verify with `curl https://<app-route>/health` →
`{"status":"ok","server":"rosa"}`.

### Reproducible installs

`package.json` pins `@rosa-mcp/server` exactly, but its own dependencies are
version ranges. Without a lockfile, each staging resolves them again and may
pick newer patch releases. `npm install --package-lock-only` writes a
`package-lock.json` (nothing is downloaded into `node_modules/`); `cf push`
uploads it and the buildpack installs exactly that tree. Regenerate it whenever
you change the pinned version.

The lockfile is not committed in this repository on purpose: the release
process bumps the pin here before the new version is published to npm, so a
committed lockfile would always be one release behind. In your own copy of the
wrapper, committing it is fine.

### Restricted networks

Staging needs to reach `registry.npmjs.org`. If your landscape blocks it,
either point npm at your internal registry with an `.npmrc` in this folder, or
vendor the dependencies: run `npm ci --omit=dev` here, remove `node_modules/`
from `.cfignore`, then `cf push` — the buildpack then uses the uploaded
`node_modules/` instead of downloading.

## Update to a new version

Edit the pinned version in [`package.json`](./package.json), refresh the
lockfile and push again:

```json
"@rosa-mcp/server": "<new-version>"
```

```bash
npm install --package-lock-only
cf push
```

## Authentication

- **Public** (default): no auth env vars — fine for public, read-only data.
- **OIDC**: set `OAUTH_ISSUER` + `OAUTH_AUDIENCE` (see `manifest.yml`).
- **API keys**: `cf set-env rosa API_KEYS "ci-key:viewer"` then `cf restage rosa`.
  Works alone or alongside OIDC/XSUAA.
- **XSUAA** (SAP BAIP): one command, from this folder (bash, cf CLI v8+, node,
  openssl; logged in and targeted):

  ```bash
  npm install --package-lock-only
  ./deploy-xsuaa.sh
  ```

  [`deploy-xsuaa.sh`](./deploy-xsuaa.sh) pushes the app without starting it,
  derives the exact callback `https://<app-route>/oauth/callback` from its
  route, creates the `rosa-xsuaa` service (or updates it on later runs) from a
  temporary copy of [`xs-security.json`](./xs-security.json), binds it,
  generates a `DCR_SIGNING_SECRET` once (kept on later runs, so MCP clients
  survive restarts), then starts the app. Run it again to upgrade; the app is
  briefly stopped during each run. Leave the `services:` block of
  `manifest.yml` commented: the script does the binding.

  | Variable | Default | Use |
  | --- | --- | --- |
  | `APP_NAME` | `rosa` | must match `manifest.yml` |
  | `XSUAA_SERVICE` | `rosa-xsuaa` | service instance name |
  | `XSUAA_PLAN` | `application` | XSUAA plan |
  | `PUBLIC_URL` | first app route | canonical origin, e.g. a custom domain |

  <details><summary>Manual steps (Windows without bash, or to see what the script does)</summary>

  1. In `xs-security.json`, replace the example redirect URI with this app's
     exact public callback, `https://<app-route>/oauth/callback` — no
     wildcards, no client URLs (see the
     [OAuth upgrade guide](../../docs/XSUAA-AUTH-UPGRADE.md)).
  2. `cf create-service xsuaa application rosa-xsuaa -c xs-security.json`
     (existing instance: `cf update-service rosa-xsuaa -c xs-security.json`).
  3. Uncomment the `services:` binding in `manifest.yml` and `cf push`.
  4. `cf set-env rosa DCR_SIGNING_SECRET "$(openssl rand -base64 48)"` then
     `cf restage rosa`.

  </details>

  Keep secrets out of `manifest.yml`: set them with `cf set-env`.

## When to use this vs. the MTA / from-source path

| | npm wrapper (this folder) | MTA from source |
| --- | --- | --- |
| Push size | tiny (manifest + package.json + lockfile) | full repo |
| Staging time | buildpack `npm install` | buildpack build + `mbt build` |
| Patch the code | no (consumes published npm) | yes |
| XSUAA service + binding | `./deploy-xsuaa.sh` (or manual) | automatic (MTA resource) |
| XSUAA redirect URI | derived from the app route by the script | derived from the app route |
| Tooling | cf CLI (+ bash for the script) | cf CLI + MBT + multiapps plugin |

See [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md) for the full comparison and
the from-source instructions.
