// pnpm golden:fetch: saves the golden test cases of Housing clocks and Housing
// updates into tests/golden/, from the GitHub release that matches the version
// of each package installed here. The tests then run every case through the
// tools, offline.
//
// pnpm golden:fetch --check (part of pnpm check) fetches nothing: it fails if
// the saved cases are from a different version than the installed package, so
// moving to a new version means fetching its cases too.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { VERSIONS } from "../src/about.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCES = [
  { project: "housing-clocks", pkg: "@openhousing/clocks", file: "tests/golden/housing-clocks.json" },
  { project: "housing-updates", pkg: "@openhousing/updates", file: "tests/golden/housing-updates.json" },
] as const;

type Saved = { source: string; version: string; families: { family: string; cases: unknown[] }[] };

const check = process.argv.includes("--check");
const problems: string[] = [];

for (const s of SOURCES) {
  const version = VERSIONS[s.pkg];
  const url = `https://github.com/openhousing-uk/${s.project}/releases/download/v${version}/golden-tests.json`;
  const path = join(ROOT, s.file);
  if (check) {
    let saved: Saved | null = null;
    try { saved = JSON.parse(readFileSync(path, "utf8")) as Saved; } catch { /* reported below */ }
    if (!saved) problems.push(`${s.file} is missing: run pnpm golden:fetch`);
    else if (saved.version !== version) problems.push(`${s.file} has the ${saved.version} cases, but ${s.pkg} ${version} is installed: run pnpm golden:fetch`);
    continue;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't fetch ${url}: ${res.status}`);
  const published = (await res.json()) as { families: Saved["families"] };
  const saved: Saved = { source: url, version, families: published.families };
  writeFileSync(path, `${JSON.stringify(saved, null, 2)}\n`);
  console.log(`Saved ${published.families.reduce((n, f) => n + f.cases.length, 0)} cases from ${s.project} ${version} to ${s.file}.`);
}

if (problems.length) {
  console.error(`Golden test cases:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
if (check) console.log("The saved golden test cases match the installed packages.");
