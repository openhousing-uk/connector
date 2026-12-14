#!/usr/bin/env node
// The local entry point: `npx @openhousing/mcp`, started by Claude Desktop,
// Claude Code, VS Code and other apps. stdout is the protocol channel, so
// anything else goes to stderr.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";

const handle = serveStdio(() => createServer(), { onerror: (e) => console.error(e) });
const stop = () => void handle.close().then(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
