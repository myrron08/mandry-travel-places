import { boundingBoxAround } from './geo.ts';
import { getJson, HttpError, withNominatimLimit } from './http.ts';
import type { GeoPoint } from './types.ts';

const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const LOOKUP_URL = 'https://nominatim.openstreetmap.org/lookup';
const REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

export type NominatimPlace = {
  osm_type: 'node' | 'way' | 'relation';
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  class: string;
  type: string;
  importance?: number;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string>;
  extratags?: Record<string, string>;
  namedetails?: Record<string, string>;
};

function withLang(url: URL): URL {
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('extratags', '1');
  url.searchParams.set('namedetails', '1');
  url.searchParams.set('accept-language', 'uk,en');
  return url;
}

async function nominatimList(url: URL): Promise<NominatimPlace[]> {
  const data = await withNominatimLimit(() => getJson<unknown>(url.toString()));
  return Array.isArray(data) ? (data as NominatimPlace[]) : [];
}

export function osmId(place: Pick<NominatimPlace, 'osm_type' | 'osm_id'>): string {
  const letter = place.osm_type?.[0];
  if (!letter || place.osm_id == null) {
    throw new Error('Немає osm_type');
  }
  return `osm:${letter.toUpperCase()}:${place.osm_id}`;
}

export function parseOsmRef(id: string): { type: 'node' | 'way' | 'relation'; osmId: number; ref: string } | null {
  const match = /^osm:([NWR]):(\d+)$/i.exec(id);
  if (!match) return null;
  const letter = match[1].toUpperCase() as 'N' | 'W' | 'R';
  const type = letter === 'N' ? 'node' : letter === 'W' ? 'way' : 'relation';
  return { type, osmId: Number(match[2]), ref: `${letter}${match[2]}` };
}

export async function geocodeCity(city: string): Promise<GeoPoint> {
  const trySearch = async (featureType?: string) => {
    const url = withLang(new URL(SEARCH_URL));
    url.searchParams.set('q', city);
    url.searchParams.set('limit', '1');
    if (featureType) url.searchParams.set('featureType', featureType);
    return nominatimList(url);
  };

  let results = await trySearch('settlement');
  if (!Array.isArray(results) || !results[0]) results = await trySearch();
  if (!Array.isArray(results)) results = [];
  const hit = results[0];
  const lat = Number(hit?.lat);
  const lon = Number(hit?.lon);
  if (!hit || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new HttpError(404, `Місто «${city}» не знайшлося`);
  }

  const box = hit.boundingbox;
  return {
    lat,
    lon,
    label: hit.name || hit.address?.city || hit.address?.town || hit.display_name.split(',')[0],
    boundingBox: box ? `${box[2]},${box[1]},${box[3]},${box[0]}` : boundingBoxAround(lat, lon, 10),
  };
}

export async function reverseGeocode(lat: number, lon: number): Promise<string> {
  const url = withLang(new URL(REVERSE_URL));
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));
  url.searchParams.set('zoom', '12');

  try {
    const data = await withNominatimLimit(() =>
      getJson<{ name?: string; display_name?: string; address?: Record<string, string> }>(url.toString()),
    );
    return (
      data.address?.city ||
      data.address?.town ||
      data.address?.village ||
      data.address?.municipality ||
      data.address?.suburb ||
      data.name ||
      data.display_name?.split(',')[0] ||
      'біля вас'
    );
  } catch {
    return 'біля вас';
  }
}

export async function searchPlaces(opts: {
  query: string;
  viewbox?: string;
  bounded?: boolean;
  limit?: number;
}): Promise<NominatimPlace[]> {
  const url = withLang(new URL(SEARCH_URL));
  url.searchParams.set('q', opts.query);
  url.searchParams.set('limit', String(opts.limit ?? 20));
  if (opts.viewbox) {
    url.searchParams.set('viewbox', opts.viewbox);
    url.searchParams.set('bounded', opts.bounded ? '1' : '0');
  }

  return nominatimList(url);
}

export async function lookupOsm(osmRef: string): Promise<NominatimPlace | null> {
  try {
    const url = withLang(new URL(LOOKUP_URL));
    url.searchParams.set('osm_ids', osmRef);
    const results = await withNominatimLimit(() => getJson<unknown>(url.toString()));
    return Array.isArray(results) ? ((results[0] as NominatimPlace | undefined) ?? null) : null;
  } catch {
    return null;
  }
}
