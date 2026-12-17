// The Where to look page's rules for one landlord's published TSM results,
// ported line for line from the operating model's site/partials/tsm-results.js
// and where-to-look.html, so the connector and the page give the same answer:
// who a landlord is compared with, its quarter, the middle of the group, and
// what counts as a fall. The rules' settings (which direction is worse, the
// fall thresholds) come from the published TSM layer, never from here.
// tests/where-to-look.test.ts checks the answers against the page itself.
import { TSM, TSM_RESULTS } from "./data.js";

export type Compare = "all" | "size" | "type";
export type View = { year: string; tenure: "R" | "O"; compare: Compare };
export type Rate = { v: number; n: number; med: number | null; q: number | null; p: number | null };
export type Fall = { d: number; fell: boolean; unclear?: boolean; size?: number; rate?: boolean };
export type Result = { k: string; ki: number; v: number; n: number; med: number | null; q: number | null; p: number | null; prev: number | null; fall: Fall | null };

const R = TSM_RESULTS;
const MEASURES = new Map(TSM.measures.map((m) => [m.id, m]));
export const QUARTERS = ["Bottom quarter", "Lower middle", "Upper middle", "Top quarter"] as const;
export const PART_NAMES: Record<string, string> = { "CH01.1": "Stage one", "CH01.2": "Stage two", "CH02.1": "Stage one", "CH02.2": "Stage two", "RP02.1": "Non-emergency", "RP02.2": "Emergency", "NM01.1": "All ASB", "NM01.2": "Hate incidents" };

export const worseOf = (mid: string) => MEASURES.get(mid)?.worse ?? "lower";
export const isRate = (mid: string) => !String(MEASURES.get(mid)?.unit ?? "").startsWith("%");
export const latestYear = () => R.years[R.years.length - 1]!;
export const previousYear = (year: string) => R.years[R.years.indexOf(year) - 1] ?? null;
export const yearName = (y: string) => y.replace("-", "/");

/** The result keys for a measure: TP09, or CH01.1 and CH01.2. */
export const keysOf = (mid: string) => R.k.map((k, i) => ({ k, i })).filter((x) => x.k === mid || x.k.startsWith(`${mid}.`));

/** One result's values for every landlord: the tenure's, or the landlord as a whole if the tenure has none. */
export function column(year: string, ki: number, tenure: "R" | "O"): (number | null)[] | null {
  const v = R.v[year];
  if (!v) return null;
  return (v[tenure]?.[ki] || v.A?.[ki] || null) as (number | null)[] | null;
}

const published = new Map<string, boolean[]>();
/** Whether a landlord published any result that year. */
function hasResults(year: string, li: number): boolean {
  if (!published.has(year)) {
    published.set(year, R.L.map((_, i) => Object.values(R.v[year] ?? {}).some((t) => t.some((col) => col && col[i] != null))));
  }
  return published.get(year)![li] ?? false;
}

/** The landlords this one is compared with: all of them, the same size band, or the same type, that published results that year. */
export function group(li: number, year: string, compare: Compare): number[] {
  const me = R.L[li]!;
  return R.L.map((_, i) => i)
    .filter((i) => hasResults(year, i))
    .filter((i) => (compare === "size" ? R.L[i]![3] === me[3] : compare === "type" ? R.L[i]![2] === me[2] : true));
}

export const groupName = (li: number, compare: Compare) => {
  const me = R.L[li]!;
  return { all: "all landlords", size: `landlords with ${me[3]} homes`, type: `other ${/^LA/.test(me[2]!) ? "councils" : "housing associations"}` }[compare];
};

const median = (vals: number[]) => {
  const n = vals.length;
  return !n ? null : n % 2 ? vals[(n - 1) / 2]! : (vals[n / 2 - 1]! + vals[n / 2]!) / 2;
};

/**
 * A landlord's result for one measure (or part) in one year: its value, the
 * group's middle, and its quarter. p is the share of the group with a worse
 * result, so 0 is the worst and 1 the best. No quarter for a measure where
 * higher isn't clearly better or worse, or a group of fewer than 5.
 */
export function rate(mid: string, ki: number, li: number, view: View): Rate | null {
  const col = column(view.year, ki, view.tenure);
  if (!col) return null;
  const v = col[li];
  if (v == null) return null;
  const vals = group(li, view.year, view.compare).map((i) => col[i]).filter((x): x is number => x != null).sort((a, b) => a - b);
  const n = vals.length;
  const med = median(vals);
  if (worseOf(mid) === "unclear" || n < 5) return { v, n, med, q: null, p: null };
  const low = worseOf(mid) === "higher";
  let worse = 0;
  let same = -1;
  for (const x of vals) {
    if (x === v) same++;
    else if (low ? x > v : x < v) worse++;
  }
  const p = (worse + same / 2) / (n - 1);
  return { v, n, med, q: p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3, p };
}

