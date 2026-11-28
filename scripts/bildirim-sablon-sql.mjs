#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const taslak = new URL('../docs/design/BILDIRIM_SABLON_TASLAK.md', import.meta.url);
const sema = new URL('../supabase/schema/', import.meta.url);
const BEKLENEN = 120;
const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

function taslagiOku(metin) {
  const satirlar = [];
  const siralar = new Set();
  let kategori;
  let tablo = false;
  for (const [i, satir] of metin.split(/\r?\n/).entries()) {
    if (/^#{1,6}\s/.test(satir)) {
      kategori = /^## `([a-z_]+)`(?:\s|$)/.exec(satir)?.[1];
      tablo = false;
    }
    if (!kategori) continue;
    if (/^\|\s*dil\s*\|\s*#\s*\|\s*başlık\s*\|\s*gövde\s*\|\s*$/.test(satir)) {
      tablo = true;
      continue;
    }
    if (!satir.startsWith('|')) tablo = false;
    if (!tablo || /^\|(?:\s*-+\s*\|){4}\s*$/.test(satir)) continue;
    const hucreler = /^\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|\s*$/.exec(satir);
    if (!hucreler) throw new Error(`Taslak satırı ${i + 1}: dört alan bekleniyor`);
    const [dil, sira, baslik, govde] = hucreler.slice(1).map((hucre) => hucre.trim());
    if (!['TR', 'EN'].includes(dil) || !/^[1-4]$/.test(sira) || !baslik || !govde || /\uFFFD/.test(baslik + govde)) {
      throw new Error(`Taslak satırı ${i + 1}: geçersiz dil, sıra veya metin`);
    }
    const anahtar = `${kategori}/${dil}/${sira}`;
    if (siralar.has(anahtar)) throw new Error(`Taslakta yinelenen sıra: ${anahtar}`);
    siralar.add(anahtar);
    satirlar.push({ kategori, dil: dil.toLowerCase(), sira: Number(sira), baslik, govde });
  }
  if (satirlar.length !== BEKLENEN) throw new Error(`Taslakta ${BEKLENEN} satır bekleniyor, bulunan: ${satirlar.length}`);
  return satirlar;
}

const sql = (deger) => `'${deger.replaceAll("'", "''")}'`;
const satirlar = taslagiOku(readFileSync(taslak, 'utf8'));
const degerler = satirlar.map(({ kategori, dil, baslik, govde }) =>
  `  (${[kategori, dil, baslik, govde].map(sql).join(', ')})`).join(',\n');
const emojiler = [...new Set(satirlar.flatMap(({ baslik, govde }) => [baslik, govde])
  .flatMap((metin) => metin.match(EMOJI) ?? []))].join('');

// Aynı kategori ve dil içindeki her eski metin çifti tek bir taslak satırını göstermeli.
const eslesmeler = new Set(satirlar.map(({ kategori, dil, baslik, govde }) => JSON.stringify([
  kategori, dil, baslik.replace(EMOJI, '').trim(), govde.replace(EMOJI, '').trim(),
])));
if (eslesmeler.size !== BEKLENEN) throw new Error('Taslakta emoji çıkarılınca çakışan şablonlar var');

const tohum = `-- 099b · bildirim_sablonlari tohumu (K-53, BILDIRIM_SABLON_TASLAK.md v2, 120 satır)
-- M697: üretici betikle yeniden üretildi (node scripts/bildirim-sablon-sql.mjs).
-- Uygulama: kullanıcı SQL Editor. Tekrar çalıştırılabilir (aynı kategori+dil+başlık+gövde varsa eklemez).
BEGIN;
INSERT INTO public.bildirim_sablonlari (kategori, dil, baslik, govde)
SELECT v.kategori, v.dil, v.baslik, v.govde FROM (VALUES
${degerler}
) AS v(kategori, dil, baslik, govde)
WHERE NOT EXISTS (SELECT 1 FROM public.bildirim_sablonlari s WHERE s.kategori=v.kategori AND s.dil=v.dil AND s.baslik=v.baslik AND s.govde=v.govde);
COMMIT;

-- DOĞRULAMA (salt okuma): SELECT kategori, dil, count(*) FROM public.bildirim_sablonlari GROUP BY 1,2 ORDER BY 1,2;  -- beklenen: 15 kategori × (tr 4, en 4)
`;

