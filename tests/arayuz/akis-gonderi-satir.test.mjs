import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

// K-91 · Akış gönderisi satırla da kesilir (inceleme kartıyla aynı mantık).
const root = fileURLToPath(new URL('../..', import.meta.url));
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const { notUzunMu } = tsLoader(root)('features/feed/utils/notUzunMu.ts');

test('6 · 26 kısa satır kesilir, 4 satır kesilmez, 221 karakter bugünkü gibi kesilir', () => {
  const satirlar = (n) => Array.from({ length: n }, (_, i) => `s${i}`).join('\n');
  assert.equal(notUzunMu(satirlar(26)), true, '26 kısa satır');
  assert.equal(notUzunMu(satirlar(5)), true, '5 satır');
  assert.equal(notUzunMu(satirlar(4)), false, '4 satır');
  assert.equal(notUzunMu(satirlar(4) + '\n\n\n  \n'), false, 'sondaki boş satırlar sayılmaz');
  assert.equal(notUzunMu('a'.repeat(221)), true, '221 karakter');
  assert.equal(notUzunMu('a'.repeat(220)), false, '220 karakter');
  assert.equal(notUzunMu('kısa'), false);
  // Ölçü maskeli metinde: spoiler içindeki satırlar tek «[spoiler]» sayılır.
  assert.equal(notUzunMu('a\n||1\n2\n3\n4\n5||\nb'), false, 'spoiler içi satırlar');
  assert.equal(notUzunMu('||' + 'x'.repeat(300) + '||'), false, 'spoiler içi uzunluk');
});

test('6 · kart bağlantısı: kesme kararı ortak işlevden, 4 satır', () => {
  const not = oku('features/feed/components/FeedActivityNote.tsx');
  assert.match(not, /const isLong = notUzunMu\(note\);/);
  assert.match(not, /numberOfLines=\{isLong \? NOT_SATIR_SINIRI : undefined\}/);
});
