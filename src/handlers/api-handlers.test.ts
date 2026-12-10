// ============================================================================
// Unit tests for the wording shared by MCP tools and REST
// ============================================================================

import { describe, it, expect, vi } from "vitest";

// Two objects for private cloud / on-premise: one in the release file, one in
// the Classic API list. loadData only returns the Classic API one when asked to.
vi.mock("../services/data-loader.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/data-loader.js")>();
  const released = actual.normalizeEntry(
    { tadirObject: "DDLS", tadirObjName: "I_PRODUCT", objectType: "DDLS", objectKey: "I_PRODUCT", state: "released" },
    "released",
  );
  // noAPI (Level D) objects live in the Classic API classification file, not in the release file
  const noApi = actual.normalizeEntry(
    { tadirObject: "CLAS", tadirObjName: "CF_RECN_CONTRACT", objectType: "CLAS", objectKey: "CF_RECN_CONTRACT", state: "noAPI" },
    "classicApi",
  );
  const classic = actual.normalizeEntry(
    { tadirObject: "FUNC", tadirObjName: "BAPI_PO_CREATE1", objectType: "FUNC", objectKey: "BAPI_PO_CREATE1", state: "classicAPI" },
    "classicApi",
  );
  return {
    ...actual,
    loadData: async (_system: string, _version: string, includeClassic: boolean) =>
      actual.buildStore(includeClassic ? [released, classic, noApi] : [released], "mock"),
  };
});

const { sourceLabel, objectNotFoundMessage, handleGetObjectDetails, handleCheckCompliance } = await import("./api-handlers.js");

describe("sourceLabel", () => {
  it("names the SAP file without implying a release status", () => {
    expect(sourceLabel("released")).toBe("SAP Cloudification Repository (object release info)");
    expect(sourceLabel("classicApi")).toBe("SAP Cloudification Repository (Classic API classifications)");
    expect(sourceLabel("released")).not.toMatch(/released api|tier/i);
  });
});

describe("objectNotFoundMessage", () => {
  const base = { object_type: "tabl", object_name: "mara", version: "latest", clean_core_level: "A" as const };

  it("btp: says S/4HANA application objects are absent and points to public_cloud", () => {
    const msg = objectNotFoundMessage({ ...base, system_type: "btp" });
    expect(msg).toContain("TABL MARA is not listed");
    expect(msg).toContain("SAP BAIP, ABAP Environment contains no S/4HANA application objects");
    expect(msg).toContain("system_type 'public_cloud'");
    expect(msg).toContain("sap_search_objects");
    expect(msg).not.toContain("sap_find_successor");
  });

  it("public_cloud: not released and no published successor", () => {
    const msg = objectNotFoundMessage({ ...base, system_type: "public_cloud" });
    expect(msg).toContain("S/4HANA Cloud Public Edition");
    expect(msg).toContain("not released");
    expect(msg).toContain("no successor");
    expect(msg).not.toMatch(/may not exist/);
  });

  it.each(["private_cloud", "on_premise"] as const)("%s: an object listed nowhere is Level C", (system_type) => {
    for (const clean_core_level of ["A", "B", "D"] as const) {
      const msg = objectNotFoundMessage({ ...base, system_type, clean_core_level, version: "2023_3" });
      expect(msg).toContain(`${system_type} (version: 2023_3)`);
      expect(msg).toContain("nor in the Classic API classifications");
      expect(msg).toContain("it is Level C");
      expect(msg).not.toContain("Level D");
      expect(msg).not.toContain("were not checked");
    }
  });
});

describe("handleGetObjectDetails on private cloud / on-premise", () => {
  const params = { system_type: "private_cloud" as const, version: "latest" };

  it("finds a Classic API (Level B) even when asked at level A", async () => {
    const r = await handleGetObjectDetails({ ...params, object_type: "func", object_name: "bapi_po_create1", clean_core_level: "A" });
    expect(r.found).toBe(true);
    if (r.found) {
      expect(r.object.cleanCoreLevel).toBe("B");
      expect(r.assessment.level).toBe("B");
    }
  });

  it("finds a noAPI object (Level D, in the classification file) even when asked at level A", async () => {
    const r = await handleGetObjectDetails({ ...params, object_type: "CLAS", object_name: "CF_RECN_CONTRACT", clean_core_level: "A" });
    expect(r.found).toBe(true);
    if (r.found) expect(r.object.cleanCoreLevel).toBe("D");
  });

  it("calls an object listed nowhere Level C", async () => {
    const r = await handleGetObjectDetails({ ...params, object_type: "TABL", object_name: "ZZ_UNKNOWN", clean_core_level: "A" });
    expect(r.found).toBe(false);
    if (!r.found) expect(r.message).toContain("it is Level C");
  });

  it("does not look in the Classic API list on public cloud", async () => {
    const r = await handleGetObjectDetails({ system_type: "public_cloud", version: "latest", object_type: "FUNC", object_name: "BAPI_PO_CREATE1", clean_core_level: "A" });
    expect(r.found).toBe(false);
    if (!r.found) expect(r.message).not.toContain("Level C");
  });
});

describe("handleCheckCompliance: unlisted objects", () => {
  it("marks them Level C on private cloud / on-premise", async () => {
    for (const system_type of ["private_cloud", "on_premise"] as const) {
      const r = await handleCheckCompliance({ object_names: "BAPI_PO_CREATE1,ZZ_UNKNOWN", target_level: "B", system_type, version: "latest" });
      expect(r.results[0]).toMatchObject({ status: "compliant", cleanCoreLevel: "B" });
      expect(r.results[1]).toEqual({ input: "ZZ_UNKNOWN", status: "not_found", cleanCoreLevel: "C" });
    }
  });

  it("gives no level on public cloud or BTP", async () => {
    for (const system_type of ["public_cloud", "btp"] as const) {
      const r = await handleCheckCompliance({ object_names: "ZZ_UNKNOWN", target_level: "A", system_type, version: "latest" });
      expect(r.results[0]).toEqual({ input: "ZZ_UNKNOWN", status: "not_found" });
    }
  });
});
