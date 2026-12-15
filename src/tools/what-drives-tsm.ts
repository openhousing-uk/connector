// what_drives_tsm: the work the operating model says drives and influences a Tenant Satisfaction Measure.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { TSM } from "../model/data.js";
import { FUNCTIONS, ITEMS } from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { layerLink, modelSource, SOURCE_SCHEMA } from "./model-common.js";

/** TP9, tp09 and TP09 all mean TP09. */
export function measureId(text: string): string {
  const m = text.trim().toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{2})0*(\d{1,2})$/);
  return m ? `${m[1]}${m[2]!.padStart(2, "0")}` : text.trim().toUpperCase();
}

const WORK = z.object({ code: z.string(), name: z.string(), function: z.string(), function_name: z.string() });

export const whatDrivesTsmTool = {
  name: "what_drives_tsm",
  title: "What drives a Tenant Satisfaction Measure",
  description: [
    "For one of the 22 Tenant Satisfaction Measures (TSMs) that social landlords in England report, such as TP09 (satisfaction with complaint handling) or RP02 (repairs completed in time),",
    "gives the activities the Open Housing Operating Model says drive it (the work directly produces the result) and influence it (the work affects it less directly), with codes and names, grouped by function.",
    "It's the model's judgement, not a formula: say so when you use it. For a landlord's published results, use tsm_results.",
  ].join(" "),
  inputSchema: z.object({
    measure: z.string().min(2).max(10).describe("The measure's code, such as TP09, CH01, RP02 or BS01."),
  }),
  outputSchema: z.object({
    measure: z.object({ id: z.string(), name: z.string(), kind: z.string(), theme: z.string(), unit: z.string(), note: z.string().nullable() }),
    drives: z.array(WORK),
    influences: z.array(WORK),
    functions: z.array(z.object({ code: z.string(), name: z.string(), drives: z.number(), influences: z.number() })),
    caveat: z.string(),
    layer_version: z.string(),
    link: z.string(),
    source: SOURCE_SCHEMA,
  }),
};

export function registerWhatDrivesTsm(server: McpServer) {
  const t = whatDrivesTsmTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ measure }) => {
      const id = measureId(measure);
      const m = TSM.measures.find((x) => x.id === id);
      if (!m) {
        return problem(`${measure} isn't one of the Tenant Satisfaction Measures. These are:`, { measures: TSM.measures.map((x) => ({ id: x.id, name: x.name })) });
      }
      const work = (rel: "drives" | "influences") =>
        TSM.activities
          .filter((a) => (a[rel] as string[]).includes(id))
          .map((a) => {
            const fn = ITEMS.get(a.code)!.parent!;
            return { code: a.code, name: a.activity, function: fn, function_name: FUNCTIONS.get(fn)!.name };
          });
      const drives = work("drives");
      const influences = work("influences");
      const fns = new Map<string, { code: string; name: string; drives: number; influences: number }>();
      for (const [list, key] of [[drives, "drives"], [influences, "influences"]] as const) {
        for (const w of list) {
          const f = fns.get(w.function) ?? { code: w.function, name: w.function_name, drives: 0, influences: 0 };
          f[key]++;
          fns.set(w.function, f);
        }
      }
      const functions = [...fns.values()].sort((a, b) => b.drives - a.drives || b.influences - a.influences || a.code.localeCompare(b.code, "en", { numeric: true }));
      const structured = {
        measure: { id: m.id, name: m.name, kind: m.kind, theme: m.theme, unit: m.unit, note: m.note ?? null },
        drives,
        influences,
        functions,
        caveat: TSM.caveat,
        layer_version: TSM.version,
        link: layerLink("tsm"),
        source: modelSource(),
      };
      const lines = [`${m.id} ${m.name} (${m.unit}${m.note ? `; ${m.note}` : ""}), in the Open Housing Operating Model ${modelSource().version}:`];
      if (!drives.length && !influences.length) {
        lines.push(`The model doesn't link ${m.id} to particular work. ${TSM.summary}`);
      } else {
        lines.push(`${drives.length} activit${drives.length === 1 ? "y drives" : "ies drive"} it and ${influences.length} influence${influences.length === 1 ? "s" : ""} it, in ${functions.length} function${functions.length === 1 ? "" : "s"}:`);
        for (const f of functions) lines.push(`- ${f.code} ${f.name}: drives ${f.drives}, influences ${f.influences}`);
      }
      lines.push(`It's the model's judgement, not a formula: ${TSM.caveat}`);
      lines.push(`See it in the atlas: ${structured.link}`);
      return answered(lines.join("\n"), structured);
    });
}
