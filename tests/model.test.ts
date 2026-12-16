// The operating model tools, resources and prompts, through a real MCP client.
// Expected answers come from the bundled published files read directly here,
// or were checked by hand against the Regulator of Social Housing's data.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stillToCome } from "../src/tools/regulation.js";
import { connect, text } from "./helpers.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = <T>(name: string) => JSON.parse(readFileSync(join(ROOT, "data", "operating-model", name), "utf8")) as T;

type Model = {
  services: { services: { code: string; requests: { code: string }[] }[] };
  domains: { function_areas: { code: string; functions: { code: string; activities: { code: string }[] }[] }[] }[];
};
const MODEL = file<Model>("open-housing-operating-model.json");
const COMPONENTS = file<{ rows: { component_id: string }[] }>("open-housing-components.csv.json").rows;
const INFO = file<{ entities: { id: string }[]; flows: { id: string; handoffs: unknown[] }[] }>("information--information-model.json");
const TSM = file<{ measures: { id: string }[]; activities: { code: string; drives: string[]; influences: string[] }[] }>("layers--tsm.json");
const REG = file<{ register: { id: string; changes?: { date: string }[] }[] }>("layers--regulation.json");
const RESULTS = file<{ L: string[][] }>("layers--tsm-results.json");

/** Every code the published model has, written as the tools write them. */
const ALL_CODES = [
  ...MODEL.services.services.flatMap((s) => [s.code, ...s.requests.map((r) => r.code)]),
  ...MODEL.domains.flatMap((d) => d.function_areas.flatMap((a) => [a.code, ...a.functions.flatMap((f) => [f.code, ...f.activities.map((x) => x.code)])])),
  ...[...new Set(COMPONENTS.map((c) => c.component_id))].map((id) => `component:${id}`),
  ...INFO.entities.map((e) => `entity:${e.id}`),
];

type S = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const structured = (r: { structuredContent?: S }) => r.structuredContent as Record<string, any>;

let tools: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  tools = await connect(new Date("2026-12-15T12:00:00Z"));
});
afterAll(() => tools.close());

