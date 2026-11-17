/** Health's dashboard uses the same German calendar day regardless of server timezone. */
export function healthDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
export const healthShortcutName = "Personal OS - Health";
export const healthShortcutUrl = `shortcuts://run-shortcut?name=${encodeURIComponent(healthShortcutName)}`;
