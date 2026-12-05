// ============================================================================
// Search quality on real SAP data
//
// Runs the real search pipeline (handleSearchObjects → tokenizer → abbreviation
// expansion → scoring → threshold → sort) over a snapshot of SAP's public cloud
// release file (test-fixtures/public-cloud-objects.json.gz, 37k objects), so the
// tests are deterministic and offline. Refresh the snapshot with
// `node scripts/update-search-fixture.mjs`, then review what moves.
//
// What is pinned here:
//   1. The dictionary is consistent and every entry occurs in real names.
//   2. Confounders (EXT inside TEXT…) block exactly the false occurrences.
//   3. Single-word queries return names that carry the word only as an
//      abbreviation — for EVERY word in the dictionary, not a sample.
//   4. Names containing the full word still rank above abbreviation-only ones.
//   5. Known false positives stay out; known abbreviated APIs stay in.
//   6. Ranking of well-known APIs for common queries does not regress.
// ============================================================================

import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { SAPObject } from "../types.js";

interface Fixture {
  fetchedAt: string;
  rows: string[][];
}

const fixture: Fixture = JSON.parse(
  gunzipSync(readFileSync(new URL("../../test-fixtures/public-cloud-objects.json.gz", import.meta.url))).toString(),
);

vi.mock("./data-loader.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./data-loader.js")>();
  const objects = fixture.rows.map((r) =>
    actual.normalizeEntry(
      {
        tadirObject: r[0], tadirObjName: r[1], objectType: r[2], objectKey: r[3],
        state: r[4], softwareComponent: r[5], applicationComponent: r[6],
      },
      "released",
    ),
  );
  const store = actual.buildStore(objects, "fixture/public_cloud");
  return { ...actual, loadData: async () => store };
});

const { handleSearchObjects } = await import("../handlers/api-handlers.js");
const { tokenizeSAPName } = await import("./search.js");
const { tokenHasAbbreviation, _resetForTesting, loadAbbreviationDictionary } = await import(
  "./abbreviation-dictionary.js"
);

interface DictionaryFile {
  abbreviation_to_word: Record<string, string>;
  word_to_abbreviations: Record<string, string[]>;
  abbreviation_confounders: Record<string, string[]>;
}
const dict: DictionaryFile = JSON.parse(
  readFileSync(new URL("../../sap_abbreviation_dictionary.json", import.meta.url), "utf8"),
);

/** Level A objects (what a default search sees), by name. */
const levelA: SAPObject[] = (() => {
  const seen = new Map<string, SAPObject>();
  for (const r of fixture.rows) {
    if (r[4] !== "released" && r[4] !== "deprecated") continue;
    const name = (r[3] || r[1]).toUpperCase();
    const type = (r[2] || r[0]).toUpperCase();
    seen.set(`${type}:${name}`, { objectType: type, objectName: name } as SAPObject);
  }
  return [...seen.values()];
})();
const allNames = fixture.rows.map((r) => (r[3] || r[1]).toUpperCase());

async function search(query: string, limit = 100_000): Promise<{ total: number; names: string[] }> {
  const r = await handleSearchObjects({
    query, system_type: "public_cloud", clean_core_level: "A", version: "latest", limit, offset: 0,
  });
  if (!("objects" in r)) throw new Error(`search "${query}" failed: ${JSON.stringify(r)}`);
  return { total: r.total, names: r.objects.map((o) => o.objectName) };
}

beforeAll(() => {
  _resetForTesting();
  loadAbbreviationDictionary();
});

// ===========================================================================
// 1. Dictionary integrity
// ===========================================================================

