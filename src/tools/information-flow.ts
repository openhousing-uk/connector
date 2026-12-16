// information_flow: how records pass between teams in one of the operating model's information flows.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { INFORMATION } from "../model/data.js";
import { ATLAS, ENTITIES, FUNCTIONS } from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { modelSource, named, SOURCE_SCHEMA } from "./model-common.js";

const USE_WORDS: Record<string, string> = { C: "creates", R: "reads", U: "updates", CU: "creates and updates", RU: "reads and updates" };
const fn = (code: string) => ({ ...named(code), function_area: FUNCTIONS.get(code)?.area ?? null });
const FN = z.object({ code: z.string(), name: z.string(), function_area: z.string().nullable() });

export const informationFlowTool = {
  name: "information_flow",
  title: "An information flow in the operating model",
  description: [
    "The Open Housing Operating Model's information flows: journeys such as a void to a re-let, or a repair, that pass records between teams.",
    "Leave flow out to list them. Give a flow's id for its stages, the functions in each, the records (entities) it passes,",
    "and every handoff: which record goes from which function to which, and whether it crosses between function areas, where information most often gets lost.",
  ].join(" "),
  inputSchema: z.object({
    flow: z.string().max(80).optional().describe("A flow's id, from the list. Leave out to list the flows."),
  }),
  outputSchema: z.looseObject({
    flows: z.array(z.object({ id: z.string(), name: z.string(), summary: z.string() })),
    stages: z.array(z.object({ name: z.string(), functions: z.array(FN) })).optional().describe("Only for one flow"),
    supporting: z.array(FN).optional(),
    link: z.string(),
    information_model_version: z.string(),
    source: SOURCE_SCHEMA,
  }),
};

export function registerInformationFlow(server: McpServer) {
  const t = informationFlowTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ flow }) => {
      const all = INFORMATION.flows.map((f) => ({ id: f.id, name: f.name, summary: f.summary }));
      const base = { link: `${ATLAS}information.html`, information_model_version: INFORMATION.version, source: modelSource() };
      if (!flow) {
        const lines = [`${all.length} information flows in the Open Housing Operating Model ${modelSource().version}:`, ...all.map((f) => `- ${f.id}: ${f.name}. ${f.summary}`)];
        return answered(lines.join("\n"), { flows: all, ...base });
      }
      const key = flow.trim().toLowerCase();
      const f = INFORMATION.flows.find((x) => x.id === key) ?? INFORMATION.flows.find((x) => x.name.toLowerCase() === key || x.name.toLowerCase().includes(key));
      if (!f) return problem(`${flow} isn't one of the model's information flows. These are:`, { flows: all });
      const handoffs = f.handoffs.map((h) => {
        const from = fn(h.from);
        const to = fn(h.to);
        return {
          entity: `entity:${h.entity}`,
          entity_name: ENTITIES.get(h.entity)?.name ?? h.entity,
          from,
          to,
          use: h.use,
          use_words: USE_WORDS[h.use] ?? h.use,
          crosses_function_areas: from.function_area !== to.function_area,
        };
      });
      const entities = [...new Set(f.handoffs.map((h) => h.entity))].map((e) => ({ code: `entity:${e}`, name: ENTITIES.get(e)?.name ?? e, description: ENTITIES.get(e)?.description ?? "" }));
      const structured = {
        flows: [{ id: f.id, name: f.name, summary: f.summary }],
        stages: f.stages.map((s) => ({ name: s.name, functions: s.functions.map(fn) })),
        supporting: f.supporting.map(fn),
        entities,
        handoffs,
        ...base,
      };
      const crossing = handoffs.filter((h) => h.crosses_function_areas).length;
      const lines = [
        `${f.name} (${f.id}), from the Open Housing Operating Model ${modelSource().version}: ${f.summary}`,
        ...structured.stages.map((s, i) => `${i + 1}. ${s.name}: ${s.functions.map((x) => `${x.code} ${x.name}`).join("; ")}`),
        `It passes ${entities.length} records (${entities.map((e) => e.name).join(", ")}) in ${handoffs.length} handoffs, ${crossing} of them between function areas.`,
        `See it in the atlas: ${base.link}`,
      ];
      return answered(lines.join("\n"), structured);
    });
}
