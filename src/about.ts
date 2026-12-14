// What every answer carries: the versions of the data it came from, and the
// "not legal advice" notes the sites show.
import clocksPackage from "@openhousing/clocks/package.json" with { type: "json" };
import rulesPackage from "@openhousing/legal-rules/package.json" with { type: "json" };
import updatesPackage from "@openhousing/updates/package.json" with { type: "json" };
import { NOT_LEGAL_ADVICE, NOT_REVIEWED } from "@openhousing/clocks";
import { NOT_LEGAL_ADVICE as UPDATES_NOT_LEGAL_ADVICE, NOT_REVIEWED as UPDATES_NOT_REVIEWED } from "@openhousing/updates";

export const VERSIONS = {
  "@openhousing/clocks": clocksPackage.version,
  "@openhousing/legal-rules": rulesPackage.version,
  "@openhousing/updates": updatesPackage.version,
} as const;

/** Housing clocks' own notes, from the package, as the calculator shows them. */
export const CLOCKS_NOTE = { not_legal_advice: NOT_LEGAL_ADVICE, not_reviewed: NOT_REVIEWED };

/** Housing updates' own notes, from the package, as its page shows them. */
export const UPDATES_NOTE = { not_legal_advice: UPDATES_NOT_LEGAL_ADVICE, not_reviewed: UPDATES_NOT_REVIEWED };
