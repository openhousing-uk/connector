// search_model: finds items in the Open Housing Operating Model by plain word matching.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { KINDS, search } from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { atlasLink, brief, ITEM_SCHEMA, modelSource, SOURCE_SCHEMA } from "./model-common.js";

export const searchModelTool = {
  name: "search_model",
  title: "Search the operating model",
  description: [
    "Searches the Open Housing Operating Model, an open map of what a housing association in England does:",
    "services residents use (codes such as S08) and the requests within them (S08.1), function areas (11), functions (11.2) and activities (11.2.3),",
    "the components a service needs (component:<id>) and the records in the information model (entity:<id>).",
    "Plain word matching over names and descriptions, best match first: use the words people in housing use, such as 'repairs' or 'complaints'.",
    "Then call get_model_item with a code for everything the model says about it. Quote codes exactly, and never make one up.",
    "Search words only: never pass personal data.",
  ].join(" "),
  inputSchema: z.object({
    query: z.string().min(1).max(200).describe("Words to look for, such as 'damp and mould' or 'rent arrears'. A code also works."),
    kinds: z.array(z.enum(KINDS)).optional().describe("Only these kinds of item. Leave out for all."),
    limit: z.number().int().min(1).max(50).default(10).describe("How many to return. Default 10."),
  }),
  outputSchema: z.object({
    query: z.string(),
    results: z.array(ITEM_SCHEMA.extend({ parent: z.string().nullable(), link: z.string() })),
    total: z.number().describe("How many items matched, before the limit"),
    source: SOURCE_SCHEMA,
  }),
};

export function registerSearchModel(server: McpServer) {
  const t = searchModelTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ query, kinds, limit }) => {
      const matches = search(query, kinds);
      if (!matches.length) {
        return problem(`Nothing in the operating model matches “${query}”${kinds?.length ? ` among ${kinds.join(", ")}` : ""}. Try other words, fewer words, or no kinds.`);
      }
      const results = matches.slice(0, limit).map((m) => ({ ...brief(m.item), parent: m.item.parent, link: atlasLink(m.item) }));
      const summary = [
        `${matches.length} match${matches.length === 1 ? "" : "es"} for “${query}” in the Open Housing Operating Model ${modelSource().version}${matches.length > limit ? `, the best ${limit}` : ""}:`,
        ...results.map((r) => `- ${r.code} ${r.name} (${r.kind.replace("_", " ")})`),
      ].join("\n");
      return answered(summary, { query, results, total: matches.length, source: modelSource() });
    });
}
