// get_update_wording: one update's template text, from Housing updates'
// render(). It fills in only the placeholders on an allowed list: the
// landlord's own details, dates and the like. Anything that identifies a
// person or describes their case is refused, so it never reaches this server.
import { londonDate } from "@openhousing/clocks";
import { PLACEHOLDERS, UPDATES, render, templateById, updateInForceOn, versionsOfUpdate } from "@openhousing/updates";
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { UPDATES_NOTE, VERSIONS } from "../about.js";
import { READ_ONLY, answered, problem } from "../result.js";

/**
 * The only placeholders the tool fills in: the landlord's own details, dates,
 * a visit's time window, the type of hazard and a job title. None can identify
 * a person or describe their case. A placeholder Housing updates adds later is
 * refused until it's added here.
 */
export const FILLABLE_PLACEHOLDERS = [
  "landlord_name", "contact_phone", "contact_url", "contact_email", "emergency_phone", "staff_role", "hazard",
  "reported_date", "due_date", "appointment_date", "appointment_window", "start_date", "finish_date", "missed_visit_date", "return_date",
] as const;

/** Placeholders that name or locate a person. */
export const PERSONAL_PLACEHOLDERS = ["resident_name", "address", "reference", "staff_name"] as const;

const fillable = (id: string) => (FILLABLE_PLACEHOLDERS as readonly string[]).includes(id);
const personal = (id: string) => (PERSONAL_PLACEHOLDERS as readonly string[]).includes(id);

const updateIds = () => [...new Set(UPDATES.map((u) => u.id))];

export const getUpdateWordingTool = {
  name: "get_update_wording",
  title: "Get an update's wording",
  description: [
    "Gets the template wording for one Housing updates update (an id from what_to_tell_residents, such as awaab.significant.acknowledge): the short form for a text message, or the full form with a subject line for an email or letter.",
    "Returns the text, its {{placeholders}} and what each means, what the message must include and why, and any placeholders left unfilled.",
    `You can pass values only for the landlord's own details and dates: ${FILLABLE_PLACEHOLDERS.join(", ")}.`,
    "Every other placeholder is refused, because it would identify a person (such as resident_name) or describe their case (such as issue, findings or complaint_summary), and this server never takes personal data.",
    "Those stay as {{placeholders}}: fill the case details in yourself, in your own reply, from what you've been told, and leave names, addresses and references for the landlord's own system.",
    "Treat the text as a default to adapt, and repeat the not_legal_advice note.",
  ].join(" "),
  inputSchema: z.object({
    update: z.string().describe("The update id, such as awaab.significant.acknowledge or complaint.stage1.acknowledge"),
    form: z.enum(["short", "full"]).default("short").describe("short: a text message. full: an email or letter, with a subject line."),
    values: z.record(z.string(), z.string()).optional().describe(`Values for the landlord's own details and dates, by placeholder name: only ${FILLABLE_PLACEHOLDERS.join(", ")}.`),
  }),
  outputSchema: z.object({
    update: z.object({ id: z.string(), version: z.number(), label: z.string(), resident_label: z.string(), basis: z.string() }),
    form: z.enum(["short", "full"]),
    templates: z.array(z.object({
      id: z.string(),
      subject: z.string().nullable(),
      text: z.string(),
      missing: z.array(z.string()).describe("Placeholders still to fill in"),
      note: z.string().nullable(),
      credit: z.string().nullable(),
      needs_review: z.array(z.string()),
    })),
    placeholders: z.array(z.object({
      id: z.string(),
      description: z.string(),
      can_pass: z.boolean().describe("Whether this tool takes a value for it. If not, fill it in yourself or leave it for the landlord's own system."),
    })).describe("What each placeholder in the text means"),
    must_include: z.array(z.object({ id: z.string(), text: z.string(), basis: z.string() })),
    not_legal_advice: z.string(),
    not_reviewed: z.string().nullable(),
    versions: z.record(z.string(), z.string()),
  }),
};

export function registerGetUpdateWording(server: McpServer, now: () => Date) {
  const t = getUpdateWordingTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ update, form = "short", values = {} }) => {
      const versions = versionsOfUpdate(update);
      if (!versions.length) {
        return problem(`There's no update called “${update}”. Use an id from what_to_tell_residents, or one of these.`, { updates: updateIds() });
      }
      const names = Object.keys(values);
      const identifying = names.filter(personal);
      if (identifying.length) {
        return problem(
          `Don't pass ${identifying.join(" or ")}: ${identifying.length === 1 ? "it" : "they"} would identify a person. Leave them out, and they'll stay as {{placeholders}} for the landlord's own system to fill in.`,
        );
      }
      const unknown = names.filter((k) => !PLACEHOLDERS.some((p) => p.id === k));
      if (unknown.length) {
        return problem(`There's no placeholder called ${unknown.map((k) => `“${k}”`).join(", ")}. These are the ones you can pass.`, {
          placeholders: [...FILLABLE_PLACEHOLDERS],
        });
      }
      const caseDetails = names.filter((k) => !fillable(k));
      if (caseDetails.length) {
        return problem(
          `Don't pass ${caseDetails.join(" or ")}: ${caseDetails.length === 1 ? "it describes" : "they describe"} the resident's case, and could hold personal details, which this server never takes. Leave ${caseDetails.length === 1 ? "it" : "them"} out: ${caseDetails.length === 1 ? "it stays" : "they stay"} as {{placeholders}}, for you to fill in yourself in your own reply, from what you've been told.`,
          { placeholders: [...FILLABLE_PLACEHOLDERS] },
        );
      }

      // The version in force today, or the latest if none is yet.
      const u = updateInForceOn(update, londonDate(now())) ?? versions[versions.length - 1]!;
      const templates = u.templates.map((id) => {
        const template = templateById(id)!;
        const r = render(id, values, form);
        return {
          id, subject: r.subject, text: r.text, missing: r.missing,
          note: template.note ?? null, credit: template.credit ?? null, needs_review: template.needs_review ?? [],
        };
      });
      const used = new Set(templates.flatMap((x) => [...x.text.matchAll(/\{\{(\w+)\}\}/g), ...(x.subject ?? "").matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!)));
      for (const k of Object.keys(values)) used.add(k);
      const reviewed = u.review.legal.by !== null && u.review.residents.by !== null;

      const structured = {
        update: { id: u.id, version: u.version, label: u.label, resident_label: u.resident_label, basis: u.basis },
        form,
        templates,
        placeholders: PLACEHOLDERS.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, description: p.description, can_pass: fillable(p.id) })),
        must_include: u.must_include.map((m) => ({ id: m.id, text: m.text, basis: m.basis })),
        not_legal_advice: UPDATES_NOTE.not_legal_advice,
        not_reviewed: reviewed ? null : UPDATES_NOTE.not_reviewed,
        versions: { ...VERSIONS },
      };

      const lines = [`${u.label} (${form === "short" ? "text message" : "email or letter"}):`];
      for (const x of templates) {
        if (templates.length > 1) lines.push(`\nTemplate ${x.id}${x.note ? ` (${x.note})` : ""}:`);
        if (x.subject) lines.push(`Subject: ${x.subject}`);
        lines.push(x.text);
        if (x.missing.length) lines.push(`Still to fill in: ${x.missing.join(", ")}.`);
      }
      lines.push(`\n${UPDATES_NOTE.not_legal_advice}${reviewed ? "" : ` ${UPDATES_NOTE.not_reviewed}`} Adapt the wording to your organisation.`);
      return answered(lines.join("\n"), structured);
    });
}
