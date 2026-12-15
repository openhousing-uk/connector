// Resources: whole files an app can attach for the assistant to read, from
// the same bundled data as the tools.
import { FAMILIES as RULE_FAMILIES, HAZARD_CATEGORIES, RULE_VERSIONS } from "@openhousing/legal-rules";
import { DELIVERY_RULES, FAMILIES as UPDATE_FAMILIES, PLANS, UPDATES } from "@openhousing/updates";
import type { McpServer } from "@modelcontextprotocol/server";
import { CLOCKS_NOTE, UPDATES_NOTE, VERSIONS } from "./about.js";
import { CLOCKS_SITE, UPDATES_SITE } from "./links.js";
import { DATA_VERSIONS, MODEL, MODEL_FOR_AI } from "./model/data.js";

const json = (value: unknown) => JSON.stringify(value, null, 2);

export const RESOURCES = [
  {
    name: "model-for-ai",
    uri: "openhousing://model-for-ai",
    title: "The Open Housing Operating Model, in one file for AI assistants",
    description: "The whole operating model in plain text: services, functions, activities, layers and the information model, as published (model-for-ai.md). Large: prefer the model tools for one question.",
    mimeType: "text/markdown",
    text: () => MODEL_FOR_AI,
  },
  {
    name: "clocks-rules",
    uri: "openhousing://clocks/rules",
    title: "Housing clocks: every rule",
    description: "Every version of every legal deadline rule Housing clocks uses (Awaab's Law, the Complaint Handling Code and STAIRs), with its law and sources, from @openhousing/legal-rules. For a deadline, use when_is_it_due.",
    mimeType: "application/json",
    text: () => json({
      source: "@openhousing/legal-rules",
      version: VERSIONS["@openhousing/legal-rules"],
      site: `${CLOCKS_SITE}/`,
      licence: "CC BY 4.0",
      ...CLOCKS_NOTE,
      families: RULE_FAMILIES,
      hazard_categories: HAZARD_CATEGORIES,
      rules: RULE_VERSIONS,
    }),
  },
  {
    name: "updates-plans",
    uri: "openhousing://updates/plans",
    title: "Housing updates: every plan",
    description: "Every update plan and update in Housing updates, with its timing, basis and sources, and the delivery rules, from @openhousing/updates. For one situation, use what_to_tell_residents.",
    mimeType: "application/json",
    text: () => json({
      source: "@openhousing/updates",
      version: VERSIONS["@openhousing/updates"],
      site: `${UPDATES_SITE}/`,
      licence: "CC BY 4.0",
      ...UPDATES_NOTE,
      families: UPDATE_FAMILIES,
      plans: PLANS,
      updates: UPDATES,
      delivery_rules: DELIVERY_RULES,
    }),
  },
  {
    name: "about",
    uri: "openhousing://about",
    title: "About the Open Housing connector",
    description: "What the connector is, the versions of the data it bundles, their licences, and the notes every answer carries.",
    mimeType: "text/markdown",
    text: () => [
      "# The Open Housing connector",
      "",
      "Looks things up in Open Housing's projects for social landlords in England, so an assistant can answer from them instead of guessing. Read-only. It never asks for, stores or sends personal data.",
      "",
      "## Data, and its versions",
      "",
      `- Housing clocks (legal deadlines): @openhousing/clocks ${VERSIONS["@openhousing/clocks"]}, rules from @openhousing/legal-rules ${VERSIONS["@openhousing/legal-rules"]}. CC BY 4.0. ${CLOCKS_SITE}/`,
      `- Housing updates (what to tell residents): @openhousing/updates ${VERSIONS["@openhousing/updates"]}. CC BY 4.0. ${UPDATES_SITE}/`,
      `- ${MODEL.meta.name} ${DATA_VERSIONS.operating_model.version}${DATA_VERSIONS.operating_model.tag ? ` (release ${DATA_VERSIONS.operating_model.tag})` : ""}. CC BY 4.0. ${MODEL.meta.site_url}`,
      "- Tenant Satisfaction Measures results: Regulator of Social Housing, under the Open Government Licence v3.0, as bundled in the operating model.",
      "",
      "## Not legal advice",
      "",
      `- Housing clocks: ${CLOCKS_NOTE.not_legal_advice} ${CLOCKS_NOTE.not_reviewed}`,
      `- Housing updates: ${UPDATES_NOTE.not_legal_advice} ${UPDATES_NOTE.not_reviewed}`,
      "- The operating model's layers are judgements for discussion, and its regulation layer isn't legal advice.",
      "",
      "Code: Apache License 2.0. https://github.com/openhousing-uk/connector",
    ].join("\n"),
  },
] as const;

export function registerResources(server: McpServer) {
  for (const r of RESOURCES) {
    server.registerResource(r.name, r.uri, { title: r.title, description: r.description, mimeType: r.mimeType }, async (uri) => ({
      contents: [{ uri: uri.href, mimeType: r.mimeType, text: r.text() }],
    }));
  }
}