describe("abbreviation dictionary integrity", () => {
  const a2w = dict.abbreviation_to_word;
  const w2a = dict.word_to_abbreviations;

  it("uses upper-case abbreviations and lower-case words", () => {
    for (const a of Object.keys(a2w)) expect(a, a).toBe(a.toUpperCase());
    for (const w of Object.keys(w2a)) expect(w, w).toBe(w.toLowerCase());
  });

  it("lists in word_to_abbreviations only abbreviations defined in abbreviation_to_word", () => {
    const missing = Object.entries(w2a).flatMap(([w, abbrs]) => abbrs.filter((a) => !(a in a2w)).map((a) => `${w}→${a}`));
    expect(missing).toEqual([]);
  });

  it("makes every single-word abbreviation reachable from a query word", () => {
    const reachable = new Set(Object.values(w2a).flat());
    const unreachable = Object.entries(a2w)
      .filter(([a, word]) => !word.includes(" ") && !reachable.has(a))
      .map(([a]) => a);
    expect(unreachable).toEqual([]);
  });

  it("has no duplicate abbreviation under one word", () => {
    for (const [w, abbrs] of Object.entries(w2a)) expect(new Set(abbrs).size, w).toBe(abbrs.length);
  });

  it("finds every abbreviation in at least one real object name", () => {
    // DLP and WOC occur only in the BTP / private cloud datasets, which the
    // live check (scripts/check-abbreviation-dictionary.mjs) covers.
    const notInPublicCloud = new Set(["DLP", "WOC"]);
    const dead = Object.keys(a2w).filter((a) => !notInPublicCloud.has(a) && !allNames.some((n) => n.includes(a)));
    expect(dead).toEqual([]);
  });

  it("defines confounders only for known abbreviations, each containing it and occurring in real names", () => {
    for (const [abbr, list] of Object.entries(dict.abbreviation_confounders)) {
      expect(a2w, abbr).toHaveProperty(abbr);
      for (const c of list) {
        expect(c, `${abbr}/${c}`).toContain(abbr);
        expect(c, `${abbr}/${c}`).not.toBe(abbr);
        expect(allNames.some((n) => n.includes(c)), `${abbr}/${c} occurs nowhere`).toBe(true);
      }
    }
  });

  it("no longer maps abbreviations that mostly mean something else", () => {
    expect(a2w).not.toHaveProperty("INT"); // interest / interface / integer / PINT
    expect(a2w).not.toHaveProperty("MOD"); // COMMODITY / MODIFY / MODE
    expect(a2w).not.toHaveProperty("SPL"); // INSPLOT / DISPLAY / SPLIT
    expect(w2a.supplier).not.toContain("SPL");
  });
});

// ===========================================================================
// 2. Confounders
// ===========================================================================

describe("tokenHasAbbreviation", () => {
  it("matches a token that is the abbreviation, whatever its length", () => {
    expect(tokenHasAbbreviation("po", "po")).toBe(true);
    expect(tokenHasAbbreviation("curr", "curr")).toBe(true);
  });

  it("matches an abbreviation of 3+ characters inside a concatenation", () => {
    expect(tokenHasAbbreviation("custprojslsord", "sls")).toBe(true);
    expect(tokenHasAbbreviation("purgdocument", "purg")).toBe(true);
  });

  it("never matches a 2-character abbreviation inside a longer token", () => {
    expect(tokenHasAbbreviation("export", "po")).toBe(false);
  });

  it("ignores an occurrence inside a confounder", () => {
    expect(tokenHasAbbreviation("nfvehicletypetext", "ext")).toBe(false); // TEXT
    expect(tokenHasAbbreviation("fiscal", "cal")).toBe(false); // FISCAL
    expect(tokenHasAbbreviation("confirmationrecordtype", "ord")).toBe(false); // RECORD
    expect(tokenHasAbbreviation("creditmemorequesttp", "itm")).toBe(false); // ITMEMO
    expect(tokenHasAbbreviation("recurringjournalentry", "curr")).toBe(false); // RECURR
    expect(tokenHasAbbreviation("physicalinvtryisactvblkd", "inv")).toBe(false); // INVTRY
  });

  it("still matches when another occurrence of the same abbreviation is free", () => {
    // FISCAL + CALYEAR: the first CAL is confounded, the second is a real one
    expect(tokenHasAbbreviation("fiscalcalyearperiod", "cal")).toBe(true);
    // TEXT then an EXT suffix
    expect(tokenHasAbbreviation("extmattext", "ext")).toBe(true);
  });

  it("handles a confounder where the abbreviation is not at its start", () => {
    // ODEL (MODEL / CODELIST) blocks DEL; DELIV is still found
    expect(tokenHasAbbreviation("customfieldcodelisttext", "del")).toBe(false);
    expect(tokenHasAbbreviation("ewmoutbdelivordhdr", "del")).toBe(true);
  });

  it("blocks every confounder in the dictionary against its own abbreviation", () => {
    for (const [abbr, list] of Object.entries(dict.abbreviation_confounders)) {
      for (const c of list) {
        expect(tokenHasAbbreviation(c.toLowerCase(), abbr.toLowerCase()), `${abbr} in ${c}`).toBe(false);
      }
    }
  });
});

// ===========================================================================
// 3. Recall: every abbreviated hit survives, for every word in the dictionary
// ===========================================================================

