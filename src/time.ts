// Reading the times an assistant passes in. Two forms are accepted:
// - an exact moment, ISO 8601 with an offset: 2027-05-28T16:55:00+01:00 or 2027-05-28T15:55:00Z
// - a London date and time, with no offset: 2027-05-28T16:55 (or 2027-05-28 16:55)
// Anything else is refused with a message the assistant can act on, including
// a London time that happens twice (when the clocks go back) or not at all
// (when they go forward). London time comes only from @openhousing/clocks.
import { londonClock, londonDate } from "@openhousing/clocks";

export type ParsedTime = { ok: true; at: Date; read: "exact" | "london" } | { ok: false; message: string };

const WITH_OFFSET = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const LONDON = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const EXAMPLES = "Give a London date and time such as 2027-05-28T16:55, or an exact time with an offset such as 2027-05-28T16:55:00+01:00.";

function realDate(y: string, m: string, d: string): boolean {
  const t = new Date(Date.UTC(+y, +m - 1, +d));
  return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d;
}

/** Reads `value` (named `field` in messages) as one of the two accepted forms. */
export function parseTime(value: string, field: string): ParsedTime {
  const text = value.trim();
  if (DATE_ONLY.test(text)) {
    return { ok: false, message: `${field} needs a time of day as well as a date: some deadlines are counted in hours. ${EXAMPLES}` };
  }

  const exact = text.match(WITH_OFFSET);
  if (exact) {
    const [, y, m, d, h, mi] = exact as unknown as [string, string, string, string, string, string];
    if (!realDate(y, m, d) || +h > 23 || +mi > 59) return { ok: false, message: `${field} isn't a real date and time: “${text}”. ${EXAMPLES}` };
    const at = new Date(text);
    if (Number.isNaN(at.getTime())) return { ok: false, message: `${field} isn't a real date and time: “${text}”. ${EXAMPLES}` };
    return { ok: true, at, read: "exact" };
  }

  const local = text.match(LONDON);
  if (local) {
    const [, y, m, d, h, mi, s = "00"] = local as unknown as [string, string, string, string, string, string, string | undefined];
    if (!realDate(y, m, d) || +h > 23 || +mi > 59 || +s > 59) return { ok: false, message: `${field} isn't a real date and time: “${text}”. ${EXAMPLES}` };
    // London is either UTC (GMT) or UTC+1 (BST). Try both, and keep the ones
    // London's own clock agrees with.
    const date = `${y}-${m}-${d}`;
    const clock = `${h}:${mi}`;
    const asUtc = Date.UTC(+y, +m - 1, +d, +h, +mi, +s);
    const fits = [asUtc - 3_600_000, asUtc].map((t) => new Date(t)).filter((t) => londonDate(t) === date && londonClock(t) === clock);
    if (fits.length === 2) {
      return {
        ok: false,
        message: `${field}: ${clock} on ${date} happened twice in London, because the clocks went back that night. Give the exact time with an offset: ${date}T${clock}:00+01:00 for the first (BST), or ${date}T${clock}:00Z for the second (GMT).`,
      };
    }
    if (fits.length === 0) {
      return { ok: false, message: `${field}: ${clock} on ${date} didn't happen in London, because the clocks went forward that night. Check the time.` };
    }
    return { ok: true, at: fits[0]!, read: "london" };
  }

  return { ok: false, message: `${field} isn't in a form I can read: “${text}”. ${EXAMPLES}` };
}

/**
 * True for a time in the second, GMT, run of the hour that happens twice when
 * the clocks go back. The sites' links carry London time only, so they can't
 * show it: their calculators read it as the first, BST, run.
 */
export function inRepeatedHourSecondTime(at: Date): boolean {
  const hourBefore = new Date(at.getTime() - 3_600_000);
  return londonDate(hourBefore) === londonDate(at) && londonClock(hourBefore) === londonClock(at);
}

export const LINK_SHOWS_FIRST_TIME =
  "The link opens the page at the first (BST) time, because the page can't yet show a time in the second run of the hour the clocks went back. The answer here is for the exact time you gave.";
