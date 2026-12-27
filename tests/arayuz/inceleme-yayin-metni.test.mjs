import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// K-91 · İnceleme akışa düşmez, yapımın sayfasında yayınlanır: pencere metni TR, EN ve yedek.
const root = fileURLToPath(new URL('../..', import.meta.url));
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('inceleme metni: yapımın sayfasında yayınlanır (TR, EN, yedek metin)', () => {
  const tr = JSON.parse(oku('locales/tr/media.json'));
  const en = JSON.parse(oku('locales/en/media.json'));
  assert.equal(tr.reviewPublishNote, 'İncelemen bu yapımın sayfasında yayınlanır.');
  assert.equal(en.reviewPublishNote, 'Your review is published on this title’s page.');
  const pencere = oku('components/reviews/WriteReviewSheet.tsx');
  assert.ok(pencere.includes("t('reviewPublishNote', 'İncelemen bu yapımın sayfasında yayınlanır.')"));
  assert.doesNotMatch(pencere + tr.reviewPublishNote + en.reviewPublishNote, /akışında yayınlanır|KaymakTV feed/);
});
