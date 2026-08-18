import cors from 'cors';
import express from 'express';
import { cacheKey, TtlCache } from './cache.ts';
import { HttpError } from './http.ts';
import { fetchUpstreamPhoto, proxyPhoto } from './photo.ts';
import { getPlaceDetails, resolveLocation, searchLocationPlaces, toSearchPayload } from './places.ts';
import type { PlaceDetails, PlaceSummary, SearchPayload } from './types.ts';

const app = express();
const port = Number(process.env.PORT) || 3000;
const cache = new TtlCache();

app.disable('x-powered-by');

app.use(cors({ origin: [/localhost:\d+$/, /127\.0\.0\.1:\d+$/] }));
app.use(express.json());

app.use((req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    const cacheHeader = res.getHeader('X-Cache');
    const extra = cacheHeader ? ` cache=${cacheHeader}` : '';
    const logged = req.path === '/api/photo' ? '/api/photo' : req.originalUrl;
    console.log(`${req.method} ${logged} ${res.statusCode} ${Date.now() - started}ms${extra}`);
  });
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, cacheSize: cache.size() });
});

app.get('/api/photo', async (req, res) => {
  const raw = String(req.query.u ?? '');
  try {
    const photo = await fetchUpstreamPhoto(raw);
    if (!photo) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', photo.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(photo.body);
  } catch {
    res.status(502).end();
  }
});

app.get('/api/places', async (req, res, next) => {
  try {
    const city = String(req.query.city ?? '').trim().slice(0, 80);
    const query = String(req.query.q ?? '').trim().slice(0, 80);
    const lat = req.query.lat === undefined || req.query.lat === '' ? undefined : Number(req.query.lat);
    const lon = req.query.lon === undefined || req.query.lon === '' ? undefined : Number(req.query.lon);

    if (lat !== undefined && !Number.isFinite(lat)) {
      throw new HttpError(400, 'Некоректна широта');
    }
    if (lon !== undefined && !Number.isFinite(lon)) {
      throw new HttpError(400, 'Некоректна довгота');
    }
    if (lat !== undefined && (lat < -90 || lat > 90)) {
      throw new HttpError(400, 'Широта поза межами');
    }
    if (lon !== undefined && (lon < -180 || lon > 180)) {
      throw new HttpError(400, 'Довгота поза межами');
    }
    if ((lat !== undefined) !== (lon !== undefined)) {
      throw new HttpError(400, 'Широту і довготу треба передавати разом');
    }
    if (!city && lat === undefined) {
      throw new HttpError(400, 'Вкажи місто або геолокацію');
    }

    const usedGeo = lat !== undefined && lon !== undefined;
    const geoBucket = usedGeo ? `${lat!.toFixed(2)},${lon!.toFixed(2)}` : '';
    const key = cacheKey(['search', city, query, geoBucket]);
    const hit = cache.get<SearchPayload>(key);

    if (hit) {
      res.setHeader('X-Cache', 'HIT');
      res.json({
        ...withProxiedSearch(hit.data),
        cached: true,
        cacheRemainingMs: hit.remainingMs,
      });
      return;
    }

    const locationKey = cacheKey(['city', city || geoBucket]);
    const cachedPoint = cache.get<Awaited<ReturnType<typeof resolveLocation>>>(locationKey);
    const point = cachedPoint?.data ?? await resolveLocation({ city: city || undefined, lat, lon });
    if (!cachedPoint) cache.set(locationKey, point);
    const results = await searchLocationPlaces({ point, query: query || undefined, usedGeo });
    const payload = toSearchPayload(results, point.label);

    cache.set(key, payload);
    res.setHeader('X-Cache', 'MISS');
    res.json(withProxiedSearch(payload));
  } catch (error) {
    next(error);
  }
});

app.get('/api/places/:id', async (req, res, next) => {
  try {
    const id = safeId(req.params.id);
    if (!id) throw new HttpError(400, 'Невідомий ідентифікатор місця');
    const key = cacheKey(['place', id]);
    const hit = cache.get<PlaceDetails>(key);

    if (hit) {
      res.setHeader('X-Cache', 'HIT');
      res.json(withProxiedDetails(hit.data));
      return;
    }

    const details = await getPlaceDetails(id);
    cache.set(key, details);
    res.setHeader('X-Cache', 'MISS');
    res.json(withProxiedDetails(details));
  } catch (error) {
    next(error);
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Немає такого запиту' });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const error = err as { status?: number; message?: string };
  const status = error.status && error.status >= 400 ? error.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Щось упало на сервері, спробуй ще раз' : error.message || 'Помилка запиту',
  });
});

app.listen(port, () => {
  console.log(`Mandry API: http://localhost:${port}`);
});

function withProxiedSearch(payload: SearchPayload): SearchPayload {
  return {
    ...payload,
    results: payload.results.map(withProxiedSummary),
  };
}

function withProxiedSummary(place: PlaceSummary): PlaceSummary {
  return { ...place, photo: proxyPhoto(place.photo) };
}

function withProxiedDetails(place: PlaceDetails): PlaceDetails {
  return {
    ...place,
    photo: proxyPhoto(place.photo),
    photos: place.photos.map((url) => proxyPhoto(url)).filter((url): url is string => Boolean(url)),
  };
}

function safeId(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
