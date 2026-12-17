// where_to_look: the operating model's Where to look page, as a tool. For a
// Tenant Satisfaction Measure, the work linked to it, the questions to ask your
// own data, and the measures that move with it. For a landlord, which of its
// published results need attention and why. Everything comes from the
// published TSM layer, its results and its correlations, by the page's rules
// (src/model/tsm-rules.ts): nothing here is the connector's own judgement.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { TSM, TSM_CORRELATIONS, TSM_RESULTS } from "../model/data.js";
import { AREAS, ATLAS, FUNCTIONS, ITEMS } from "../model/index.js";
import {
  attention, changeText, correlationText, formatValue, groupName, keysOf, latestYear, PART_NAMES, previousYear, QUARTERS, rate, fall,
  strength, yearName, group, type Compare, type Result, type View,
} from "../model/tsm-rules.js";
import { answered, problem, READ_ONLY } from "../result.js";
import { modelSource, SOURCE_SCHEMA } from "./model-common.js";
import { findLandlord } from "./tsm-results.js";
import { measureId } from "./what-drives-tsm.js";

const PAGE = `${ATLAS}where-to-look.html`;
const DRAFT_LABEL = "Draft questions, not yet reviewed by a performance specialist";
const SURVEY_NOTE = "Small changes from year to year can be down to who answered the survey, so look at the numbers, not just the label.";
const NOT_LINKED = "The model doesn't link this measure to particular work, because it reflects everything a landlord does. Start with the measures that move with it, and the work behind those.";

const numeric = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const fnOf = (c: string) => (FUNCTIONS.has(c) ? c : c.split(".").slice(0, 2).join("."));
const measureName = (mid: string) => TSM.measures.find((m) => m.id === mid)?.name ?? mid;

/** The links for a measure as the page orders them: drives first, then by code. */
function linksOf(mid: string) {
  const order = { drives: 0, influences: 1 };
  return TSM.links.filter((l) => l.measure === mid).sort((a, b) => order[a.rel] - order[b.rel] || numeric(a.code, b.code));
}

/** Other measures linked to the same functions, most shared first. */
function sharedFunctions(mid: string) {
  const mine = new Set(linksOf(mid).map((l) => fnOf(l.code)));
  return TSM.measures
    .filter((m) => m.id !== mid)
    .map((m) => ({ measure: m.id, name: m.name, functions: [...new Set(linksOf(m.id).map((l) => fnOf(l.code)).filter((c) => mine.has(c)))] }))
    .filter((x) => x.functions.length)
    .sort((a, b) => b.functions.length - a.functions.length || a.measure.localeCompare(b.measure));
}

/** The five measures whose results move most closely with this one across landlords. */
function movesWith(mid: string) {
  return TSM_CORRELATIONS.pairs
    .filter((p) => p.a === mid || p.b === mid)
    .map((p) => ({ o: p.a === mid ? p.b : p.a, r: p.r, n: p.n }))
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
    .slice(0, 5)
    .map(({ o, r, n }) => ({ measure: o, name: measureName(o), r, landlords: n, strength: strength(r), reading: correlationText(mid, o, r) }));
}

const partName = (k: string) => PART_NAMES[k] ?? null;
/** "stage one", "all ASB": the part name with only its first letter lowered, as the page has it */
const partLower = (k: string) => (partName(k) ? `${partName(k)!.charAt(0).toLowerCase()}${partName(k)!.slice(1)}` : "");
const keyName = (k: string) => (partName(k) ? `${k.split(".")[0]} ${partLower(k)}` : k);
const unitOf = (mid: string) => TSM.measures.find((m) => m.id === mid)?.unit ?? "";

const WORK = z.object({ code: z.string(), name: z.string() });
const RESULT = z.object({
  key: z.string().describe("The measure and part, such as TP09 or CH01.1"),
  measure: z.string(),
  measure_name: z.string(),
  part: z.string().nullable(),
  unit: z.string(),
  value: z.number(),
  previous: z.number().nullable().describe("The landlord's figure the year before"),
  change: z.number().nullable().describe("This year's figure minus last year's"),
  change_text: z.string(),
  middle: z.number().nullable().describe("The middle result of the landlords compared"),
  landlords_compared: z.number(),
  quarter: z.string().nullable().describe("Its quarter among the landlords compared, or null where higher isn't clearly better or worse, or fewer than 5 were compared"),
  reason: z.string().describe("Why it's listed, with the numbers"),
});

