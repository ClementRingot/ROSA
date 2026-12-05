---
"@rosa-mcp/server": patch
---

Clearer object details. The `source` field no longer reads "Released APIs (Tier 1)" for objects that are not released: it names the SAP file instead (`SAP Cloudification Repository (object release info)` or `(Classic API classifications)`). The "not found" message now depends on the system type: for `btp` it says BTP ABAP Environment has no S/4HANA application objects and points to `public_cloud`; for `private_cloud` / `on_premise` queried at level A it says Classic APIs were not checked. The `system_type` descriptions no longer claim `public_cloud` and `btp` hold Level A objects only.