describe("single-word recall over the whole dictionary", () => {
  // For each word, every level A object that carries one of its abbreviations
  // in a name token (exactly, or inside a concatenation outside confounders)
  // must be in the results. Before this change a single-word query cut them
  // all (e.g. "purchasing": 0 of 1 197).
  const words = Object.keys(dict.word_to_abbreviations).filter((w) => /^[a-z]+$/.test(w));

  it("covers the whole dictionary", () => {
    expect(words.length).toBeGreaterThan(180);
  });

  it("returns every name carrying an abbreviation of the query word", async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const word of words) {
      const abbrs = dict.word_to_abbreviations[word].map((a) => a.toLowerCase());
      const expected = levelA.filter((o) => {
        if (o.objectName.includes(word.toUpperCase())) return false;
        const tokens = tokenizeSAPName(o.objectName);
        return tokens.some((t) => abbrs.some((a) => tokenHasAbbreviation(t, a)));
      });
      if (expected.length === 0) continue;
      const got = new Set((await search(word)).names);
      const missed = expected.filter((o) => !got.has(o.objectName));
      checked += expected.length;
      if (missed.length > 0) {
        failures.push(`${word}: ${missed.length}/${expected.length} missed, e.g. ${missed.slice(0, 3).map((o) => o.objectName).join(", ")}`);
      }
    }
    expect(checked).toBeGreaterThan(5000);
    expect(failures).toEqual([]);
  }, 120_000);
});

// ===========================================================================
// 4. Full word ranks above abbreviation-only
// ===========================================================================

describe("single-word ranking", () => {
  it.each(["purchasing", "sales", "billing", "currency", "characteristic", "settlement", "inspection", "quality"])(
    "'%s': every name containing the word ranks above every abbreviation-only name",
    async (word) => {
      const { names } = await search(word);
      const W = word.toUpperCase();
      const lastFull = names.reduce((acc, n, i) => (n.includes(W) ? i : acc), -1);
      const firstAbbrOnly = names.findIndex((n) => !n.includes(W));
      expect(lastFull).toBeGreaterThanOrEqual(0);
      if (firstAbbrOnly !== -1) expect(lastFull).toBeLessThan(firstAbbrOnly);
    },
  );
});

// ===========================================================================
// 5. Known hits and known false positives
// ===========================================================================

describe("abbreviated APIs are found", () => {
  it.each([
    ["purchasing", "I_PROCMTHUBPURGGROUPAPI01"],
    ["sales", "I_SLSORDWITHOUTCHRGSCHEDLINETP"],
    ["sales", "I_ALLWDORDTYPPERSLSORG"],
    ["characteristic", "I_CLFNCHARCVALUEDESC"],
    ["classification", "I_CLFNCLASSCHARCBASIC"],
    ["settlement", "I_SETTLMTBUSPROCCAT"],
    ["scheduling", "I_SCHEDGAGRMTHEADERNOTESAPI01"],
    ["inspection", "I_INSPRESULTATTRIBUTETEXT"],
    ["quality", "I_QLTYMGMTSYSTEMFORSUPPLIERVH"],
    ["freight", "I_FRTCOSTALLOCDOCTP"],
    ["production", "I_PRODNORDERPLANNINGCATEGORY"],
    ["currency", "I_CNSLDTNFSITEMCRCYTRNSLTNVH"],
    ["currency", "CMS_DTE_SHP_PUR_CURR"],
    ["requisition", "I_PURCHASEREQNITEMTP"],
    ["invoice", "I_CAINVCGSCHEDULETEXT"],
    ["project", "I_CUSTPROJSLSORD"],
    ["billing", "I_CABILLGPLNTYPE"],
    ["payment", "I_CRDTMPAYTBEHAVIORBYSNDR"],
    ["outbound", "I_EWM_OUTBDELIVORDERHEADERTP"],
  ])("'%s' finds %s", async (query, name) => {
    expect((await search(query)).names).toContain(name);
  });
});

describe("false positives stay out", () => {
  it.each([
    ["external", "I_BR_NFVEHICLETYPETEXT_2", "EXT inside TEXT"],
    ["calendar", "FIS_FISCAL_QUARTER", "CAL inside FISCAL"],
    ["calendar", "/DCO/I_DISPUTEESCALATIONREASON", "CAL inside ESCALATION"],
    ["delivery", "D_FREIGHTUNITDELETED", "DEL inside DELETED"],
    ["invoice", "I_PHYSICALINVTRYISACTVBLKD", "INV inside INVTRY (inventory)"],
    ["customer", "EDO_TR_CUSTOMS_STATUS_CODE_TY1", "CUST inside CUSTOMS"],
    ["order", "I_CONFIRMATIONRECORDTYPE", "ORD inside RECORD"],
    ["item", "I_CREDITMEMOREQUESTTP", "ITM inside CREDITMEMO"],
    ["version", "I_OUTBOUNDDELIVERYTP_2", "VER inside DELIVERY"],
    ["value", "I_VALUATIONAREA", "VAL inside VALUATION"],
    ["currency", "I_RECURRINGJOURNALENTRY", "CURR inside RECURRING"],
    ["currency", "CURRENT_TOTAL", "CURR inside CURRENT"],
    ["billing", "I_BILLOFMATERIALITEMTP_2", "BIL inside BILL OF MATERIAL"],
    ["notification", "I_RENOTICERULETEXT", "NOTI inside NOTICE"],
    ["supplier", "I_INSPLOTSUMMARYCONTROLTEXT", "SPL is no longer an abbreviation"],
    ["inspection", "I_CNSLDTNFINSPRODGRPHIERNODE", "INSP across FINS + PROD"],
    ["amount", "I_BSORDITMSUBSCRPNPRICEPARAMTP", "AMT across PARAM + TP"],
    ["internal", "ADDRESS_PRINT_FORMAT", "INT is no longer an abbreviation"],
  ])("'%s' does not return %s (%s)", async (query, name) => {
    expect(allNames, `${name} missing from the snapshot`).toContain(name);
    expect((await search(query)).names).not.toContain(name);
  });

  it("keeps 'internal' results to names that contain the word", async () => {
    // INT used to pull in ~1 800 names via PINT, POINT, PRINT, MAINT…
    const { names } = await search("internal");
    expect(names.every((n) => n.includes("INTERNAL"))).toBe(true);
  });
});