export const whereToLookTool = {
  name: "where_to_look",
  title: "Where to look when a TSM result isn't where you want it",
  description: [
    "The Open Housing Operating Model's Where to look page as a tool. Give a Tenant Satisfaction Measure (such as TP09), a landlord, or both.",
    "For a measure: the functions and activities that drive and influence it, the questions to ask your own data with the data each needs (and whether they've been reviewed: say so when they're a draft), and the measures whose results move with it across landlords (which isn't cause and effect: say so).",
    "For a landlord (its registration number, such as L4240, or its name): which of its published results need attention, each with the numbers and the reason: in the bottom quarter of the landlords it's compared with, or fell since the year before by the model's rule (3 percentage points for a percentage, 10% for a rate; complaints and anti-social behaviour cases per 1,000 homes are never called a fall).",
    "If the name doesn't match one landlord, it returns the closest names to choose from: never guess which one. Every answer has a link to the page, to check it.",
    "Organisation names and measure codes only: never pass personal data.",
  ].join(" "),
  inputSchema: z.object({
    measure: z.string().min(2).max(10).optional().describe("The measure's code, such as TP09, CH01 or RP02."),
    landlord: z.string().min(2).max(200).optional().describe("The landlord's registration number, such as L4240, or its name."),
    compare_with: z.enum(["all", "size", "type"]).default("all").describe("Who the landlord is compared with, as on the page: all landlords (the page's default), the same size band, or the same type of landlord."),
    year: z.string().max(10).optional().describe("The year of results, such as 2025-26. Leave out for the latest, as the page does."),
  }),
  outputSchema: z.object({
    measure: z.object({
      id: z.string(), name: z.string(), kind: z.string(), theme: z.string(), unit: z.string(), note: z.string().nullable(),
      worse: z.enum(["lower", "higher", "unclear"]).describe("Which direction is worse. 'unclear' means a change is never called a fall, nor given a quarter"),
      worse_note: z.string().nullable(),
    }).nullable(),
    where_to_look: z.object({
      linked: z.boolean().describe("False for TP01, which the model doesn't link to particular work"),
      note: z.string(),
      functions: z.array(z.object({
        code: z.string(), name: z.string(), relation: z.enum(["drives", "influences"]),
        function_area: z.string(), function_area_name: z.string(),
        linked_through_activity: WORK.nullable().describe("Set when only this one activity of the function is linked"),
        activities: z.array(WORK),
        atlas_link: z.string(),
      })).describe("One per linked function, as the page's cards: drives first, then influences"),
      drives: z.array(WORK.extend({ function: z.string() })),
      influences: z.array(WORK.extend({ function: z.string() })),
    }).nullable(),
    questions: z.object({
      status: z.enum(["draft", "reviewed"]),
      label: z.string().describe("Repeat this with the questions"),
      reviewed_by: z.string(),
      reviewed_on: z.string(),
      items: z.array(z.object({ question: z.string(), needs: z.string().describe("The data you'd need to answer it") })),
    }).nullable(),
    moves_with: z.object({
      year: z.string(),
      method: z.string(),
      caveat: z.string().describe("Repeat this: it isn't cause and effect"),
      minimum_landlords: z.number(),
      represented_by: z.string().describe("The result used for this measure, such as CH01.1 Stage one"),
      measures: z.array(z.object({ measure: z.string(), name: z.string(), r: z.number(), landlords: z.number(), strength: z.string(), reading: z.string() })),
      shares_functions: z.array(z.object({ measure: z.string(), name: z.string(), functions: z.array(z.string()) })),
    }).nullable(),
    landlord: z.object({
      code: z.string(), name: z.string(), type: z.string(), group_size: z.string(), region: z.string(), publication_url: z.string(),
      matched_by: z.enum(["code", "name", "words"]),
    }).nullable(),
    results: z.object({
      year: z.string(),
      previous_year: z.string().nullable(),
      compared_with: z.string(),
      landlords_compared: z.number(),
      needs_attention: z.object({
        bottom_quarter: z.array(RESULT),
        fell: z.array(RESULT),
        changed_not_called_a_fall: z.array(RESULT),
      }),
      for_measure: z.array(z.object({
        key: z.string(), part: z.string().nullable(), unit: z.string(),
        by_year: z.array(z.object({
          year: z.string(), value: z.number(), change: z.number().nullable().describe("From the year before"), fell: z.boolean().nullable(),
          quarter: z.string().nullable(), middle: z.number().nullable().describe("The middle of the landlords compared"), landlords_compared: z.number(),
          sector_median: z.number().nullable().describe("The middle of all landlords"),
        })),
      })).nullable().describe("With a measure and a landlord: the landlord's figures for it by year"),
      fall_rule: z.string(),
      note: z.string(),
      data_source: z.object({ publisher: z.string(), licence: z.string(), licence_url: z.string() }),
    }).nullable(),
    caveat: z.string(),
    link: z.string().describe("The Where to look page for this measure and landlord"),
    source: SOURCE_SCHEMA,
  }),
};

