import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cacheKey, TtlCache } from './cache.ts';

describe('TtlCache', () => {
  it('returns stored value before ttl', () => {
    const cache = new TtlCache(1000);
    cache.set('lviv', { places: 3 });

    const hit = cache.get<{ places: number }>('lviv');
    assert.ok(hit);
    assert.equal(hit.data.places, 3);
    assert.ok(hit.remainingMs > 0);
  });

  it('misses after ttl', async () => {
    const cache = new TtlCache(25);
    cache.set('kyiv', ['sofia']);

    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(cache.get('kyiv'), null);
  });

  it('drops oldest entries when full', () => {
    const cache = new TtlCache(10_000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);

    assert.equal(cache.get('a'), null);
    assert.equal(cache.get('b')?.data, 2);
    assert.equal(cache.get('c')?.data, 3);
  });
});

describe('cacheKey', () => {
  it('treats same city written differently as one key', () => {
    assert.equal(cacheKey(['Kyiv', 'музей']), cacheKey(['  kyiv ', 'МУЗЕЙ']));
  });
});
