// pnpm golden:page: records what the operating model's Where to look page
// shows for a set of measures and landlords, by running the page itself in a
// browser and calling its own functions, and saves it to
// tests/golden/where-to-look.json. tests/golden/where-to-look.test.ts then
// checks that the where_to_look tool gives the same answer, offline.
//
// pnpm golden:page --site <url>: the same, from another copy of the site, such
// as a local build (python -m http.server in the model's site/ folder).
//
// pnpm golden:page --check (part of pnpm check) opens no browser: it fails if
// the saved answers are from a different version of the model than the
// bundled data, so refreshing the data means recording the page again.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(ROOT, "tests/golden/where-to-look.json");
const MODEL = join(ROOT, "data/operating-model/open-housing-operating-model.json");

/** Every measure, so each one's links, questions and correlations are checked. */
const MEASURES = ["TP01", "TP02", "TP03", "TP04", "TP05", "TP06", "TP07", "TP08", "TP09", "TP10", "TP11", "TP12", "CH01", "CH02", "NM01", "RP01", "RP02", "BS01", "BS02", "BS03", "BS04", "BS05"];
/**
 * Landlords of different kinds: housing associations and councils of each
 * size, the one with no size band, and some with shared owners. Each with a
 * measure, for the page's table by year.
 */
const LANDLORDS: { landlord: string; measure: string }[] = [
  { landlord: "L4240", measure: "TP09" }, // A2Dominion: housing association, 5,000-40,000, shared owners
  { landlord: "LH4087", measure: "CH02" }, // Clarion: housing association, over 40,000
  { landlord: "L4172", measure: "CH01" }, // Abri: over 40,000, shared owners
  { landlord: "L3713", measure: "TP01" }, // Arawak Walton: housing association, under 5,000
  { landlord: "4873", measure: "NM01" }, // LiveWest Homes: no size band
  { landlord: "45UB", measure: "RP02" }, // Adur District Council: council, under 5,000
  { landlord: "37UB", measure: "RP01" }, // Ashfield District Council: council, 5,000-40,000
  { landlord: "00CN", measure: "BS01" }, // Birmingham City Council: council, over 40,000
];
const COMPARE = ["all", "size", "type"] as const;

type Saved = { source: string; version: string; recorded: string; measures: unknown[]; landlords: unknown[] };

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const version = (JSON.parse(readFileSync(MODEL, "utf8")) as { meta: { version: string } }).meta.version;

if (process.argv.includes("--check")) {
  let saved: Saved | null = null;
  try { saved = JSON.parse(readFileSync(FILE, "utf8")) as Saved; } catch { /* reported below */ }
  if (!saved) { console.error("tests/golden/where-to-look.json is missing: run pnpm golden:page"); process.exit(1); }
  if (saved.version !== version) { console.error(`tests/golden/where-to-look.json was recorded from the model's ${saved.version} page, but the bundled data is ${version}: run pnpm golden:page`); process.exit(1); }
  console.log("The recorded Where to look answers match the bundled model's version.");
  process.exit(0);
}

const site = (arg("--site") ?? "https://operating-model.openhousing.org.uk/").replace(/\/?$/, "/");
const browser = await chromium.launch();
const page = await browser.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));

// Measures: the page's own data and functions, as it shows them
await page.goto(`${site}where-to-look.html`);
const pageVersion = await page.evaluate("D.version") as string;
if (pageVersion !== version) {
  await browser.close();
  throw new Error(`The page at ${site} is the model's ${pageVersion}, but the bundled data is ${version}. Record from a site built from the same version (--site).`);
}
const measures = await page.evaluate(`(${JSON.stringify(MEASURES)}).map(m => ({
  measure: m,
  worse: worseOf(m),
  links: W.measures[m].links,
  moves_with: W.measures[m].corr,
  represented_by: W.corr.series[m] || m,
  shares_functions: shared(m),
  questions: { status: W.questions.status, reviewed_by: W.questions.reviewed_by, items: W.questions.q[m] },
  readings: W.measures[m].corr.map(([o, r]) => [o, strength(r), corrTxt(m, o, r)]),
}))`);

// Landlords: open the page's link for each, then read its lists for every comparison, and its table by year
const landlords = [];
for (const { landlord, measure } of LANDLORDS) {
  await page.goto(`${site}where-to-look.html?measure=${measure}&landlord=${landlord}`);
  await page.waitForFunction("RES.data && resLi() >= 0 && document.querySelector('.restbl')", null, { timeout: 30000 });
  const got = await page.evaluate(`(() => {
    const out = { landlord: ${JSON.stringify(landlord)}, measure: ${JSON.stringify(measure)}, year: RES.year, previous_year: resPrevYear(), by_compare: {} };
    const pick = x => ({ m: x.m, k: x.k, v: x.v, prev: x.prev, n: x.n, med: x.med, q: x.q, d: x.fall ? x.fall.d : null, change: changeTxt(x) });
    for (const c of ${JSON.stringify(COMPARE)}) {
      RES.cmp = c;
      const a = attention();
      const name = document.createElement('textarea'); name.innerHTML = resCmpName(RES.data.L[resLi()]);
      out.by_compare[c] = { name: name.value, compared: resGroup(resLi()).length, bottom: a.bottom.map(pick), fell: a.fell.map(pick), moved: a.moved.map(pick) };
    }
    RES.cmp = 'all';
    renderView(false);
    out.table = [...document.querySelectorAll('.restbl table')].map(t => ({
      caption: t.caption.textContent,
      rows: [...t.tBodies[0].rows].map(r => ({ year: r.cells[0].textContent, ...Object.fromEntries([...r.querySelectorAll('td')].map(td => [td.dataset.label, td.textContent.trim()])) })),
    }));
    return out;
  })()`);
  landlords.push(got);
}
await browser.close();
if (errors.length) throw new Error(`The page had script errors: ${errors.join("; ")}`);

const saved: Saved = { source: `${site}where-to-look.html`, version, recorded: new Date().toISOString().slice(0, 10), measures: measures as unknown[], landlords };
writeFileSync(FILE, `${JSON.stringify(saved, null, 1)}\n`);
console.log(`Recorded the Where to look page (${version}) for ${MEASURES.length} measures and ${landlords.length} landlords to tests/golden/where-to-look.json.`);
