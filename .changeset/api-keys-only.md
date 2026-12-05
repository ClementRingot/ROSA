---
"@rosa-mcp/server": patch
---

Fix `API_KEYS` authentication:

- **`API_KEYS` alone now protects the instance.** Without OIDC or XSUAA, ROSA
  used to start in public mode and ignore the keys, leaving `/mcp` and `/api`
  open. It now starts in `api-keys` mode and requires a key on every call.
- **Each `key:profile` entry is now its own key.** The variable was passed
  through as one string, so `API_KEYS="ci-key:viewer,admin-key:admin"` only
  accepted the literal token `ci-key:viewer,admin-key:admin`. Callers now send
  just the key (`Authorization: Bearer ci-key`); a client that worked around the
  bug by sending the whole string must switch to the key alone.
