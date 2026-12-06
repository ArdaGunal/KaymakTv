// Profil liste bölümü (M722): başlık her zaman «Listelerim»; kart listeyi açar, «Tümünü gör» rafa gider;
// kota («3 listeden 1’i») başlığa dönmez.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { listeBolumu } = tsLoader(root, {})('utils/listeBolumu.ts');
// vm bağlamından gelen nesne başka bir realm'de: düz JSON ile karşılaştır.
const duz = x => JSON.parse(JSON.stringify(x));
const kaynak = f => fs.readFileSync(path.join(root, f), 'utf8');

test('Liste yoksa başlık sabit, hedef ve sayı yok', () => {
  assert.deepEqual(duz(listeBolumu([], 'Listelerim')), { baslik: 'Listelerim', hedef: null });
});

test('Tek liste: başlık listenin adına DÖNÜŞMEZ, sayı rozeti yok, «Tümünü gör» rafa gider (M722)', () => {
  assert.deepEqual(duz(listeBolumu([{ id: 'a1' }], 'Listelerim')), { baslik: 'Listelerim', hedef: '/(protected)/library/lists' });
});

test('Birden çok liste: sabit başlık + sayı + raf', () => {
  assert.deepEqual(duz(listeBolumu([{ id: 'a' }, { id: 'b' }], 'Listelerim')),
    { baslik: 'Listelerim', hedef: '/(protected)/library/lists', sayi: 2 });
});

test('Profil ve raf başlığında kota metni kullanılmaz', () => {
  for (const f of ['screens/ProfileMobile.tsx', 'app/(protected)/(tabs)/profile.web.tsx', 'components/lists/KaymakListeRafi.tsx']) {
    assert.ok(!kaynak(f).includes("'listeKota'") && !kaynak(f).includes("media:listeKota"), f + ' kota metnini geri getirdi');
    if (!f.includes('Rafi')) assert.ok(kaynak(f).includes('listeBolumu('), f + ' ortak bölüm kararını kullanmıyor');
  }
});
