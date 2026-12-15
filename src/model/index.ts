// Indexes the operating model once, when the server starts: every item by its
// code, the links between them, and a simple word index for search_model.
// Plain word matching only: no AI search.
import { COMPONENTS, INFORMATION, MODEL, type Entity, type FunctionArea, type ModelFunction, type Request, type Service } from "./data.js";

export const KINDS = ["service", "request", "function_area", "function", "activity", "component", "entity"] as const;
export type Kind = (typeof KINDS)[number];

export type Item = {
  /** The model's own code: S01, S01.1, 01, 01.1, 01.1.1. Components and entities have ids, given here as component:<id> and entity:<id>. */
  code: string;
  kind: Kind;
  name: string;
  /** One line about it, from the model. Empty when the model has none (activities have only a name). */
  description: string;
  /** The code of the item it belongs to, or null. */
  parent: string | null;
  children: string[];
};

const KIND_ORDER: Record<Kind, number> = { service: 0, request: 1, function_area: 2, function: 3, activity: 4, component: 5, entity: 6 };

export const ITEMS = new Map<string, Item>();
export const SERVICES = new Map<string, Service>();
export const REQUESTS = new Map<string, Request & { service: string }>();
export const AREAS = new Map<string, FunctionArea & { domain: string }>();
export const FUNCTIONS = new Map<string, ModelFunction & { area: string }>();
export const ENTITIES = new Map<string, Entity>();

function add(item: Item) {
  ITEMS.set(item.code, item);
}

const groupName = (id: string) => MODEL.services.groups.find((g) => g.id === id)?.name ?? id;

for (const s of MODEL.services.services) {
  SERVICES.set(s.code, s);
  add({ code: s.code, kind: "service", name: s.name, description: `${groupName(s.group)}. Goal: ${s.goal}`, parent: null, children: s.requests.map((r) => r.code) });
  for (const r of s.requests) {
    REQUESTS.set(r.code, { ...r, service: s.code });
    const pattern = MODEL.services.patterns.find((p) => p.id === r.pattern);
    add({ code: r.code, kind: "request", name: r.name, description: pattern ? `${pattern.name}: ${pattern.description ?? ""}`.trim() : "", parent: s.code, children: [] });
  }
}

for (const d of MODEL.domains) {
  for (const a of d.function_areas) {
    AREAS.set(a.code, { ...a, domain: d.name });
    add({ code: a.code, kind: "function_area", name: a.name, description: a.description, parent: null, children: a.functions.map((f) => f.code) });
    for (const f of a.functions) {
      FUNCTIONS.set(f.code, { ...f, area: a.code });
      add({ code: f.code, kind: "function", name: f.name, description: f.notes ?? "", parent: a.code, children: f.activities.map((x) => x.code) });
      for (const x of f.activities) add({ code: x.code, kind: "activity", name: x.name, description: "", parent: f.code, children: [] });
    }
  }
}

const componentNames = new Map<string, { name: string; side: string; requests: Set<string> }>();
for (const row of COMPONENTS) {
  const c = componentNames.get(row.component_id) ?? { name: row.component, side: row.side, requests: new Set<string>() };
  c.requests.add(row.request_code);
  componentNames.set(row.component_id, c);
}
export const COMPONENT_REQUESTS = new Map([...componentNames].map(([id, c]) => [id, [...c.requests]]));
for (const [id, c] of componentNames) {
  add({ code: `component:${id}`, kind: "component", name: c.name, description: c.side === "front" ? "What a resident sees and does" : "Behind the scenes", parent: null, children: [] });
}

for (const e of INFORMATION.entities) {
  ENTITIES.set(e.id, e);
  add({ code: `entity:${e.id}`, kind: "entity", name: e.name, description: e.description, parent: null, children: [] });
}

/** The requests that rely on a function or activity, directly or through its function's activities. */
export function requestsUsing(code: string): string[] {
  const fn = FUNCTIONS.has(code) ? code : ITEMS.get(code)?.parent ?? "";
  return [...REQUESTS.values()]
    .filter((r) => r.uses.some((u) => u === code || u === fn || (FUNCTIONS.has(code) && u.startsWith(`${code}.`))))
    .map((r) => r.code);
}

/** The components a request needs. */
export function componentsOf(request: string): string[] {
  return [...COMPONENT_REQUESTS].filter(([, rs]) => rs.includes(request)).map(([id]) => `component:${id}`);
}

