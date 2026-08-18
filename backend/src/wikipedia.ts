import { getJson } from './http.ts';

export type WikiPage = {
  pageid: number;
  title: string;
  extract?: string;
  description?: string;
  fullurl?: string;
  canonicalurl?: string;
  thumbnail?: { source: string };
  original?: { source: string };
  coordinates?: Array<{ lat: number; lon: number }>;
  aliases?: string[];
};

type ImageInfoPage = {
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
  }>;
};

function apiUrl(lang: string): string {
  return `https://${lang}.wikipedia.org/w/api.php`;
}

function asHttps(src?: string): string | null {
  if (!src) return null;
  const url = src.startsWith('//') ? `https:${src}` : src;
  return /^https?:\/\//i.test(url) ? url : null;
}

function isJunkFile(title?: string, url?: string): boolean {
  const hay = `${title || ''} ${url || ''}`;
  return /icon|logo|логотип|flag|coat_of_arms|герб|commons-logo|disambig|symbol|pictogram|map\.svg|locator/i.test(hay);
}

export function pickCoverPhoto(...urls: Array<string | null | undefined>): string | null {
  const cleaned: string[] = [];
  for (const raw of urls) {
    const src = asHttps(raw || undefined);
    if (!src || cleaned.includes(src)) continue;
    cleaned.push(src);
  }
  return cleaned.find((url) => !isJunkFile(undefined, url)) || cleaned[0] || null;
}

function collectImageUrls(pages: Record<string, ImageInfoPage> | undefined, limit: number): string[] {
  const photos: string[] = [];
  for (const page of Object.values(pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    if (info.mime && !info.mime.startsWith('image/')) continue;
    if (info.mime === 'image/svg+xml') continue;
    if (isJunkFile(page.title, info.url || info.thumburl)) continue;
    const src = asHttps(info.thumburl) || asHttps(info.url);
    if (!src) continue;
    if (photos.includes(src)) continue;
    photos.push(src);
    if (photos.length >= limit) break;
  }
  return photos;
}

export function parseWikiId(id: string): { lang: string; title: string } | null {
  const match = /^wiki:([a-z]{2}):(.+)$/i.exec(id);
  if (!match) return null;
  try {
    return { lang: match[1].toLowerCase(), title: decodeURIComponent(match[2]) };
  } catch {
    return { lang: match[1].toLowerCase(), title: match[2] };
  }
}

export function wikiId(lang: string, title: string): string {
  return `wiki:${lang}:${title.replace(/ /g, '_').replace(/\//g, '_')}`;
}

export function parseWikipediaTag(tag?: string): { lang: string; title: string } | null {
  if (!tag) return null;
  const withLang = /^([a-z]{2,3}):(.+)$/i.exec(tag);
  if (withLang) {
    return { lang: withLang[1].toLowerCase(), title: withLang[2].replace(/ /g, '_') };
  }
  return { lang: 'uk', title: tag.replace(/ /g, '_') };
}

export function parseCommonsFiles(...raw: Array<string | undefined>): string[] {
  const files: string[] = [];
  for (const value of raw) {
    if (!value) continue;
    const trimmed = value.trim().replace(/^commons:/i, '');
    if (/^https?:\/\//i.test(trimmed) || /^category:/i.test(trimmed) || /^категор/i.test(trimmed)) {
      continue;
    }
    if (/^(file|файл):/i.test(trimmed)) {
      files.push(trimmed.replace(/^файл:/i, 'File:'));
      continue;
    }
    if (/\.(jpe?g|png|webp|gif)$/i.test(trimmed)) {
      files.push(`File:${trimmed}`);
    }
  }
  return files;
}

export async function fetchPagesByTitles(lang: string, titles: string[]): Promise<WikiPage[]> {
  const unique = [...new Set(titles.map((title) => title.replace(/ /g, '_')).filter(Boolean))].slice(0, 20);
  if (unique.length === 0) return [];

  const url = new URL(apiUrl(lang));
  url.searchParams.set('action', 'query');
  url.searchParams.set('titles', unique.join('|'));
  url.searchParams.set('prop', 'extracts|pageimages|coordinates|info|description');
  url.searchParams.set('exintro', '1');
  url.searchParams.set('explaintext', '1');
  url.searchParams.set('exlimit', '20');
  url.searchParams.set('pithumbsize', '1200');
  url.searchParams.set('piprop', 'thumbnail|original');
  url.searchParams.set('inprop', 'url');
  url.searchParams.set('redirects', '1');
  url.searchParams.set('format', 'json');

  const data = await getJson<{
    query?: {
      pages?: Record<string, WikiPage>;
      redirects?: Array<{ from: string; to: string }>;
      normalized?: Array<{ from: string; to: string }>;
    };
  }>(url.toString());
  const pages = Object.values(data.query?.pages ?? {}).filter((page) => page.title && !('missing' in page));
  const byTitle = new Map(pages.map((page) => [page.title, page]));
  for (const row of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) {
    const dest = byTitle.get(row.to);
    if (dest) {
      dest.aliases = [...(dest.aliases ?? []), row.from];
    }
  }
  return pages;
}

export async function fetchMedia(lang: string, title: string): Promise<string[]> {
  const url = new URL(apiUrl(lang));
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'images');
  url.searchParams.set('titles', title.replace(/ /g, '_'));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|mime');
  url.searchParams.set('iiurlwidth', '1280');
  url.searchParams.set('gimlimit', '20');
  url.searchParams.set('redirects', '1');
  url.searchParams.set('format', 'json');

  try {
    const data = await getJson<{ query?: { pages?: Record<string, ImageInfoPage> } }>(url.toString());
    return collectImageUrls(data.query?.pages, 12);
  } catch {
    return [];
  }
}

