// Calls a running hosted server over real HTTP, as an assistant would: lists
// everything and calls each tool once. Usage: tsx scripts/smoke-http.ts <url>
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const url = process.argv[2] ?? "http://localhost:8787/mcp";
const client = new Client({ name: "smoke-test", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));

const calls: [string, Record<string, unknown>][] = [
  ["list_situations", {}],
  ["when_is_it_due", { situation: "stage-1-complaint", started_at: "2027-05-28T16:55" }],
  ["what_to_tell_residents", { situation: "stage-1-complaint", started_at: "2027-05-28T16:55" }],
  ["get_update_wording", { update: "complaint.stage1.acknowledge", values: { landlord_name: "Example Homes" } }],
  ["search_model", { query: "complaints" }],
  ["get_model_item", { code: "S28" }],
  ["what_drives_tsm", { measure: "TP09" }],
  ["tsm_results", { landlord: "A2Dominion", measures: ["TP09"] }],
  ["regulation", { changing: true }],
  ["information_flow", {}],
];
let failed = 0;
const tools = (await client.listTools()).tools.map((t) => t.name);
console.log(`${tools.length} tools, ${(await client.listResources()).resources.length} resources, ${(await client.listPrompts()).prompts.length} prompts`);
for (const [name, args] of calls) {
  const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
  if (r.isError) failed++;
  console.log(`${r.isError ? "FAILED" : "ok    "} ${name}: ${(r.content[0]?.text ?? "").split("\n")[0]!.slice(0, 90)}`);
}
const about = await client.readResource({ uri: "openhousing://about" });
console.log(`ok     resource openhousing://about: ${String((about.contents[0] as { text?: string }).text).length} characters`);
await client.close();
process.exit(failed ? 1 : 0);
