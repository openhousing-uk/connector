# The Open Housing connector

A small open source server that lets AI assistants look things up in [Open Housing](https://github.com/openhousing-uk)'s projects while they answer, instead of guessing. It uses the [Model Context Protocol](https://modelcontextprotocol.io) (MCP), which Claude, Microsoft Copilot, ChatGPT, VS Code and others support.

It never stores, sends or asks for personal data. It reads only Open Housing's own published data, and it can't change anything. Nothing it says is legal advice.

**Work in progress.** This is milestone 1 of [SPEC.md](SPEC.md): the Housing clocks and Housing updates tools, running on your own computer. It isn't on npm yet.

## The tools so far

- **`list_situations`**: what it understands, for Awaab's Law, the Complaint Handling Code and STAIRs.
- **`when_is_it_due`**: when a legal deadline falls, worked out by [Housing clocks](https://clocks.openhousing.org.uk).
- **`what_to_tell_residents`**: what to tell a resident, and by when, from [Housing updates](https://updates.openhousing.org.uk).
- **`get_update_wording`**: the wording for one update, for a text message, email or letter.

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
```

- Deadlines come only from [`@openhousing/clocks`](https://www.npmjs.com/package/@openhousing/clocks), and updates and wording only from [`@openhousing/updates`](https://www.npmjs.com/package/@openhousing/updates), at exact versions. If an answer looks wrong, raise it in [Housing clocks](https://github.com/openhousing-uk/housing-clocks/issues) or [Housing updates](https://github.com/openhousing-uk/housing-updates/issues).
- [docs/decisions.md](docs/decisions.md) records choices made where the spec was silent.

## Licence

Code: Apache License 2.0. The data it bundles keeps its own licence (CC BY 4.0 for Housing clocks and Housing updates).
