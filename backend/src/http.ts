export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const USER_AGENT = 'Mandry/1.0 (Dmitry Myronenko)';

export async function getJson<T>(url: string, timeoutMs = 10_000): Promise<T> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.error(`Upstream ${response.status} ${url}: ${body.slice(0, 180)}`);
      throw new HttpError(502, 'Зараз не вдалося достукатись до карт. Спробуй ще раз.');
    }

    return response.json() as Promise<T>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error(error);
    throw new HttpError(502, 'Зараз не вдалося достукатись до карт. Спробуй ще раз.');
  }
}

export async function postForm<T>(url: string, body: string, timeoutMs = 18_000): Promise<T> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(`Upstream ${response.status} ${url}: ${text.slice(0, 180)}`);
      throw new HttpError(502, 'Зараз не вдалося достукатись до карт. Спробуй ще раз.');
    }

    return response.json() as Promise<T>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error(error);
    throw new HttpError(502, 'Зараз не вдалося достукатись до карт. Спробуй ще раз.');
  }
}

let nominatimQueue: Promise<unknown> = Promise.resolve();
let lastNominatimAt = 0;

export function withNominatimLimit<T>(task: () => Promise<T>): Promise<T> {
  const run = nominatimQueue.then(async () => {
    const wait = 1100 - (Date.now() - lastNominatimAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastNominatimAt = Date.now();
    return task();
  });

  nominatimQueue = run.then(
    () => undefined,
    () => undefined,
  );

  return run;
}
