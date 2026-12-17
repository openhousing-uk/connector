# Decisions and questions

This file records choices made where `SPEC.md` is silent, and questions for Richard. Newest milestone first.

## Questions for Richard

### Open

1. **The connector's mark.** A plug inside the house, its cable leaving through the gap in the outline (`site/brand/`). Is it right, and should it go into the Open Housing homepage repository's `brand/projects/`?

### Answered, 16 December 2026

- **The domain:** move the DNS for `openhousing.org.uk` from AWS Route 53 to Cloudflare, on the Free plan, so the Worker can use `mcp.openhousing.org.uk`. The existing `mcp` record, which points at GitHub Pages, isn't copied. The steps and the records are in `docs/hosting.md`.
- **Placeholders that describe the case are refused too.** `get_update_wording` used to refuse only `resident_name`, `address`, `reference` and `staff_name`. Free-text placeholders such as `issue`, `findings` and `complaint_summary` could still be filled in, and could hold personal details, such as a resident's health. Once the connector is hosted, those would reach Open Housing's server. The tool now fills in only an allowed list of 15 placeholders: the landlord's own details, dates, a visit's time window, the type of hazard and a job title. Everything else stays as a `{{placeholder}}`. The assistant fills in the case details itself, in its own reply, so they never leave the chat; names, addresses and references are left for the landlord's own system. A placeholder Housing updates adds later is refused until it's added to the list. This matches the spec's "never names, addresses or case details".
- **Peer comparison in `tsm_results`:** the median for landlords of the same type and size is the right comparison. It stays as it is.

### Answered, 14 December 2026

