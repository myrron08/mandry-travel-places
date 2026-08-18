import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boundingBoxAround, distanceMeters, escapeOverpassRegex } from './geo.ts';

describe('distanceMeters', () => {
  it('is ~0 for the same point', () => {
    assert.equal(distanceMeters({ lat: 50.45, lon: 30.52 }, { lat: 50.45, lon: 30.52 }), 0);
  });

  it('puts Maidan a few hundred meters from Khreshchatyk, not another city', () => {
    const meters = distanceMeters(
      { lat: 50.4501, lon: 30.5234 },
      { lat: 50.4472, lon: 30.5226 },
    );
    assert.ok(meters > 200 && meters < 800, `got ${meters}`);
  });
});

describe('boundingBoxAround', () => {
  it('keeps the point inside the box', () => {
    const [west, north, east, south] = boundingBoxAround(49.84, 24.03, 5).split(',').map(Number);
    assert.ok(west < 24.03 && east > 24.03);
    assert.ok(south < 49.84 && north > 49.84);
  });
});

describe('escapeOverpassRegex', () => {
  it('escapes regex metacharacters in a user query', () => {
    assert.equal(escapeOverpassRegex('кафе (центр)'), 'кафе \\(центр\\)');
  });
});
