// what_to_tell_residents: the updates a resident should get, when, and on
// what basis, from Housing updates' answer(). The connector never chooses an
// update or a time itself.
import { answer as clocksAnswer, longDateTime } from "@openhousing/clocks";
import { PlanInputError, answer, type AnswerJson, type AnsweredTemplate } from "@openhousing/updates";
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { UPDATES_NOTE, VERSIONS } from "../about.js";
import { updatesLink, type LinkEvent } from "../links.js";
import { NO_PERSONAL_DATA, READ_ONLY, answered, problem } from "../result.js";
import { LINK_SHOWS_FIRST_TIME, inRepeatedHourSecondTime, parseTime } from "../time.js";
import { checkSituation, ignoredInputs } from "./inputs.js";
import { STARTED_AT } from "./when-is-it-due.js";

export const EVENT_NAMES = [
  "inspection_booked", "investigation_concluded", "works_booked", "works_completed", "supplementary_work_booked", "supplementary_work_completed",
  "extension_agreed", "response_sent", "access_failed", "complaint_acknowledged", "escalation_acknowledged", "work_no_longer_needed", "clock_at_risk",
] as const;

const BASIS_WORDS = { law: "the law requires it", guidance: "guidance", good_practice: "good practice" } as const;

export const whatToTellResidentsTool = {
  name: "what_to_tell_residents",
  title: "What to tell the resident, and when",
  description: [
    "Says which updates a social landlord in England should send a resident, and by when, while a repair, hazard, complaint or information request is under way, using Housing updates.",
    "Each update says its send-by time, whether the law requires it or it's guidance or good practice (with sources), which channels it can go by, and its template ids.",
    "Pass what has happened since it started as events, to see the updates those trigger. Set include_wording to get the template text too, or use get_update_wording for one update.",
    "audience 'staff' gives the landlord's view; 'resident' gives the resident's view (what they should hear, in their words).",
    "Always repeat the not_legal_advice note, and give the person the link to check the timeline.",
    NO_PERSONAL_DATA,
  ].join(" "),
  inputSchema: z.object({
    situation: z.string().describe("The situation id, such as damp-and-mould or stage-1-complaint. See list_situations."),
    started_at: STARTED_AT,
    hazard: z.string().optional().describe("The type of hazard, such as damp_mould. Only for situations that need it."),
    landlord: z.string().optional().describe("private_registered_providers or local_authorities. Only for situations that need it."),
    events: z.array(z.object({
      event: z.enum(EVENT_NAMES).describe("What happened"),
      at: z.string().describe("When it happened, in the same forms as started_at"),
      appointment_at: z.string().optional().describe("For inspection_booked, works_booked and supplementary_work_booked: when the visit is"),
      clock: z.string().optional().describe("For clock_at_risk and extension_agreed: the Housing clocks rule id, such as complaint.stage1.respond"),
      until: z.string().optional().describe("For extension_agreed: the new date, YYYY-MM-DD"),
      all_work_done: z.boolean().optional().describe("For works_completed and supplementary_work_completed: true when all the required work is now finished"),
    })).optional().describe("What has happened since it started, in any order."),
    audience: z.enum(["staff", "resident"]).default("staff").describe("Whose view: the landlord's staff (default) or the resident's"),
    include_wording: z.boolean().default(false).describe("Include each update's template wording. It's long, so leave it out unless you need it."),
  }),
  outputSchema: z.looseObject({
    situation: z.looseObject({ id: z.string(), label: z.string() }),
    covered: z.boolean(),
    not_covered_explanation: z.string().nullable(),
    updates: z.array(z.looseObject({ id: z.string(), label: z.string(), send_by: z.string().nullable() })),
    audience: z.enum(["staff", "resident"]),
    link: z.string().describe("The same timeline on updates.openhousing.org.uk, for a person to check"),
    not_legal_advice: z.string(),
    not_reviewed: z.string().nullable(),
    notes: z.array(z.string()),
    versions: z.record(z.string(), z.string()),
  }),
};

/** Keeps the template ids, and the wording only if asked: the resident's explainer for a resident, the messages for staff. */
function trimTemplates(templates: AnsweredTemplate[], includeWording: boolean, audience: "staff" | "resident") {
  if (!includeWording) return templates.map((t) => ({ id: t.id }));
  if (audience === "resident") return templates.map((t) => ({ id: t.id, resident_explainer: t.resident_explainer, needs_review: t.needs_review }));
  return templates.map((t) => ({ id: t.id, note: t.note, credit: t.credit, needs_review: t.needs_review, short: t.short, full: t.full }));
}

