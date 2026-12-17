// What the golden tests don't cover: how times are read, errors the assistant
// can act on, the personal data rules, the wording and the tool definitions.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SERVER_VERSION } from "../src/server.js";
import { connect, text } from "./helpers.js";

let tools: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => { tools = await connect(); });
afterAll(async () => { await tools.close(); });

type S = Record<string, unknown>;
// The tests read whichever fields they check; the output schemas are checked by the SDK.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const structured = (r: { structuredContent?: S }) => r.structuredContent as Record<string, any>;

describe("the tool list", () => {
  it("has the eleven tools, all read-only, each with an output schema", async () => {
    const { tools: list } = await tools.client.listTools();
    expect(list.map((t) => t.name)).toEqual([
      "list_situations", "when_is_it_due", "what_to_tell_residents", "get_update_wording",
      "search_model", "get_model_item", "what_drives_tsm", "regulation", "information_flow", "tsm_results", "where_to_look",
    ]);
    for (const t of list) {
      expect(t.annotations, t.name).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(t.outputSchema, t.name).toBeTruthy();
      expect(t.title, t.name).toBeTruthy();
    }
  });

  it("tells the assistant not to pass personal data, wherever a tool takes free text or times", async () => {
    const { tools: list } = await tools.client.listTools();
    for (const name of ["when_is_it_due", "what_to_tell_residents", "get_update_wording", "search_model", "tsm_results", "where_to_look"]) {
      expect(list.find((t) => t.name === name)!.description, name).toMatch(/personal data/);
    }
  });

  it("the server's version is the package's", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(SERVER_VERSION).toBe(pkg.version);
  });
});

describe("list_situations", () => {
  it("lists all 16 situations, with what each needs", async () => {
    const r = structured(await tools.call("list_situations", {}));
    const situations = r.situations as { id: string; needs_hazard: boolean; needs_landlord: boolean; has_update_plan: boolean }[];
    expect(situations).toHaveLength(16);
    expect(situations.find((s) => s.id === "immediate-danger")!.needs_hazard).toBe(true);
    expect(situations.find((s) => s.id === "stairs-information-request")!.needs_landlord).toBe(true);
    expect(situations.every((s) => s.has_update_plan)).toBe(true);
  });

  it("filters by family", async () => {
    const r = structured(await tools.call("list_situations", { family: "stairs" }));
    expect((r.situations as { family: string }[]).map((s) => s.family)).toEqual(["stairs", "stairs", "stairs"]);
  });
});

