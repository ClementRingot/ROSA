// ============================================================================
// Unit tests for the wording shared by MCP tools and REST
// ============================================================================

import { describe, it, expect } from "vitest";
import { sourceLabel, objectNotFoundMessage } from "./api-handlers.js";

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
    expect(msg).toContain("BTP ABAP Environment contains no S/4HANA application objects");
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

  it("private_cloud at level A: says Classic APIs were not checked", () => {
    const msg = objectNotFoundMessage({ ...base, system_type: "private_cloud", version: "2023_3" });
    expect(msg).toContain("private_cloud (version: 2023_3)");
    expect(msg).toContain("Classic APIs (Level B) were not checked");
    expect(msg).toContain("clean_core_level 'B'");
  });

  it("on_premise at level B or above: Classic API list was checked too", () => {
    const msg = objectNotFoundMessage({ ...base, system_type: "on_premise", clean_core_level: "D" });
    expect(msg).toContain("nor in the Classic API list");
    expect(msg).toContain("Level C (internal) or Level D (noAPI)");
    expect(msg).not.toContain("were not checked");
  });
});
