// SPEC.md's user journeys 2, 3 and 5, step by step, as an assistant would call
// the tools. These check the tools give what each step needs. Whether a real
// assistant picks these tools is checked by running the journeys in assistants
// (docs/decisions.md, "Journeys").
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, text } from "./helpers.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;
let tools: Awaited<ReturnType<typeof connect>>;
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await tools.call(name, args);
  expect(r.isError, `${name} ${JSON.stringify(args)}: ${text(r)}`).toBeFalsy();
  return { s: r.structuredContent as Any, text: text(r) };
};

beforeAll(async () => {
  tools = await connect(new Date("2026-12-15T12:00:00Z"));
});
afterAll(() => tools.close());

describe("journey 2: our complaints satisfaction is falling", () => {
  it("gives the work that drives TP09, the landlord's published results, and peers to compare with", async () => {
    // 2. The assistant calls what_drives_tsm for TP09.
    const drives = await call("what_drives_tsm", { measure: "TP09" });
    expect(drives.s.drives.length).toBeGreaterThan(0);
    expect(drives.s.functions.map((f: Any) => f.code)).toEqual(expect.arrayContaining(["14.1", "14.2"]));
    expect(drives.text).toMatch(/judgement, not a formula/);
    // 3. It calls tsm_results with the organisation's name.
    const results = await call("tsm_results", { landlord: "A2Dominion Housing Group Limited", measures: ["TP09"] });
    const rental = results.s.results.find((r: Any) => r.tenure === "R");
    expect(Object.keys(rental.by_year)).toEqual(["2024-25", "2025-26"]);
    expect(rental.by_year["2025-26"].peer_median).not.toBeNull();
    expect(results.text).toMatch(/Regulator of Social Housing/);
    // 4. Every code it quotes is one the model has.
    for (const f of drives.s.functions) expect((await tools.call("get_model_item", { code: f.code })).isError).toBeFalsy();
  });
});

describe("journey 3: what's changing in regulation", () => {
  it("lists what's changing, with status, date checked and source, and the work each one touches", async () => {
    // 2. regulation with changing: true.
    const changing = await call("regulation", { changing: true });
    expect(changing.s.entries.length).toBeGreaterThan(0);
    for (const e of changing.s.entries) {
      expect(e.status).toBeTruthy();
      expect(e.last_checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.changes.length).toBeGreaterThan(0);
    }
    // 3. For one of them, get_model_item for its linked codes.
    const stairs = await call("regulation", { id: "rsh-stairs" });
    for (const f of stairs.s.entries[0].functions) {
      const item = await call("get_model_item", { code: f.code });
      expect(item.s.item.code).toBe(f.code);
      expect(item.s.link).toMatch(/^https:\/\/operating-model\.openhousing\.org\.uk\//);
    }
    // 4. Linked to the regulation pages so they can be checked.
    expect(changing.s.link).toBe("https://operating-model.openhousing.org.uk/?layer=regulation");
    expect(changing.text).toMatch(/isn't legal advice/);
  });
});

describe("journey 5: using a ready-made prompt", () => {
  it("offers the prompt, then the tools explain the services, functions and activities", async () => {
    // 1. She picks "Explain how our organisation works to someone new".
    const prompt = await tools.client.getPrompt({ name: "explain-how-we-work", arguments: { area: "complaints", audience: "a new board member" } });
    const body = (prompt.messages[0]!.content as { text: string }).text;
    expect(body).toMatch(/search_model/);
    expect(body).toMatch(/get_model_item/);
    // 2. The assistant calls search_model, then get_model_item.
    const found = await call("search_model", { query: "complaints", kinds: ["service"] });
    const service = found.s.results[0];
    expect(service.code).toBe("S28");
    const item = await call("get_model_item", { code: service.code });
    expect(item.s.relies_on.length).toBeGreaterThan(0);
    const fn = await call("get_model_item", { code: item.s.relies_on[0].code });
    expect(fn.s.item.kind).toMatch(/function|activity/);
  });
});