const FALL_RULE = () =>
  `A fall is a change in the worse direction of ${TSM.falls.percent} percentage points or more for a percentage, or ${TSM.falls.rate}% or more for a rate such as cases per 1,000 homes. Complaints and anti-social behaviour cases per 1,000 homes are never called a fall: more can mean residents find it easier to report.`;

function measureView(mid: string) {
  const m = TSM.measures.find((x) => x.id === mid)!;
  const ls = linksOf(mid);
  const functions = ls.map((l) => {
    const fc = fnOf(l.code);
    const f = FUNCTIONS.get(fc)!;
    const area = AREAS.get(f.area)!;
    return {
      code: fc, name: f.name, relation: l.rel,
      function_area: area.code, function_area_name: area.name,
      linked_through_activity: l.code !== fc ? { code: l.code, name: ITEMS.get(l.code)?.name ?? l.code } : null,
      activities: f.activities.map((a) => ({ code: a.code, name: a.name })),
      atlas_link: `${ATLAS}#${fc}`,
    };
  });
  const work = (rel: "drives" | "influences") =>
    TSM.activities.filter((a) => (a[rel] as string[]).includes(mid)).map((a) => ({ code: a.code, name: a.activity, function: ITEMS.get(a.code)!.parent! }));
  const dr = functions.filter((f) => f.relation === "drives").length;
  const inf = functions.length - dr;
  const Q = TSM.questions;
  const reviewed = Q.status === "reviewed" && !!Q.reviewed_by;
  return {
    measure: { id: m.id, name: m.name, kind: m.kind, theme: m.theme, unit: m.unit, note: m.note ?? null, worse: m.worse, worse_note: m.worse_note ?? null },
    where_to_look: {
      linked: ls.length > 0,
      note: ls.length
        ? `The Tenant Satisfaction Measures layer links ${dr} function${dr === 1 ? "" : "s"} that drive ${mid}: the work directly produces the result.${inf ? ` ${inf} more influence${inf === 1 ? "s" : ""} it, less directly.` : ""} These are judgements about typical practice, not a formula.`
        : NOT_LINKED,
      functions,
      drives: work("drives"),
      influences: work("influences"),
    },
    questions: {
      status: Q.status,
      label: reviewed ? `Reviewed by ${Q.reviewed_by}${Q.reviewed_on ? `, ${Q.reviewed_on}` : ""}` : DRAFT_LABEL,
      reviewed_by: Q.reviewed_by,
      reviewed_on: Q.reviewed_on,
      items: Q.measures[mid] ?? [],
    },
    moves_with: {
      year: TSM_CORRELATIONS.year,
      method: TSM_CORRELATIONS.method,
      caveat: TSM_CORRELATIONS.caveat,
      minimum_landlords: TSM_CORRELATIONS.minimum_landlords,
      represented_by: TSM_CORRELATIONS.series[mid] ?? mid,
      measures: movesWith(mid),
      shares_functions: sharedFunctions(mid),
    },
  };
}

function resultItem(x: Result & { m: string }, reason: string) {
  return {
    key: x.k, measure: x.m, measure_name: measureName(x.m), part: partName(x.k), unit: unitOf(x.m),
    value: x.v, previous: x.prev, change: x.fall ? x.fall.d : null, change_text: changeText(x.m, x),
    middle: x.med, landlords_compared: x.n, quarter: x.q == null ? null : QUARTERS[x.q], reason,
  };
}