const onarim = `-- 103 · Bildirim şablonlarının 120 metnini mevcut kimlikleriyle onarır (M697).
-- Uygulama: kullanıcı SQL Editor'de. Üretici: node scripts/bildirim-sablon-sql.mjs
-- Geri alma: Hata halinde işlem geri alınır. Uygulama sonrasında eski 099b ile bozuk metin geri getirilmez.
BEGIN;

CREATE TEMP TABLE bildirim_sablon_103_beklenen (
  kategori text, dil text, baslik text, govde text,
  PRIMARY KEY (kategori, dil, baslik, govde)
) ON COMMIT DROP;

INSERT INTO bildirim_sablon_103_beklenen (kategori, dil, baslik, govde) VALUES
${degerler};

LOCK TABLE public.bildirim_sablonlari IN SHARE ROW EXCLUSIVE MODE;

-- Bozuk tohumda BMP emojileri kalmış, vekil çiftler U+FFFD olmuş olabilir.
-- Emoji karakter listesi taslaktaki Extended_Pictographic, U+FE0F ve ZWJ eşleşmelerinden üretilir.
UPDATE public.bildirim_sablonlari AS s
SET baslik = v.baslik, govde = v.govde
FROM bildirim_sablon_103_beklenen AS v
WHERE s.kategori = v.kategori AND s.dil = v.dil
  AND btrim(translate(s.baslik, ${sql('|' + '\uFFFD' + emojiler)}, '')) = btrim(translate(v.baslik, ${sql(emojiler)}, ''))
  AND btrim(translate(s.govde, ${sql('|' + '\uFFFD' + emojiler)}, '')) = btrim(translate(v.govde, ${sql(emojiler)}, ''))
  AND (s.baslik, s.govde) IS DISTINCT FROM (v.baslik, v.govde);

-- KULLANICI ONAYIYLA: bozuk kutu kayıtları
DO $$
DECLARE silinen bigint;
BEGIN
  DELETE FROM public.bildirim_kutusu
  WHERE kanal = 'icerik' AND (baslik LIKE '|_|%' OR govde LIKE '|_|%');
  GET DIAGNOSTICS silinen = ROW_COUNT;
  RAISE NOTICE 'Bozuk içerik kutusu kaydı silindi: %', silinen;
END;
$$;

DO $$
DECLARE toplam bigint;
DECLARE dogru bigint;
BEGIN
  SELECT count(*) INTO toplam FROM public.bildirim_sablonlari;
  SELECT count(*) INTO dogru
  FROM bildirim_sablon_103_beklenen AS v
  WHERE EXISTS (
    SELECT 1 FROM public.bildirim_sablonlari AS s
    WHERE (s.kategori, s.dil, s.baslik, s.govde) = (v.kategori, v.dil, v.baslik, v.govde)
  );
  IF toplam <> ${BEKLENEN} OR dogru <> ${BEKLENEN} OR EXISTS (
    SELECT 1 FROM public.bildirim_sablonlari
    WHERE baslik ~ '[|�]' OR govde ~ '[|�]'
  ) THEN
    RAISE EXCEPTION '103 şablon doğrulaması başarısız (toplam %, doğru %)', toplam, dogru;
  END IF;
END;
$$;

COMMIT;
`;

writeFileSync(new URL('099b_bildirim_sablon_tohumu.sql', sema), tohum);
writeFileSync(new URL('103_bildirim_sablon_onarim.sql', sema), onarim);
console.log(`${satirlar.length} şablon: 099b ve 103 üretildi.`);
