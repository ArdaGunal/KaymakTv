import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const dosyalar = [
  'docs/design/BILDIRIM_SABLON_TASLAK.md',
  'supabase/schema/099b_bildirim_sablon_tohumu.sql',
  'supabase/schema/103_bildirim_sablon_onarim.sql',
].map((yol) => new URL(`../../${yol}`, import.meta.url));
const yedek = new URL(`${dosyalar[1].href}.bozuk-yedek`);
const sqlDizesi = "'((?:[^']|'')*)'";
const demet = new RegExp(`^  \\(${Array(4).fill(sqlDizesi).join(', ')}\\)[,;]?\\r?$`, 'gm');
const sqlSatirlari = (sql) => [...sql.matchAll(demet)].map((m) => m.slice(1).map((s) => s.replaceAll("''", "'")));
const yerelDosyalarYok = dosyalar.every((dosya) => !existsSync(dosya));

// Bu üç dosya açık git kopyasına dahil edilmez. Yerel kopya eksikse sınama hata verir.
test('099b ve 103, taslaktaki 120 şablonu birebir içerir', {
  skip: yerelDosyalarYok && 'taslak ve SQL dosyaları git dışında',
}, () => {
  const [taslak, ...sqlDosyalari] = dosyalar.map((dosya) => readFileSync(dosya, 'utf8'));
  let kategori;
  const beklenen = [];
  for (const satir of taslak.split(/\r?\n/)) {
    if (satir.startsWith('## ')) kategori = satir.split('`')[1];
    if (!kategori || !/^\| (TR|EN) \|/.test(satir)) continue;
    const [, dil, , baslik, govde] = satir.split('|').map((hucre) => hucre.trim());
    beklenen.push([kategori, dil.toLowerCase(), baslik, govde]);
  }
  assert.equal(beklenen.length, 120);
  for (const [i, sql] of sqlDosyalari.entries()) {
    const satirlar = sqlSatirlari(sql);
    assert.deepEqual(satirlar, beklenen, dosyalar[i + 1].pathname);
    for (const [, , baslik, govde] of satirlar) {
      assert.doesNotMatch(baslik, /^\|.\||\uFFFD/u);
      assert.doesNotMatch(govde, /^\|.\||\uFFFD/u);
    }
  }
});

test('103 eşleşmesi eski 099b yedeğindeki her satırı tek bir doğru şablona bağlar', {
  skip: yerelDosyalarYok && 'SQL dosyaları git dışında',
}, () => {
  const onarim = readFileSync(dosyalar[2], 'utf8');
  const eski = sqlSatirlari(readFileSync(yedek, 'utf8'));
  const yeni = sqlSatirlari(onarim);
  const [, eskidenSil, yenidenSil] = onarim.match(/translate\(s\.baslik, '([^']*)', ''\)\) = btrim\(translate\(v\.baslik, '([^']*)', ''\)\)/);
  const anahtar = ([kategori, dil, ...metinler], sil) => JSON.stringify([
    kategori, dil, ...metinler.map((metin) => Array.from(metin).filter((karakter) => !sil.includes(karakter)).join('').trim()),
  ]);
  const eskiAnahtarlar = eski.map((satir) => anahtar(satir, eskidenSil));
  const yeniAnahtarlar = yeni.map((satir) => anahtar(satir, yenidenSil));
  assert.equal(new Set(yeniAnahtarlar).size, 120);
  assert.deepEqual(eskiAnahtarlar, yeniAnahtarlar);
});
