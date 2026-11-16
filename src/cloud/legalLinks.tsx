/**
 * Links to the privacy and terms pages. The build sets these two flags only for the pages it actually
 * publishes (see vite.config.ts), so a link is never shown to a page that isn't there.
 */

export interface LegalLink {
  label: string;
  href: string;
}

export function legalLinks(): LegalLink[] {
  const base = import.meta.env.BASE_URL;
  const links: LegalLink[] = [];
  if (import.meta.env.VITE_HAS_PRIVACY_PAGE === '1') links.push({ label: 'Privacy policy', href: `${base}privacy.html` });
  if (import.meta.env.VITE_HAS_TERMS_PAGE === '1') links.push({ label: 'Terms of use', href: `${base}terms.html` });
  return links;
}

/** One quiet line of links, or nothing when the build publishes neither page. */
export function LegalLinks() {
  const links = legalLinks();
  if (!links.length) return null;
  return (
    <p className="section-foot">
      {links.map((link, index) => (
        <span key={link.href}>
          {index > 0 && ' · '}
          <a href={link.href} target="_blank" rel="noopener noreferrer">
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}
