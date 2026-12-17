# The Open Housing connector

A small open source server that lets AI assistants look things up in [Open Housing](https://github.com/openhousing-uk)'s projects while they answer, instead of guessing. It uses the [Model Context Protocol](https://modelcontextprotocol.io) (MCP), which Claude, Microsoft Copilot, ChatGPT, VS Code and others support.

It never stores, sends or asks for personal data. It reads only Open Housing's own published data, and it can't change anything. Nothing it says is legal advice.

**Work in progress.** This is milestone 3 of [SPEC.md](SPEC.md): the tools, running on your own computer or hosted at `https://mcp.openhousing.org.uk/mcp` once it's deployed, with a page saying how to add it to each assistant (`site/`). It isn't on npm yet.

## The tools so far

- **`list_situations`**: what it understands, for Awaab's Law, the Complaint Handling Code and STAIRs.
- **`when_is_it_due`**: when a legal deadline falls, worked out by [Housing clocks](https://clocks.openhousing.org.uk).
- **`what_to_tell_residents`**: what to tell a resident, and by when, from [Housing updates](https://updates.openhousing.org.uk).
- **`get_update_wording`**: the wording for one update, for a text message, email or letter.
- **`search_model`** and **`get_model_item`**: the services, functions and activities of a housing association, with their codes, from the [Open Housing Operating Model](https://operating-model.openhousing.org.uk/), and what each of its layers says about them.
- **`what_drives_tsm`**: the work that drives and influences a Tenant Satisfaction Measure.
- **`tsm_results`**: a landlord's published Tenant Satisfaction Measures results, by year, with landlords like it.
- **`where_to_look`**: where to look when a Tenant Satisfaction Measures result isn't where you want it: the work that drives and influences a measure, questions to ask your own data, the measures that move with it, and which of a landlord's results need attention and why. The same answer as the operating model's [Where to look](https://operating-model.openhousing.org.uk/where-to-look.html) page.
- **`regulation`**: laws and regulation, what's changing, and the work they touch.
- **`information_flow`**: how records pass between teams, such as from a void to a re-let.

It also has four **resources** (the operating model in one file, Housing clocks' rules, Housing updates' plans, and about the connector) and six ready-made **prompts**, such as "A TSM result is falling".

Every answer carries the source, the version of the data and a link to the same answer on the Open Housing site, so a person can check it. See [docs/tools.md](docs/tools.md) for each tool's inputs and outputs.

## Try it on your own computer

You need Node 22 and pnpm.

```bash
pnpm install
pnpm build
pnpm inspect          # opens the MCP Inspector with the server
```

To add it to Claude Code, from this folder:

```bash
claude mcp add openhousing -- node "$(pwd)/dist/src/stdio.js"
```

## Working on it

```bash
pnpm check            # types, lint, unit tests, every golden test through the tools, and generated files up to date
pnpm build
pnpm docs:tools       # rewrites docs/tools.md after changing a tool
pnpm golden:fetch     # saves the golden test cases for the installed Housing clocks and Housing updates versions
pnpm data:fetch --tag v0.4.0   # bundles the operating model's files from that release
pnpm test:http        # every unit and golden test again, through the hosted server
pnpm dev:http         # the hosted server and page in Cloudflare's runtime, at http://localhost:8787
pnpm site:check       # the page's accessibility and phone checks (needs: pnpm exec playwright install chromium)
```

- Deadlines come only from [`@openhousing/clocks`](https://www.npmjs.com/package/@openhousing/clocks), and updates and wording only from [`@openhousing/updates`](https://www.npmjs.com/package/@openhousing/updates), at exact versions. If an answer looks wrong, raise it in [Housing clocks](https://github.com/openhousing-uk/housing-clocks/issues) or [Housing updates](https://github.com/openhousing-uk/housing-updates/issues).
- [docs/decisions.md](docs/decisions.md) records choices made where the spec was silent, and [docs/hosting.md](docs/hosting.md) how the hosted connector is set up and deployed.

## Licence

Code: Apache License 2.0. The data it bundles keeps its own licence (CC BY 4.0 for Housing clocks and Housing updates).
