/** A chain time, in the reader's own time zone. */
export const when = (seconds: number) => new Date(seconds * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** How long until a deadline, and when that is: "58 minutes left, until 24 Dec 2026, 00:35". */
export function timeLeft(now: number, end: number): string {
  const minutes = Math.floor((end - now) / 60);
  const [n, unit] = minutes < 100 ? [minutes, "minute"] : minutes < 48 * 60 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
  return `${minutes < 1 ? "Under a minute" : `${n} ${unit}${n === 1 ? "" : "s"}`} left, until ${when(end)}`;
}
