import { categoryLabel, isLandmarkName, isUsefulPlace, toRating } from './categories.ts';
import { boundingBoxAround, distanceMeters } from './geo.ts';
import { HttpError } from './http.ts';
import {
  geocodeCity,
  lookupOsm,
  osmId,
  parseOsmRef,
  reverseGeocode,
  searchPlaces,
  type NominatimPlace,
} from './nominatim.ts';
import { lookupOverpass, searchNearby, type OsmPoi } from './overpass.ts';
import type { GeoPoint, PlaceDetails, PlaceSummary, PlaceTip, SearchPayload } from './types.ts';
import {
  fetchCommonsImages,
  fetchCommonsThumbs,
  fetchMedia,
  fetchPagesByTitles,
  parseCommonsFiles,
  parseQid,
  parseWikiId,
  parseWikipediaTag,
  pickCoverPhoto,
  wikiId,
  wikipediaFromWikidata,
  wikipediaFromWikidataMany,
  wikiTips,
  type WikiPage,
} from './wikipedia.ts';

function uniquePhotos(...groups: Array<Array<string | null | undefined>>): string[] {
  const seen = new Set<string>();
  const photos: string[] = [];
  for (const group of groups) {
    for (const raw of group) {
      if (!raw) continue;
      const url = raw.startsWith('//') ? `https:${raw}` : raw;
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      photos.push(url);
    }
  }
  return photos;
}

