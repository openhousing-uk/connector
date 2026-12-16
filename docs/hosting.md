# Hosting the connector

The hosted connector is one Cloudflare Worker, `openhousing-mcp`, set up in `wrangler.jsonc`. It serves the page in `site/` at `https://mcp.openhousing.org.uk/`, and the MCP server (`src/http.ts`) at `https://mcp.openhousing.org.uk/mcp`.

Everything here needs someone with access to Open Housing's Cloudflare account, its GitHub settings or its domain. Claude Code doesn't do these.

## 1. The domain

A Worker can only use `mcp.openhousing.org.uk` as a custom domain if Cloudflare runs the DNS for `openhousing.org.uk`. It's on AWS Route 53 at the moment. The choices, from [Cloudflare's documentation](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) and [its zone setups](https://developers.cloudflare.com/dns/zone-setups/):

| Choice | Cost | What changes |
|---|---|---|
| **Move the domain's DNS to Cloudflare** (a "full" setup) | Free | Every record for `openhousing.org.uk` moves to Cloudflare, and the domain's nameservers change at the registrar. The GitHub Pages sites keep working if their records are copied across exactly. |
| Keep Route 53, and send only `mcp.` to Cloudflare (a "partial" setup) | Business plan | Nothing else changes. |
| Use the Worker's own `workers.dev` address for now | Free | The page and the connector's address would be on a `workers.dev` address, not `openhousing.org.uk`. |

**Done 16 December 2026: the DNS for `openhousing.org.uk` is on Cloudflare,** on the Free plan, in Richard's Cloudflare account. The domain is registered through AWS (Route 53 Domains), so that's where its nameservers were changed. The Route 53 hosted zone is kept, unused, as a way back.

These are every record in the Route 53 zone on 16 December 2026, checked against the Route 53 console: 12 records, of which the NS and SOA records aren't copied, because Cloudflare makes its own.

| Name | Type | Value | In Cloudflare |
|---|---|---|---|
| `openhousing.org.uk` | A | `185.199.108.153`, `.109.153`, `.110.153`, `.111.153` | Copy. DNS only (grey cloud) |
| `openhousing.org.uk` | AAAA | `2606:50c0:8000::153`, `8001::153`, `8002::153`, `8003::153` | Copy. DNS only |
| `openhousing.org.uk` | TXT | `v=spf1 -all` | Copy |
| `_dmarc.openhousing.org.uk` | TXT | `v=DMARC1; p=reject;` | Copy |
| `_github-pages-challenge-openhousing-uk.openhousing.org.uk` | TXT | GitHub's verification code | Copy exactly, or GitHub's domain verification fails |
| `www`, `clocks`, `updates`, `operating-model` | CNAME | `openhousing-uk.github.io` | Copy. DNS only |
| `mcp` | CNAME | `openhousing-uk.github.io` | **Don't copy.** Cloudflare can't attach the Worker to a name with a CNAME record. Nothing is served there now. |

The SPF and DMARC records say the domain sends no email, and there are no MX records, so moving the DNS doesn't affect email.

To move it:
1. In Cloudflare, add the site `openhousing.org.uk` on the Free plan. Cloudflare reads the existing records.
2. Check them against the table and the Route 53 export. Set every GitHub Pages record to "DNS only" (grey cloud): if Cloudflare proxies them, GitHub Pages can't renew their certificates. Delete the `mcp` record if Cloudflare copied it.
3. At the domain's registrar, change the nameservers from the four `awsdns` ones to the two Cloudflare gives you. Leave the Route 53 zone in place until the move has finished, so nothing breaks while the change spreads (up to two days).
4. Once Cloudflare says the site is active, check `https://openhousing.org.uk/` and the three project sites still open, and that GitHub's Pages settings still show the domain as verified.
5. Then deploy (below). Cloudflare creates `mcp.openhousing.org.uk` and its certificate.

## 2. Cloudflare and GitHub

1. In Cloudflare, create an API token from the "Edit Cloudflare Workers" template, limited to Open Housing's account (and the `openhousing.org.uk` zone, once it's there).
2. In the connector's GitHub settings, under Secrets and variables, then Actions, add:
   - `CLOUDFLARE_API_TOKEN`: the token
   - `CLOUDFLARE_ACCOUNT_ID`: the account's ID, from the Workers page in Cloudflare
3. Check the Workers Free plan includes the rate limiting binding. Cloudflare's page on it doesn't say. If it doesn't, remove the `ratelimits` entry from `wrangler.jsonc`, and `src/hosted.ts` skips the limit.

## 3. Deploying

Run the **Deploy** workflow (Actions, then Deploy, then Run workflow) on `main`. It runs every check first, then `wrangler deploy`.

The first time, Cloudflare creates the Worker and, if the domain is on Cloudflare, `mcp.openhousing.org.uk` and its certificate.

To check it worked:

```bash
pnpm exec tsx scripts/smoke-http.ts https://mcp.openhousing.org.uk/mcp
```

It lists the tools, resources and prompts, and calls each tool once.

To try it on the `workers.dev` address first, add that address to `ALLOWED_HOSTS` in `wrangler.jsonc`.

## What's logged

- One line per request: the method, the tool's name if it's one of the connector's, the time, how long it took and whether it worked (`LogLine` in `src/hosted.ts`). Never what was asked or answered.
- Cloudflare's own per-request logs are off (`invocation_logs: false`), because they include request headers, and so the caller's address.
- Workers Logs keeps logs for up to 7 days. Logpush is off.
- The rate limiter is keyed by the caller's address, which Cloudflare's limiter holds only to count requests.

## The MCP Registry

`server.json` is the connector's entry for the [official MCP Registry](https://github.com/modelcontextprotocol/registry). It lists both the hosted address and the npm package, so submit it when version 0.1.0 is on npm (milestone 4). Its name, `io.github.openhousing-uk/connector`, matches `mcpName` in `package.json`, which the registry uses to check the npm package is ours.

To submit it, as an owner of the `openhousing-uk` organisation on GitHub:
1. Install `mcp-publisher` (`brew install mcp-publisher`).
2. Run `mcp-publisher validate` in the repository.
3. Sign in with `mcp-publisher login github --token <token>`, using a fine-grained personal access token with only "Organization permissions, Members, Read-only". The registry's ordinary `mcp-publisher login github` can't yet publish to an organisation's name.
4. Run `mcp-publisher publish`.

The registry is in preview, so check [its quickstart](https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx) first.
