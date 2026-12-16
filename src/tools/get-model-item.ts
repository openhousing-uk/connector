// get_model_item: everything the operating model says about one item.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { INFORMATION, MODEL } from "../model/data.js";
import {
  AREAS, COMPONENT_REQUESTS, ENTITIES, FUNCTIONS, REQUESTS, SERVICES, closestCodes, componentsOf, findItem, requestsUsing, type Item,
} from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { activityLayers, atlasLink, brief, ITEM_SCHEMA, layerCounts, MODEL_NOT_LEGAL_ADVICE, modelSource, named, SOURCE_SCHEMA } from "./model-common.js";

const USE_WORDS: Record<string, string> = { C: "creates", R: "reads", U: "updates", CU: "creates and updates", RU: "reads and updates" };
const useWords = (u: string) => USE_WORDS[u] ?? u;

export const getModelItemTool = {
  name: "get_model_item",
  title: "Get an item from the operating model",
  description: [
    "Gives everything the Open Housing Operating Model says about one item, by its code:",
    "a service (S08), request (S08.1), function area (11), function (11.2), activity (11.2.3), component (component:<id>) or record (entity:<id>).",
    "Returns the item, its parents and children, which requests and services rely on it,",
    "what each layer says (AI impact, communications, data standards (HACT), regulation, and the Tenant Satisfaction Measures it drives or influences),",
    "and its place in the information model: the records it creates, reads and updates, and the information flows it's part of.",
    "For a function or area, layer values are counted across its activities. If the code isn't in the model, it says so and gives the closest codes: never use a code it didn't return.",
  ].join(" "),
  inputSchema: z.object({
    code: z.string().min(1).max(60).describe("The item's code, such as S08, 11.2 or 11.2.3, or component:<id> or entity:<id>. Find codes with search_model."),
  }),
  outputSchema: z.looseObject({
    item: ITEM_SCHEMA,
    parents: z.array(z.object({ code: z.string(), name: z.string(), kind: z.string() })),
    children: z.array(z.object({ code: z.string(), name: z.string() })),
    link: z.string(),
    source: SOURCE_SCHEMA,
  }),
};

function parentsOf(item: Item) {
  const out: { code: string; name: string; kind: string }[] = [];
  let p = item.parent ? findItem(item.parent) : null;
  while (p && !Array.isArray(p)) {
    out.push({ code: p.code, name: p.name, kind: p.kind });
    p = p.parent ? findItem(p.parent) : null;
  }
  return out;
}

const usedBy = (code: string) => {
  const requests = requestsUsing(code);
  const services = [...new Set(requests.map((r) => REQUESTS.get(r)!.service))];
  return { requests: requests.map(named), services: services.map(named) };
};

/** The function's place in the information model: the records it uses, and the flows it's part of. */
function information(fn: string) {
  const records = INFORMATION.matrix
    .filter((m) => m.function === fn)
    .map((m) => ({ entity: `entity:${m.entity}`, name: ENTITIES.get(m.entity)?.name ?? m.entity, use: m.use, use_words: useWords(m.use), note: m.note ?? null }));
  const flows = INFORMATION.flows
    .map((f) => {
      const stage = f.stages.find((s) => s.functions.includes(fn));
      const supporting = f.supporting.includes(fn);
      if (!stage && !supporting) return null;
      const handoffs = f.handoffs
        .filter((h) => h.from === fn || h.to === fn)
        .map((h) => ({ entity: `entity:${h.entity}`, from: named(h.from), to: named(h.to), use: h.use }));
      return { flow: f.id, name: f.name, stage: stage?.name ?? null, supporting, handoffs };
    })
    .filter((x) => x !== null);
  return { information_model_version: INFORMATION.version, records, flows };
}

