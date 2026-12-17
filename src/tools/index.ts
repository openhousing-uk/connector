// Every tool's definition, in the order they're listed. docs/tools.md is generated from these.
import { getModelItemTool } from "./get-model-item.js";
import { getUpdateWordingTool } from "./get-update-wording.js";
import { informationFlowTool } from "./information-flow.js";
import { listSituationsTool } from "./list-situations.js";
import { regulationTool } from "./regulation.js";
import { searchModelTool } from "./search-model.js";
import { tsmResultsTool } from "./tsm-results.js";
import { whatDrivesTsmTool } from "./what-drives-tsm.js";
import { whatToTellResidentsTool } from "./what-to-tell-residents.js";
import { whereToLookTool } from "./where-to-look.js";
import { whenIsItDueTool } from "./when-is-it-due.js";

export const TOOLS = [
  listSituationsTool, whenIsItDueTool, whatToTellResidentsTool, getUpdateWordingTool,
  searchModelTool, getModelItemTool, whatDrivesTsmTool, regulationTool, informationFlowTool, tsmResultsTool, whereToLookTool,
] as const;