function landlordView(li: number, view: View, mid: string | null) {
  const py = previousYear(view.year);
  const cmp = groupName(li, view.compare);
  const a = attention(li, view);
  const f = TSM.falls;
  const name = (x: Result & { m: string }) => `${x.m} ${measureName(x.m)}${partName(x.k) ? `: ${partLower(x.k)}` : ""}`;
  // As the page's table: a row for each year with a result, the change from the row before, and the sector median
  const forMeasure = mid
    ? keysOf(mid).map(({ k, i }) => {
      let prev: number | null = null;
      const by_year = [];
      for (const y of TSM_RESULTS.years) {
        const r = rate(mid, i, li, { ...view, year: y });
        if (!r) continue;
        const all = rate(mid, i, li, { ...view, year: y, compare: "all" });
        const fl = fall(mid, r.v, prev);
        prev = r.v;
        by_year.push({ year: y, value: r.v, change: fl ? fl.d : null, fell: fl ? fl.fell : null, quarter: r.q != null ? QUARTERS[r.q] : null, middle: r.med, landlords_compared: r.n, sector_median: all ? all.med : null });
      }
      return { key: k, part: partName(k), unit: unitOf(mid), by_year };
    }).filter((x) => x.by_year.length)
    : null;
  return {
    year: view.year,
    previous_year: py,
    compared_with: cmp,
    landlords_compared: group(li, view.year, view.compare).length,
    needs_attention: {
      bottom_quarter: a.bottom.map((x) => resultItem(x, `${name(x)} is in the bottom quarter of ${cmp} in ${yearName(view.year)}: ${formatValue(x.k, x.v)}, where the middle is ${formatValue(x.k, x.med)}, of ${x.n} landlords compared.`)),
      fell: a.fell.map((x) => resultItem(x, `${name(x)} fell from ${formatValue(x.k, x.prev)} in ${yearName(py!)} to ${formatValue(x.k, x.v)}, ${changeText(x.m, x)}: a fall is ${x.fall!.rate ? `${f.rate}% or more` : `${f.percent} percentage points or more`} in the worse direction.`)),
      changed_not_called_a_fall: a.moved.map((x) => resultItem(x, `${name(x)} went from ${formatValue(x.k, x.prev)} to ${formatValue(x.k, x.v)}, ${changeText(x.m, x)}, which isn't called a fall. ${TSM.measures.find((m) => m.id === x.m)?.worse_note ?? ""}.`)),
    },
    for_measure: forMeasure,
    fall_rule: FALL_RULE(),
    note: SURVEY_NOTE,
    data_source: { publisher: TSM_RESULTS.source.publisher, licence: TSM_RESULTS.source.licence, licence_url: TSM_RESULTS.source.licence_url },
  };
}

export function registerWhereToLook(server: McpServer) {
  const t = whereToLookTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ measure, landlord, compare_with, year }) => {
      if (!measure && !landlord) return problem("Give a measure (such as TP09), a landlord (its registration number or name), or both.");
      let mid: string | null = null;
      if (measure) {
        mid = measureId(measure);
        if (!TSM.measures.some((m) => m.id === mid)) {
          return problem(`${measure} isn't one of the Tenant Satisfaction Measures. These are:`, { measures: TSM.measures.map((x) => ({ id: x.id, name: x.name })) });
        }
      }
      const y = year ? year.trim().replace("/", "-") : latestYear();
      if (!TSM_RESULTS.years.includes(y)) return problem(`There are no published results for ${year}. The years are:`, { years: TSM_RESULTS.years });
      let li = -1;
      let matchedBy: "code" | "name" | "words" | null = null;
      if (landlord) {
        const match = findLandlord(landlord);
        if (!("found" in match)) {
          return problem(
            match.closest.length
              ? `More than one landlord, or none exactly, matches “${landlord}”. Ask which one is meant, then call again with its registration number. The closest:`
              : `No landlord in the published TSM results matches “${landlord}”. The Regulator publishes results only for landlords with 1,000 or more homes. Try its registration number or another part of its name.`,
            { closest: match.closest.map((l) => ({ code: l.code, name: l.name, type: l.type, group_size: l.group_size, region: l.region })) },
          );
        }
        li = match.found.index;
        matchedBy = match.by;
      }
      const view: View = { year: y, tenure: "R", compare: compare_with as Compare };
      const mv = mid ? measureView(mid) : null;
      const L = li >= 0 ? TSM_RESULTS.L[li]! : null;
      const params = new URLSearchParams();
      if (mid) params.set("measure", mid);
      if (L) params.set("landlord", L[0]!);
      const structured = {
        measure: mv?.measure ?? null,
        where_to_look: mv?.where_to_look ?? null,
        questions: mv?.questions ?? null,
        moves_with: mv?.moves_with ?? null,
        landlord: L ? { code: L[0]!, name: L[1]!, type: L[2]!, group_size: L[3]!, region: L[4]!, publication_url: L[5]!, matched_by: matchedBy! } : null,
        results: L ? landlordView(li, view, mid) : null,
        caveat: `${TSM.caveat} Landlords report these figures themselves, and perception results depend partly on how each landlord ran its survey, so compare with care. A measure is never a score for one team.`,
        link: `${PAGE}?${params.toString()}`,
        source: modelSource(),
      };
      return answered(summary(structured, view, landlord ?? ""), structured);
    });
}

