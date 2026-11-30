/**
 * Address helpers that are safe to use in the browser as well as on the server (no Node imports).
 * They only shape and compare addresses. Whether an address may be tested is decided by `parseTargetUrl` on the server.
 */

/** The longest address that is kept, matching the limit the test and audit routes apply. */
const MAX_URL_LENGTH = 2048;

/** The address with no fragment, so `https://a.com/#top` and `https://a.com/` count as one site. Null when it is not http(s). */
export function normalizeSiteUrl(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** A readable default name for a saved site: its host without a leading "www.". */
export function defaultSiteName(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/**
 * The address a page was opened with, such as `/test?url=https://example.com`. Anything that is not a plain http(s)
 * address is ignored, so a crafted link can only ever fill the address field, never start a test.
 */
export function prefillUrl(param: string | null | undefined): string | null {
  if (!param) return null;
  return normalizeSiteUrl(param);
}

/** `/test?url=…` or `/optimize?url=…`, used by every "test again" and "run an audit" shortcut. */
export function toolLink(tool: "test" | "optimize", address: string, device?: string): string {
  const params = new URLSearchParams({ url: address });
  if (device) params.set("device", device);
  return `/${tool}?${params.toString()}`;
}
