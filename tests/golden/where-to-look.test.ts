// where_to_look gives the same answer as the operating model's Where to look
// page. tests/golden/where-to-look.json is what the page itself showed, recorded
// by pnpm golden:page with the page's own functions, for every measure and for
// landlords of each kind, compared with all landlords, the same size band and
// the same type. These tests call the tool for each and compare.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, text } from "../helpers.js";

type Pick = { m: string; k: string; v: number; prev: number | null; n: number; med: number | null; q: number | null; d: number | null; change: string };
type Golden = {
  version: string;
  measures: {
    measure: string; worse: string; links: [string, string][]; moves_with: [string, number, number][]; represented_by: string;
    shares_functions: [string, string[]][]; questions: { status: string; reviewed_by: string; items: [string, string][] }; readings: [string, string, string][];
  }[];
  landlords: {
    landlord: string; measure: string; year: string; previous_year: string | null;
    by_compare: Record<"all" | "size" | "type", { name: string; compared: number; bottom: Pick[]; fell: Pick[]; moved: Pick[] }>;
    table: { caption: string; rows: Record<string, string>[] }[];
  }[];
};
const GOLDEN = JSON.parse(readFileSync(new URL("./where-to-look.json", import.meta.url), "utf8")) as Golden;
const QUARTERS = ["Bottom quarter", "Lower middle", "Upper middle", "Top quarter"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;
let tools: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => { tools = await connect(); });
afterAll(() => tools.close());
const call = async (args: Record<string, unknown>) => {
  const r = await tools.call("where_to_look", args);
  expect(r.isError, `${JSON.stringify(args)}: ${text(r)}`).toBeFalsy();
  return { s: r.structuredContent as Any, text: text(r) };
};

describe(`where_to_look matches the Where to look page (${GOLDEN.version})`, () => {
  it("was recorded from the same version of the model as the bundled data", async () => {
    const { s } = await call({ measure: "TP09" });
    expect(s.source.version).toBe(GOLDEN.version);
  });

  for (const g of GOLDEN.measures) {
    it(`${g.measure}: the same linked work, questions and measures that move with it`, async () => {
      const { s, text: t } = await call({ measure: g.measure });
      expect(s.measure.worse).toBe(g.worse);
      // The page's cards, drives first, each linked by its function or one activity
      expect(s.where_to_look.functions.map((f: Any) => [f.linked_through_activity?.code ?? f.code, f.relation])).toEqual(g.links);
      expect(s.where_to_look.linked).toBe(g.links.length > 0);
      // The questions, with their review status
      expect(s.questions.status).toBe(g.questions.status);
      expect(s.questions.reviewed_by).toBe(g.questions.reviewed_by);
      expect(s.questions.items.map((q: Any) => [q.question, q.needs])).toEqual(g.questions.items);
      if (g.questions.status === "draft") expect(t).toMatch(/not yet reviewed/);
      // The measures that move with it, in the page's words, and the caveat
      expect(s.moves_with.measures.map((x: Any) => [x.measure, x.r, x.landlords])).toEqual(g.moves_with);
      expect(s.moves_with.measures.map((x: Any) => [x.measure, x.strength, x.reading])).toEqual(g.readings);
      expect(s.moves_with.represented_by).toBe(g.represented_by);
      expect(s.moves_with.shares_functions.map((x: Any) => [x.measure, x.functions])).toEqual(g.shares_functions);
      expect(t).toMatch(/doesn't show that one causes the other/);
      expect(s.link).toBe(`https://operating-model.openhousing.org.uk/where-to-look.html?measure=${g.measure}`);
    });
  }

  it("TP01 starts with the measures that move with it, as the page does", async () => {
    const { text: t } = await call({ measure: "TP01" });
    expect(t.indexOf("Measures that move together")).toBeLessThan(t.indexOf("Questions to ask"));
    const tp09 = (await call({ measure: "TP09" })).text;
    expect(tp09.indexOf("Drives it")).toBeLessThan(tp09.indexOf("Measures that move together"));
  });

  for (const g of GOLDEN.landlords) {
    for (const compare of ["all", "size", "type"] as const) {
      it(`${g.landlord}, compared with ${compare}: the same results need attention, in the same order, with the same numbers`, async () => {
        const { s } = await call({ landlord: g.landlord, compare_with: compare });
        const page = g.by_compare[compare];
        const mine = (x: Any) => ({
          m: x.measure, k: x.key, v: x.value, prev: x.previous, n: x.landlords_compared, med: x.middle,
          q: x.quarter == null ? null : QUARTERS.indexOf(x.quarter), d: x.change, change: x.change_text,
        });
        expect(s.results.year).toBe(g.year);
        expect(s.results.previous_year).toBe(g.previous_year);
        expect(s.results.compared_with).toBe(page.name);
        expect(s.results.landlords_compared).toBe(page.compared);
        expect(s.results.needs_attention.bottom_quarter.map(mine)).toEqual(page.bottom);
        expect(s.results.needs_attention.fell.map(mine)).toEqual(page.fell);
        expect(s.results.needs_attention.changed_not_called_a_fall.map(mine)).toEqual(page.moved);
        for (const x of [...s.results.needs_attention.bottom_quarter, ...s.results.needs_attention.fell]) expect(x.reason).toMatch(/\d/);
      });
    }

    it(`${g.landlord} with ${g.measure}: the same table by year, and a link to the page`, async () => {
      const { s } = await call({ landlord: g.landlord, measure: g.measure });
      const rate = /^(CH01|NM01)/.test(g.measure);
      const fmt = (v: number | null) => (v == null ? "–" : rate ? `${v.toFixed(1)} per 1,000` : `${v.toFixed(1)}%`);
      const rows = s.results.for_measure.map((k: Any) => k.by_year.map((y: Any) => ({
        year: y.year.replace("-", "/"),
        Result: fmt(y.value),
        Change: y.change == null ? "–" : `${y.change > 0 ? "▲ up" : y.change < 0 ? "▼ down" : "no change,"} ${Math.abs(y.change).toFixed(1)}${rate ? " per 1,000" : " points"}${y.fell ? " (a fall)" : ""}`,
        Quarter: y.quarter ?? "Not rated",
        "Middle of group": fmt(y.middle),
        Landlords: String(y.landlords_compared),
        "Sector median": fmt(y.sector_median),
      })));
      expect(rows).toEqual(g.table.map((t) => t.rows));
      expect(s.link).toBe(`https://operating-model.openhousing.org.uk/where-to-look.html?measure=${g.measure}&landlord=${g.landlord}`);
    });
  }
});