The six decisions in `SPEC.md`:
1. **npm:** the `openhousing` organisation exists. The packages are published with staged publishing and trusted publishing (see Housing clocks' `docs/decisions.md`, "Publishing to npm").
2. **Hosting:** Cloudflare Workers, if the SDK's Streamable HTTP transport runs there. It does: see "The MCP SDK" below. To confirm in milestone 3.
3. **Names:** as proposed: "Open Housing connector", `@openhousing/mcp`, `mcp.openhousing.org.uk`.
4. **Licence:** Apache 2.0 for code. Bundled data keeps its own licences.
5. **Operating model files:** a separate pull request there, if a tool needs data the model doesn't publish yet.
6. **Agentic-Housing:** not included.

And, from milestone 1:
- **Housing updates' "not legal advice" note:** Housing updates 0.1.2 exports it, as Housing clocks does. The connector uses 0.1.2: `what_to_tell_residents` gives the answer's own notes, and `get_update_wording` the exported ones, so they can't drift from the page. The golden test cases are unchanged from 0.1.1.

## Version 0.2.0: where_to_look

- **The same answer as the page, from the same data.** `where_to_look` gives the operating model's [Where to look](https://operating-model.openhousing.org.uk/where-to-look.html) page as a tool. Its rules are a line-for-line port of the page's code (`src/model/tsm-rules.ts`): who a landlord is compared with, its quarter, the middle of the group, what counts as a fall, and the order of its lists. The settings come from the published TSM layer: which direction is worse for each measure, the fall thresholds (3 percentage points, or 10% for a rate), the links, the questions and their review status, and the correlations (`layers/tsm-correlations.json`, now bundled).
- **The model publishes the questions from 0.5.1.** In 0.5.0, `layers/tsm.json` gave only the names of the questions and links files, so the questions reached the page but nothing else. A pull request there (openhousing-uk/open-housing-operating-model#48) publishes both, as agreed (SPEC.md, decision 5), and Richard chose to release it as 0.5.1 on 17 December 2026 rather than read the file from the repository.
- **Checked against the page itself.** `pnpm golden:page` opens the page in a browser, calls its own functions for every measure and for eight landlords (housing associations and councils of each size, the one with no size band, and some with shared owners), compared with all landlords, the same size band and the same type, and saves what it showed to `tests/golden/where-to-look.json`. The golden tests check the tool gives the same links, questions, correlations, lists, numbers, wording and table by year. `pnpm check` fails if the recording is from a different version of the model than the bundled data. Recording them found that the page called councils housing associations; that's fixed in 0.5.1, and here.
- **Compared with all landlords by default, as the page is.** `tsm_results`' peer median compares with landlords of the same type and size, as agreed. `where_to_look` gives the page's answer, so it compares with all landlords unless asked for the same size band or type (`compare_with`), and uses the latest year unless given another. It uses the tenants' figures, as the page does by default; the page's shared owners view isn't in the tool.
- **The "TSM result is falling" prompt** now starts with `where_to_look`, uses only its rule for a fall, and asks the assistant to repeat that the questions are a draft and that measures moving together isn't cause and effect.

## Milestone 3 decisions

### The hosted server

- **`src/http.ts` is the Worker; the handler is `src/hosted.ts`.** Cloudflare Workers treats every export of its entry file as an entry point, so the entry file exports only the Worker, and the tests use the handler directly.
- **The SDK's `createMcpHandler`,** stateless, with a fresh server for each request, as on your own computer. It answers older (2025) clients too. Answers are plain JSON, or an event stream for older clients; the tools never send progress messages.
- **It checks the address and the web page origin,** which the SDK leaves to the server. It answers only for `mcp.openhousing.org.uk` (`ALLOWED_HOSTS`), and refuses calls from web pages on other sites (`ALLOWED_ORIGINS`, empty). Assistants call it from their own servers or apps, which send no `Origin` header.
- **Requests over 64 KiB are refused.** The largest real request is well under 4 KiB.
- **The rate limit is 300 requests a minute for each address,** in each Cloudflare location, using Cloudflare's rate limiting binding. The spec asks for a modest limit per address, but many people can share one: everyone using Claude on the web reaches the server from Anthropic's addresses, and a landlord's staff often share one office address. Cloudflare's own documentation advises against limiting by address for this reason. 300 a minute still stops one address flooding the server. Cloudflare's limits are approximate.
- **The log is one line per request,** of a fixed shape (`LogLine`): the JSON-RPC method, the tool's name if it's one of ours (anything else is logged as "unknown", so nothing typed can reach the log), the time, how long it took and whether it worked. Cloudflare's per-request "invocation logs" are off, because they include request headers, and so the caller's address. Logpush is off. A test checks a distinctive value passed to a tool never reaches the log.
- **The same tests run through the hosted server.** `pnpm test:http` runs every unit and golden test again, with the test client connected over HTTP to the hosted handler, in the same process. `tests/http.test.ts` checks the hosted server's own rules. The server was also run in Cloudflare's own runtime with `wrangler dev`, and every tool called over real HTTP (`scripts/smoke-http.ts`).
- **Wrangler needs Node 22.19 or later.** The project still asks for Node 22.

### Hosting

- **The domain's DNS is on AWS Route 53,** and a Worker can only use `mcp.openhousing.org.uk` if Cloudflare runs the domain's DNS, or on Cloudflare's Business plan. See "Questions for Richard" and `docs/hosting.md`.
- **Deploying is by hand,** with the Deploy workflow on `main`, which runs every check first and calls every tool at the live address afterwards. It needs two secrets in GitHub's settings.

### The page

- **Plain HTML in `site/`, with no build step and no scripts.** Cloudflare serves it from the same Worker. The Open Housing look (`openhousing.css`) and fonts are copied unchanged from Housing updates.
- **The connector's own mark:** the open-outline house with a plug inside, its cable leaving through the gap in the outline. Drawn in the same colours as the other projects' marks, as `brand/projects/README.md` in the Open Housing homepage repository asks. It isn't in that repository yet. See "Questions for Richard".
- **The steps for each assistant** come from each product's own documentation, read on 16 December 2026: Claude's help centre (custom connectors and local servers), Claude Code's documentation, VS Code's, and Microsoft Learn's for Copilot Studio. Each section links to them. VS Code is moving its settings file, and its old `.vscode/mcp.json` stops working in February 2027, so the page gives its guided "MCP: Add Server" steps instead of a file. Microsoft's documentation gives no way for people to add a connector to Microsoft 365 Copilot by its address, so the page says to use a Copilot Studio agent.
- **Running it on your own computer** needs the npm package, which is milestone 4's, so the page says those steps work from version 0.1.0. Remove that note when it's released.
- **`pnpm site:check`** runs axe-core's WCAG 2.2 AA checks on both pages in light and dark mode at 1300, 390 and 320 pixels wide, checks neither page is wider than a phone, and checks every link within the page leads somewhere. It runs in CI in Chromium.

### The MCP Registry

- **`server.json`** lists the hosted address and the npm package, named `io.github.openhousing-uk/connector`. It's valid against the registry's 2025-12-11 schema (checked with that schema on 16 December 2026), and a test keeps it in step with `package.json` and `wrangler.jsonc`. It isn't submitted: see `docs/hosting.md`.
- **The name is GitHub-based,** not `uk.org.openhousing/connector`, because GitHub-based names need no DNS record or key. Publishing to an organisation's name needs an owner's token, as `docs/hosting.md` says.

## Milestone 2 decisions

### The operating model's files

- **A release didn't have them all.** Each operating model release attached only the four core CSV and JSON files. The tools also need the layers, the information model, the TSM results and `model-for-ai.md`, which the model's build already makes. As agreed (SPEC.md, decision 5), a pull request there (openhousing-uk/open-housing-operating-model#41) attaches everything in `dist/` to each release as `open-housing-operating-model-dist.zip`. It also makes the TSM results file say where its figures come from, under what licence, and what its packed fields mean (each result's part, such as "Stage one", and unit, and each tenure).
- **`pnpm data:fetch --tag <release>`** saves the files the tools use into `data/operating-model/`, and records the release and each file's checksum in `data/versions.json`. `pnpm check` fails if a file has changed, or if the data didn't come from a release. `--from <folder>` reads a local build instead, for trying out a change before it's released.
- **The bundled data is the operating model's `v0.4.0` release** (16 December 2026). The first `v0.4.0` release's files still said 0.3.0, because the model's version hadn't been updated first, so `pnpm data:fetch` now refuses a release whose files give a different version from its tag. The model's release workflow now checks the same thing (openhousing-uk/open-housing-operating-model#42), and the release was re-made.
- **Markdown and CSV are saved as JSON** (the text, or the rows), so every file is imported the same way. Nothing is read from disk or fetched when answering, and the same imports will work on Cloudflare Workers in milestone 3.
- **Start-up** builds every index in about a fifth of a second. A test checks it stays under one: the fastest of three runs, after one that compiles the TypeScript. A single run on GitHub's machines once took just over a second, while compiling and running alongside the other tests.

### The tools

- **Codes are the model's own:** S08, S08.4, 11, 11.2, 11.2.3. Components and records (entities) have ids, not codes, and one id (`case`) is both, so the tools write them as `component:<id>` and `entity:<id>`. A bare id works when only one has it.
- **"Not found" never returns an item.** It gives up to five real codes: the nearest parent, codes a character or two different, and, for words, the best search matches.
- **`search_model`** matches words in names and descriptions, with simple endings taken off ("repairs" finds "repair"). The model has no synonyms yet, and activities have names but no descriptions, so search can only be as good as those. No AI search, as the spec says.
- **`get_model_item`** gives a function's or area's layer values as counts across its activities (for example, how many it marks "automate"), because layers apply to activities. Each value has its field's name and the layer's caveat.
- **`what_drives_tsm`** lists activities, grouped by function. The model doesn't link TP01 to particular work, and the answer says so, in the model's words.
- **`regulation`**: "changing" means a change dated today or later, in London, worked out when asked, rather than on the date the bundled copy was built, so it doesn't go stale between releases. A change dated only to a month or a year counts until that month or year is over. Each answer says it isn't legal advice.
- **`tsm_results`** finds a landlord by registration number, exact name, or words only one landlord's name has (and says so, to check). Otherwise it lists close matches and never guesses. Tenure is labelled as the Regulator's data has it.
- **`tsm_results` also gives a peer median:** the median for landlords of the same type and size in the same published data, worked out by the connector. Journey 2 asks "how do we compare with similar landlords?", and the spec's tool returns only one landlord's results. Each answer says the median is the connector's own calculation, and repeats the Regulator's cautions about comparing. Richard confirmed this is the right comparison on 16 December 2026.
- **Links to the atlas** open a service at its own entry (`#S08`), a layer (`?layer=tsm`) or a landlord's results (`?layer=tsm&landlord=L4240`). The atlas can't yet open at a function or activity, so those link to the atlas itself.

### Resources and prompts

- **The four resources** come from the same bundled data as the tools: `model-for-ai.md`; Housing clocks' rules, from `@openhousing/legal-rules`; Housing updates' plans, from `@openhousing/updates`; and about the connector. The clocks and updates resources are the packages' data (as on the sites' `/v1/` pages), with the version and the "not legal advice" notes.
- **The six prompts** are the operating model's "Ask your AI" prompts, adapted to call the tools. Their arguments are the gaps a person fills in, such as a measure or a part of the organisation, never personal data.

### Journeys

- **Journeys 2, 3 and 5 are tests** (`tests/journeys.test.ts`), step by step, as an assistant would call the tools.
- **Run in Claude Code** (2.1.325) on 15 December 2026, with only this server attached and the bundled data from a local build of the operating model, which differs from the `v0.4.0` release only in its version and dates:
  - **Journey 2** ("Our TP09 score fell this year… We're A2Dominion"): it called `what_drives_tsm` and `tsm_results`. It gave the drivers and influences with exact codes, the Regulator's figures for both years by tenure, the peer median (saying the connector worked it out), the source links and the cautions about comparing. It kept the model's judgement apart from its own suggestions.
  - **Journey 3** ("Which regulations… are changing, and which parts of our work do they touch?"): one call to `regulation` with `changing: true` gave all 12 entries, with dates, certainty, the functions they touch, when each was checked, the source, and "not legal advice". It didn't need `get_model_item`, because each entry already names its functions. It noticed one entry has no source link, and said to check it.
  - **Journey 5**: all six prompts appear as commands in Claude Code. "explain-how-we-work" for complaints led to `search_model`, then `get_model_item` for S28, 14, 14.1, 14.2, 14.4 and 14.5. It wrote a plain-English guide from the service to the activities, quoting only codes the tools returned, and asked whether a staff complaints service (S38) was meant instead.
- The full record of every journey in two assistants is milestone 4's.

## Milestone 1 decisions

### The MCP SDK

- **SDK v2, `@modelcontextprotocol/server`, not `@modelcontextprotocol/sdk`.** The spec names `@modelcontextprotocol/sdk` but also says to use the current stable SDK and protocol, and to check the documentation. As of 14 December 2026 the SDK's own README calls v2 "the stable release line", implementing the 2026-07-28 protocol. `@modelcontextprotocol/sdk` is v1, "the maintenance line", which will get bug and security fixes until early 2027 but won't support the 2026-07-28 protocol. v2 also serves 2025-era clients, so older assistants still work.
- **Tools are defined with zod v4 schemas** (`zod/v4`), as the SDK's documentation does. The SDK checks each result against the tool's output schema before sending it.
- **Workers:** v2's `createMcpHandler` returns a `{ fetch }` handler "the shape Cloudflare Workers, Deno, and Bun expect", built on web-standard requests and responses, with no Durable Objects needed for a server without sessions. So Cloudflare Workers looks right for milestone 3. The SDK's documentation says the handler doesn't check the `Host` or `Origin` headers itself, so the hosted server must add that.
- **Local entry point:** `serveStdio(createServer)`, from `@modelcontextprotocol/server/stdio`. Nothing else may write to stdout; ESLint allows only `console.error` in `src/stdio.ts`.
- **Tests** connect a real MCP client (`@modelcontextprotocol/client`) to the server in memory, and one test starts the server as a separate process over stdio, as an app does.

### The tools

- **Inputs and outputs as the spec's table,** with these additions:
  - `what_to_tell_residents` also takes `hazard` and `landlord`, because some situations need them (the planner refuses without them).
  - Every answer has `link`, `not_legal_advice`, `not_reviewed` (null once a reviewer has checked it), `notes` and `versions` (the exact package versions the answer came from).
  - Family ids are Housing clocks' own: `awaab`, `complaint` and `stairs`. The spec's table says `complaint-handling-code`.
- **Answers are the packages' own `answer()` output,** with those fields added. The connector works out no deadline, update or wording itself. Output schemas list the fields every answer has, and allow the packages' other fields through, so a new field in a package doesn't break the connector.
- **Each result has a short summary** for the assistant to repeat: the deadline or updates, the link and the "not legal advice" note.
- **`audience`** in `what_to_tell_residents`: `staff` gives each update's label; `resident` gives its resident label, the resident's link (`view=resident`, as the page does) and, with `include_wording`, the resident explainer instead of the messages.
- **`include_wording` false** keeps each update's template ids, so the assistant can call `get_update_wording`.
- **No delivery preferences.** The spec's inputs don't include a resident's preferred channel or quiet hours, so `deliver()` isn't used, and the Housing updates golden tests' delivery checks stay with Housing updates. The connector checks every case's updates, order, send-by times and "not needed" updates.
- **`get_update_wording`** uses the update's version in force today, or the latest if none is in force yet. It returns every template for the update (some have more than one), only the placeholders the text uses, and what the message must include.
- **When the law doesn't apply,** `what_to_tell_residents` takes the explanation from Housing clocks, as the Housing updates page does.
- **A hazard or landlord a situation doesn't need is ignored,** and the answer says so in `notes`, rather than refusing.

### Times

- **`started_at` (and each event's times) can be an exact time with an offset,** such as `2027-05-28T16:55:00+01:00` or `...Z`, **or a London date and time with no offset,** such as `2027-05-28T16:55`. The tool descriptions say which.
- **A London time is read with `londonInstants` from `@openhousing/clocks`** (from 0.1.2, added for the connector), which gives every moment a London date and time names: one, two or none. The time that happens twice when the clocks go back is refused, with the two exact times to choose from. The time that never happens when they go forward is refused too. (Housing clocks' calculator reads them as the first time, and as GMT; the spec asks the connector to reject anything ambiguous.)
- **A date without a time is refused,** because some deadlines are counted in hours.
- **"From now"** in Housing clocks' answer uses the real time. Tests fix it at 12:00 UTC on 11 December 2026, as Housing clocks' tests do.

### Links

- **Each answer links to the same calculation or timeline** on clocks.openhousing.org.uk or updates.openhousing.org.uk, using the sites' own share-link format (London date and time to the minute). Seconds in a start time aren't in the link.
- **The second 1:30am.** When the clocks go back, a time in the second (GMT) run of the repeated hour can't be shown by either site: their links and forms carry London time only, and read it as the first (BST) run. The answer is still for the exact time given, and it says in `notes` that the link opens at the first time. Found while testing journey 4 in Claude Code. It may be worth Housing clocks' calculator accepting it (for example, keeping an offset given in a link) one day; it's rare.

### Golden tests

- **The cases come from the published releases.** `pnpm golden:fetch` saves each project's `golden-tests.json` from the GitHub release matching the installed package version, into `tests/golden/`, with its source. `pnpm check` fails if the saved cases are for a different version, so a version bump fetches the new cases too.
- **All 76 Housing clocks cases and 34 Housing updates cases pass through the tools.** I checked the tests catch a real mistake: shifting every time by an hour fails 18 cases.

### Journeys

- Journeys 1 and 4 ran in Claude Code (2.1.325), started with only this server attached, on 14 December 2026. Both used the right tools and gave Housing clocks' answers, the sources, the links and the "not legal advice" note. In journey 1 the assistant first guessed a placeholder name; the error listed the real ones and it corrected itself. In journey 4 it hit the ambiguous 1:30am, and the error led it to give both readings as separate test cases. The full record of journeys in two assistants is milestone 4's `evals/results.md`.

### Other

- **The package stays `private` until milestone 4,** when it's released. It's set up as `@openhousing/mcp` with a `openhousing-mcp` command, for `npx`.
- **No network, file access or clock reads when answering.** ESLint blocks them in the tool code; the time comes from the server's `now()`.
- **`minimumReleaseAgeExclude`** lists the exact Open Housing package versions, because pnpm won't install a package less than a day old otherwise.
