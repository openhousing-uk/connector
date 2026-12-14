// Tool results: structured JSON for the assistant, and a short plain-English
// summary it can repeat. Problems come back as results the assistant can act
// on (isError), never as crashes.
import type { CallToolResult } from "@modelcontextprotocol/server";

export function answered<T extends Record<string, unknown>>(summary: string, structured: T): CallToolResult & { structuredContent: T } {
  return { content: [{ type: "text", text: summary }], structuredContent: structured };
}

/** A problem the assistant can fix and try again: what's wrong, and the valid choices if there are some. */
export function problem(message: string, details: Record<string, unknown> = {}): CallToolResult {
  const extra = Object.keys(details).length ? `\n\n${JSON.stringify(details, null, 2)}` : "";
  return { content: [{ type: "text", text: `${message}${extra}` }], isError: true };
}

/** Every tool only looks things up. */
export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

/** Said in every tool description that takes free text or times. */
export const NO_PERSONAL_DATA =
  "Never pass personal data: no names, addresses, case references or details of what happened to someone. Describe the situation and give dates and times only.";