export function registerWhatToTellResidents(server: McpServer, now: () => Date) {
  const t = whatToTellResidentsTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ situation, started_at, hazard, landlord, events = [], audience = "staff", include_wording = false }) => {
      const checked = checkSituation(situation, hazard, landlord);
      if (!checked.ok) return problem(checked.message, checked.details);
      const start = parseTime(started_at, "started_at");
      if (!start.ok) return problem(start.message);

      const planEvents: (LinkEvent & { event: (typeof EVENT_NAMES)[number] })[] = [];
      for (const [i, e] of events.entries()) {
        const at = parseTime(e.at, `events[${i}].at`);
        if (!at.ok) return problem(at.message);
        let appointmentAt: Date | undefined;
        if (e.appointment_at) {
          const visit = parseTime(e.appointment_at, `events[${i}].appointment_at`);
          if (!visit.ok) return problem(visit.message);
          appointmentAt = visit.at;
        }
        if (e.until && !/^\d{4}-\d{2}-\d{2}$/.test(e.until)) return problem(`events[${i}].until should be a date, YYYY-MM-DD, such as 2027-02-12.`);
        planEvents.push({ event: e.event, at: at.at, clock: e.clock, until: e.until, appointmentAt, allWorkDone: e.all_work_done });
      }

      let result: AnswerJson;
      try {
        result = answer(situation, start.at, { hazard: checked.hazard, landlord: checked.landlord, events: planEvents });
      } catch (e) {
        if (e instanceof PlanInputError) return problem(e.message, e.code === "bad_event" ? { events: EVENT_NAMES } : {});
        throw e;
      }

      // When the law doesn't apply, Housing clocks says why, as the page does.
      let explanation: string | null = null;
      if (!result.covered) {
        const c = clocksAnswer(situation, start.at, { now: now(), hazard: checked.hazard, landlord: checked.landlord });
        explanation = c.status === "not_covered" ? c.explanation : "The law behind these updates doesn't apply here.";
      }

      const resident = audience === "resident";
      const reviewed = result.updates.length > 0 && result.updates.every((u) => u.reviewed);
      const link = updatesLink({ situation, startedAt: start.at, hazard: checked.hazard, landlord: checked.landlord, events: planEvents, audience });
      const shape = <U extends { label: string; resident_label: string; templates: AnsweredTemplate[] }>(u: U) => ({
        ...u,
        label: resident ? u.resident_label : u.label,
        templates: trimTemplates(u.templates, include_wording, audience),
      });
      const structured = {
        ...result,
        updates: result.updates.map(shape),
        not_needed: result.not_needed.map(shape),
        waiting: result.waiting.map(shape),
        not_covered_explanation: explanation,
        audience,
        link,
        not_legal_advice: UPDATES_NOTE.not_legal_advice,
        not_reviewed: reviewed ? null : UPDATES_NOTE.not_reviewed,
        notes: [
          ...ignoredInputs(checked.situation, hazard, landlord),
          ...([start.at, ...planEvents.flatMap((e) => [e.at, e.appointmentAt ?? e.at])].some(inRepeatedHourSecondTime) ? [LINK_SHOWS_FIRST_TIME] : []),
        ],
        versions: { ...VERSIONS },
      };

      const lines: string[] = [];
      if (!result.covered) {
        lines.push(`No updates are set out for this: ${explanation}`);
      } else {
        lines.push(`${result.situation.label}, from ${longDateTime(start.at)} (London time).`);
        if (structured.updates.length === 0) lines.push("No update is due yet.");
        for (const u of structured.updates) {
          const by = u.send_by ? `by ${longDateTime(new Date(u.send_by))}` : "no fixed time yet";
          lines.push(`- ${u.label}: ${by}. Basis: ${BASIS_WORDS[u.basis]}${u.open_housing_suggestion ? " (the timing is Open Housing's suggestion)" : ""}.`);
        }
        for (const u of structured.not_needed) lines.push(`- Not needed: ${u.label}. ${u.not_needed.text}`);
        if (structured.waiting.length) lines.push(`Waiting for something to happen: ${structured.waiting.map((u) => u.label).join("; ")}.`);
      }
      lines.push(`Check it: ${link}`);
      lines.push(`${UPDATES_NOTE.not_legal_advice}${reviewed ? "" : ` ${UPDATES_NOTE.not_reviewed}`}`);
      lines.push(...structured.notes);
      return answered(lines.join("\n"), structured);
    });
}
