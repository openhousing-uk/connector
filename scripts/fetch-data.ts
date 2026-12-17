// pnpm data:fetch --tag v0.4.0: saves the Open Housing Operating Model's
// published files into data/operating-model/, from the zip attached to that
// GitHub release, and records where they came from in data/versions.json.
// The server bundles these files and never fetches while answering.
//
// pnpm data:fetch --from <folder>: the same, from a local build's dist/ folder,
// for trying out a change to the model before it's released. versions.json
// then says so, and pnpm check fails until the data comes from a release.
//
// pnpm data:fetch --check (part of pnpm check) fetches nothing: it fails if a
// file is missing or has changed since it was fetched, or if the data didn't
// come from a release.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "operating-model");
const VERSIONS_FILE = join(ROOT, "data", "versions.json");
const REPO = "openhousing-uk/open-housing-operating-model";
const ZIP = "open-housing-operating-model-dist.zip";

/** The published files the tools use, by their path in dist/. */
const FILES = [
  "open-housing-operating-model.json",
  "open-housing-components.csv",
  "layers/ai-impact.json",
  "layers/communications.json",
  "layers/data-standards.json",
  "layers/regulation.json",
  "layers/tsm.json",
  "layers/tsm-results.json",
  "layers/tsm-correlations.json",
  "information/information-model.json",
  "model-for-ai.md",
] as const;

type Versions = {
  operating_model: {
    version: string;
    released: string;
    tag: string | null;
    source: string;
    licence: string;
    files: Record<string, string>;
  };
};

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
/**
 * Where a dist/ file is saved here. Markdown and CSV are saved as JSON (the
 * text, or the rows), so every file can be imported the same way, with no file
 * reading when answering. Nothing else about them changes.
 */
const savedAs = (file: string) => (file.endsWith(".json") ? file : `${file}.json`).replace(/\//g, "--");

/** CSV rows as objects, by the header row. Handles quoted fields, as the model's build writes them. */
function csvRows(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0] !== "");
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i] ?? ""])));
}

if (args.includes("--check")) {
  const problems: string[] = [];
  if (!existsSync(VERSIONS_FILE)) problems.push("data/versions.json is missing: run pnpm data:fetch --tag <release>");
  else {
    const v = (JSON.parse(readFileSync(VERSIONS_FILE, "utf8")) as Versions).operating_model;
    if (!v.tag) problems.push(`The operating model data came from ${v.source}, not a release: run pnpm data:fetch --tag <release>`);
    for (const file of FILES) {
      const path = join(OUT, savedAs(file));
      if (!existsSync(path)) problems.push(`data/operating-model/${savedAs(file)} is missing: run pnpm data:fetch`);
      else if (sha256(path) !== v.files[savedAs(file)]) problems.push(`data/operating-model/${savedAs(file)} has changed since it was fetched: run pnpm data:fetch`);
    }
    const model = JSON.parse(readFileSync(join(OUT, savedAs(FILES[0])), "utf8")) as { meta: { version: string } };
    if (model.meta.version !== v.version) problems.push(`data/versions.json says ${v.version}, but the model file is ${model.meta.version}`);
    if (v.tag && v.tag !== `v${model.meta.version}`) problems.push(`The data came from release ${v.tag}, but the model file says ${model.meta.version}`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("The bundled operating model data matches data/versions.json.");
  process.exit(0);
}

const tag = option("--tag");
const from = option("--from");
if (!tag === !from) {
  console.error("Give either --tag <release, such as v0.4.0> or --from <a local dist/ folder>.");
  process.exit(1);
}

let dist: string;
let source: string;
let work: string | null = null;
if (tag) {
  source = `https://github.com/${REPO}/releases/download/${tag}/${ZIP}`;
  const res = await fetch(source);
  if (!res.ok) throw new Error(`Couldn't fetch ${source}: ${res.status}. Is ${ZIP} attached to the ${tag} release?`);
  work = mkdtempSync(join(tmpdir(), "openhousing-model-"));
  writeFileSync(join(work, ZIP), Buffer.from(await res.arrayBuffer()));
  dist = join(work, "dist");
  execFileSync("unzip", ["-q", join(work, ZIP), "-d", dist]);
} else {
  dist = from!;
  source = "a local build, not a release";
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const files: Record<string, string> = {};
for (const file of FILES) {
  const path = join(dist, file);
  if (!existsSync(path)) throw new Error(`${file} isn't in ${source}. The connector needs it: see docs/decisions.md.`);
  const out = join(OUT, savedAs(file));
  if (file.endsWith(".md")) writeFileSync(out, `${JSON.stringify({ file, text: readFileSync(path, "utf8") })}\n`);
  else if (file.endsWith(".csv")) writeFileSync(out, `${JSON.stringify({ file, rows: csvRows(readFileSync(path, "utf8")) })}\n`);
  else writeFileSync(out, readFileSync(path));
  files[savedAs(file)] = sha256(out);
}
if (work) rmSync(work, { recursive: true, force: true });

const meta = (JSON.parse(readFileSync(join(OUT, savedAs(FILES[0])), "utf8")) as { meta: { version: string; released: string; licence: string } }).meta;
if (tag && tag !== `v${meta.version}`) {
  rmSync(OUT, { recursive: true, force: true });
  throw new Error(`The ${tag} release's files say they're version ${meta.version}. A release's files must give the same version as its tag, so this one can't be used. Ask the operating model's stewards to fix the release.`);
}
const versions: Versions = {
  operating_model: { version: meta.version, released: meta.released, tag: tag ?? null, source, licence: meta.licence, files },
};
writeFileSync(VERSIONS_FILE, `${JSON.stringify(versions, null, 2)}\n`);
console.log(`Saved ${FILES.length} files from the Open Housing Operating Model ${meta.version}${tag ? ` (${tag})` : ""} to data/operating-model/.`);
