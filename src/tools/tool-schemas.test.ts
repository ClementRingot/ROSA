import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./register-tools.js";

// The contract MCP clients see: zod turns the schemas into the JSON Schema of
// tools/list and refuses invalid arguments before a handler runs.
describe("tool input schemas over MCP", () => {
  const server = new McpServer({ name: "rosa-test", version: "0.0.0" });
  const client = new Client({ name: "test", version: "0.0.0" });

  beforeAll(async () => {
    registerTools(server);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
  });
  afterAll(async () => client.close());

  it("advertises types, defaults, limits and descriptions", async () => {
    const { tools } = await client.listTools();
    const schema = tools.find((t) => t.name === "sap_search_objects")!.inputSchema;
    const props = schema.properties as Record<string, Record<string, unknown>>;
    expect(schema.type).toBe("object");
    expect(props.query).toMatchObject({ type: "string", minLength: 1, maxLength: 200 });
    expect(props.system_type).toMatchObject({
      type: "string",
      default: "public_cloud",
      enum: ["public_cloud", "btp", "private_cloud", "on_premise"],
    });
    expect(props.limit).toMatchObject({ type: "integer", minimum: 1, maximum: 100, default: 25 });
    expect(props.offset).toMatchObject({ type: "integer", minimum: 0, default: 0 });
    for (const [name, prop] of Object.entries(props)) expect(prop.description, name).toBeTruthy();
  });

  it.each([
    ["query", {}],
    ["query", { query: "" }],
    ["query", { query: "x".repeat(201) }],
    ["limit", { query: "x", limit: 101 }],
    ["limit", { query: "x", limit: 1.5 }],
    ["system_type", { query: "x", system_type: "unknown" }],
  ])("refuses an invalid %s: %j", async (field, args) => {
    const result = await client.callTool({ name: "sap_search_objects", arguments: args });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain(`at ${field}`);
  });
});
