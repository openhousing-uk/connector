// Every Housing clocks golden test case, through the when_is_it_due tool. The
// cases (tests/golden/housing-clocks.json) were worked out by hand in Housing
// clocks; pnpm golden:fetch saves them from the matching release. This checks
// the tool gives the same answers, exactly as the calculator does.
import { readFileSync } from "node:fs";
import { SITUATIONS } from "@openhousing/clocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "../helpers.js";

type Case = {
  name: string; rule: string; trigger: string; hazard?: string; landlord?: string; why: string;
  expect_version?: number; expect_due?: string; expect_not_covered?: string;
  expect_extension?: { allowed: boolean; usual_latest_due?: string | null };
};
const saved = JSON.parse(readFileSync(new URL("./housing-clocks.json", import.meta.url), "utf8")) as { families: { family: string; cases: Case[] }[] };

/** Which situation gives a case's rule, and what to answer (as Housing clocks' own tests do). */
function inputs(c: Case) {
  const fits = (s: (typeof SITUATIONS)[number]) => !s.hazard || !c.hazard || s.hazard === c.hazard;
  const main = SITUATIONS.find((s) => s.rule === c.rule && fits(s)) ?? SITUATIONS.find((s) => s.rule === c.rule);
  const situation = main ?? SITUATIONS.find((s) => s.also?.includes(c.rule));
  if (!situation) throw new Error(`No situation gives ${c.rule}`);
  const asks = situation.asks ?? [];
  return {
    also: !main,
    args: {
      situation: situation.id,
      started_at: c.trigger,
      ...(asks.includes("hazard") ? { hazard: c.hazard ?? "damp_mould" } : {}),
      ...(asks.includes("landlord") ? { landlord: c.landlord ?? "private_registered_providers" } : {}),
    },
  };
}

type Deadline = { rule: { id: string; version: number }; due: { at: string } };
type Due = {
  status: "due" | "not_covered"; reason?: string; deadline: Deadline; alsoDue: Deadline[];
  extension: { allowed: boolean; usualLatestDue: { at: string } | null };
  link: string; not_legal_advice: string;
};

let tools: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => { tools = await connect(); });
afterAll(async () => { await tools.close(); });

it("has every case", () => {
  expect(saved.families.reduce((n, f) => n + f.cases.length, 0)).toBe(76);
});

for (const family of saved.families) {
  describe(`Housing clocks: ${family.family}`, () => {
    for (const c of family.cases) {
      it(c.name, async () => {
        const { also, args } = inputs(c);
        const result = await tools.call("when_is_it_due", args);
        expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
        const r = result.structuredContent as unknown as Due;
        expect(r.not_legal_advice).toBeTruthy();
        expect(r.link).toContain(`situation=${args.situation}`);
        if (c.expect_not_covered) {
          if (also) {
            expect(r.status === "not_covered" || !r.alsoDue.some((d) => d.rule.id === c.rule), c.why).toBe(true);
            return;
          }
          expect(r.status, c.why).toBe("not_covered");
          expect(r.reason).toBe(c.expect_not_covered);
          return;
        }
        expect(r.status, c.why).toBe("due");
        const d = also ? r.alsoDue.find((x) => x.rule.id === c.rule)! : r.deadline;
        expect(d.rule.version).toBe(c.expect_version);
        expect(d.due.at, c.why).toBe(new Date(c.expect_due!).toISOString());
        if (c.expect_extension && !also) {
          expect(r.extension.allowed).toBe(c.expect_extension.allowed);
          if (c.expect_extension.usual_latest_due !== undefined) {
            const want = c.expect_extension.usual_latest_due;
            expect(r.extension.usualLatestDue?.at ?? null).toBe(want === null ? null : new Date(want).toISOString());
          }
        }
      });
    }
  });
}
