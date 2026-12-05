---
"@rosa-mcp/server": patch
---

On `private_cloud` and `on_premise`, an object is now classified by where it is listed: a Classic API is Level B, an object marked noAPI ("not to be used") is Level D, and an object listed nowhere is Level C. `sap_get_object_details` always looks in SAP's classification file (Classic APIs and noAPI objects) before giving up, whatever `clean_core_level` was asked (BAPI_PO_CREATE1 queried at level A used to come back "not found"; it now comes back as Level B). The not-found message says Level C instead of "Level C or Level D", since Level D (noAPI) objects are listed in the classification file. `sap_check_clean_core_compliance` gives unlisted objects `cleanCoreLevel: "C"` on these systems. Public cloud and BTP are unchanged: there, an unlisted object is simply not available for ABAP Cloud.
