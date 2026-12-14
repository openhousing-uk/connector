// Checks shared by the tools: the situation, the type of hazard and the type
// of landlord. Each problem lists the valid choices, so the assistant can
// pick one and try again.
import { HAZARD_CATEGORIES, LANDLORD_TYPES, SITUATIONS, situationById, type HazardCategory, type LandlordType, type Situation } from "@openhousing/clocks";

export const situationChoices = () => SITUATIONS.map((s) => ({ id: s.id, label: s.label }));
export const hazardChoices = () => HAZARD_CATEGORIES.map((h) => ({ id: h.id, label: h.label }));
export const landlordChoices = () => LANDLORD_TYPES.map((l) => ({ id: l.id, label: l.label }));

export type Checked =
  | { ok: true; situation: Situation; hazard?: HazardCategory; landlord?: LandlordType }
  | { ok: false; message: string; details: Record<string, unknown> };

/**
 * Checks a situation id and the answers it asks for. A hazard or landlord the
 * situation doesn't ask about is ignored (the situation fixes it, or it
 * doesn't matter), and the result says so.
 */
export function checkSituation(id: string, hazard: string | undefined, landlord: string | undefined): Checked {
  const situation = situationById(id);
  if (!situation) {
    return {
      ok: false,
      message: `There's no situation called “${id}”. Use one of these ids (list_situations describes them).`,
      details: { situations: situationChoices() },
    };
  }
  const asks = situation.asks ?? [];
  const out: Checked = { ok: true, situation };
  if (asks.includes("hazard")) {
    if (!hazard) return { ok: false, message: `“${id}” needs the type of hazard. Pass hazard as one of these ids.`, details: { hazards: hazardChoices() } };
    if (!HAZARD_CATEGORIES.some((h) => h.id === hazard)) {
      return { ok: false, message: `There's no hazard type called “${hazard}”. Use one of these ids.`, details: { hazards: hazardChoices() } };
    }
    out.hazard = hazard as HazardCategory;
  }
  if (asks.includes("landlord")) {
    if (!landlord) return { ok: false, message: `“${id}” needs the type of landlord. Pass landlord as one of these ids.`, details: { landlords: landlordChoices() } };
    if (!LANDLORD_TYPES.some((l) => l.id === landlord)) {
      return { ok: false, message: `There's no landlord type called “${landlord}”. Use one of these ids.`, details: { landlords: landlordChoices() } };
    }
    out.landlord = landlord as LandlordType;
  }
  return out;
}

/** What the result says about inputs it didn't need. */
export function ignoredInputs(situation: Situation, hazard: string | undefined, landlord: string | undefined): string[] {
  const asks = situation.asks ?? [];
  const notes: string[] = [];
  if (hazard && !asks.includes("hazard")) {
    notes.push(situation.hazard
      ? `The hazard you gave was ignored: “${situation.id}” is always ${situation.hazard}.`
      : `The hazard you gave was ignored: “${situation.id}” doesn't depend on the type of hazard.`);
  }
  if (landlord && !asks.includes("landlord")) notes.push(`The landlord type you gave was ignored: “${situation.id}” applies to both.`);
  return notes;
}
