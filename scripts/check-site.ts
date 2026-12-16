// pnpm site:check: checks the page in site/ in a real browser. Adapted from
// Housing updates' scripts/check-site.ts.
//
// - Runs axe-core's WCAG 2.2 AA checks on every page, in light and dark mode, at
//   1300px, 390px and 320px wide, and fails on any "serious" or "critical" problem
// - Fails if a page is wider than a 390px or 320px phone screen
// - Fails on any script error, or any link within the site that doesn't work
//
// Usage: pnpm site:check [--browser chromium|firefox|webkit]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit, type BrowserContextOptions } from "@playwright/test";

const SITE = fileURLToPath(new URL("../site/", import.meta.url));
const PAGES = ["index.html", "accessibility.html"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = [1300, 390, 320];
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2",
};

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const which = (arg("--browser") ?? "chromium") as "chromium" | "firefox" | "webkit";
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

// Serves site/ as Cloudflare does: a file, or 404.
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try {
    const body = await readFile(join(SITE, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

// The widest the page gets, with every part drawn (see the operating model's check_site.py).
// Passed as text: tsx adds a helper to named functions that the page doesn't have.
const WIDEST = `(async () => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const widest = document.documentElement.scrollWidth;
  window.scrollTo(0, document.documentElement.scrollHeight);
  await frame();
  return Math.max(widest, document.documentElement.scrollWidth);
})()`;
const BROKEN = `[...document.querySelectorAll("a[href^='#']")].map((a) => a.getAttribute("href").slice(1)).filter((id) => id && !document.getElementById(id))`;

type AxeResult = { violations: { id: string; impact: string | null; help: string; nodes: { target: string[] }[] }[] };
const problems: string[] = [];
const browser = await { chromium, firefox, webkit }[which].launch();

for (const scheme of ["light", "dark"] as const) {
  for (const width of WIDTHS) {
    const phone: BrowserContextOptions = width < 800 ? { hasTouch: true, ...(which === "firefox" ? {} : { isMobile: true }) } : {};
    // bypassCSP lets the check add axe-core; the pages themselves allow no scripts.
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, bypassCSP: true, ...phone });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("response", (r) => { if (r.url().startsWith(base) && r.status() >= 400) errors.push(`${r.url().slice(base.length)} gave ${r.status()}`); });
    for (const p of PAGES) {
      errors.length = 0;
      await page.goto(base + p);
      await page.evaluate("document.fonts.ready.then(() => true)");
      const label = `${p} (${scheme}, ${width}px)`;
      await page.addScriptTag({ content: axe });
      const res = (await page.evaluate(`axe.run(document, { runOnly: { type: "tag", values: ${JSON.stringify(TAGS)} }, resultTypes: ["violations"] })`)) as AxeResult;
      for (const v of res.violations) {
        if (v.impact === "serious" || v.impact === "critical") {
          problems.push(`${label}: ${v.help} [${v.id}], ${v.nodes.length} element(s), e.g. ${v.nodes.slice(0, 3).map((n) => n.target[0] ?? "?").join(", ")}`);
        }
      }
      if (width < 800) {
        const widest = (await page.evaluate(WIDEST)) as number;
        if (widest > width + 2) problems.push(`${label}: the page is ${widest}px wide, so it scrolls sideways on a phone`);
      }
      // Links within the page and to the other page must lead somewhere.
      const broken = (await page.evaluate(BROKEN)) as string[];
      problems.push(...broken.map((id) => `${label}: the link to #${id} goes nowhere`));
      problems.push(...errors.map((e) => `${label}: ${e}`));
    }
    await ctx.close();
  }
}
await browser.close();
server.close();

if (problems.length) {
  console.error(`${problems.length} problem(s) found:`);
  for (const m of [...new Set(problems)]) console.error(`  - ${m}`);
  process.exit(1);
}
console.log(`Site checks passed in ${which}: ${PAGES.length} pages, with axe in light and dark, at ${WIDTHS.join(", ")}px wide.`);
