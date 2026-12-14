// Links to the matching page on the Open Housing sites, so a person can check
// an answer. They use the same link formats as the sites' own "share" links:
// London date and time to the minute.
import { londonClock, londonDate } from "@openhousing/clocks";

export const CLOCKS_SITE = "https://clocks.openhousing.org.uk";
export const UPDATES_SITE = "https://updates.openhousing.org.uk";

const minute = (d: Date) => `${londonDate(d)}T${londonClock(d)}`;

export type LinkInputs = { situation: string; startedAt: Date; hazard?: string; landlord?: string };

/** The Housing clocks calculation for this situation. */
export function clocksLink({ situation, startedAt, hazard, landlord }: LinkInputs): string {
  const p = new URLSearchParams({ situation, reported: minute(startedAt) });
  if (hazard) p.set("hazard", hazard);
  if (landlord) p.set("landlord", landlord);
  return `${CLOCKS_SITE}/?${p.toString()}`;
}

export type LinkEvent = { event: string; at: Date; clock?: string; until?: string; appointmentAt?: Date; allWorkDone?: boolean };

/** The Housing updates timeline for this situation and what's happened since. */
export function updatesLink(inputs: LinkInputs & { events?: LinkEvent[]; audience?: "staff" | "resident" }): string {
  const p = new URLSearchParams();
  if (inputs.audience === "resident") p.set("view", "resident");
  p.set("situation", inputs.situation);
  p.set("reported", minute(inputs.startedAt));
  if (inputs.hazard) p.set("hazard", inputs.hazard);
  if (inputs.landlord) p.set("landlord", inputs.landlord);
  for (const e of inputs.events ?? []) {
    const parts = [e.event, minute(e.at)];
    if (e.appointmentAt) parts.push(`visit=${minute(e.appointmentAt)}`);
    if (e.clock) parts.push(`clock=${e.clock}`);
    if (e.until) parts.push(`until=${e.until}`);
    if (e.allWorkDone) parts.push("all=yes");
    p.append("event", parts.join(","));
  }
  return `${UPDATES_SITE}/?${p.toString()}`;
}
