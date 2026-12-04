import { describe, expect, it } from "vitest";
import { z } from "zod";
import jsonSchema from "../tenant.schema.json" with { type: "json" };
import { tenantSchema } from "./index.ts";

type JsonNode = { properties?: Record<string, JsonNode>; required?: string[] };

/** JSON şemasındaki nesne yolları ve zorunlu alanlar: "domains.root!" gibi. */
function jsonPaths(node: JsonNode, prefix = ""): string[] {
  const required = new Set(node.required ?? []);
  return Object.entries(node.properties ?? {}).flatMap(([k, child]) => [
    prefix + k + (required.has(k) ? "!" : ""),
    ...jsonPaths(child, prefix + k + "."),
  ]);
}

describe("tenant.schema.json ile zod şeması", () => {
  it("aynı alanları içerir", () => {
    const zodJson = z.toJSONSchema(tenantSchema, { io: "input", unrepresentable: "any" }) as JsonNode;
    const strip = (paths: string[]) => paths.map((p) => p.replace(/!$/, "")).sort();
    expect(strip(jsonPaths(zodJson))).toEqual(strip(jsonPaths(jsonSchema as JsonNode)));
  });
});
