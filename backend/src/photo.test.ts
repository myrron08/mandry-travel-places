import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { allowedPhotoUrl, proxyPhoto } from './photo.ts';

describe('photo proxy', () => {
  it('rewrites wikimedia covers through /api/photo', () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg';
    assert.equal(proxyPhoto(src), `/api/photo?u=${encodeURIComponent(src)}`);
  });

  it('keeps already proxied urls', () => {
    assert.equal(proxyPhoto('/api/photo?u=https://upload.wikimedia.org/x.jpg'), '/api/photo?u=https://upload.wikimedia.org/x.jpg');
  });

  it('rejects random hosts', () => {
    assert.equal(allowedPhotoUrl('https://evil.example/a.jpg'), null);
    assert.equal(proxyPhoto('https://cdn.example/a.jpg'), 'https://cdn.example/a.jpg');
  });
});
