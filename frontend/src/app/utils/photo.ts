export function displayPhoto(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/photo')) return url;

  try {
    const host = new URL(url, 'http://localhost').hostname;
    if (host.endsWith('wikimedia.org') || host.endsWith('wikipedia.org')) {
      return `/api/photo?u=${encodeURIComponent(url)}`;
    }
  } catch {
    return url;
  }

  return url;
}
