// Prompts: the six from the operating model's "Ask your AI" page
// (operating-model.openhousing.org.uk/ask-ai.html), adapted to use the tools
// instead of an attached file. Each argument is a gap a person fills in: never
// personal data.
import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";

const CODES = "Quote the model's codes exactly, and only codes the tools returned. Say which parts are the model's judgement and which are your own suggestions, and give the atlas links so I can check.";

type Prompt = {
  name: string;
  title: string;
  description: string;
  args: z.ZodObject;
  text: (a: Record<string, string | undefined>) => string;
};

export const PROMPTS: Prompt[] = [
  {
    name: "tsm-result-falling",
    title: "A TSM result is falling",
    description: "For boards, executives and performance teams: where to look when a Tenant Satisfaction Measure falls.",
    args: z.object({
      measure: z.string().describe("The measure, such as TP09 (satisfaction with complaint handling)"),
      change: z.string().optional().describe("How it's changed, such as 'from 34% to 29% over a year'"),
      landlord: z.string().optional().describe("Your organisation's name or registration number, to compare with its published results"),
    }),
    text: (a) => [
      `Help me work out where to look for improvements. Our ${a.measure}${a.change ? ` has changed ${a.change}` : " has fallen"}.`,
      "",
      a.landlord
        ? `1. Use where_to_look with measure ${a.measure} and landlord ${a.landlord}. If more than one landlord matches, ask me which. Show our figures for this measure by year, with the middle of the landlords we're compared with, and list any of our other results the tool says need attention, with its numbers and reasons. Use only its rule for what counts as a fall.`
        : `1. Use where_to_look for ${a.measure}. If I tell you my organisation, call it again with the landlord too, to show our figures and any other results that need attention, with the tool's numbers and reasons.`,
      "2. List the functions it says drive and influence the measure, drives first, with their codes, and say these are the model's judgement, not a formula.",
      "3. For the main functions, use get_model_item to see what else they touch, and information_flow for where records change hands, and say what typically goes wrong.",
      "4. Give the measures it says move with this one, and say this shows results that tend to go together across landlords, not cause and effect.",
      "5. Give its questions to ask our own data, with the data each needs, and say whether they've been reviewed, as the tool does. Then pick the five to ask our teams first, and say which are your own choice.",
      "6. Finish with its link to the Where to look page, so I can check it.",
      "",
      CODES,
    ].join("\n"),
  },
  {
    name: "change-in-the-law",
    title: "Get ready for a change in the law",
    description: "For compliance, operations and policy leads: what a change in law or regulation touches.",
    args: z.object({
      change: z.string().describe("The change, such as \"Awaab's Law phase 2\" or 'STAIRs'"),
    }),
    text: (a) => [
      `Help me prepare for ${a.change}.`,
      "",
      "1. Use the regulation tool to find its register entry, and summarise what's changing and when, with the date it was last checked and its source.",
      "2. List the functions and activities the model links to it, using get_model_item for the main ones.",
      "3. For each, say what we're likely to need to change: process, data, systems, training or communication with residents.",
      "4. Highlight any activities where the AI impact layer suggests a person should decide.",
      "5. If it sets a legal deadline that Housing clocks covers, say so, and use when_is_it_due rather than working out dates yourself.",
      "",
      `${CODES} This isn't legal advice, so tell me where to check the source.`,
    ].join("\n"),
  },
  {
    name: "choose-a-system",
    title: "Choose or replace a system",
    description: "For IT, digital and procurement teams: requirements for a system, from the model.",
    args: z.object({
      system: z.string().describe("The kind of system, such as 'a repairs system'"),
    }),
    text: (a) => [
      `Help me write requirements for ${a.system}.`,
      "",
      "1. Use search_model to find the services, requests and activities it would need to support, and list them with codes.",
      "2. Use get_model_item on the main functions to list the records (entities) they create, read and update, and information_flow for the handoffs with other teams.",
      "3. Note where the HACT data standard covers those records and where it doesn't.",
      "4. Turn this into a short requirements checklist I can use with suppliers.",
      "",
      CODES,
    ].join("\n"),
  },
  {
    name: "explain-how-we-work",
    title: "Explain how we work to someone new",
    description: "For induction, new board members and tenant panels: a part of a housing association, in plain English.",
    args: z.object({
      area: z.string().describe("The part of the organisation, such as 'how repairs work' or 'complaints'"),
      audience: z.string().optional().describe("Who it's for, such as 'a new board member' or 'a tenant panel'"),
    }),
    text: (a) => [
      `Explain ${a.area} to ${a.audience ?? "someone new to housing"}.`,
      "",
      "If it isn't clear which part of the organisation I mean, ask me first.",
      "Use search_model to find the services residents use, then get_model_item to explain the functions and activities behind them.",
      "Start from the services residents use, then explain the work behind them. Keep it under 400 words, in plain English, with no jargon.",
      "Include the codes so they can look things up in the atlas, and only codes the tools returned.",
    ].join("\n"),
  },
  {
    name: "where-ai-could-help",
    title: "Find where AI could help, safely",
    description: "For transformation and digital teams: where AI could help in one function area, and how carefully.",
    args: z.object({
      function_area: z.string().describe("A function area, such as '14 Complaints' or 'repairs'"),
    }),
    text: (a) => [
      `Look at ${a.function_area} for us.`,
      "",
      "1. Find the function area with search_model, then use get_model_item on its functions and activities. List the activities the AI impact layer marks as augment or automate, with their governance tier and suggested route.",
      "2. Group them into 'start here', 'scale with safeguards' and 'a person decides'.",
      "3. For the three best places to start, suggest what we'd need in place first: data, policy, people and testing.",
      "",
      `${CODES} Quote layer values exactly too.`,
    ].join("\n"),
  },
  {
    name: "where-information-gets-lost",
    title: "Find where information gets lost",
    description: "For data teams and service designers: the handoffs in one information flow.",
    args: z.object({
      flow: z.string().optional().describe("The journey, such as 'void to re-let'. Leave empty to choose from the list."),
    }),
    text: (a) => [
      a.flow ? `Look at the ${a.flow} journey in the Open Housing Operating Model's information model.` : "List the Open Housing Operating Model's information flows with information_flow, and ask me which to look at.",
      "",
      "1. Use information_flow for it. List each handoff between function areas, and which record changes hands.",
      "2. For each, describe what typically goes wrong: delay, missing detail, or re-keying.",
      "3. Suggest how to check each handoff in our own organisation, and what a good version looks like.",
      "",
      CODES,
    ].join("\n"),
  },
];

export function registerPrompts(server: McpServer) {
  for (const p of PROMPTS) {
    server.registerPrompt(p.name, { title: p.title, description: p.description, argsSchema: p.args }, (args: Record<string, unknown>) => ({
      messages: [{ role: "user" as const, content: { type: "text" as const, text: p.text(args as Record<string, string | undefined>) } }],
    }));
  }
}