type Structured = {
  measure: { id: string; name: string } | null;
  where_to_look: ReturnType<typeof measureView>["where_to_look"] | null;
  questions: ReturnType<typeof measureView>["questions"] | null;
  moves_with: ReturnType<typeof measureView>["moves_with"] | null;
  landlord: { code: string; name: string; type: string; group_size: string; region: string; matched_by: string } | null;
  results: ReturnType<typeof landlordView> | null;
  caveat: string;
  link: string;
};

/** The plain-English answer: the page's sections, in its order (TP01 starts with the measures that move with it). */
function summary(s: Structured, view: View, asked: string): string {
  const lines: string[] = [];
  if (s.landlord && s.results) {
    const r = s.results;
    if (s.landlord.matched_by === "words") lines.push(`“${asked}” matched only one landlord: ${s.landlord.name}. Check that's the one meant.`);
    lines.push(`${s.landlord.name} (${s.landlord.code}): ${yearName(r.year)} results compared with ${r.compared_with} (${r.landlords_compared})${r.previous_year ? `, and with ${yearName(r.previous_year)}` : ""}. ${r.note}`);
    const list = (title: string, xs: { reason: string }[], none: string) => {
      lines.push(`${title} (${xs.length}):`);
      if (xs.length) for (const x of xs) lines.push(`- ${x.reason}`);
      else lines.push(`- ${none}`);
    };
    list("In the bottom quarter", r.needs_attention.bottom_quarter, `None of its ${yearName(r.year)} results is in the bottom quarter of ${r.compared_with}.`);
    if (r.previous_year) list(`Fell since ${yearName(r.previous_year)}`, r.needs_attention.fell, `No result fell by ${TSM.falls.percent} percentage points or more (or ${TSM.falls.rate}% for a rate).`);
    if (r.needs_attention.changed_not_called_a_fall.length) list("Changed, but not called a fall", r.needs_attention.changed_not_called_a_fall, "");
    lines.push(r.fall_rule);
    if (r.for_measure && s.measure) {
      for (const k of r.for_measure) {
        lines.push(`${keyName(k.key)} by year: ${k.by_year.map((y) => `${yearName(y.year)} ${formatValue(k.key, y.value)}${y.quarter ? ` (${y.quarter.toLowerCase()}, middle ${formatValue(k.key, y.middle)})` : ""}${y.fell ? ", a fall" : ""}`).join("; ")}`);
      }
    }
    lines.push("");
  }
  if (s.measure && s.where_to_look && s.questions && s.moves_with) {
    const w = s.where_to_look;
    const mw = s.moves_with;
    const together = () => {
      if (!mw.measures.length && !mw.shares_functions.length) return;
      lines.push(`Measures that move together with ${s.measure!.id}:`);
      for (const x of mw.measures) lines.push(`- ${x.measure} ${x.name}: moves ${x.strength} with it (rank correlation ${x.r.toFixed(2)}, ${x.landlords} landlords). ${x.reading}`);
      if (mw.shares_functions.length) lines.push(`- Share functions with it: ${mw.shares_functions.map((x) => `${x.measure} (${x.functions.join(", ")})`).join("; ")}`);
      lines.push(mw.caveat);
    };
    lines.push(`Where to look for ${s.measure.id} ${s.measure.name}, from the Open Housing Operating Model ${modelSource().version}:`);
    if (!w.linked) {
      lines.push(w.note);
      together();
    }
    for (const rel of ["drives", "influences"] as const) {
      const fs = w.functions.filter((f) => f.relation === rel);
      if (!fs.length) continue;
      lines.push(`${rel === "drives" ? "Drives" : "Influences"} it (${fs.length}):`);
      for (const f of fs) lines.push(`- ${f.code} ${f.name} (${f.function_area} ${f.function_area_name})${f.linked_through_activity ? `, through activity ${f.linked_through_activity.code} ${f.linked_through_activity.name} only` : ""}`);
    }
    if (w.linked) lines.push(w.note);
    lines.push(`Questions to ask your own data (${s.questions.label}):`);
    s.questions.items.forEach((q, i) => lines.push(`${i + 1}. ${q.question} Data you'd need: ${q.needs}`));
    if (w.linked) together();
    lines.push("");
  }
  lines.push(s.caveat);
  lines.push(`See it on the Where to look page: ${s.link}${view.compare !== "all" || view.year !== latestYear() ? " (the page opens comparing the latest year with all landlords; choose the year and who to compare with there)" : ""}`);
  return lines.join("\n");
}