describe("get_model_item", () => {
  it(`fetches every one of the model's ${ALL_CODES.length} codes`, async () => {
    expect(ALL_CODES.length).toBeGreaterThan(1000);
    for (const code of ALL_CODES) {
      const r = await tools.call("get_model_item", { code });
      expect(r.isError, code).toBeFalsy();
      expect(structured(r).item.code).toBe(code);
    }
  });

  it("says a code that isn't in the model isn't found, and suggests only real codes", async () => {
    for (const code of ["14.99", "11.2.99", "S99", "99", "component:nothing", "entity:unicorn", "repairs team"]) {
      const r = await tools.call("get_model_item", { code });
      expect(r.isError, code).toBe(true);
      expect(r.structuredContent).toBeUndefined();
      expect(text(r)).toMatch(/isn't a code in the Open Housing Operating Model/);
      const closest = JSON.parse(text(r).slice(text(r).indexOf("{"))).closest as { code: string }[];
      for (const c of closest) expect(ALL_CODES, `${code} suggested ${c.code}`).toContain(c.code);
    }
    const near = JSON.parse(text(await tools.call("get_model_item", { code: "14.99" })).split("\n\n")[1]!).closest.map((c: { code: string }) => c.code);
    expect(near.slice(0, 2)).toEqual(["14", "14.9"]);
  });

  it("asks which is meant when an id is both a component and a record", async () => {
    const r = await tools.call("get_model_item", { code: "case" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/component:case/);
    expect(text(r)).toMatch(/entity:case/);
  });

  it("reads codes written loosely", async () => {
    expect(structured(await tools.call("get_model_item", { code: "s08" })).item.code).toBe("S08");
    expect(structured(await tools.call("get_model_item", { code: " 14.1 " })).item.code).toBe("14.1");
    expect(structured(await tools.call("get_model_item", { code: "person" })).item.code).toBe("entity:person");
  });

  it("gives an activity's parents, the services that rely on it, and every layer", async () => {
    const a = structured(await tools.call("get_model_item", { code: "14.1.2" }));
    expect(a.parents.map((p: { code: string }) => p.code)).toEqual(["14.1", "14"]);
    expect(a.used_by.services.map((s: { code: string }) => s.code)).toContain("S28");
    expect(a.layers.map((l: { layer: string }) => l.layer)).toEqual(["ai-impact", "communications", "data-standards", "regulation", "tsm"]);
    const tsm = a.layers.find((l: { layer: string }) => l.layer === "tsm");
    const row = TSM.activities.find((x) => x.code === "14.1.2")!;
    expect(tsm.drives).toEqual(row.drives);
    expect(tsm.influences).toEqual(row.influences);
    expect(a.information.flows.map((f: { flow: string }) => f.flow)).toContain("complaints");
  });

  it("links a service to its page in the atlas", async () => {
    expect(structured(await tools.call("get_model_item", { code: "S08.4" })).link).toBe("https://operating-model.openhousing.org.uk/#S08");
  });
});

describe("search_model", () => {
  it("finds items by the words people use, best first", async () => {
    const r = structured(await tools.call("search_model", { query: "damp and mould" }));
    expect(r.results.map((x: { code: string }) => x.code)).toContain("S08.4");
    const complaints = structured(await tools.call("search_model", { query: "complaints", limit: 3 }));
    expect(complaints.results).toHaveLength(3);
    expect(complaints.results[0].code).toBe("14");
    expect(complaints.total).toBeGreaterThan(3);
  });

  it("puts an exact code first, and filters by kind", async () => {
    expect(structured(await tools.call("search_model", { query: "11.2" })).results[0].code).toBe("11.2");
    const services = structured(await tools.call("search_model", { query: "repair", kinds: ["service"] }));
    expect(services.results.every((x: { kind: string }) => x.kind === "service")).toBe(true);
  });

  it("says plainly when nothing matches", async () => {
    const r = await tools.call("search_model", { query: "zzxqv" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Nothing in the operating model matches/);
  });
});

describe("what_drives_tsm", () => {
  it("matches the TSM layer for every measure", async () => {
    expect(TSM.measures).toHaveLength(22);
    for (const m of TSM.measures) {
      const r = structured(await tools.call("what_drives_tsm", { measure: m.id }));
      const drives = TSM.activities.filter((a) => a.drives.includes(m.id)).map((a) => a.code);
      const influences = TSM.activities.filter((a) => a.influences.includes(m.id)).map((a) => a.code);
      expect(r.measure.id).toBe(m.id);
      expect(r.drives.map((x: { code: string }) => x.code), m.id).toEqual(drives);
      expect(r.influences.map((x: { code: string }) => x.code), m.id).toEqual(influences);
    }
  });

  it("reads a measure written loosely, and lists the measures for one it doesn't know", async () => {
    expect(structured(await tools.call("what_drives_tsm", { measure: "tp9" })).measure.id).toBe("TP09");
    const r = await tools.call("what_drives_tsm", { measure: "TP99" });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/TP09/);
  });

  it("says TP01 isn't linked to particular work, as the model does", async () => {
    const r = await tools.call("what_drives_tsm", { measure: "TP01" });
    expect(structured(r).drives).toEqual([]);
    expect(text(r)).toMatch(/doesn't link TP01 to particular work/);
  });
});

describe("tsm_results", () => {
  it(`finds every one of the ${RESULTS.L.length} landlords by registration number`, async () => {
    for (const [code] of RESULTS.L) {
      const r = await tools.call("tsm_results", { landlord: code!, measures: ["TP01"] });
      expect(r.isError, code).toBeFalsy();
      expect(structured(r).landlord.code).toBe(code);
      expect(structured(r).matched_by).toBe("code");
    }
  });

  it("gives the published figures, checked by hand against the Regulator's data", async () => {
    // From the Regulator's datasets (data/tsm in the operating model): A2Dominion, TP09.
    const r = structured(await tools.call("tsm_results", { landlord: "L4240", measures: ["TP09"] }));
    const rental = r.results.find((x: { tenure: string }) => x.tenure === "R");
    const ownership = r.results.find((x: { tenure: string }) => x.tenure === "O");
    expect(rental.by_year["2024-25"].value).toBe(30.9);
    expect(rental.by_year["2025-26"].value).toBe(32.3);
    expect(ownership.by_year["2024-25"].value).toBe(16);
    expect(ownership.by_year["2025-26"].value).toBe(12.5);
    expect(r.data_source.licence).toBe("Open Government Licence v3.0");
    // Abri, stage one complaints per 1,000 homes, 2025-26.
    const abri = structured(await tools.call("tsm_results", { landlord: "L4172", measures: ["CH01"] }));
    const stage1 = abri.results.find((x: { key: string; tenure: string }) => x.key === "CH01.1" && x.tenure === "R");
    expect(stage1.part).toBe("Stage one");
    expect(stage1.unit).toBe("per 1,000 homes");
    expect(stage1.by_year["2025-26"].value).toBe(90.7);
  });

  it("finds a landlord by its name, or by words only its name has", async () => {
    expect(structured(await tools.call("tsm_results", { landlord: "abri group limited", measures: ["TP01"] })).landlord.code).toBe("L4172");
    const words = await tools.call("tsm_results", { landlord: "A2Dominion", measures: ["TP01"] });
    expect(structured(words).landlord.code).toBe("L4240");
    expect(structured(words).matched_by).toBe("words");
    expect(text(words)).toMatch(/matched only one landlord/);
  });

  it("gives close matches instead of guessing", async () => {
    const r = await tools.call("tsm_results", { landlord: "Dominion Housing" });
    expect(r.isError).toBe(true);
    const closest = JSON.parse(text(r).slice(text(r).indexOf("{"))).closest as { code: string }[];
    expect(closest.map((c) => c.code)).toContain("L4240");
    const none = await tools.call("tsm_results", { landlord: "Zzqx Homes" });
    expect(none.isError).toBe(true);
    expect(text(none)).toMatch(/1,000 or more homes/);
  });
});

describe("regulation", () => {
  it("counts a change dated only to a month or year until it's over", () => {
    expect(stillToCome("2027-04-01", "2026-12-15")).toBe(true);
    expect(stillToCome("2026-12-14", "2026-12-15")).toBe(false);
    expect(stillToCome("2026-12", "2026-12-15")).toBe(true);
    expect(stillToCome("2026-11", "2026-12-15")).toBe(false);
    expect(stillToCome("2026", "2026-12-15")).toBe(true);
  });

  it("lists exactly the entries with a change still to come", async () => {
    const today = "2026-12-15";
    const expected = REG.register.filter((e) => (e.changes ?? []).some((c) => stillToCome(c.date, today))).map((e) => e.id).sort();
    const r = structured(await tools.call("regulation", { changing: true }));
    expect(r.entries.map((e: { id: string }) => e.id).sort()).toEqual(expected);
    expect(r.today).toBe(today);
    const stable = structured(await tools.call("regulation", { changing: false }));
    expect(stable.entries.length + r.entries.length).toBe(REG.register.length);
  });

  it("gives one entry in full, with its linked activities, and says it isn't legal advice", async () => {
    const r = await tools.call("regulation", { id: "rsh-stairs" });
    const e = structured(r).entries[0];
    expect(e.title).toMatch(/STAIRs/);
    expect(e.functions.map((f: { code: string }) => f.code)).toContain("14.9");
    expect(e.activities_required.length + e.activities_shaped.length).toBeGreaterThan(0);
    expect(text(r)).toMatch(/isn't legal advice/);
    expect((await tools.call("regulation", { id: "no-such-law" })).isError).toBe(true);
  });
});

describe("information_flow", () => {
  it("lists the flows, and gives each one's stages and every handoff", async () => {
    const list = structured(await tools.call("information_flow", {}));
    expect(list.flows.map((f: { id: string }) => f.id)).toEqual(INFO.flows.map((f) => f.id));
    for (const f of INFO.flows) {
      const r = structured(await tools.call("information_flow", { flow: f.id }));
      expect(r.handoffs).toHaveLength(f.handoffs.length);
      expect(r.stages.length).toBeGreaterThan(0);
    }
    expect((await tools.call("information_flow", { flow: "no-such-flow" })).isError).toBe(true);
  });
});

describe("resources and prompts", () => {
  it("has the four resources, each readable", async () => {
    const { resources } = await tools.client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual(["openhousing://about", "openhousing://clocks/rules", "openhousing://model-for-ai", "openhousing://updates/plans"]);
    for (const r of resources) {
      const read = await tools.client.readResource({ uri: r.uri });
      const body = (read.contents[0] as { text: string }).text;
      expect(body.length, r.uri).toBeGreaterThan(500);
    }
    const about = (await tools.client.readResource({ uri: "openhousing://about" })).contents[0] as { text: string };
    expect(about.text).toMatch(/Open Government Licence/);
    expect(about.text).toMatch(/isn’t legal advice/);
  });

  it("has the six prompts from the Ask your AI page, using the tools", async () => {
    const { prompts } = await tools.client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual([
      "tsm-result-falling", "change-in-the-law", "choose-a-system", "explain-how-we-work", "where-ai-could-help", "where-information-gets-lost",
    ]);
    const p = await tools.client.getPrompt({ name: "tsm-result-falling", arguments: { measure: "TP09" } });
    const body = (p.messages[0]!.content as { text: string }).text;
    expect(body).toMatch(/what_drives_tsm for TP09/);
    expect(body).toMatch(/Quote the model's codes exactly/);
  });
});

describe("start-up", () => {
  // The spec asks for start-up under a second on an ordinary laptop: about a fifth of a second here.
  // The first run also compiles the TypeScript, and the test machine is busy with the other test
  // files, so this times the fastest of three runs after one that isn't counted.
  it("builds the server, with every index, in under a second", () => {
    const once = () => {
      const run = spawnSync(join(ROOT, "node_modules", ".bin", "tsx"), ["-e", [
        "const t = performance.now();",
        "import('./src/server.ts').then(({ createServer }) => {",
        "  createServer();",
        "  console.log(Math.round(performance.now() - t));",
        "});",
      ].join("\n")], { cwd: ROOT, encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
      return Number(run.stdout.trim());
    };
    once();
    const fastest = Math.min(once(), once(), once());
    expect(fastest).toBeLessThan(1000);
  }, 30_000);
});
