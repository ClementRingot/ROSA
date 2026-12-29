---
"@rosa-mcp/server": patch
---

Upgrade `zod` from 3 to 4 (fixes GHSA-mrhx-c7xc-m3w5, memory exhaustion while validating large arrays) and `helmet` from 8 to 9. The tools, their parameters, defaults and limits are unchanged; the messages about invalid arguments are worded differently, and the published input schemas no longer carry `additionalProperties: false` (unknown arguments are still ignored).
