# Decisions and questions

This file records choices made where `SPEC.md` is silent, and questions for Richard. Newest milestone first.

## Questions for Richard

### Open

1. **Which placeholders count as personal data.** `get_update_wording` refuses values for `resident_name`, `address`, `reference` and `staff_name`, which name or locate a person. Other placeholders are free text (`issue`, `findings`, `complaint_summary` and others) and could hold personal details if someone typed them in. The tool description says not to, but the tool can't tell. Is that the right line, or should the tool refuse to fill in free-text placeholders too?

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
- **A London time is checked against London's own clock,** using `londonDate` and `londonClock` from `@openhousing/clocks`. The time that happens twice when the clocks go back is refused, with the two exact times to choose from. The time that never happens when they go forward is refused too. (Housing clocks' calculator reads them as the first time, and as GMT; the spec asks the connector to reject anything ambiguous.)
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