// ===========================================================================
// 6. Ranking of well-known APIs (regression guard)
// ===========================================================================

describe("well-known APIs keep their rank", () => {
  // Max position measured before the dictionary change; must not get worse.
  it.each([
    ["I_PRODUCT", "I_PRODUCT", 1],
    ["CL_ABAP_UNIT_ASSERT", "CL_ABAP_UNIT_ASSERT", 1],
    ["maintenance notification", "I_MAINTENANCENOTIFICATION", 1],
    ["production version", "I_PRODUCTIONVERSION", 1],
    ["condition contract", "I_CONDITIONCONTRACT", 1],
    ["purchase requisition", "I_PURCHASEREQUISITIONAPI01", 2],
    ["billing document", "I_BILLINGDOCUMENT", 3],
    ["physical inventory", "I_PHYSICALINVENTORYDOCUMENTTP", 3],
    ["inbound delivery", "I_INBOUNDDELIVERY", 3],
    ["storage location", "I_STORAGELOCATION", 3],
    ["service entry sheet", "I_SERVICEENTRYSHEETAPI01", 4],
    ["supplier invoice", "I_SUPPLIERINVOICEAPI01", 6],
    ["sales order", "I_SALESORDER", 7],
    ["business partner", "I_BUSINESSPARTNER", 8],
    ["cost center", "I_COSTCENTER", 10],
    ["purchase order", "I_PURCHASEORDERAPI01", 13],
    ["journal entry", "I_JOURNALENTRY", 18],
    ["product", "I_PRODUCT", 36],
  ])("'%s' → %s within the top %i", async (query, name, maxRank) => {
    const { names } = await search(query, 50);
    const rank = names.indexOf(name) + 1;
    expect(rank, `${name} not in the top 50`).toBeGreaterThan(0);
    expect(rank).toBeLessThanOrEqual(maxRank as number);
  });

  it("ranks full-word names above their abbreviated twins in multi-word queries", async () => {
    const { names } = await search("sales order item", 200);
    expect(names.indexOf("I_SALESORDERITEM")).toBeLessThan(names.indexOf("I_SLSORDWTHOUTCHRGITMPARTNER"));
    const q = await search("quality notification", 200);
    expect(q.names.indexOf("I_QUALITYNOTIFICATIONITEM")).toBeLessThan(q.names.indexOf("I_QLTYNOTIFICATION"));
  });

  it("now finds abbreviated objects for multi-word queries", async () => {
    expect((await search("quality notification")).names).toContain("I_QLTYNOTIFICATION");
    expect((await search("production version")).names).toContain("PPH_PRODNVERS_PROPOSAL");
    expect((await search("condition contract")).names).toContain("I_CNDNCONTRAMOUNTFIELDGRP");
    expect((await search("supplier evaluation")).names).toContain("I_SUPLREVALRSPSUPPLIERAPI01");
  });

  it("'scheduling agreement' finds both the SCHEDGAGRMT APIs and the full-word views", async () => {
    // SCHEDG+AGRMT forms the compound at the start of the name (compound
    // abbreviation weight), so the released purchasing API leads; the sales
    // views spelled out in full must still be on the first pages.
    const { names } = await search("scheduling agreement", 50);
    const api = names.indexOf("I_SCHEDGAGRMTHDRAPI01") + 1;
    const view = names.indexOf("I_SALESSCHEDULINGAGREEMENTTP") + 1;
    expect(api).toBeGreaterThan(0);
    expect(api).toBeLessThanOrEqual(5);
    expect(view).toBeGreaterThan(0);
    expect(view).toBeLessThanOrEqual(30);
  });
});