export async function fetchCommonsThumbs(files: string[]): Promise<Map<string, string>> {
  const titles = [...new Set(files.filter(Boolean))].slice(0, 20);
  const out = new Map<string, string>();
  if (titles.length === 0) return out;

  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('titles', titles.join('|'));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|mime');
  url.searchParams.set('iiurlwidth', '960');
  url.searchParams.set('redirects', '1');
  url.searchParams.set('format', 'json');

  try {
    const data = await getJson<{
      query?: {
        pages?: Record<string, ImageInfoPage>;
        normalized?: Array<{ from: string; to: string }>;
        redirects?: Array<{ from: string; to: string }>;
      };
    }>(url.toString());
    const pages = data.query?.pages ?? {};
    for (const page of Object.values(pages)) {
      const src = collectImageUrls({ [page.title || 'file']: page }, 1)[0];
      if (!src || !page.title) continue;
      rememberThumb(out, page.title, src);
    }
    for (const row of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) {
      const dest = out.get(row.to.toLowerCase());
      if (dest) rememberThumb(out, row.from, dest);
    }
  } catch {
    return out;
  }

  return out;
}

function rememberThumb(out: Map<string, string>, title: string, src: string): void {
  out.set(title.toLowerCase(), src);
  out.set(title.replace(/^File:/i, '').toLowerCase(), src);
}

export async function fetchCommonsImages(files: string[]): Promise<string[]> {
  return [...new Set((await fetchCommonsThumbs(files)).values())].slice(0, 12);
}

export async function wikipediaFromWikidata(qid?: string): Promise<{ lang: string; title: string } | null> {
  const map = await wikipediaFromWikidataMany(qid ? [qid] : []);
  const id = parseQid(qid);
  return id ? map.get(id) ?? null : null;
}

export function parseQid(raw?: string): string | null {
  const match = /Q\d+/i.exec(raw || '');
  return match ? match[0].toUpperCase() : null;
}

export async function wikipediaFromWikidataMany(
  qids: string[],
): Promise<Map<string, { lang: string; title: string }>> {
  const ids = [...new Set(qids.map(parseQid).filter((id): id is string => Boolean(id)))].slice(0, 50);
  const out = new Map<string, { lang: string; title: string }>();
  if (ids.length === 0) return out;

  try {
    const url = new URL('https://www.wikidata.org/w/api.php');
    url.searchParams.set('action', 'wbgetentities');
    url.searchParams.set('ids', ids.join('|'));
    url.searchParams.set('props', 'sitelinks');
    url.searchParams.set('sitefilter', 'ukwiki|enwiki');
    url.searchParams.set('format', 'json');
    const data = await getJson<{
      entities?: Record<string, { sitelinks?: Record<string, { title?: string }> }>;
    }>(url.toString());

    for (const [id, entity] of Object.entries(data.entities ?? {})) {
      if (!entity || 'missing' in entity) continue;
      const links = entity.sitelinks;
      const ref = links?.ukwiki?.title
        ? { lang: 'uk', title: links.ukwiki.title }
        : links?.enwiki?.title
          ? { lang: 'en', title: links.enwiki.title }
          : null;
      if (ref) out.set(id.toUpperCase(), ref);
    }
  } catch {
    return out;
  }

  return out;
}

export function wikiTips(page: WikiPage): Array<{ text: string; source: string }> {
  const tips: Array<{ text: string; source: string }> = [];
  if (page.description) {
    tips.push({ text: page.description, source: 'Wikipedia' });
  }

  const extract = page.extract?.replace(/\s+/g, ' ').trim();
  if (extract) {
    const chunks = extract.split(/(?<=\.)\s+/).filter((chunk) => chunk.length > 40);
    for (const chunk of chunks.slice(0, 4)) {
      if (tips.some((tip) => tip.text === chunk)) continue;
      tips.push({ text: chunk, source: 'Wikipedia' });
    }
    if (tips.length === 0) {
      tips.push({ text: extract.slice(0, 600), source: 'Wikipedia' });
    }
  }

  return tips.slice(0, 5);
}
