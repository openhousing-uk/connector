// when_is_it_due: a legal deadline, worked out by Housing clocks' answer().
// The connector never works out a deadline itself.
import { AnswerInputError, answer } from "@openhousing/clocks";
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import { CLOCKS_NOTE, VERSIONS } from "../about.js";
import { clocksLink } from "../links.js";
import { NO_PERSONAL_DATA, READ_ONLY, answered, problem } from "../result.js";
import { LINK_SHOWS_FIRST_TIME, inRepeatedHourSecondTime, parseTime } from "../time.js";
import { checkSituation, hazardChoices, ignoredInputs, landlordChoices } from "./inputs.js";

export const STARTED_AT = z.string().describe(
  "When it started, as the situation's question asks. Either a London date and time with no offset, such as 2027-05-28T16:55 (read as London time, GMT or BST as it was on that day), or an exact time with an offset, such as 2027-05-28T16:55:00+01:00 or 2027-05-28T15:55:00Z. A date alone isn't enough.",
);

export const whenIsItDueTool = {
  name: "when_is_it_due",
  title: "When is it legally due?",
  description: [
    "Works out when a legal deadline falls for a social landlord in England, using Housing clocks: Awaab's Law, the Housing Ombudsman's Complaint Handling Code and STAIRs.",
    "It counts working days, bank holidays and the clocks changing, so use it instead of working out a date yourself.",
    "Returns the deadline, how it was worked out step by step, the rule and its version, the law behind it, other deadlines that start at the same time, what may come next, and whether more time can be given.",
    "Or it says the law sets no deadline, and why. Always repeat the not_legal_advice note to the person, and give them the link to check the calculation.",
    "Use list_situations for the situation ids.",
    NO_PERSONAL_DATA,
  ].join(" "),
  inputSchema: z.object({
    situation: z.string().describe("The situation id, such as damp-and-mould or stage-1-complaint. See list_situations."),
    started_at: STARTED_AT,
    hazard: z.string().optional().describe("The type of hazard, such as damp_mould or electrical. Only for situations that need it."),
    landlord: z.string().optional().describe("private_registered_providers (a housing association) or local_authorities (a council). Only for situations that need it."),
  }),
  outputSchema: z.looseObject({
    status: z.enum(["due", "not_covered"]),
    situation: z.looseObject({ id: z.string(), label: z.string() }),
    started_at_read_as: z.string().describe("How started_at was read, as an exact time and in London time"),
    link: z.string().describe("The same calculation on clocks.openhousing.org.uk, for a person to check"),
    not_legal_advice: z.string(),
    not_reviewed: z.string().nullable(),
    disclaimer: z.string(),
    notes: z.array(z.string()),
    versions: z.record(z.string(), z.string()),
  }),
};

export function registerWhenIsItDue(server: McpServer, now: () => Date) {
  const t = whenIsItDueTool;
  server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.inputSchema, outputSchema: t.outputSchema, annotations: READ_ONLY },
    async ({ situation, started_at, hazard, landlord }) => {
      const checked = checkSituation(situation, hazard, landlord);
      if (!checked.ok) return problem(checked.message, checked.details);
      const time = parseTime(started_at, "started_at");
      if (!time.ok) return problem(time.message);

      let result;
      try {
        result = answer(situation, time.at, { now: now(), hazard: checked.hazard, landlord: checked.landlord });
      } catch (e) {
        if (e instanceof AnswerInputError) {
          const details = e.code.includes("hazard") ? { hazards: hazardChoices() } : e.code.includes("landlord") ? { landlords: landlordChoices() } : {};
          return problem(e.message, details);
        }
        throw e;
      }

      const link = clocksLink({ situation, startedAt: time.at, hazard: checked.hazard, landlord: checked.landlord });
      const ignored = ignoredInputs(checked.situation, hazard, landlord);
      if (inRepeatedHourSecondTime(time.at)) ignored.push(LINK_SHOWS_FIRST_TIME);
      const reviewed = result.status === "due" && result.review.checked;
      const structured = {
        ...result,
        started_at_read_as: `${time.at.toISOString()} (${result.startedAt.text}, London time)`,
        link,
        not_legal_advice: CLOCKS_NOTE.not_legal_advice,
        not_reviewed: reviewed ? null : CLOCKS_NOTE.not_reviewed,
        notes: [...(result.status === "due" ? result.notes : []), ...ignored],
        versions: { ...VERSIONS },
      };

      const lines: string[] = [];
      if (result.status === "due") {
        const d = result.deadline;
        lines.push(`${d.rule.label}: due by ${d.due.text} (${d.fromNow}).`);
        lines.push(`The time limit is ${d.timeLimit}, starting ${d.starts.charAt(0).toLowerCase()}${d.starts.slice(1)}.`);
        for (const a of result.alsoDue) lines.push(`Also due: ${a.rule.label}, by ${a.due.text}.`);
        lines.push(`Rule: ${d.rule.id}, version ${d.rule.version}. Law: ${result.sources.map((s) => s.title + (s.section ? `, ${s.section}` : "")).join("; ")}.`);
      } else {
        lines.push(`No deadline: ${result.explanation}`);
      }
      lines.push(`Check it: ${link}`);
      lines.push(`${CLOCKS_NOTE.not_legal_advice}${reviewed ? "" : ` ${CLOCKS_NOTE.not_reviewed}`}`);
      for (const n of ignored) lines.push(n);
      return answered(lines.join("\n"), structured);
    });
}
