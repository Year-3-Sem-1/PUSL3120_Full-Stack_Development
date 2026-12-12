import fs from "node:fs";
import path from "node:path";

const specPath = path.resolve("openapi.json");
const outPath = path.resolve("restora-api.postman_collection.json");
const rawSpec = fs.readFileSync(specPath, "utf8").replace(/^\uFEFF/, "").trim();
const spec = JSON.parse(rawSpec);
const baseUrl = spec.servers?.[0]?.url ?? "http://localhost:3000";

function resolveRef(ref) {
  if (!ref?.startsWith("#/")) return null;
  return ref.slice(2).split("/").reduce((acc, key) => acc?.[key], spec);
}

function sampleFromSchema(schema, depth = 0) {
  if (!schema || depth > 5) return null;
  if (schema.$ref) return sampleFromSchema(resolveRef(schema.$ref), depth + 1);
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (schema.type === "object" || schema.properties) {
    const obj = {};
    for (const [key, propSchema] of Object.entries(schema.properties ?? {})) {
      obj[key] = sampleFromSchema(propSchema, depth + 1);
    }
    return obj;
  }
  if (schema.type === "array") {
    const item = sampleFromSchema(schema.items, depth + 1);
    return item !== null ? [item] : [];
  }
  if (schema.type === "integer" || schema.type === "number") return 1;
  if (schema.type === "boolean") return true;
  if (schema.type === "string") return "";
  return null;
}

const groupedByTag = new Map();
for (const [routePath, methods] of Object.entries(spec.paths ?? {})) {
  for (const [method, op] of Object.entries(methods)) {
    if (typeof op !== "object" || !op) continue;
    const upperMethod = method.toUpperCase();
    const tag = op.tags?.[0] ?? "General";
    const postmanPath = routePath.split("/").filter(Boolean).map((seg) => (seg.startsWith("{") && seg.endsWith("}") ? `:${seg.slice(1, -1)}` : seg));
    const queryParams = [];
    const headers = [];
    const pathVars = [];

    for (const param of op.parameters ?? []) {
      const p = param.$ref ? resolveRef(param.$ref) : param;
      if (!p) continue;
      const schema = p.schema?.$ref ? resolveRef(p.schema.$ref) : p.schema;
      const val = String(schema?.example ?? schema?.default ?? "");
      if (p.in === "query") queryParams.push({ key: p.name, value: val, disabled: !p.required });
      else if (p.in === "header" && p.name.toLowerCase() !== "origin") headers.push({ key: p.name, value: val, disabled: !p.required });
      else if (p.in === "path") pathVars.push({ key: p.name, value: val || "66f1a2b3c4d5e6f7a8b9c0d1" });
    }

    const requestBodySchema = op.requestBody?.content?.["application/json"]?.schema;
    const hasBody = Boolean(requestBodySchema);
    if (hasBody) headers.push({ key: "Content-Type", value: "application/json" });
    const usesBearer = Array.isArray(op.security) && op.security.some((s) => "bearerAuth" in s);

    const item = {
      name: op.summary || `${upperMethod} ${routePath}`,
      request: {
        ...(usesBearer ? { auth: { type: "bearer", bearer: [{ key: "token", value: "{{accessToken}}", type: "string" }] } } : {}),
        method: upperMethod,
        header: headers,
        ...(hasBody ? { body: { mode: "raw", raw: JSON.stringify(sampleFromSchema(requestBodySchema), null, 2) } } : {}),
        url: {
          raw: `${baseUrl}/${postmanPath.join("/")}${queryParams.length ? "?" + queryParams.map((q) => `${q.key}=${encodeURIComponent(q.value)}`).join("&") : ""}`,
          host: ["{{baseUrl}}"],
          path: postmanPath,
          ...(queryParams.length ? { query: queryParams } : {}),
          ...(pathVars.length ? { variable: pathVars } : {}),
        },
      },
    };

    if (!groupedByTag.has(tag)) groupedByTag.set(tag, []);
    groupedByTag.get(tag).push(item);
  }
}

const collection = {
  info: {
    name: `${spec.info?.title ?? "API"} (Generated from OpenAPI)`,
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  variable: [
    { key: "baseUrl", value: baseUrl, type: "string" },
    { key: "accessToken", value: "", type: "string" },
  ],
  item: Array.from(groupedByTag.entries()).map(([name, items]) => ({ name, item: items })),
};

fs.writeFileSync(outPath, JSON.stringify(collection, null, 2));
console.log(`Generated ${outPath}`);
