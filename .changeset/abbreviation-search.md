---
"@rosa-mcp/server": minor
---

Better search with SAP abbreviations. A one-word query now finds the objects that carry the word only in abbreviated form: "purchasing" finds 1,194 of the 1,197 level A names that hold PURG/PUR (it found none before), and "currency" finds names that end in CURR. Full-word names still rank above abbreviation-only ones. Matches inside a longer word are ignored through a new `abbreviation_confounders` list in the dictionary (EXT inside TEXT, CAL inside FISCAL, DEL inside DELETED…): "internal" no longer returns 1,800 unrelated names. The dictionary itself was checked against every released name: about 40 abbreviations that never occur in SAP names were removed (INT, MOD and SPL caused noise), and about 40 forms SAP actually uses were added (SLS, CRCY, AMT, CHARC, CLFN, PURG, SETTLMT, SCHEDG, INSP, PAYT, QLTY, PRODN, ACTY, RQMT…), as well as compounds such as SLSORD, PURREQN, SUPLRINV, BILLGDOC, JRNLENTR and WRKCTR.