function absHttp(url?: string | null): string | null {
  if (!url) return null;
  const value = url.trim();
  if (!value) return null;

  const withProto = value.startsWith('//')
    ? `https:${value}`
    : /^https?:\/\//i.test(value)
      ? value
      : /^[a-z][a-z0-9+.-]*:/i.test(value)
        ? null
        : `https://${value}`;

  if (!withProto) return null;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function formatAddress(place: NominatimPlace): string {
  const a = place.address ?? {};
  const street = [a.road, a.house_number].filter(Boolean).join(' ');
  const city = a.city || a.town || a.village || a.municipality;
  return [street, a.suburb, city, a.country].filter(Boolean).join(', ') || place.display_name;
}

function formatOsmAddress(tags: Record<string, string>, fallbackCity?: string): string {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const city = tags['addr:city'] || tags['addr:town'] || fallbackCity;
  return [street, tags['addr:suburb'], city].filter(Boolean).join(', ') || fallbackCity || '';
}

function matchWiki(name: string, wikipediaTag: string | undefined, pages: Map<string, WikiPage>): WikiPage | undefined {
  const tag = parseWikipediaTag(wikipediaTag);
  if (tag) {
    const hit =
      pages.get(tag.title.toLowerCase()) ||
      pages.get(tag.title.replace(/_/g, ' ').toLowerCase());
    if (hit) return hit;
  }

  const key = name.toLowerCase();
  return pages.get(key) || pages.get(key.replace(/ /g, '_'));
}

function poiScore(poi: OsmPoi, origin: GeoPoint): number {
  const tags = poi.tags;
  let score = 0;
  if (isLandmarkName(poi.name)) score += 55;
  if (tags.wikipedia || tags.wikidata) score += 35;
  const tourism = tags.tourism;
  if (tourism === 'attraction' || tourism === 'museum' || tourism === 'gallery' || tourism === 'viewpoint') score += 20;
  if (tags.historic === 'cathedral' || tags.historic === 'church' || tags.historic === 'castle' || tags.historic === 'palace') score += 20;
  if (tags.amenity === 'theatre' || tags.amenity === 'place_of_worship') score += 12;
  score -= distanceMeters(origin, poi) / 120;
  return score;
}

function directImageUrl(raw?: string | null): string | null {
  const url = absHttp(raw);
  if (!url) return null;
  if (url.includes('upload.wikimedia.org')) return url;
  if (/\.(jpe?g|png|webp|gif)(\?|#|$)/i.test(url)) return url;
  return null;
}

function fromOsmPoi(poi: OsmPoi, origin: GeoPoint, wiki?: WikiPage, extraPhoto?: string | null): PlaceSummary {
  const photo = pickCoverPhoto(
    wiki?.thumbnail?.source,
    wiki?.original?.source,
    extraPhoto,
    directImageUrl(poi.tags.image),
  );
  const hasWiki = Boolean(poi.tags.wikipedia || wiki);
  return {
    id: osmId({ osm_type: poi.osmType, osm_id: poi.osmId }),
    name: poi.name,
    category: categoryLabel(undefined, poi.tags.tourism || poi.tags.historic || poi.tags.amenity || poi.tags.leisure, poi.tags),
    rating: toRating(hasWiki ? 0.55 : 0.38, Boolean(photo), wiki?.extract?.length ?? 0),
    address: formatOsmAddress(poi.tags, origin.label),
    lat: poi.lat,
    lon: poi.lon,
    photo,
    distance: distanceMeters(origin, poi),
  };
}

function fromNominatim(
  place: NominatimPlace,
  wiki?: WikiPage,
  origin?: GeoPoint,
  extraPhoto?: string | null,
): PlaceSummary {
  const photo = pickCoverPhoto(
    wiki?.thumbnail?.source,
    wiki?.original?.source,
    extraPhoto,
    directImageUrl(place.extratags?.image),
  );
  const extractLen = wiki?.extract?.length ?? 0;
  const lat = Number(place.lat);
  const lon = Number(place.lon);
  return {
    id: osmId(place),
    name: place.name || place.namedetails?.name || place.display_name.split(',')[0],
    category: categoryLabel(place.class, place.type, place.extratags),
    rating: toRating(place.importance, Boolean(photo), extractLen),
    address: formatAddress(place),
    lat,
    lon,
    photo,
    distance: origin && Number.isFinite(lat) && Number.isFinite(lon)
      ? distanceMeters(origin, { lat, lon })
      : null,
  };
}

function fromWiki(lang: string, page: WikiPage): PlaceSummary {
  const photo = pickCoverPhoto(page.thumbnail?.source, page.original?.source);
  const coords = page.coordinates?.[0];
  return {
    id: wikiId(lang, page.title),
    name: page.title,
    category: page.description?.split(/[,(]/)[0].trim().slice(0, 48) || 'туристичне місце',
    rating: toRating(undefined, Boolean(photo), page.extract?.length ?? 0),
    address: page.description || '',
    lat: coords?.lat ?? null,
    lon: coords?.lon ?? null,
    photo,
    distance: null,
  };
}

async function loadWikiPages(refs: Array<{ lang: string; title: string }>): Promise<Map<string, WikiPage>> {
  const byLang = new Map<string, string[]>();
  for (const ref of refs) {
    const list = byLang.get(ref.lang) ?? [];
    list.push(ref.title);
    byLang.set(ref.lang, list);
  }

  const pages = new Map<string, WikiPage>();
  for (const [lang, titles] of byLang) {
    try {
      const found = await fetchPagesByTitles(lang, titles);
      for (const page of found) {
        pages.set(page.title.toLowerCase(), page);
        pages.set(page.title.replace(/ /g, '_').toLowerCase(), page);
        for (const alias of page.aliases ?? []) {
          pages.set(alias.toLowerCase(), page);
          pages.set(alias.replace(/ /g, '_').toLowerCase(), page);
        }
      }
    } catch {
      continue;
    }
  }
  return pages;
}

function wikiPageFor(
  pages: Map<string, WikiPage>,
  name: string,
  wikipedia?: string,
  extraTitle?: string,
): WikiPage | undefined {
  const tag = parseWikipediaTag(wikipedia);
  if (tag) {
    const hit =
      pages.get(tag.title.toLowerCase()) ||
      pages.get(tag.title.replace(/_/g, ' ').toLowerCase());
    if (hit) return hit;
  }
  if (extraTitle) {
    const hit =
      pages.get(extraTitle.toLowerCase()) ||
      pages.get(extraTitle.replace(/ /g, '_').toLowerCase());
    if (hit) return hit;
  }
  return matchWiki(name, undefined, pages);
}

function commonsPhoto(
  thumbs: Map<string, string>,
  ...raw: Array<string | undefined>
): string | null {
  for (const file of parseCommonsFiles(...raw)) {
    const key = file.toLowerCase();
    const hit = thumbs.get(key) || thumbs.get(key.replace(/^file:/i, ''));
    if (hit) return hit;
  }
  return null;
}

async function enrichPois(pois: OsmPoi[], origin: GeoPoint): Promise<PlaceSummary[]> {
  const qids = pois.map((poi) => parseQid(poi.tags.wikidata)).filter((id): id is string => Boolean(id));
  const fromWd = await wikipediaFromWikidataMany(qids);
  const tagged: Array<{ lang: string; title: string }> = [];
  const guessed: Array<{ lang: string; title: string }> = [];

  for (const poi of pois) {
    const tag = parseWikipediaTag(poi.tags.wikipedia);
    if (tag) {
      tagged.push(tag);
      continue;
    }
    const wd = parseQid(poi.tags.wikidata);
    const hit = wd ? fromWd.get(wd) : undefined;
    if (hit) tagged.push(hit);
    else guessed.push({ lang: 'uk', title: poi.name.replace(/ /g, '_') });
  }

  const [pages, thumbs] = await Promise.all([
    loadWikiPages([...tagged, ...guessed]),
    fetchCommonsThumbs(pois.flatMap((poi) => parseCommonsFiles(poi.tags.image, poi.tags.wikimedia_commons))),
  ]);

  return pois.map((poi) => {
    const wd = parseQid(poi.tags.wikidata);
    const extra = wd ? fromWd.get(wd)?.title : undefined;
    return fromOsmPoi(
      poi,
      origin,
      wikiPageFor(pages, poi.name, poi.tags.wikipedia, extra),
      commonsPhoto(thumbs, poi.tags.image, poi.tags.wikimedia_commons),
    );
  });
}

function dedupePlaces(places: PlaceSummary[]): PlaceSummary[] {
  const kept: PlaceSummary[] = [];
  for (const place of places) {
    const twin = kept.find((item) => {
      if (item.name !== place.name) return false;
      if (item.lat == null || item.lon == null || place.lat == null || place.lon == null) return true;
      return distanceMeters(
        { lat: item.lat, lon: item.lon },
        { lat: place.lat, lon: place.lon },
      ) < 150;
    });
    if (twin) continue;
    kept.push(place);
  }
  return kept;
}

function takeUseful(place: NominatimPlace): boolean {
  if (!place.osm_type || place.osm_id == null) return false;
  const lat = Number(place.lat);
  const lon = Number(place.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  const name = place.name || place.namedetails?.name;
  return Boolean(name) && isUsefulPlace(place.class, place.type, name, place.extratags);
}

async function nominatimFallback(point: GeoPoint, query?: string): Promise<PlaceSummary[]> {
  const seeds = query?.trim() ? [query.trim()] : ['музей', 'парк'];
  const found: NominatimPlace[] = [];
  const seen = new Set<string>();
  let lastError: unknown;

  const push = (place: NominatimPlace) => {
    if (!takeUseful(place)) return;
    const id = osmId(place);
    if (seen.has(id)) return;
    seen.add(id);
    found.push(place);
  };

  for (const q of seeds) {
    if (found.length >= 12) break;
    try {
      const batch = await searchPlaces({
        query: q,
        viewbox: point.boundingBox,
        bounded: Boolean(point.boundingBox),
        limit: 16,
      });
      batch.forEach(push);
    } catch (error) {
      lastError = error;
    }
  }

  if (found.length < 5 && point.label) {
    try {
      const extra = await searchPlaces({
        query: `${seeds[0]} ${point.label}`,
        viewbox: point.boundingBox,
        bounded: false,
        limit: 16,
      });
      extra.forEach(push);
    } catch (error) {
      lastError = error;
    }
  }

  if (!found.length && lastError) throw lastError;

  const qids = found.map((place) => parseQid(place.extratags?.wikidata)).filter((id): id is string => Boolean(id));
  const fromWd = await wikipediaFromWikidataMany(qids);
  const tagged: Array<{ lang: string; title: string }> = [];
  const guessed: Array<{ lang: string; title: string }> = [];
  for (const place of found) {
    const tag = parseWikipediaTag(place.extratags?.wikipedia);
    if (tag) {
      tagged.push(tag);
      continue;
    }
    const wd = parseQid(place.extratags?.wikidata);
    const hit = wd ? fromWd.get(wd) : undefined;
    if (hit) tagged.push(hit);
    else if (place.name) guessed.push({ lang: 'uk', title: place.name.replace(/ /g, '_') });
  }
  const [pages, thumbs] = await Promise.all([
    loadWikiPages([...tagged, ...guessed]),
    fetchCommonsThumbs(found.flatMap((place) => parseCommonsFiles(place.extratags?.image, place.extratags?.wikimedia_commons))),
  ]);
  return found.map((place) => {
    const wd = parseQid(place.extratags?.wikidata);
    const extra = wd ? fromWd.get(wd)?.title : undefined;
    return fromNominatim(
      place,
      wikiPageFor(pages, place.name || '', place.extratags?.wikipedia, extra),
      point,
      commonsPhoto(thumbs, place.extratags?.image, place.extratags?.wikimedia_commons),
    );
  });
}

export async function resolveLocation(input: {
  city?: string;
  lat?: number;
  lon?: number;
}): Promise<GeoPoint> {
  if (input.lat != null && input.lon != null) {
    const label = await reverseGeocode(input.lat, input.lon);
    return {
      lat: input.lat,
      lon: input.lon,
      label,
      boundingBox: boundingBoxAround(input.lat, input.lon, 6),
    };
  }

  if (input.city) {
    return geocodeCity(input.city);
  }

  throw new HttpError(400, 'Потрібне місто або координати');
}

export async function searchLocationPlaces(opts: {
  point: GeoPoint;
  query?: string;
  usedGeo: boolean;
}): Promise<PlaceSummary[]> {
  const query = opts.query?.trim().slice(0, 80);
  const radius = opts.usedGeo ? 3000 : 10000;
  let pois: OsmPoi[] = [];

  try {
    pois = await searchNearby(opts.point.lat, opts.point.lon, radius, query);
    if (pois.length < 6 && opts.usedGeo) {
      try {
        const wider = await searchNearby(opts.point.lat, opts.point.lon, 7000, query);
        if (wider.length > pois.length) pois = wider;
      } catch {
        /* вже є результат з меншого радіуса */
      }
    }
  } catch {
    console.warn('Overpass не відповів, беру Nominatim');
  }

  let results: PlaceSummary[] = [];
  if (pois.length) {
    pois.sort((a, b) => poiScore(b, opts.point) - poiScore(a, opts.point));
    results = await enrichPois(pois.slice(0, 30), opts.point);
  }

  if (results.length < 4) {
    try {
      const extra = await nominatimFallback(opts.point, query);
      const seen = new Set(results.map((place) => place.id));
      for (const place of extra) {
        if (seen.has(place.id)) continue;
        results.push(place);
      }
    } catch (error) {
      if (!results.length) throw error;
    }
  }

  results = dedupePlaces(results);
  if (opts.usedGeo) {
    results.sort((a, b) => {
      const byLandmark = Number(isLandmarkName(b.name)) - Number(isLandmarkName(a.name));
      if (byLandmark) return byLandmark;
      return (a.distance ?? 1e9) - (b.distance ?? 1e9);
    });
  } else {
    results.sort((a, b) => {
      const photos = Number(Boolean(b.photo)) - Number(Boolean(a.photo));
      if (photos) return photos;
      return (a.distance ?? 1e9) - (b.distance ?? 1e9);
    });
  }

  return results.slice(0, 18);
}

async function loadWikiBundle(opts: {
  wikipedia?: string;
  wikidata?: string;
  name?: string;
  image?: string;
  commons?: string;
}): Promise<{ wiki?: WikiPage; photos: string[] }> {
  let ref = parseWikipediaTag(opts.wikipedia);
  if (!ref) ref = await wikipediaFromWikidata(opts.wikidata);
  if (!ref && opts.name) {
    try {
      const uk = await fetchPagesByTitles('uk', [opts.name]);
      if (uk[0]) ref = { lang: 'uk', title: uk[0].title };
    } catch {
      /* спробуємо англійську нижче */
    }
  }
  if (!ref && opts.name) {
    try {
      const en = await fetchPagesByTitles('en', [opts.name]);
      if (en[0]) ref = { lang: 'en', title: en[0].title };
    } catch {
      /* лишаємо без статті */
    }
  }

  let wiki: WikiPage | undefined;
  let photos: string[] = [];
  if (ref) {
    try {
      const pages = await fetchPagesByTitles(ref.lang, [ref.title]);
      wiki = pages[0];
      if (wiki) photos = await fetchMedia(ref.lang, wiki.title);
    } catch {
      wiki = undefined;
    }
  }

  const fromFiles = await fetchCommonsImages(parseCommonsFiles(opts.image, opts.commons));
  const fromUrl = absHttp(opts.image);
  return {
    wiki,
    photos: uniquePhotos(photos, fromFiles, [fromUrl, wiki?.original?.source, wiki?.thumbnail?.source]),
  };
}

function withOpeningHours(tips: PlaceTip[], hours?: string): PlaceTip[] {
  if (!hours) return tips;
  return [{ text: `Години роботи: ${hours}`, source: 'OpenStreetMap' }, ...tips];
}

function detailsFromPoi(poi: OsmPoi, wiki?: WikiPage, photos: string[] = []): PlaceDetails {
  const origin: GeoPoint = { lat: poi.lat, lon: poi.lon, label: '' };
  const summary = fromOsmPoi(poi, origin, wiki);
  return {
    ...summary,
    distance: null,
    photos: uniquePhotos([summary.photo], photos, [wiki?.original?.source, wiki?.thumbnail?.source]),
    tips: withOpeningHours(wiki ? wikiTips(wiki) : [], poi.tags.opening_hours),
    website: absHttp(poi.tags.website || poi.tags.url) || wiki?.fullurl || null,
    wikiUrl: wiki?.fullurl || wiki?.canonicalurl || null,
    osmUrl: `https://www.openstreetmap.org/${poi.osmType}/${poi.osmId}`,
  };
}

export async function getPlaceDetails(id: string): Promise<PlaceDetails> {
  const osm = parseOsmRef(id);
  if (osm) {
    const place = await lookupOsm(osm.ref);
    if (place?.osm_type && place.osm_id != null) {
      const packed = await loadWikiBundle({
        wikipedia: place.extratags?.wikipedia,
        wikidata: place.extratags?.wikidata,
        name: place.name || place.namedetails?.name,
        image: place.extratags?.image,
        commons: place.extratags?.wikimedia_commons,
      });
      const summary = fromNominatim(place, packed.wiki);
      return {
        ...summary,
        photos: uniquePhotos(
          packed.photos,
          [summary.photo, packed.wiki?.original?.source, packed.wiki?.thumbnail?.source],
        ),
        tips: withOpeningHours(packed.wiki ? wikiTips(packed.wiki) : [], place.extratags?.opening_hours),
        website: absHttp(place.extratags?.website || place.extratags?.url) || packed.wiki?.fullurl || null,
        wikiUrl: packed.wiki?.fullurl || packed.wiki?.canonicalurl || null,
        osmUrl: `https://www.openstreetmap.org/${place.osm_type}/${place.osm_id}`,
      };
    }

    const poi = await lookupOverpass(osm.type, osm.osmId);
    if (!poi) throw new HttpError(404, 'Місце вже не знайшлося на карті');
    const packed = await loadWikiBundle({
      wikipedia: poi.tags.wikipedia,
      wikidata: poi.tags.wikidata,
      name: poi.name,
      image: poi.tags.image,
      commons: poi.tags.wikimedia_commons,
    });
    return detailsFromPoi(poi, packed.wiki, packed.photos);
  }

  const wikiRef = parseWikiId(id);
  if (!wikiRef) throw new HttpError(400, 'Невідомий ідентифікатор місця');

  let page: WikiPage | undefined;
  try {
    page = (await fetchPagesByTitles(wikiRef.lang, [wikiRef.title]))[0];
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, 'Зараз не вдалося достукатись до карт. Спробуй ще раз.');
  }
  if (!page) throw new HttpError(404, 'У Wikipedia такого місця немає');

  const photos = uniquePhotos(
    await fetchMedia(wikiRef.lang, page.title),
    [page.original?.source, page.thumbnail?.source],
  );
  const summary = fromWiki(wikiRef.lang, page);

  return {
    ...summary,
    photos,
    tips: wikiTips(page),
    website: page.fullurl || null,
    wikiUrl: page.fullurl || page.canonicalurl || null,
    osmUrl: summary.lat != null && summary.lon != null
      ? `https://www.openstreetmap.org/?mlat=${summary.lat}&mlon=${summary.lon}#map=16/${summary.lat}/${summary.lon}`
      : null,
  };
}

export function toSearchPayload(results: PlaceSummary[], locationLabel: string): SearchPayload {
  return {
    cached: false,
    cacheRemainingMs: null,
    locationLabel,
    results,
  };
}
