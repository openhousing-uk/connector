// Builds the Open Housing connector's MCP server. The same server runs on your
// own computer (src/stdio.ts) and, from milestone 3, hosted.
import { McpServer } from "@modelcontextprotocol/server";
import { VERSIONS } from "./about.js";
import { registerPrompts } from "./prompts.js";
import { registerResources } from "./resources.js";
import { registerGetModelItem } from "./tools/get-model-item.js";
import { registerGetUpdateWording } from "./tools/get-update-wording.js";
import { registerInformationFlow } from "./tools/information-flow.js";
import { registerRegulation } from "./tools/regulation.js";
import { registerSearchModel } from "./tools/search-model.js";
import { registerTsmResults } from "./tools/tsm-results.js";
import { registerWhatDrivesTsm } from "./tools/what-drives-tsm.js";
import { registerListSituations } from "./tools/list-situations.js";
import { registerWhatToTellResidents } from "./tools/what-to-tell-residents.js";
import { registerWhenIsItDue } from "./tools/when-is-it-due.js";

export { VERSIONS };
export { TOOLS } from "./tools/index.js";

export const SERVER_NAME = "openhousing";
/** The connector's own version. Kept in step with package.json by the tests. */
export const SERVER_VERSION = "0.0.0";

export type ServerOptions = {
  /** The time now, for "3 working days from now". Tests pass a fixed time. */
  now?: () => Date;
};

export const INSTRUCTIONS = [
  "The Open Housing connector looks up shared, public knowledge for social landlords in England.",
  "Use when_is_it_due for any legal deadline (Awaab's Law, the Complaint Handling Code, STAIRs) instead of working out dates yourself,",
  "and what_to_tell_residents and get_update_wording for what to tell a resident and when.",
  "For how a housing association works, use the Open Housing Operating Model tools: search_model and get_model_item for services, functions and activities, with their codes;",
  "what_drives_tsm and tsm_results for Tenant Satisfaction Measures; regulation for laws and what's changing; information_flow for handoffs between teams.",
  "Quote codes exactly, and never make one up. Never pass personal data to these tools. Repeat each answer's not_legal_advice note, and give its link so a person can check it.",
].join(" ");

export function createServer(options: ServerOptions = {}): McpServer {
  const now = options.now ?? (() => new Date());
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  registerListSituations(server);
  registerWhenIsItDue(server, now);
  registerWhatToTellResidents(server, now);
  registerGetUpdateWording(server, now);
  registerSearchModel(server);
  registerGetModelItem(server);
  registerWhatDrivesTsm(server);
  registerRegulation(server, now);
  registerInformationFlow(server);
  registerTsmResults(server);
  registerResources(server);
  registerPrompts(server);
  return server;
}