function details(item: Item): Record<string, unknown> {
  switch (item.kind) {
    case "service": {
      const s = SERVICES.get(item.code)!;
      const functions = [...new Set(s.requests.flatMap((r) => r.uses))];
      return {
        goal: s.goal,
        group: MODEL.services.groups.find((g) => g.id === s.group)?.name ?? s.group,
        users: s.users.map((u) => MODEL.services.users.find((x) => x.id === u)?.name ?? u),
        specialist: s.specialist,
        relies_on: functions.map(named),
        components: [...new Set(s.requests.flatMap((r) => componentsOf(r.code)))].map(named),
      };
    }
    case "request": {
      const r = REQUESTS.get(item.code)!;
      const pattern = MODEL.services.patterns.find((p) => p.id === r.pattern);
      return {
        pattern: pattern ? { id: pattern.id, name: pattern.name, description: pattern.description ?? "" } : r.pattern,
        specialist: r.specialist,
        relies_on: r.uses.map(named),
        components: componentsOf(r.code).map(named),
      };
    }
    case "function_area": {
      const a = AREAS.get(item.code)!;
      const acts = a.functions.flatMap((f) => f.activities.map((x) => x.code));
      return { domain: a.domain, layers: layerCounts(acts) };
    }
    case "function": {
      const f = FUNCTIONS.get(item.code)!;
      return {
        specialist: f.specialist,
        notes: f.notes ?? null,
        references: f.references ?? [],
        used_by: usedBy(f.code),
        layers: layerCounts(f.activities.map((x) => x.code)),
        information: information(f.code),
      };
    }
    case "activity": {
      return { used_by: usedBy(item.code), layers: activityLayers(item.code), information: information(item.parent!) };
    }
    case "component": {
      const requests = COMPONENT_REQUESTS.get(item.code.slice("component:".length)) ?? [];
      return { needed_by: requests.map((r) => ({ ...named(r), service: named(REQUESTS.get(r)!.service) })) };
    }
    case "entity": {
      const id = item.code.slice("entity:".length);
      const e = ENTITIES.get(id)!;
      return {
        group: INFORMATION.groups.find((g) => g.id === e.group)?.name ?? e.group,
        hact: { ...e.hact, hact_version: INFORMATION.hact_version },
        used_by: INFORMATION.matrix.filter((m) => m.entity === id).map((m) => ({ ...named(m.function), use: m.use, use_words: useWords(m.use), note: m.note ?? null })),
        flows: INFORMATION.flows
          .filter((f) => f.handoffs.some((h) => h.entity === id))
          .map((f) => ({ flow: f.id, name: f.name, handoffs: f.handoffs.filter((h) => h.entity === id).map((h) => ({ from: named(h.from), to: named(h.to), use: h.use })) })),
        information_model_version: INFORMATION.version,
      };
    }
  }
}

export function registerGetModelItem(server: McpServer) {
  const t = getModelItemTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ code }) => {
      const found = findItem(code);
      if (Array.isArray(found)) {
        return problem(`“${code}” is both a component and a record in the information model. Ask for one of them.`, { codes: found.map(brief) });
      }
      if (!found) {
        const closest = closestCodes(code).map((c) => named(c));
        return problem(
          `${code} isn't a code in the Open Housing Operating Model ${modelSource().version}.${closest.length ? " The closest are below." : ""} Use search_model to find the right one, and don't use a code that isn't in the model.`,
          { not_found: code, closest },
        );
      }
      const more = details(found);
      const structured = {
        item: brief(found),
        parents: parentsOf(found),
        children: found.children.map(named),
        ...more,
        link: atlasLink(found),
        source: modelSource(),
      };
      const lines = [`${found.code} ${found.name} (${found.kind.replace("_", " ")}), from the Open Housing Operating Model ${modelSource().version}.`];
      if (found.description) lines.push(found.description);
      if (structured.parents.length) lines.push(`Part of: ${structured.parents.map((p) => `${p.code} ${p.name}`).join(" › ")}.`);
      if (structured.children.length) lines.push(`Contains ${structured.children.length}: ${structured.children.map((c) => `${c.code} ${c.name}`).join("; ")}.`);
      const used = more.used_by as { services?: { code: string; name: string }[] } | undefined;
      if (used?.services) lines.push(used.services.length ? `Services that rely on it: ${used.services.map((s) => `${s.code} ${s.name}`).join("; ")}.` : "No service relies on it directly: it's backstage work.");
      if (found.kind === "activity") {
        for (const l of more.layers as ReturnType<typeof activityLayers>) {
          const values = Object.values(l.values).filter((v) => v).map((v) => `${v!.field_name}: ${v!.name}`).join("; ");
          const tsm = l.layer === "tsm" && (l.drives?.length || l.influences?.length)
            ? ` (drives ${l.drives?.join(", ") || "none"}; influences ${l.influences?.join(", ") || "none"})`
            : "";
          lines.push(`${l.layer_name}. ${values}${tsm}.`);
        }
      }
      if (found.kind === "activity" || found.kind === "function" || found.kind === "function_area") lines.push(MODEL_NOT_LEGAL_ADVICE);
      lines.push(`See it in the atlas: ${structured.link}`);
      return answered(lines.join("\n"), structured);
    });
}
