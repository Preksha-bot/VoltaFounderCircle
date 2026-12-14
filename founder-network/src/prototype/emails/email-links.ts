/**
 * PROTOTYPE ONLY. Finds the web links an email carries, so the outbox page can list them as real
 * links beside the bodies (the HTML body is shown in a locked frame, where a link or a Confirm
 * button does nothing).
 *
 * Pure. Only `http://` and `https://` addresses are returned: whatever an email body holds, no
 * other kind of address (`javascript:`, `data:`) can become a link on our page.
 */

/** A web address in running text: up to the first space, quote or angle bracket. */
const LINK_IN_TEXT = /https?:\/\/[^\s<>"']+/g;
/** The address of a link in HTML, in double or single quotes. */
const LINK_IN_HTML = /href\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')/gi;
/** Punctuation that ends a sentence or a bracket, not an address. */
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;
const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

/** An address written in HTML has its `&` spelt `&amp;`. */
function decodeAmpersands(address: string): string {
  return address.replaceAll('&amp;', '&');
}

/** True for an address a browser reads as a web link. */
function isWebLink(address: string): boolean {
  try {
    return WEB_PROTOCOLS.has(new URL(address).protocol);
  } catch {
    return false;
  }
}

/**
 * Lists the web links of one email, each once, in the order they appear: the plain-text body's
 * first (it is what the Confirm links are read from), then any the HTML body has besides.
 *
 * @param htmlBody null for an email with no HTML body.
 */
export function findEmailLinks(textBody: string, htmlBody: string | null): string[] {
  const inText = (textBody.match(LINK_IN_TEXT) ?? []).map((address) =>
    address.replace(TRAILING_PUNCTUATION, ''),
  );
  const inHtml = [...(htmlBody ?? '').matchAll(LINK_IN_HTML)].map((match) =>
    decodeAmpersands(match[1] ?? match[2] ?? ''),
  );
  return [...new Set([...inText, ...inHtml])].filter(isWebLink);
}
