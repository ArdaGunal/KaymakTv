// Profil liste bölümü (M721): tek listede başlık listenin adı ve dokunuş listeyi doğrudan açar;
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

test('Liste yoksa varsayılan başlık, hedef yok', () => {
  assert.deepEqual(duz(listeBolumu([], 'Listelerim')), { baslik: 'Listelerim', hedef: null, tekListe: false });
});

test('Tek liste: başlık listenin adı, hedef listenin kendisi', () => {
  assert.deepEqual(duz(listeBolumu([{ id: 'a1', ad: 'Koleksiyonum' }], 'Listelerim')),
    { baslik: 'Koleksiyonum', hedef: { pathname: '/list/[id]', params: { id: 'a1' } }, tekListe: true });
  assert.equal(listeBolumu([{ id: 'a1', ad: '   ' }], 'Listelerim').baslik, 'Listelerim');
});

test('Birden çok liste: «Listelerim» ve liste rafı', () => {
  assert.deepEqual(duz(listeBolumu([{ id: 'a', ad: 'A' }, { id: 'b', ad: 'B' }], 'Listelerim')),
    { baslik: 'Listelerim', hedef: '/(protected)/library/lists', tekListe: false });
});

test('Profil ve raf başlığında kota metni kullanılmaz', () => {
  for (const f of ['screens/ProfileMobile.tsx', 'app/(protected)/(tabs)/profile.web.tsx', 'components/lists/KaymakListeRafi.tsx']) {
    assert.ok(!kaynak(f).includes("'listeKota'") && !kaynak(f).includes("media:listeKota"), f + ' kota metnini geri getirdi');
    if (!f.includes('Rafi')) assert.ok(kaynak(f).includes('listeBolumu('), f + ' ortak bölüm kararını kullanmıyor');
  }
});
