// list_situations: what Housing clocks and Housing updates understand.
import { FAMILIES, SITUATIONS, ruleById } from "@openhousing/clocks";
import { planFor } from "@openhousing/updates";
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { VERSIONS } from "../about.js";
import { answered, READ_ONLY } from "../result.js";
import { hazardChoices, landlordChoices } from "./inputs.js";

const FAMILY_IDS = ["awaab", "complaint", "stairs"] as const;

export const listSituationsTool = {
  name: "list_situations",
  title: "List the situations",
  description: [
    "Lists every situation Housing clocks and Housing updates understand, for social landlords in England:",
    "Awaab's Law (family awaab), the Housing Ombudsman's Complaint Handling Code (complaint) and STAIRs (stairs).",
    "Each has an id to pass to when_is_it_due and what_to_tell_residents, and says whether it also needs the type of hazard or landlord.",
    "Also lists the hazard and landlord types. Use this first if you're not sure which situation fits.",
  ].join(" "),
  inputSchema: z.object({
    family: z.enum(FAMILY_IDS).optional().describe("Only list situations in this family. Leave out to list them all."),
  }),
  outputSchema: z.object({
    situations: z.array(z.object({
      id: z.string(),
      label: z.string(),
      family: z.string(),
      family_title: z.string(),
      needs_hazard: z.boolean(),
      needs_landlord: z.boolean(),
      when: z.string().describe("The question the start time answers"),
      note: z.string().nullable(),
      has_update_plan: z.boolean(),
    })),
    hazards: z.array(z.object({ id: z.string(), label: z.string() })),
    landlords: z.array(z.object({ id: z.string(), label: z.string() })),
    versions: z.record(z.string(), z.string()),
  }),
};

export function registerListSituations(server: McpServer) {
  const t = listSituationsTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ family }) => {
      const familyTitle = (f: string) => FAMILIES.find((x) => x.family === f)?.title ?? f;
      const familyOf = (s: (typeof SITUATIONS)[number]) => ruleById(s.rule).family;
      const situations = SITUATIONS.filter((s) => !family || familyOf(s) === family).map((s) => ({
        id: s.id,
        label: s.label,
        family: familyOf(s),
        family_title: familyTitle(familyOf(s)),
        needs_hazard: (s.asks ?? []).includes("hazard"),
        needs_landlord: (s.asks ?? []).includes("landlord"),
        when: s.when,
        note: s.note ?? null,
        has_update_plan: planFor(s.id) !== null,
      }));
      const summary = [
        `${situations.length} situation${situations.length === 1 ? "" : "s"}${family ? ` in ${familyTitle(family)}` : ""}:`,
        ...situations.map((s) => `- ${s.id}: ${s.label}${s.needs_hazard ? " (needs hazard)" : ""}${s.needs_landlord ? " (needs landlord)" : ""}`),
      ].join("\n");
      return answered(summary, { situations, hazards: hazardChoices(), landlords: landlordChoices(), versions: { ...VERSIONS } });
    });
}
