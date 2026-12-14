// Every Housing updates golden test case, through the what_to_tell_residents
// tool. The cases (tests/golden/housing-updates.json) were worked out by hand
// in Housing updates; pnpm golden:fetch saves them from the matching release.
// The tool takes no resident preferences, so the cases' delivery checks
// (deliver()) are Housing updates' own to run; the updates, their order and
// their send-by times are checked here.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "../helpers.js";

type Case = {
  name: string; situation: string; started: string; hazard?: string; landlord?: string; why: string;
  events: { event: string; at: string; clock?: string; until?: string; appointment_at?: string; all_work_done?: boolean }[];
  expect?: { update: string; send_by: string }[];
  expect_not_needed?: string[];
  expect_not_covered?: string;
};
const saved = JSON.parse(readFileSync(new URL("./housing-updates.json", import.meta.url), "utf8")) as { families: { family: string; cases: Case[] }[] };

type Told = {
  covered: boolean; not_covered_reason: string | null; not_covered_explanation: string | null;
  updates: { id: string; send_by: string | null }[]; not_needed: { id: string }[];
  link: string; not_legal_advice: string;
};

let tools: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => { tools = await connect(); });
afterAll(async () => { await tools.close(); });

it("has every case", () => {
  expect(saved.families.reduce((n, f) => n + f.cases.length, 0)).toBe(34);
});

for (const family of saved.families) {
  describe(`Housing updates: ${family.family}`, () => {
    for (const c of family.cases) {
      it(c.name, async () => {
        const result = await tools.call("what_to_tell_residents", {
          situation: c.situation,
          started_at: c.started,
          ...(c.hazard ? { hazard: c.hazard } : {}),
          ...(c.landlord ? { landlord: c.landlord } : {}),
          events: c.events,
        });
        expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
        const r = result.structuredContent as unknown as Told;
        expect(r.not_legal_advice).toBeTruthy();
        expect(r.link).toContain(`situation=${c.situation}`);
        if (c.expect_not_covered) {
          expect(r.covered, c.why).toBe(false);
          expect(r.not_covered_reason).toBe(c.expect_not_covered);
          expect(r.not_covered_explanation).toBeTruthy();
          return;
        }
        expect(r.covered, c.why).toBe(true);
        const got = r.updates.map((u) => ({ update: u.id, send_by: u.send_by }));
        const want = c.expect!.map((x) => ({ update: x.update, send_by: new Date(x.send_by).toISOString() }));
        expect(got, c.why).toEqual(want);
        expect(r.not_needed.map((u) => u.id), c.why).toEqual(c.expect_not_needed ?? []);
      });
    }
  });
}