/**
 * Whether a change from last year counts as a fall, by the thresholds in the
 * TSM layer: percentage points for a percentage, a share of last year's figure
 * for a rate. A measure where higher isn't clearly better or worse never falls.
 */
export function fall(mid: string, v: number | null | undefined, prev: number | null | undefined): Fall | null {
  if (v == null || prev == null) return null;
  const d = Math.round((v - prev) * 100) / 100;
  const w = worseOf(mid);
  if (w === "unclear") return { d, fell: false, unclear: true };
  const worseBy = w === "higher" ? d : -d;
  const r = isRate(mid);
  const size = r ? (prev ? Math.round((10000 * worseBy) / Math.abs(prev)) / 100 : 0) : worseBy;
  return { d, fell: size >= (r ? TSM.falls.rate : TSM.falls.percent), size, rate: r };
}

/** A landlord's results for one measure in the view's year, with last year's and the change. */
export function results(mid: string, li: number, view: View): Result[] {
  const py = previousYear(view.year);
  return keysOf(mid)
    .map(({ k, i }) => {
      const r = rate(mid, i, li, view);
      const c = py ? column(py, i, view.tenure) : null;
      const prev = c ? c[li] ?? null : null;
      return r ? { k, ki: i, ...r, prev, fall: fall(mid, r.v, prev) } : null;
    })
    .filter((x): x is Result => x !== null);
}

export type Attention = { bottom: (Result & { m: string })[]; fell: (Result & { m: string })[]; moved: (Result & { m: string })[] };

/** The results that most need attention, worst first: in the bottom quarter, fell, or changed where a change isn't clearly worse. */
export function attention(li: number, view: View): Attention {
  const bottom: Attention["bottom"] = [];
  const fell: Attention["fell"] = [];
  const moved: Attention["moved"] = [];
  for (const m of TSM.measures) {
    for (const x of results(m.id, li, view)) {
      if (x.q === 0) bottom.push({ m: m.id, ...x });
      if (x.fall && x.fall.fell) fell.push({ m: m.id, ...x });
      else if (x.fall && x.fall.unclear && Math.abs(x.fall.d) >= 0.05) moved.push({ m: m.id, ...x });
    }
  }
  bottom.sort((a, b) => a.p! - b.p!);
  const f = TSM.falls;
  fell.sort((a, b) => b.fall!.size! / (b.fall!.rate ? f.rate : f.percent) - a.fall!.size! / (a.fall!.rate ? f.rate : f.percent));
  return { bottom, fell, moved };
}

/** A figure as the page shows it: 32.3% or 90.7 per 1,000. */
export const formatValue = (k: string, v: number | null | undefined) => (v == null ? "–" : /^(CH01|NM01)/.test(k) ? `${v.toFixed(1)} per 1,000` : `${v.toFixed(1)}%`);

/** A change as the page words it. */
export function changeText(mid: string, x: { prev: number | null; fall: Fall | null }): string {
  const fl = x.fall;
  if (!fl) return "";
  const up = fl.d > 0;
  return isRate(mid)
    ? `${up ? "up" : "down"} ${Math.abs(fl.d).toFixed(1)} per 1,000 homes (${Math.abs(Math.round((100 * fl.d) / (x.prev || 1)))}%)`
    : `${up ? "up" : "down"} ${Math.abs(fl.d).toFixed(1)} percentage points`;
}

/** How closely two measures move together, in the page's words. */
export const strength = (r: number) => {
  const a = Math.abs(r);
  return a >= 0.7 ? "strongly" : a >= 0.4 ? "moderately" : a >= 0.2 ? "weakly" : "barely";
};
const sign = (m: string) => (worseOf(m) === "higher" ? -1 : 1);
export function correlationText(mid: string, o: string, r: number): string {
  if (worseOf(mid) !== "unclear" && worseOf(o) !== "unclear") {
    const rr = r * sign(mid) * sign(o);
    return `Landlords with better ${mid} results tend to have ${rr >= 0 ? "better" : "worse"} ${o} results.`;
  }
  return `Landlords with a higher ${mid} figure tend to have a ${r >= 0 ? "higher" : "lower"} ${o} figure.`;
}
