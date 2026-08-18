import { isJunkPlaceName, isLandmarkName } from './categories.ts';
import { escapeOverpassRegex } from './geo.ts';
import { HttpError, postForm } from './http.ts';

export type OsmPoi = {
  osmType: 'node' | 'way' | 'relation';
  osmId: number;
  lat: number;
  lon: number;
  name: string;
  tags: Record<string, string>;
};

type OverpassElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

let overpassCoolDownUntil = 0;

function aroundFilter(radiusM: number, lat: number, lon: number): string {
  return `(around:${Math.round(radiusM)},${lat.toFixed(6)},${lon.toFixed(6)})`;
}

const KEYWORDS: Array<{ test: RegExp; lines: (around: string) => string[] }> = [
  { test: /музей|museum/i, lines: (a) => [`nwr["tourism"="museum"]["name"]${a}`] },
  { test: /галере|gallery/i, lines: (a) => [`nwr["tourism"="gallery"]["name"]${a}`] },
  { test: /замок|castle/i, lines: (a) => [`nwr["historic"="castle"]["name"]${a}`] },
  { test: /парк|park/i, lines: (a) => [`nwr["leisure"="park"]["name"]${a}`] },
  { test: /кафе|кав.?яр|coffee|cafe/i, lines: (a) => [`nwr["amenity"="cafe"]["name"]${a}`] },
  { test: /ресторан|restaurant/i, lines: (a) => [`nwr["amenity"="restaurant"]["name"]${a}`] },
  { test: /готел|hotel/i, lines: (a) => [`nwr["tourism"="hotel"]["name"]${a}`] },
  { test: /театр|theatre|theater/i, lines: (a) => [`nwr["amenity"="theatre"]["name"]${a}`] },
  {
    test: /церкв|собор|храм|church|cathedral/i,
    lines: (a) => [
      `nwr["amenity"="place_of_worship"]["name"]${a}`,
      `nwr["building"="cathedral"]["name"]${a}`,
    ],
  },
  {
    test: /пам.?ят|monument|memorial/i,
    lines: (a) => [
      `nwr["historic"="monument"]["name"]${a}`,
      `nwr["historic"="memorial"]["name"]${a}`,
    ],
  },
];

function touristLines(around: string): string[] {
  return [
    `nwr["tourism"~"^(attraction|museum|gallery|viewpoint|theme_park|zoo)$"]["name"]${around}`,
    `nwr["historic"~"^(castle|palace|manor|fort|church|cathedral|monastery|ruins)$"]["name"]${around}`,
    `nwr["building"~"^(cathedral|church)$"]["name"]${around}`,
    `nwr["leisure"~"^(park|garden|nature_reserve)$"]["name"]${around}`,
    `nwr["amenity"~"^(theatre|arts_centre|place_of_worship)$"]["name"]${around}`,
  ];
}

function buildQuery(lat: number, lon: number, radiusM: number, query?: string): string {
  const around = aroundFilter(radiusM, lat, lon);
  const q = query?.trim().slice(0, 80);
  let lines = touristLines(around);

  if (q) {
    const mapped = KEYWORDS.find((item) => item.test.test(q));
    if (mapped) {
      lines = mapped.lines(around);
    } else {
      const safe = escapeOverpassRegex(q);
      lines = [
        `nwr["name"~"${safe}",i]["tourism"]${around}`,
        `nwr["name"~"${safe}",i]["historic"]${around}`,
        `nwr["name"~"${safe}",i]["leisure"]${around}`,
        `nwr["name"~"${safe}",i]["amenity"~"^(cafe|restaurant|pub|bar|theatre|arts_centre|place_of_worship|fast_food)$"]${around}`,
      ];
    }
  }

  return `[out:json][timeout:25];(${lines.join(';')};);out center tags;`;
}

export function isQualityPoi(poi: OsmPoi): boolean {
  if (isJunkPlaceName(poi.name)) return false;
  if (poi.name.length < 3) return false;

  const tags = poi.tags;
  if (tags.historic === 'memorial' && !isLandmarkName(poi.name) && !/пам.?ят/i.test(poi.name)) {
    return false;
  }
  if (isLandmarkName(poi.name)) return true;
  if (tags.tourism === 'museum' || tags.tourism === 'gallery' || tags.tourism === 'viewpoint') return true;
  if (tags.historic === 'castle' || tags.historic === 'palace' || tags.historic === 'cathedral' || tags.historic === 'church' || tags.historic === 'monastery') {
    return true;
  }
  if (tags.amenity === 'place_of_worship' || tags.amenity === 'theatre' || tags.amenity === 'arts_centre') return true;
  if (tags.leisure === 'park' || tags.leisure === 'garden') return true;
  if ((tags.wikipedia || tags.wikidata) && tags.historic !== 'memorial') return true;
  return false;
}

function poiName(tags: Record<string, string>): string {
  return tags['name:uk'] || tags.name || tags['name:en'] || tags['name:ru'] || '';
}

function toPoi(el: OverpassElement): OsmPoi | null {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  const tags = el.tags ?? {};
  const name = poiName(tags);
  if (el.type !== 'node' && el.type !== 'way' && el.type !== 'relation') return null;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon) || !name) return null;
  return { osmType: el.type, osmId: el.id, lat, lon, name, tags };
}

async function interpret(ql: string): Promise<OverpassElement[]> {
  if (Date.now() < overpassCoolDownUntil) {
    throw new HttpError(502, 'Карти поруч зараз не відповідають');
  }

  let lastError: unknown;
  for (const endpoint of ENDPOINTS) {
    try {
      const data = await postForm<{ elements?: OverpassElement[] }>(
        endpoint,
        `data=${encodeURIComponent(ql)}`,
        8_000,
      );
      return Array.isArray(data.elements) ? data.elements : [];
    } catch (error) {
      lastError = error;
      console.warn(`Overpass ${endpoint} не відповів`);
    }
  }
  overpassCoolDownUntil = Date.now() + 3 * 60 * 1000;
  throw lastError ?? new HttpError(502, 'Не вдалося отримати місця поруч');
}

export async function searchNearby(
  lat: number,
  lon: number,
  radiusM: number,
  query?: string,
): Promise<OsmPoi[]> {
  if (Date.now() < overpassCoolDownUntil) return [];
  const elements = await interpret(buildQuery(lat, lon, radiusM, query));
  const pois: OsmPoi[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const poi = toPoi(el);
    if (!poi) continue;
    const key = `${poi.osmType}:${poi.osmId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isJunkPlaceName(poi.name)) continue;
    if (!query && !isQualityPoi(poi)) continue;
    pois.push(poi);
  }
  return pois;
}

export async function lookupOverpass(
  osmType: 'node' | 'way' | 'relation',
  osmId: number,
): Promise<OsmPoi | null> {
  try {
    const ql = `[out:json][timeout:15];${osmType}(${osmId});out center tags;`;
    const [el] = await interpret(ql);
    return el ? toPoi(el) : null;
  } catch {
    return null;
  }
}
