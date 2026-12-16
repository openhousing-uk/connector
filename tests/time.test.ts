// Hand-worked cases for reading times around the clock changes. In 2026 the
// clocks go back at 02:00 BST on 25 October (to 01:00 GMT), so 01:00–01:59
// happens twice. In 2027 they go forward at 01:00 GMT on 28 March (to 02:00
// BST), so 01:00–01:59 doesn't happen.
import { describe, expect, it } from "vitest";
import { inRepeatedHourSecondTime, parseTime } from "../src/time.js";

describe("parseTime", () => {
  it("reads an ordinary London time, keeping its seconds", () => {
    // 28 May 2027 is in BST (UTC+1), so 16:55:30 London is 15:55:30 UTC.
    const r = parseTime("2027-05-28T16:55:30", "started_at");
    expect(r).toEqual({ ok: true, at: new Date("2027-05-28T15:55:30Z"), read: "london" });
  });

  it("reads a winter London time as GMT", () => {
    // 1 December is in GMT, so London and UTC agree.
    const r = parseTime("2026-12-01 09:00", "started_at");
    expect(r).toEqual({ ok: true, at: new Date("2026-12-01T09:00:00Z"), read: "london" });
  });

  it("refuses 01:30:45 on 25 October 2026, which happened twice", () => {
    const r = parseTime("2026-10-25T01:30:45", "started_at");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/happened twice/);
  });

  it("refuses 01:30 on 28 March 2027, which didn't happen", () => {
    const r = parseTime("2027-03-28T01:30", "started_at");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/didn't happen/);
  });

  it("reads 02:00 on 25 October 2026 once: the clocks had already gone back", () => {
    // 01:59:59 GMT is followed by 02:00 GMT, which is 02:00 UTC.
    const r = parseTime("2026-10-25T02:00", "started_at");
    expect(r).toEqual({ ok: true, at: new Date("2026-10-25T02:00:00Z"), read: "london" });
  });
});

describe("inRepeatedHourSecondTime", () => {
  it("is true only in the second, GMT, run of the repeated hour", () => {
    // First run: 01:30:45 BST = 00:30:45 UTC. Second run: 01:30:45 GMT = 01:30:45 UTC.
    expect(inRepeatedHourSecondTime(new Date("2026-10-25T00:30:45Z"))).toBe(false);
    expect(inRepeatedHourSecondTime(new Date("2026-10-25T01:30:45Z"))).toBe(true);
    expect(inRepeatedHourSecondTime(new Date("2026-10-25T01:59:59Z"))).toBe(true);
    // 02:00 UTC is 02:00 GMT, after the repeated hour.
    expect(inRepeatedHourSecondTime(new Date("2026-10-25T02:00:00Z"))).toBe(false);
    expect(inRepeatedHourSecondTime(new Date("2027-05-28T15:55:00Z"))).toBe(false);
  });
});