/**
 * Finds an item by code. Codes are matched as given, then without spaces and in
 * upper case (s01 is S01), then as a component or entity id without its prefix,
 * if only one has it.
 */
export function findItem(code: string): Item | Item[] | null {
  const c = code.trim();
  const direct = ITEMS.get(c) ?? ITEMS.get(c.toUpperCase().replace(/\s+/g, "")) ?? ITEMS.get(c.toLowerCase());
  if (direct) return direct;
  const bare = [ITEMS.get(`component:${c.toLowerCase()}`), ITEMS.get(`entity:${c.toLowerCase()}`)].filter((x): x is Item => !!x);
  if (bare.length === 1) return bare[0]!;
  if (bare.length > 1) return bare;
  return null;
}

// ---------------------------------------------------------------- words

const STOP = new Set("a an and are as at be by for from how i in is it of on or our the to we what when where which who with".split(" "));

/** Lower case words, with simple endings taken off, so "repairs" finds "repair". */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

function stem(w: string): string {
  if (w.length <= 4) return w;
  if (w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.endsWith("ing") && w.length > 6) return w.slice(0, -3);
  if (w.endsWith("ed") && w.length > 5) return w.slice(0, -2);
  if (w.endsWith("es") && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

const NAME_WORDS = new Map<string, Set<string>>();
const DESC_WORDS = new Map<string, Set<string>>();
for (const item of ITEMS.values()) {
  NAME_WORDS.set(item.code, new Set(words(item.name)));
  DESC_WORDS.set(item.code, new Set(words(item.description)));
}

export type Match = { item: Item; score: number };

/**
 * Items matching the query's words, best first. A word in the name counts 3,
 * in the description 1, and a word that starts a name word counts 1 (so
 * "compl" finds "complaint"). The whole query in the name adds 5, and an exact
 * code comes first.
 */
export function search(query: string, kinds?: readonly Kind[]): Match[] {
  const q = words(query);
  const phrase = query.trim().toLowerCase();
  const exact = findItem(query);
  const out: Match[] = [];
  for (const item of ITEMS.values()) {
    if (kinds?.length && !kinds.includes(item.kind)) continue;
    const name = NAME_WORDS.get(item.code)!;
    const desc = DESC_WORDS.get(item.code)!;
    let score = 0;
    let found = 0;
    for (const w of q) {
      if (name.has(w)) { score += 3; found++; }
      else if (desc.has(w)) { score += 1; found++; }
      else if (w.length >= 3 && [...name].some((n) => n.startsWith(w))) { score += 1; found++; }
    }
    if (q.length && found === q.length) score += 2;
    if (phrase.length > 3 && item.name.toLowerCase().includes(phrase)) score += 5;
    if (exact && !Array.isArray(exact) && exact.code === item.code) score += 100;
    if (score > 0) out.push({ item, score });
  }
  return out.sort((a, b) => b.score - a.score || KIND_ORDER[a.item.kind] - KIND_ORDER[b.item.kind] || a.item.code.localeCompare(b.item.code, "en", { numeric: true }));
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

/**
 * The codes closest to one that isn't in the model: the same code one level
 * up (its parent), codes one or two characters different, and, if it looks
 * like words, the best search matches. Never more than limit.
 */
export function closestCodes(code: string, limit = 5): string[] {
  const c = code.trim().toUpperCase().replace(/\s+/g, "");
  const out = new Set<string>();
  // The nearest existing parent: 11.9.9 → 11.9 → 11
  const parts = c.split(".");
  for (let n = parts.length - 1; n > 0; n--) {
    const p = parts.slice(0, n).join(".");
    if (ITEMS.has(p)) { out.add(p); break; }
  }
  const near = [...ITEMS.keys()]
    .map((k) => ({ k, d: editDistance(c, k.toUpperCase()) }))
    .filter((x) => x.d <= 2 && x.d < Math.max(2, c.length / 2))
    .sort((a, b) => a.d - b.d || a.k.localeCompare(b.k, "en", { numeric: true }));
  for (const x of near) out.add(x.k);
  if (/[a-z]{3}/i.test(code)) for (const m of search(code).slice(0, limit)) out.add(m.item.code);
  return [...out].slice(0, limit);
}

export const MODEL_VERSION = MODEL.meta.version;
export const ATLAS = MODEL.meta.site_url.replace(/\/?$/, "/");
