// Every tool's definition, in the order they're listed. docs/tools.md is generated from these.
import { getUpdateWordingTool } from "./get-update-wording.js";
import { listSituationsTool } from "./list-situations.js";
import { whatToTellResidentsTool } from "./what-to-tell-residents.js";
import { whenIsItDueTool } from "./when-is-it-due.js";

export const TOOLS = [listSituationsTool, whenIsItDueTool, whatToTellResidentsTool, getUpdateWordingTool] as const;