describe("when_is_it_due: reading started_at", () => {
  it("reads a London date and time the same as the exact time it names", async () => {
    // Friday 28 May 2027 is in BST, so 4:55pm London is 15:55 UTC.
    const london = structured(await tools.call("when_is_it_due", { situation: "damp-and-mould", started_at: "2027-05-28T16:55" }));
    const exact = structured(await tools.call("when_is_it_due", { situation: "damp-and-mould", started_at: "2027-05-28T15:55:00Z" }));
    expect(london.deadline).toEqual(exact.deadline);
    expect(london.started_at_read_as).toMatch(/^2027-05-28T15:55:00.000Z/);
  });

  it("reads a London time in winter as GMT", async () => {
    const r = structured(await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2026-12-24 16:55" }));
    expect(r.started_at_read_as).toMatch(/^2026-12-24T16:55:00.000Z/);
  });

  it("refuses a London time that happened twice when the clocks went back, and says how to choose", async () => {
    const r = await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2026-10-25T01:30" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/happened twice/);
    expect(text(r)).toMatch(/2026-10-25T01:30:00\+01:00/);
  });

  it("refuses a London time that didn't happen when the clocks went forward", async () => {
    const r = await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2027-03-28T01:30" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/didn't happen/);
  });

  it.each([["2027-05-28", /needs a time of day/], ["28/05/2027 16:55", /isn't in a form/], ["2027-02-30T10:00", /isn't a real date/], ["2027-05-28T25:00Z", /isn't a real date/]])(
    "refuses %s with a helpful message", async (value, message) => {
      const r = await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: value });
      expect(r.isError).toBe(true);
      expect(text(r)).toMatch(message);
      expect(text(r)).toMatch(/2027-05-28T16:55/);
    });
});

describe("when_is_it_due: answers and errors", () => {
  it("gives the deadline, its working, the source, a link and the not-legal-advice note", async () => {
    const result = await tools.call("when_is_it_due", { situation: "damp-and-mould", started_at: "2027-05-28T16:55" });
    const r = structured(result);
    expect(r.status).toBe("due");
    expect((r.deadline as { steps: string[] }).steps.length).toBeGreaterThan(0);
    expect((r.sources as unknown[]).length).toBeGreaterThan(0);
    expect(r.link).toBe("https://clocks.openhousing.org.uk/?situation=damp-and-mould&reported=2027-05-28T16%3A55");
    expect(r.not_legal_advice).toMatch(/legal advice/);
    const deps = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> }).dependencies;
    expect(r.versions).toMatchObject({ "@openhousing/clocks": deps["@openhousing/clocks"] });
    expect(text(result)).toMatch(/legal advice/);
    expect(text(result)).toContain(r.link as string);
  });

  it("lists the valid situations for an unknown one", async () => {
    const r = await tools.call("when_is_it_due", { situation: "mould", started_at: "2027-05-28T16:55" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/no situation called “mould”/);
    expect(text(r)).toContain("damp-and-mould");
  });

  it("asks for the type of hazard, with the choices", async () => {
    const r = await tools.call("when_is_it_due", { situation: "immediate-danger", started_at: "2027-05-28T16:55" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/needs the type of hazard/);
    expect(text(r)).toContain("electrical");
  });

  it("refuses an unknown hazard or landlord, with the choices", async () => {
    const h = await tools.call("when_is_it_due", { situation: "immediate-danger", started_at: "2027-05-28T16:55", hazard: "ghosts" });
    expect(text(h)).toMatch(/no hazard type called “ghosts”/);
    const l = await tools.call("when_is_it_due", { situation: "stairs-information-request", started_at: "2027-05-28T16:55", landlord: "private" });
    expect(text(l)).toMatch(/no landlord type called “private”/);
    expect(text(l)).toContain("local_authorities");
  });

  it("says when the law sets no deadline, and why", async () => {
    const r = structured(await tools.call("when_is_it_due", { situation: "stairs-information-request", started_at: "2027-05-28T16:55", landlord: "local_authorities" }));
    expect(r.status).toBe("not_covered");
    expect(r.explanation).toMatch(/Freedom of Information/);
  });

  it("says when the link can't show the second run of the hour the clocks went back", async () => {
    const second = structured(await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2026-10-25T01:30:00Z" }));
    expect((second.notes as string[]).join(" ")).toMatch(/link opens the page at the first \(BST\) time/);
    const first = structured(await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2026-10-25T01:30:00+01:00" }));
    expect((first.notes as string[]).join(" ")).not.toMatch(/link opens/);
    const updates = structured(await tools.call("what_to_tell_residents", { situation: "stage-1-complaint", started_at: "2026-10-25T01:30:00Z" }));
    expect((updates.notes as string[]).join(" ")).toMatch(/link opens the page at the first \(BST\) time/);
  });

  it("says when it ignored a hazard the situation doesn't need", async () => {
    const r = structured(await tools.call("when_is_it_due", { situation: "stage-1-complaint", started_at: "2027-05-28T16:55", hazard: "electrical" }));
    expect((r.notes as string[]).join(" ")).toMatch(/hazard you gave was ignored/);
  });
});

describe("what_to_tell_residents", () => {
  const base = { situation: "damp-and-mould", started_at: "2027-01-11T10:15" };

  it("leaves out the wording unless asked, and keeps the template ids", async () => {
    const r = structured(await tools.call("what_to_tell_residents", base));
    const first = (r.updates as { id: string; templates: S[]; send_by: string }[])[0]!;
    expect(first.id).toBe("awaab.significant.acknowledge");
    expect(first.send_by).toBe("2027-01-11T17:00:00.000Z");
    expect(Object.keys(first.templates[0]!)).toEqual(["id"]);
    expect(r.link).toBe("https://updates.openhousing.org.uk/?situation=damp-and-mould&reported=2027-01-11T10%3A15");
  });

  it("gives the messages for staff, and the explainer for a resident", async () => {
    const staff = structured(await tools.call("what_to_tell_residents", { ...base, include_wording: true }));
    const s = (staff.updates as { templates: { short?: { text: string } }[] }[])[0]!.templates[0]!;
    expect(s.short!.text.length).toBeGreaterThan(20);
    const resident = structured(await tools.call("what_to_tell_residents", { ...base, include_wording: true, audience: "resident" }));
    const u = (resident.updates as { label: string; resident_label: string; templates: { resident_explainer?: unknown; short?: unknown }[] }[])[0]!;
    expect(u.label).toBe(u.resident_label);
    expect(u.templates[0]!.resident_explainer).toBeTruthy();
    expect(u.templates[0]!.short).toBeUndefined();
    expect(resident.link).toMatch(/view=resident/);
  });

  it("puts events in the link, as the page's own share link does", async () => {
    const r = structured(await tools.call("what_to_tell_residents", {
      ...base, events: [{ event: "inspection_booked", at: "2027-01-12T09:00", appointment_at: "2027-01-14T10:00" }],
    }));
    expect(decodeURIComponent(r.link as string)).toContain("event=inspection_booked,2027-01-12T09:00,visit=2027-01-14T10:00");
  });

  it("explains when the law doesn't apply", async () => {
    const r = structured(await tools.call("what_to_tell_residents", { situation: "stairs-information-request", started_at: "2027-05-28T16:55", landlord: "local_authorities" }));
    expect(r.covered).toBe(false);
    expect(r.not_covered_explanation).toMatch(/Freedom of Information/);
  });

  it("refuses an event time it can't read, and an event the planner can't use", async () => {
    const t = await tools.call("what_to_tell_residents", { ...base, events: [{ event: "works_booked", at: "tomorrow" }] });
    expect(t.isError).toBe(true);
    expect(text(t)).toMatch(/events\[0\]\.at/);
    const e = await tools.call("what_to_tell_residents", { ...base, events: [{ event: "response_sent", at: "2027-01-12T09:00", appointment_at: "2027-01-14T10:00" }] });
    expect(e.isError).toBe(true);
    expect(text(e)).toMatch(/Only a booking can have an appointment time/);
  });
});

describe("get_update_wording", () => {
  it("fills in what it's given, and lists what's left", async () => {
    const result = await tools.call("get_update_wording", { update: "awaab.significant.acknowledge", values: { landlord_name: "Example Homes" } });
    const r = structured(result);
    const t = (r.templates as { text: string; missing: string[] }[])[0]!;
    expect(t.text).toContain("Example Homes");
    expect(t.missing).not.toContain("landlord_name");
    expect((r.placeholders as { id: string }[]).some((p) => p.id === "landlord_name")).toBe(true);
    expect(text(result)).toMatch(/legal advice/);
  });

  it("gives the full form with a subject line", async () => {
    const r = structured(await tools.call("get_update_wording", { update: "awaab.significant.acknowledge", form: "full" }));
    expect((r.templates as { subject: string | null }[])[0]!.subject).toBeTruthy();
  });

  it.each(["resident_name", "address", "reference", "staff_name"])("refuses a value for %s", async (name) => {
    const r = await tools.call("get_update_wording", { update: "awaab.significant.acknowledge", values: { [name]: "anything" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/would identify a person/);
  });

  it.each(["issue", "findings", "complaint_summary", "keep_safe_advice", "review_outcome"])("refuses a value for %s, which describes the case", async (name) => {
    const r = await tools.call("get_update_wording", { update: "awaab.significant.acknowledge", values: { landlord_name: "Example Homes", [name]: "anything" } });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/describes the resident's case/);
    expect(text(r)).toMatch(/fill in yourself/);
  });

  it("fills in only placeholders that can't identify a person or describe their case", async () => {
    const { PLACEHOLDERS } = await import("@openhousing/updates");
    const { FILLABLE_PLACEHOLDERS } = await import("../src/tools/get-update-wording.js");
    // Every allowed name is a real placeholder, and none of the case-describing ones are allowed.
    for (const id of FILLABLE_PLACEHOLDERS) expect(PLACEHOLDERS.some((p) => p.id === id)).toBe(true);
    for (const id of ["resident_name", "address", "reference", "staff_name", "issue", "findings", "complaint_summary", "outcome_sought", "remedy", "accommodation_details"]) {
      expect(FILLABLE_PLACEHOLDERS as readonly string[]).not.toContain(id);
    }
    // The answer says which of the text's placeholders the tool takes.
    const r = structured(await tools.call("get_update_wording", { update: "awaab.significant.acknowledge" }));
    const ps = r.placeholders as { id: string; can_pass: boolean }[];
    expect(ps.find((p) => p.id === "landlord_name")?.can_pass).toBe(true);
    expect(ps.filter((p) => !p.can_pass).length).toBeGreaterThan(0);
  });

  it("refuses an unknown placeholder, and lists the names", async () => {
    const r = await tools.call("get_update_wording", { update: "awaab.significant.acknowledge", values: { landlord: "x" } });
    expect(text(r)).toMatch(/no placeholder called “landlord”/);
    expect(text(r)).toContain("landlord_name");
    expect(text(r)).not.toContain("resident_name");
  });

  it("lists the update ids for an unknown one", async () => {
    const r = await tools.call("get_update_wording", { update: "acknowledge" });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("awaab.significant.acknowledge");
  });
});
