import { USER_AGENT } from './http.ts';

const ALLOWED_HOSTS = new Set([
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'wikipedia.org',
]);

function hostAllowed(hostname: string): boolean {
  if (ALLOWED_HOSTS.has(hostname)) return true;
  return hostname.endsWith('.wikipedia.org') || hostname.endsWith('.wikimedia.org');
}

export function allowedPhotoUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!hostAllowed(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function proxyPhoto(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/photo')) return url;
  const allowed = allowedPhotoUrl(url);
  if (!allowed) return url;
  return `/api/photo?u=${encodeURIComponent(allowed.toString())}`;
}

type CachedPhoto = {
  body: Buffer;
  contentType: string;
  expiresAt: number;
};

const photoCache = new Map<string, CachedPhoto>();
const PHOTO_TTL = 30 * 60 * 1000;
const MAX_UPSTREAM = 2;
let activeFetches = 0;
const waiters: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeFetches < MAX_UPSTREAM) {
    activeFetches += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiters.push(() => {
      activeFetches += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeFetches -= 1;
  const next = waiters.shift();
  if (next) next();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchUpstreamPhoto(raw: string): Promise<{ body: Buffer; contentType: string } | null> {
  const allowed = allowedPhotoUrl(raw);
  if (!allowed) return null;

  const key = allowed.toString();
  const hit = photoCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit;

  await acquireSlot();
  try {
    const cached = photoCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(key, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(12_000),
      });

      if (response.status === 429 || response.status === 503) {
        const header = Number(response.headers.get('retry-after'));
        const waitMs = Number.isFinite(header) && header > 0 ? header * 1000 : 700 * (attempt + 1);
        await sleep(Math.min(waitMs, 4000));
        continue;
      }

      if (!response.ok) return null;
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) return null;
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length < 80 || body.length > 8_000_000) return null;

      const entry = { body, contentType, expiresAt: Date.now() + PHOTO_TTL };
      if (photoCache.size > 150) {
        const oldest = photoCache.keys().next().value;
        if (oldest) photoCache.delete(oldest);
      }
      photoCache.set(key, entry);
      return entry;
    }

    return null;
  } finally {
    releaseSlot();
  }
}
