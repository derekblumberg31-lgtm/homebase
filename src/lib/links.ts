/**
 * `mailto:` plus the address, or nothing when the stored text isn't a plain single email address.
 * A stored value can come from a restored backup, so anything that could add a header or recipient (`?`, `&`, `,`, `;`,
 * `%`, spaces, line breaks, angle brackets, quotes) gives nothing and the row shows as text instead of a link.
 */
export function mailHref(email: string | undefined | null): string | undefined {
  const value = (email ?? '').trim();
  if (!value || value.length > 254) return undefined;
  if (!/^[A-Za-z0-9.!#$'*+/=^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(value)) return undefined;
  // `'` is legal in an address but is not a character we want in a URL; leave it percent-encoded.
  return `mailto:${value.replace(/'/g, '%27')}`;
}
