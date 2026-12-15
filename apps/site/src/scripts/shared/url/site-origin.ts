export function resolveConfiguredSiteOrigin(
  doc: Document = document,
  fallbackOrigin = window.location.origin,
): string {
  const canonicalHref = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href || "";
  if (canonicalHref) {
    try {
      return new URL(canonicalHref).origin;
    } catch {
      // fall through
    }
  }

  const ogUrl = doc.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content || "";
  if (ogUrl) {
    try {
      return new URL(ogUrl).origin;
    } catch {
      // fall through
    }
  }

  return fallbackOrigin;
}
