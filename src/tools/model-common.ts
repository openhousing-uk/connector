// What the operating model tools share: where the data came from, the layer
// values for an activity, and links to the atlas.
import * as z from "zod/v4";
import { ACTIVITY_LAYERS, DATA_VERSIONS, MODEL, REGULATION, type Layer } from "../model/data.js";
import { ATLAS, ITEMS, REQUESTS, type Item } from "../model/index.js";

/** Every operating model answer says where it came from. */
export function modelSource() {
  const v = DATA_VERSIONS.operating_model;
  return {
    name: MODEL.meta.name,
    version: v.version,
    released: v.released,
    release: v.tag,
    licence: "CC BY 4.0",
    url: MODEL.meta.repo_url,
    note: "The model is a starting point built on judgement, published openly so the sector can improve it. Its layers are judgements for discussion, not measurements, and the regulation layer isn't legal advice.",
  };
}

export const SOURCE_SCHEMA = z.object({
  name: z.string(),
  version: z.string(),
  released: z.string(),
  release: z.string().nullable().describe("The GitHub release the bundled data came from"),
  licence: z.string(),
  url: z.string(),
  note: z.string(),
});

export const ITEM_SCHEMA = z.object({
  code: z.string().describe("The model's code. Quote it exactly."),
  kind: z.string(),
  name: z.string(),
  description: z.string(),
});

export const brief = (item: Item) => ({ code: item.code, kind: item.kind, name: item.name, description: item.description });
export const named = (code: string) => {
  const i = ITEMS.get(code);
  return { code, name: i?.name ?? code };
};

/** The page in the atlas that shows an item. Services and requests open at their service; everything else at the atlas or the information model page. */
export function atlasLink(item: Item): string {
  if (item.kind === "service") return `${ATLAS}#${item.code}`;
  if (item.kind === "request") return `${ATLAS}#${REQUESTS.get(item.code)!.service}`;
  if (item.kind === "entity") return `${ATLAS}information.html`;
  return ATLAS;
}

export const layerLink = (layer: string) => `${ATLAS}?layer=${encodeURIComponent(layer)}`;

const valueName = (layer: Layer, field: string, id: unknown) =>
  layer.fields[field]?.values.find((v) => String(v.id) === String(id))?.name ?? String(id);

/** What every layer says about one activity: each field's value, with its name, and the layer's caveat. */
export function activityLayers(code: string) {
  return ACTIVITY_LAYERS.map((layer) => {
    const row = layer.activities.find((a) => a.code === code);
    const values = Object.fromEntries(
      Object.keys(layer.fields).map((f) => [f, row ? { id: String(row[f]), name: valueName(layer, f, row[f]), field_name: layer.fields[f]!.name } : null]),
    );
    const extra: { requires?: { id: string; name: string }[]; shapes?: { id: string; name: string }[]; drives?: string[]; influences?: string[] } = {};
    if (row && layer.id === "regulation") {
      extra.requires = (row.requires as string[]).map((id) => ({ id, name: registerName(id) }));
      extra.shapes = (row.shapes as string[]).filter((id) => !(row.requires as string[]).includes(id)).map((id) => ({ id, name: registerName(id) }));
    }
    if (row && layer.id === "tsm") {
      extra.drives = row.drives as string[];
      extra.influences = row.influences as string[];
    }
    return { layer: layer.id, layer_name: layer.name, layer_version: layer.version, values, ...extra, caveat: layer.caveat };
  });
}

/** For a function or area: how many of its activities have each value, per layer. */
export function layerCounts(activityCodes: string[]) {
  return ACTIVITY_LAYERS.map((layer) => {
    const rows = layer.activities.filter((a) => activityCodes.includes(a.code));
    const counts = Object.fromEntries(
      Object.keys(layer.fields).map((f) => {
        const c: Record<string, number> = {};
        for (const r of rows) {
          const n = valueName(layer, f, r[f]);
          c[n] = (c[n] ?? 0) + 1;
        }
        return [f, c];
      }),
    );
    return { layer: layer.id, layer_name: layer.name, layer_version: layer.version, activities: rows.length, counts, caveat: layer.caveat };
  });
}

function registerName(id: string): string {
  return REGULATION.register.find((r) => r.id === id)?.name ?? id;
}

export const MODEL_NOT_LEGAL_ADVICE = "The regulation layer isn't legal advice. Check each entry's source.";
