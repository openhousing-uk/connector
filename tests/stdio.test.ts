// The local server as an app starts it: a separate process, talking over stdio.
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, it } from "vitest";

it("starts over stdio, lists its tools and answers a call", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const transport = new StdioClientTransport({ command: `${root}node_modules/.bin/tsx`, args: [`${root}src/stdio.ts`], cwd: root, stderr: "pipe" });
  const client = new Client({ name: "stdio-test", version: "1.0.0" });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(10);
    const r = await client.callTool({ name: "when_is_it_due", arguments: { situation: "stage-1-complaint", started_at: "2027-01-11T10:15" } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as { status: string }).status).toBe("due");
  } finally {
    await client.close();
  }
}, 20_000);
