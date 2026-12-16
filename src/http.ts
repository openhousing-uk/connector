// The hosted entry point, on Cloudflare Workers, at mcp.openhousing.org.uk/mcp.
// Workers serves the page in site/ itself and passes every other request here.
// Workers treats each export of this file as an entry point, so the handler
// lives in src/hosted.ts.
import { createHttpHandler, type Env } from "./hosted.js";

const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

// One handler per Worker instance; each request still gets a fresh MCP server.
let handler: ReturnType<typeof createHttpHandler> | undefined;

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    handler ??= createHttpHandler({ allowedHosts: list(env.ALLOWED_HOSTS), allowedOrigins: list(env.ALLOWED_ORIGINS), limiter: env.LIMITER });
    return handler(request);
  },
};
