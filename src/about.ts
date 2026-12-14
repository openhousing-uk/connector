// What every answer carries: the versions of the data it came from, and the
// "not legal advice" notes the sites show.
import clocksPackage from "@openhousing/clocks/package.json" with { type: "json" };
import rulesPackage from "@openhousing/legal-rules/package.json" with { type: "json" };
import updatesPackage from "@openhousing/updates/package.json" with { type: "json" };
import { NOT_LEGAL_ADVICE, NOT_REVIEWED } from "@openhousing/clocks";

export const VERSIONS = {
  "@openhousing/clocks": clocksPackage.version,
  "@openhousing/legal-rules": rulesPackage.version,
  "@openhousing/updates": updatesPackage.version,
} as const;

/** Housing clocks' own notes, from the package, as the calculator shows them. */
export const CLOCKS_NOTE = { not_legal_advice: NOT_LEGAL_ADVICE, not_reviewed: NOT_REVIEWED };

/**
 * Housing updates' notes, as its page shows them. The package doesn't export
 * them yet, so they're copied from the page (site/app.ts and site/api.html in
 * housing-updates 0.1.1). See docs/decisions.md.
 */
export const UPDATES_NOTE = {
  not_legal_advice: "This isn’t legal advice.",
  not_reviewed: "The plans and wording haven’t yet been reviewed by a lawyer or a residents’ panel.",
};
