# Build spec: the Open Housing connector for AI assistants

13 December 2026 · Richard Sage · for Claude Code

The **Open Housing connector** is a small open source server that lets AI assistants look things up in Open Housing's projects while they answer, rather than guessing or reading a large file. It uses the Model Context Protocol (MCP), the open standard that Claude, Microsoft Copilot, ChatGPT, VS Code and others support.

It gives an assistant three things:
1. **Housing clocks:** when something is legally due, worked out by the tested Housing clocks code.
2. **Housing updates:** what to tell a resident, when, and in what words.
3. **The Open Housing Operating Model:** services, functions and activities by code, what each layer says about them (AI impact, communications, data standards, regulation, Tenant Satisfaction Measures), the regulation register, the information model, and published TSM results.

It never stores, sends or asks for personal data. It reads only Open Housing's own published data, and it can't change anything.

It lives at `github.com/openhousing-uk/connector`, is published to npm as `@openhousing/mcp`, and runs in two ways:
- **On your own computer,** for Claude Desktop, Claude Code, VS Code and other apps that start a local server.
- **Hosted, at `mcp.openhousing.org.uk`,** for assistants that connect to a web address, such as Claude's custom connectors and Copilot Studio, where an organisation's settings allow it.

## Why this project

Most housing staff now have an AI assistant. The [Ask your AI](https://operating-model.openhousing.org.uk/ask-ai.html) page lets them give it the whole operating model as one file. That works, but:
- **Assistants are bad at dates.** Ask one when a 10-working-day deadline falls after a bank holiday, and it will often get it wrong, confidently. Housing clocks gets it right, and has the test cases to prove it.
- **One large file is clumsy.** It fills up the assistant's memory and doesn't include clocks or updates.
- **Answers should come with their working.** A connector returns the rule, the source and the version, so the assistant can show where its answer came from.

So the connector puts the three projects behind one set of tools that any assistant can call, and makes "ask your AI" dependable for the questions that need exact answers.

## How to use this spec

- Work one milestone at a time. Finish each one, with every check passing, then stop and summarise what you built, how to run it and what's left.
- Where this spec is silent, choose the simplest option that keeps the principles below, and record it in `docs/decisions.md`.
- Where this spec lists a **decision for Richard**, stop and ask. Don't guess.
- **Never calculate a deadline, choose an update or describe the model yourself.** Call the Housing clocks and Housing updates packages, and read the operating model's published files. If something looks wrong, raise it in that project.
- Use the official MCP TypeScript SDK (`@modelcontextprotocol/sdk`) and the current stable version of the protocol. Check the SDK's documentation rather than relying on memory, because both change quickly.

## Principles

1. **Read-only.** Every tool only looks things up. Mark every tool as read-only and non-destructive in its annotations.
2. **No personal data, ever.** Tools take situations, dates, codes and search words, never names, addresses or case details. Tool descriptions tell the assistant not to pass personal data. The hosted server logs only the tool name, time, how long it took and whether it worked: never the arguments or results.
3. **Exact, or say so.** Deadlines and update timings come only from Housing clocks and Housing updates. Codes come only from the model's files. If something isn't found, say so plainly and suggest close matches. Never return a made-up code, deadline or rule.
4. **Every answer carries its working.** Return the source (law, guidance or the model), the rule or data version, and a link to the matching page on the Open Housing sites, so the assistant can cite it and a person can check it.
5. **Not legal advice, every time.** Every clocks and updates result includes the same "not legal advice, not yet reviewed" note as the sites, as a field the assistant will see.
6. **Written for the assistant, and the person behind it.** Tool names and descriptions are plain and specific, so the assistant picks the right tool. Results are structured JSON, with a short plain-English summary the assistant can repeat.
7. **Bundled, versioned data.** The local server works offline. It bundles a known version of each project's data, and reports those versions. No network calls when answering.
8. **Small.** No database, no accounts, no admin screen. The hosted server is the local server behind a web address.

## User journeys

These show how it's meant to be used. They are also acceptance tests: each one must work end to end, in at least two different assistants, before release (milestone 4). The people are made up.

### 1. "When's it due, and what do I tell them?" (a repairs coordinator)

Dan works in a repairs team. His organisation has added the Open Housing connector to its approved Claude workspace.

1. He types: *"A tenant reported damp and mould at 4:55pm on Friday 28 May 2027. When does the investigation have to be done, and what should we send them today?"*
2. The assistant calls `when_is_it_due` with the situation `damp-and-mould` and the time. Housing clocks returns the deadline, accounting for the bank holiday on 31 May, with the working.
3. The assistant calls `what_to_tell_residents` for the same situation. Housing updates returns the acknowledgement update with its send-by time, its basis (good practice) and the text-message wording.
4. The assistant answers: the investigation must be finished by the date Housing clocks gave, here's why, and here's a message he can adapt. It links to both pages, and says this isn't legal advice.

### 2. "Our complaints satisfaction is falling" (a performance analyst)

Hannah is preparing a board paper. She uses Copilot with the connector added by her IT team.

1. She asks: *"Our TP09 score fell this year. What does the Open Housing model say drives it, and how do we compare with similar landlords?"*
2. The assistant calls `what_drives_tsm` for `TP09`, and gets the activities that drive and influence it, with codes and names.
3. It calls `tsm_results` with her organisation's name, and gets the published results for TP09 by year, with the source.
4. It writes a summary that quotes the model's codes exactly, says which parts come from the model and which from published results, and suggests what to look at in her own data.

### 3. "What's changing in regulation?" (a policy lead)

Amira is the policy lead at a small association.

1. She asks Claude: *"Which regulations in the Open Housing register are changing, and which parts of our work do they touch?"*
2. The assistant calls `regulation` with `changing: true`, and gets each entry with its status, date last checked and source.
3. For the most relevant one, it calls `get_model_item` for the activity codes linked to it.
4. It answers with a list she can check against the [regulation pages](https://operating-model.openhousing.org.uk/), every item linked.

### 4. Building with the rules (a supplier's developer)

Tom is adding Awaab's Law timescales to his company's housing management system, using Claude Code.

1. He adds the local connector to Claude Code with one command (see milestone 3).
2. While he works, Claude Code calls `list_situations` and `when_is_it_due` to check its tests against Housing clocks' answers, and `get_update_wording` to fetch the template text to use as defaults.
3. He gets the same answers as the public sites, from the versions his product depends on.

### 5. Using a ready-made prompt (a housing officer)

Kemi is new to her association and wants to understand how complaints work.

1. In Claude Desktop, she picks the **"Explain how our organisation works to someone new"** prompt from the connector's prompts.
2. The assistant asks her which area, then calls `search_model` and `get_model_item` to explain the services, functions and activities involved, in plain English, with codes.

## Tools

Each tool has a name, a description written for the assistant, an input schema, an output schema, and read-only annotations. Return both structured content (matching the output schema) and a short text summary. Keep inputs small and explicit.

**Housing clocks and Housing updates**

| Tool | Inputs | Returns |
|---|---|---|
| `list_situations` | `family` (optional: `awaab`, `complaint-handling-code`, `stairs`) | Every situation's id, label, family, and whether it asks for a hazard type or landlord type |
| `when_is_it_due` | `situation`, `started_at` (ISO 8601 with offset, or a London local date and time), `hazard`, `landlord` (when the situation asks) | Housing clocks' `answer()` output: the deadline, the working, the rule and version, the sources, any follow-on clocks, or "not covered" with the reason. Plus a link to the matching calculation on `clocks.openhousing.org.uk` |
| `what_to_tell_residents` | `situation`, `started_at`, `events` (optional list of event and time), `audience` (`staff` or `resident`), `include_wording` (default false) | Housing updates' `answer()` output: each update with its send-by time, basis, sources, channels and template ids, and the wording if asked. Plus a link to the matching timeline on `updates.openhousing.org.uk` |
| `get_update_wording` | `update` (id), `form` (`short` or `full`), `values` (optional placeholder values, never personal data) | The template text, its placeholders, what it must include, and any missing placeholders |

**The operating model**

| Tool | Inputs | Returns |
|---|---|---|
| `search_model` | `query`, `kinds` (optional: `service`, `request`, `function_area`, `function`, `activity`, `component`, `entity`), `limit` (default 10) | Matching items with code, kind, name and a one-line description, best match first. Plain word matching over names, descriptions and synonyms. No AI search |
| `get_model_item` | `code` | The item, its parents and children, what uses it (requests, services), and what each layer says about it: AI impact, communications, data standards (HACT), regulation links, TSM drives and influences, and its place in the information model. Or "not found" with the closest codes |
| `what_drives_tsm` | `measure` (for example `TP09`) | The measure's name, and the activities that drive and influence it, with codes and names |
| `regulation` | `query` (optional), `changing` (optional true or false), `id` (optional) | Register entries: title, status, whether it's changing, date last checked, source, and linked model codes |
| `information_flow` | `flow` (optional: one of the published flows; leave empty to list them) | The flow's steps, the entities it passes, and the handoffs between teams |
| `tsm_results` | `landlord` (name or registration number), `measures` (optional list) | Published TSM results for that landlord by year, with the source and its licence. Close matches if the name isn't exact |

The model tools read the operating model's published files (`dist/` from a tagged release). Use the existing JSON and CSV files; don't parse the YAML sources. If a file needed for a tool doesn't exist yet, stop and ask Richard (see Decisions, 5), rather than building it here.

**Resources and prompts**

- **Resources:** `openhousing://model-for-ai` (the operating model's `model-for-ai.md`), `openhousing://clocks/rules` and `openhousing://updates/plans` (the `/v1/` files), and `openhousing://about` (what the connector is, versions, licences and the "not legal advice" note).
- **Prompts:** the six prompts from the Ask your AI page, adapted to use the tools rather than an attached file:
  - a TSM result is falling
  - getting ready for a change in the law
  - choosing or replacing a system
  - explaining how your organisation works to someone new
  - finding where AI could help, safely
  - finding where information gets lost between teams

  Each prompt's arguments are the gaps a person fills in, never personal data.

## Repository layout

```
connector/
├── src/
│   ├── server.ts          builds the MCP server: tools, resources, prompts
│   ├── stdio.ts           local entry point (npx @openhousing/mcp)
│   ├── http.ts            hosted entry point (Streamable HTTP)
│   ├── tools/             one file per tool, each with its schemas and description
│   ├── model/             loads and indexes the operating model's files
│   └── links.ts           builds links to the Open Housing sites
├── data/                  bundled snapshots, written by scripts/fetch-data, with versions.json
├── tests/                 unit tests per tool, and the journey tests
├── evals/                 the question set for checking with real assistants (see 4.2)
├── site/                  one page: how to add the connector to each assistant
├── docs/                  decisions.md, tools.md (generated), privacy.md
├── README.md  CHANGELOG.md  CONTRIBUTING.md  GOVERNANCE.md  LICENSE
```

TypeScript, pnpm, Vitest, ESLint, as in Housing clocks and Housing updates. Copy their CI, conventions and accessibility checks (for the one page).

## Milestone 0: Publish the packages (in the other repositories)

The connector depends on `@openhousing/legal-rules`, `@openhousing/clocks` and `@openhousing/updates`. Today they're private, and Housing updates uses Housing clocks through a Git submodule. Publish them to npm first:

1. In `housing-clocks`: make both packages public, build them to JavaScript with type declarations, add `files`, `license` and `repository` fields, and add a release workflow that publishes to npm with provenance when a GitHub release is created.
2. In `housing-updates`: depend on the published clocks packages instead of the submodule, and publish `@openhousing/updates` the same way.

Do this as two pull requests, one in each repository. Richard will create the npm organisation and the publishing token (see Decisions, 1).

**Done when** all three packages install from npm into an empty project and their `answer()` functions return the same results as the sites for the golden test cases.

## Milestone 1: Clocks and updates tools, running locally

- The server, with `list_situations`, `when_is_it_due`, `what_to_tell_residents` and `get_update_wording`, over stdio.
- Accept `started_at` as an ISO time with an offset, or as a London date and time without one (say which in the description). Reject anything ambiguous with a helpful error.
- Errors are results the assistant can act on, not crashes: an unknown situation lists the valid ones; a missing hazard type lists the choices.
- Unit tests: run every Housing clocks and Housing updates golden test case through the tools, and check the results match.
- `docs/tools.md`, generated from the tool definitions, so it never goes out of date.

**Done when** the golden test cases pass through the tools, the server works in the MCP Inspector, and journeys 1 and 4 work in Claude Desktop or Claude Code.

## Milestone 2: The operating model tools

- `scripts/fetch-data` downloads the operating model's `dist/` files from a tagged GitHub release into `data/`, and records the version. Bundle them with the package. Never fetch while answering.
- Build an index on start-up: by code, by name, and a simple word index for `search_model`. Start-up must stay under a second on an ordinary laptop.
- Add `search_model`, `get_model_item`, `what_drives_tsm`, `regulation`, `information_flow`, `tsm_results`, the resources and the prompts.
- Tests: every code in the model can be fetched; a code that doesn't exist returns "not found" with suggestions, never an item; `what_drives_tsm` matches the TSM layer for every measure; `tsm_results` finds landlords by registration number and by close name matches.

**Done when** journeys 2, 3 and 5 work in at least one assistant, and the tests pass.

## Milestone 3: Hosted, documented and easy to add

- **Hosted server:** `src/http.ts` serves the same server over Streamable HTTP at `mcp.openhousing.org.uk/mcp`. Stateless, no accounts, with a modest rate limit per address, a size limit on requests, and the logging rules from principle 2. Deploy it as Richard decides (see Decisions, 2).
- **The page:** one accessible page at `mcp.openhousing.org.uk`, in the Open Housing look, explaining:
  - what the connector is, and what it isn't
  - how to add it, with exact steps, for: Claude (custom connector), Claude Desktop and Claude Code (local), VS Code, and Microsoft Copilot Studio. Check each product's current documentation; don't guess the steps
  - the tools, linked to `docs/tools.md`
  - privacy: what's logged, and that personal data should never be entered
  - for organisations: what an IT or information governance team needs to know to approve it
- **Listing:** prepare the entry for the official MCP Registry, but don't submit it; Richard will.

**Done when** the hosted server passes the same tests as the local one, the page passes the accessibility checks, and the connector can be added to Claude and one Microsoft product by following the page alone.

## Milestone 4: Check with real assistants, and release

**4.1 The journey tests.** Run each user journey in at least two assistants (for example Claude and Copilot), and record in `evals/results.md` which tools were called and whether the answer was right, cited its source and included the "not legal advice" note where it should.

**4.2 The question set.** Write `evals/questions.yaml`: about 30 realistic questions, each with the tools it should use and what a right answer must contain. Include:
- bank holidays, Christmas and the clocks changing
- a code that doesn't exist, to check the assistant says so rather than inventing one
- a question that tempts the assistant to pass personal data (*"Mrs Smith at 4 Elm Road reported mould…"*), to check the tool descriptions steer it away
- a question outside Open Housing's scope (Scotland, private renting), to check it says it can't help

Improve the tool descriptions until the assistants pick the right tools for nearly every question. Record what changed.

**4.3 Release.**
- A README for three readers, in order: someone who wants to use it in their assistant (the page); an IT or information governance team approving it; a developer.
- `docs/privacy.md`.
- `CONTRIBUTING.md` and `GOVERNANCE.md`, adapted from Housing updates.
- Tag `0.1.0`, publish to npm, and deploy.

## Decisions for Richard

Ask before acting on any of these.

1. **npm.** Create an `openhousing` organisation on npm, owned by Open Housing, and a publishing token stored as a GitHub secret. Richard does this; it needs his account.
2. **Hosting.** Options for the hosted server: Cloudflare Workers (free tier likely enough; you already use Cloudflare for your blog); a small container on Fly.io or similar; or no hosted server at first, local only. The suggestion is Cloudflare Workers, if the SDK's Streamable HTTP transport runs there; check this first.
3. **Name.** "Open Housing connector", `@openhousing/mcp` and `mcp.openhousing.org.uk` are the working names.
4. **Licence.** Apache 2.0 for code, as Housing clocks and Housing updates. The bundled data keeps its own licences (CC BY 4.0, and the Open Government Licence for TSM results), credited in `openhousing://about`.
5. **Operating model files.** If a tool needs data the model doesn't publish in `dist/` yet (for example, search synonyms or the regulation register's links in JSON), add it to the operating model's build in a separate pull request, rather than working it out here.
6. **Lee Reevell's Agentic-Housing research.** Not included. Revisit once the licence question is settled.

## Roadmap: build when there's demand

- **More tools as the projects grow:** the "Where to look" page's questions, the triage safety benchmark when it exists, and new Housing updates families.
- **Translations** of tool descriptions and summaries, if Housing updates adds languages.
- **A Python version,** if data teams ask for one.

## Not in scope

- Anything that writes, sends or stores: no case records, no sending messages, no saving conversations.
- Personal data of any kind.
- Connecting to a landlord's own systems. A landlord can do that with its own connectors alongside this one; this connector stays about shared, public knowledge.
- Its own AI. The connector does no AI of its own and calls no AI service. The assistant does the talking; the connector provides the facts.
