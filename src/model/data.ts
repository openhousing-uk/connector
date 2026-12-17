// The Open Housing Operating Model's published files, bundled in data/ by
// pnpm data:fetch, with where they came from (data/versions.json). Imported as
// JSON: nothing is read or fetched when answering.
import modelJson from "../../data/operating-model/open-housing-operating-model.json" with { type: "json" };
import componentsJson from "../../data/operating-model/open-housing-components.csv.json" with { type: "json" };
import aiJson from "../../data/operating-model/layers--ai-impact.json" with { type: "json" };
import commsJson from "../../data/operating-model/layers--communications.json" with { type: "json" };
import standardsJson from "../../data/operating-model/layers--data-standards.json" with { type: "json" };
import regulationJson from "../../data/operating-model/layers--regulation.json" with { type: "json" };
import tsmJson from "../../data/operating-model/layers--tsm.json" with { type: "json" };
import tsmResultsJson from "../../data/operating-model/layers--tsm-results.json" with { type: "json" };
import tsmCorrJson from "../../data/operating-model/layers--tsm-correlations.json" with { type: "json" };
import infoJson from "../../data/operating-model/information--information-model.json" with { type: "json" };
import forAiJson from "../../data/operating-model/model-for-ai.md.json" with { type: "json" };
import versionsJson from "../../data/versions.json" with { type: "json" };

export type Activity = { code: string; name: string };
export type ModelFunction = { code: string; name: string; activities: Activity[]; specialist: string[]; notes?: string; references?: string[] };
export type FunctionArea = { code: string; name: string; description: string; functions: ModelFunction[] };
export type Domain = { id: string; name: string; description: string; function_areas: FunctionArea[] };
export type Request = { code: string; name: string; pattern: string; uses: string[]; specialist: string[] };
export type Service = { code: string; name: string; group: string; users: string[]; goal: string; requests: Request[]; specialist: string[] };
export type Named = { id: string; name: string; description?: string };
export type Model = {
  meta: { name: string; version: string; released: string; licence: string; scope: string; repo_url: string; site_url: string };
  services: { patterns: Named[]; users: Named[]; groups: Named[]; services: Service[] };
  domains: Domain[];
};

export type ComponentRow = { component_id: string; component: string; side: string; request_code: string; request: string; pattern: string; service_code: string; service: string };

export type FieldValue = { id: string; name: string; description?: string };
export type Layer = {
  id: string;
  name: string;
  version: string;
  summary: string;
  caveat: string;
  sources: { name: string; url?: string; note?: string }[];
  fields: Record<string, { name: string; values: FieldValue[] }>;
  activities: ({ code: string; activity: string } & Record<string, unknown>)[];
};

export type RegisterEntry = {
  id: string;
  name: string;
  type: string;
  enforcer: string;
  status: string;
  in_force_from?: string;
  summary: string;
  url?: string;
  watch?: string[];
  last_checked: string;
  changes?: { date: string; certainty: string; summary: string }[];
};
export type RegulationLayer = Layer & { as_of: string; register: RegisterEntry[] };

export type Measure = {
  id: string; name: string; kind: string; theme: string; unit: string; note?: string;
  /** Which direction is worse: lower, higher, or unclear (never rated or called a fall) */
  worse: "lower" | "higher" | "unclear";
  /** Why, when it's unclear */
  worse_note?: string;
};
export type TsmLayer = Layer & {
  measures: Measure[];
  /** What counts as a fall: percentage points for a percentage, a share of last year's figure for a rate */
  falls: { percent: number; rate: number };
  /** Each function or activity linked to a measure */
  links: { code: string; measure: string; rel: "drives" | "influences" }[];
  /** Questions to ask your own data, with whether a specialist has reviewed them */
  questions: { status: "draft" | "reviewed"; reviewed_by: string; reviewed_on: string; measures: Record<string, { question: string; needs: string }[]> };
};
export type TsmCorrelations = {
  year: string;
  method: string;
  caveat: string;
  minimum_landlords: number;
  tenure: string;
  /** The result each measure is represented by, such as "CH01.1 Stage one" */
  series: Record<string, string>;
  pairs: { a: string; b: string; r: number; n: number }[];
};

export type TsmResults = {
  years: string[];
  /** One row per landlord: see landlord_fields. */
  L: string[][];
  /** The result keys, such as TP09 or CH01.1. */
  k: string[];
  /** By year, then tenure (R, O, A): one column per key, each 0 (no results) or one value per landlord. */
  v: Record<string, Record<string, (0 | (number | null)[])[]>>;
  source: { publisher: string; licence: string; licence_url: string; years: { year: string; page: string; updated: string }[] };
  parts: { measure: string; part: string; unit: string }[];
  tenures: Record<string, string>;
  landlord_fields: string[];
};

export type Entity = { id: string; name: string; group: string; description: string; hact: { coverage: string; entities: string[]; modules: string[]; note?: string } };
export type Flow = {
  id: string;
  name: string;
  summary: string;
  stages: { name: string; functions: string[] }[];
  supporting: string[];
  handoffs: { entity: string; from: string; to: string; use: string }[];
};
export type InformationModel = {
  version: string;
  hact_version: string;
  groups: Named[];
  entities: Entity[];
  matrix: { function: string; entity: string; use: string; note?: string }[];
  flows: Flow[];
};

export type DataVersions = {
  operating_model: { version: string; released: string; tag: string | null; source: string; licence: string; files: Record<string, string> };
};

export const MODEL = modelJson as Model;
export const COMPONENTS = (componentsJson as { rows: ComponentRow[] }).rows;
export const AI_IMPACT = aiJson as Layer;
export const COMMUNICATIONS = commsJson as Layer;
export const DATA_STANDARDS = standardsJson as Layer;
export const REGULATION = regulationJson as RegulationLayer;
export const TSM = tsmJson as TsmLayer;
export const TSM_RESULTS = tsmResultsJson as unknown as TsmResults;
export const TSM_CORRELATIONS = tsmCorrJson as unknown as TsmCorrelations;
export const INFORMATION = infoJson as InformationModel;
export const MODEL_FOR_AI = (forAiJson as { text: string }).text;
export const DATA_VERSIONS = versionsJson as DataVersions;

/** The layers that give a value for every activity, in the order the atlas lists them. */
export const ACTIVITY_LAYERS = [AI_IMPACT, COMMUNICATIONS, DATA_STANDARDS, REGULATION, TSM] as const;
