// tsm_results: a landlord's published Tenant Satisfaction Measures results, by year.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { TSM, TSM_RESULTS } from "../model/data.js";
import { ATLAS, words } from "../model/index.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { modelSource, SOURCE_SCHEMA } from "./model-common.js";
import { measureId } from "./what-drives-tsm.js";

type Landlord = { code: string; name: string; type: string; group_size: string; region: string; publication_url: string; index: number };
const LANDLORDS: Landlord[] = TSM_RESULTS.L.map((r, index) => ({
  code: r[0]!, name: r[1]!, type: r[2]!, group_size: r[3]!, region: r[4]!, publication_url: r[5]!, index,
}));

/** Words that don't tell one landlord from another. */
const COMMON = new Set(["limited", "ltd", "plc", "the", "group", "housing", "association", "homes", "home", "trust", "society", "cic", "council"]);
const keyWords = (name: string) => words(name.replace(/&/g, " and ")).filter((w) => !COMMON.has(w));
const plain = (name: string) => words(name.replace(/&/g, " and ")).join(" ");

/** Exactly one landlord, or the closest ones. A code, an exact name, or a name whose distinctive words are all in one landlord's name. */
export function findLandlord(text: string): { found: Landlord; by: "code" | "name" | "words" } | { closest: Landlord[] } {
  const t = text.trim();
  const byCode = LANDLORDS.find((l) => l.code.toUpperCase() === t.toUpperCase());
  if (byCode) return { found: byCode, by: "code" };
  const exact = LANDLORDS.filter((l) => plain(l.name) === plain(t));
  if (exact.length === 1) return { found: exact[0]!, by: "name" };
  const q = keyWords(t);
  if (q.length) {
    const all = LANDLORDS.filter((l) => q.every((w) => keyWords(l.name).includes(w)));
    if (all.length === 1) return { found: all[0]!, by: "words" };
  }
  const score = (l: Landlord) => {
    const n = keyWords(l.name);
    return q.filter((w) => n.includes(w)).length * 3 + q.filter((w) => w.length >= 3 && n.some((x) => x.startsWith(w) || w.startsWith(x))).length;
  };
  const closest = LANDLORDS.map((l) => ({ l, s: score(l) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.l.name.localeCompare(b.l.name)).slice(0, 8).map((x) => x.l);
  return { closest };
}

const value = (year: string, tenure: string, key: number, landlord: number): number | null => {
  const col = TSM_RESULTS.v[year]?.[tenure]?.[key];
  if (!col) return null;
  const v = col[landlord];
  return v === undefined || v === null ? null : Math.round(v * 10) / 10;
};

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length / 2;
  return Math.round((s.length % 2 ? s[Math.floor(m)]! : (s[m - 1]! + s[m]!) / 2) * 10) / 10;
};

const LANDLORD = z.object({ code: z.string(), name: z.string(), type: z.string(), group_size: z.string(), region: z.string(), publication_url: z.string() });

export const tsmResultsTool = {
  name: "tsm_results",
  title: "A landlord's published TSM results",
  description: [
    "A social landlord's Tenant Satisfaction Measures results, as published by the Regulator of Social Housing for landlords with 1,000 or more homes, by year.",
    "Give the landlord's registration number (such as L4240) or its name. If the name doesn't match one landlord exactly, it returns the closest names to choose from: never guess which one.",
    "Each result has its measure, part, unit and tenure, and the median of landlords of the same type and size, worked out by this connector from the same published data.",
    "Landlords report these figures themselves, and survey methods differ, so compare with care. For what drives a measure, use what_drives_tsm.",
    "Organisation names only: never pass personal data.",
  ].join(" "),
  inputSchema: z.object({
    landlord: z.string().min(2).max(200).describe("The landlord's registration number, such as L4240, or its name."),
    measures: z.array(z.string().max(10)).optional().describe("Only these measures, such as ['TP09', 'CH01']. Leave out for all 22."),
  }),
  outputSchema: z.object({
    landlord: LANDLORD,
    matched_by: z.enum(["code", "name", "words"]).describe("How the landlord was found: its registration number, its exact name, or the only landlord whose name has all the words given"),
    years: z.array(z.string()),
    results: z.array(z.object({
      key: z.string().describe("The measure and part, such as TP09 or CH01.1"),
      measure: z.string(),
      measure_name: z.string(),
      part: z.string().nullable(),
      unit: z.string(),
      tenure: z.string(),
      tenure_name: z.string(),
      by_year: z.record(z.string(), z.object({ value: z.number().nullable(), peer_median: z.number().nullable(), peers: z.number() })),
    })),
    peers: z.string().describe("Who the peer median compares with"),
    data_source: z.object({ publisher: z.string(), licence: z.string(), licence_url: z.string(), years: z.array(z.object({ year: z.string(), page: z.string(), updated: z.string() })) }),
    caveat: z.string(),
    link: z.string(),
    source: SOURCE_SCHEMA,
  }),
};

export function registerTsmResults(server: McpServer) {
  const t = tsmResultsTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ landlord, measures }) => {
      const match = findLandlord(landlord);
      if (!("found" in match)) {
        return problem(
          match.closest.length
            ? `More than one landlord, or none exactly, matches “${landlord}”. Ask which one is meant, then call again with its registration number. The closest:`
            : `No landlord in the published TSM results matches “${landlord}”. The Regulator publishes results only for landlords with 1,000 or more homes. Try its registration number or another part of its name.`,
          { closest: match.closest.map((l) => ({ code: l.code, name: l.name, type: l.type, group_size: l.group_size, region: l.region })) },
        );
      }
      const l = match.found;
      const wanted = measures?.map(measureId);
      const unknown = wanted?.filter((m) => !TSM.measures.some((x) => x.id === m)) ?? [];
      if (unknown.length) return problem(`${unknown.join(", ")} ${unknown.length === 1 ? "isn't a measure" : "aren't measures"}. These are:`, { measures: TSM.measures.map((x) => ({ id: x.id, name: x.name })) });
      const peers = LANDLORDS.filter((x) => x.type === l.type && x.group_size === l.group_size);
      const results = [];
      for (const [ki, key] of TSM_RESULTS.k.entries()) {
        const part = TSM_RESULTS.parts[ki]!;
        if (wanted && !wanted.includes(part.measure)) continue;
        const m = TSM.measures.find((x) => x.id === part.measure);
        for (const tenure of ["R", "O", "A"]) {
          const by_year: Record<string, { value: number | null; peer_median: number | null; peers: number }> = {};
          for (const y of TSM_RESULTS.years) {
            const peerValues = peers.map((p) => value(y, tenure, ki, p.index)).filter((v): v is number => v !== null);
            by_year[y] = { value: value(y, tenure, ki, l.index), peer_median: median(peerValues), peers: peerValues.length };
          }
          if (Object.values(by_year).every((x) => x.value === null)) continue;
          results.push({
            key, measure: part.measure, measure_name: m?.name ?? part.measure, part: part.part || null, unit: part.unit,
            tenure, tenure_name: TSM_RESULTS.tenures[tenure]!, by_year,
          });
        }
      }
      const caveat = "Landlords report these figures themselves, and perception results depend partly on how each landlord ran its survey, so compare with care. A measure is never a score for one team.";
      const structured = {
        landlord: { code: l.code, name: l.name, type: l.type, group_size: l.group_size, region: l.region, publication_url: l.publication_url },
        matched_by: match.by,
        years: TSM_RESULTS.years,
        results,
        peers: `The ${peers.length} landlords of the same type (${l.type}) and size (${l.group_size} homes) in the published results. The median is worked out by the connector from the same data.`,
        data_source: TSM_RESULTS.source,
        caveat,
        link: `${ATLAS}?layer=tsm&landlord=${encodeURIComponent(l.code)}`,
        source: modelSource(),
      };
      const fmt = (v: number | null, unit: string) => (v === null ? "no result" : unit.startsWith("%") ? `${v}%` : `${v} ${unit}`);
      const lines = [
        ...(match.by === "words" ? [`“${landlord}” matched only one landlord: ${l.name}. Check that's the one meant.`] : []),
        `Published TSM results for ${l.name} (${l.code}, ${l.type}, ${l.group_size} homes, ${l.region}):`,
      ];
      for (const r of results) {
        const years = TSM_RESULTS.years.map((y) => `${y}: ${fmt(r.by_year[y]!.value, r.unit)} (peer median ${fmt(r.by_year[y]!.peer_median, r.unit)})`).join("; ");
        lines.push(`- ${r.key} ${r.measure_name}${r.part ? `, ${r.part}` : ""} [${r.tenure_name}]: ${years}`);
      }
      if (!results.length) lines.push("No published results for these measures.");
      lines.push(`Source: ${TSM_RESULTS.source.publisher}, ${TSM_RESULTS.source.years.map((y) => y.page).join(" and ")}, under the ${TSM_RESULTS.source.licence}. ${caveat}`);
      lines.push(`See it in the atlas: ${structured.link}`);
      return answered(lines.join("\n"), structured);
    });
}
