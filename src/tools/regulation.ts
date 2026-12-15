// regulation: the operating model's register of laws, standards and codes, and the work each one touches.
import { londonDate } from "@openhousing/clocks";
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { REGULATION, type RegisterEntry } from "../model/data.js";
import { ITEMS, words } from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { layerLink, MODEL_NOT_LEGAL_ADVICE, modelSource, named, SOURCE_SCHEMA } from "./model-common.js";

const TYPE_WORDS: Record<string, string> = { act: "Act", regulations: "Regulations", standard: "Regulatory standard", code: "Code or protocol" };
const STATUS_WORDS: Record<string, string> = { "in-force": "In force", "partly-in-force": "Partly in force", "not-yet-in-force": "Not yet in force" };

/**
 * A change is still to come if it's dated today or later, in London. Some are
 * dated only to a month (2028-04) or a year (2027): those count until that
 * month or year is over.
 */
export const stillToCome = (date: string, today: string) => date >= today.slice(0, date.length);
const upcoming = (e: RegisterEntry, today: string) => (e.changes ?? []).filter((c) => stillToCome(c.date, today)).sort((a, b) => a.date.localeCompare(b.date));

function linked(id: string) {
  const requires = REGULATION.activities.filter((a) => (a.requires as string[]).includes(id)).map((a) => a.code);
  const shapes = REGULATION.activities.filter((a) => (a.shapes as string[]).includes(id) && !(a.requires as string[]).includes(id)).map((a) => a.code);
  const functions = [...new Set([...requires, ...shapes].map((c) => ITEMS.get(c)!.parent!))];
  return { requires, shapes, functions };
}

function entry(e: RegisterEntry, full: boolean, today: string) {
  const l = linked(e.id);
  const next = upcoming(e, today);
  return {
    id: e.id,
    title: e.name,
    type: TYPE_WORDS[e.type] ?? e.type,
    enforcer: e.enforcer,
    status: STATUS_WORDS[e.status] ?? e.status,
    in_force_from: e.in_force_from ?? null,
    summary: e.summary,
    changing: next.length > 0,
    changes: (full ? e.changes ?? [] : next).map((c) => ({ date: c.date, certainty: c.certainty, summary: c.summary })),
    last_checked: e.last_checked,
    source: e.url ?? null,
    functions: l.functions.map(named),
    ...(full
      ? { activities_required: l.requires.map(named), activities_shaped: l.shapes.map(named) }
      : { activities: l.requires.length + l.shapes.length }),
  };
}

const ENTRY = z.looseObject({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  enforcer: z.string(),
  status: z.string(),
  in_force_from: z.string().nullable(),
  summary: z.string(),
  changing: z.boolean().describe("Whether a change is dated today or later (or, if it has only a month or year, that month or year is not yet over)"),
  changes: z.array(z.object({ date: z.string(), certainty: z.string(), summary: z.string() })),
  last_checked: z.string().describe("When the entry was last checked against its source"),
  source: z.string().nullable(),
  functions: z.array(z.object({ code: z.string(), name: z.string() })),
});

export const regulationTool = {
  name: "regulation",
  title: "Laws and regulation in the operating model",
  description: [
    "The Open Housing Operating Model's register of the laws, regulatory standards and codes that apply to housing associations in England,",
    "such as Awaab's Law, the Consumer Standards, STAIRs and the Housing Ombudsman's Complaint Handling Code.",
    "Each entry has its status, what's changing and when, the date it was last checked, its source, and the functions it requires or shapes.",
    "Give id for one entry in full, with every linked activity. Give changing: true for entries with a change still to come.",
    "Not legal advice: always give the source link so a person can check it. For a legal deadline, use when_is_it_due.",
  ].join(" "),
  inputSchema: z.object({
    query: z.string().max(200).optional().describe("Words to look for in titles and summaries, such as 'damp' or 'complaints'."),
    changing: z.boolean().optional().describe("true for entries with a change still to come, false for those with none."),
    id: z.string().max(80).optional().describe("One entry's id, from an earlier answer, for all of it."),
  }),
  outputSchema: z.object({
    entries: z.array(ENTRY),
    today: z.string().describe("Today, in London: changing is worked out from it"),
    register_built: z.string().describe("The date this copy of the register was built"),
    caveat: z.string(),
    not_legal_advice: z.string(),
    link: z.string(),
    source: SOURCE_SCHEMA,
  }),
};

export function registerRegulation(server: McpServer, now: () => Date) {
  const t = regulationTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ query, changing, id }) => {
      const today = londonDate(now());
      let found: RegisterEntry[];
      if (id) {
        const e = REGULATION.register.find((x) => x.id === id.trim().toLowerCase());
        if (!e) return problem(`${id} isn't in the regulation register. Search with query, or list them all by leaving everything out.`, { ids: REGULATION.register.map((x) => ({ id: x.id, title: x.name })) });
        found = [e];
      } else {
        const q = query ? words(query) : [];
        found = REGULATION.register.filter((e) => {
          if (changing !== undefined && upcoming(e, today).length > 0 !== changing) return false;
          if (!q.length) return true;
          const text = new Set(words(`${e.id} ${e.name} ${e.summary} ${e.enforcer} ${(e.changes ?? []).map((c) => c.summary).join(" ")}`));
          return q.some((w) => text.has(w));
        });
        if (q.length) {
          const score = (e: RegisterEntry) => q.filter((w) => words(`${e.name} ${e.summary}`).includes(w)).length;
          found.sort((a, b) => score(b) - score(a));
        }
      }
      if (!found.length) return problem(`No regulation register entry matches${query ? ` “${query}”` : ""}${changing !== undefined ? ` with changing ${changing}` : ""}. Try other words, or leave them out to list every entry.`);
      const entries = found.map((e) => entry(e, !!id, today));
      const lines = [`${entries.length} entr${entries.length === 1 ? "y" : "ies"} in the Open Housing Operating Model's regulation register (${modelSource().version}; changes are those dated ${today} or later):`];
      for (const e of entries) {
        const next = e.changing ? ` Changing: ${e.changes.filter((c) => stillToCome(c.date, today)).map((c) => `${c.date} (${c.certainty}): ${c.summary}`).join("; ")}.` : "";
        lines.push(`- ${e.title} [${e.id}]: ${e.status}.${next} Last checked ${e.last_checked}. ${e.functions.length} function${e.functions.length === 1 ? "" : "s"} linked. Source: ${e.source ?? "none given"}`);
      }
      lines.push(MODEL_NOT_LEGAL_ADVICE);
      return answered(lines.join("\n"), {
        entries,
        today,
        register_built: REGULATION.as_of,
        caveat: REGULATION.caveat,
        not_legal_advice: MODEL_NOT_LEGAL_ADVICE,
        link: layerLink("regulation"),
        source: modelSource(),
      });
    });
}
