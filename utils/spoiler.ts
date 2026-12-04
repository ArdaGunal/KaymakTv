const AYIRAC = '||';
export const SPOILER_MASKESI = '[spoiler]';

export type SpoilerParcasi = { tur: 'metin' | 'spoiler'; metin: string };
export type SpoilerSecimi = { start: number; end: number };

function spoilerTara(metin: string) {
  const parcalar: SpoilerSecimi[] = [];
  let uyari = false;
  let ara = 0;
  while (ara < metin.length) {
    const acilis = metin.indexOf(AYIRAC, ara);
    if (acilis === -1) break;
    const kapanis = metin.indexOf(AYIRAC, acilis + AYIRAC.length);
    if (kapanis === -1) return { parcalar, uyari: true };
    // Boş çift de iki ayracı tüketir. Sonraki arama kapanıştan sonra başlar.
    ara = kapanis + AYIRAC.length;
    if (metin.slice(acilis + AYIRAC.length, kapanis).trim()) {
      parcalar.push({ start: acilis, end: ara });
    } else {
      uyari = true;
    }
  }
  return { parcalar, uyari };
}

export function spoilerDenetle(metin: string) {
  return spoilerTara(metin).uyari;
}

export function spoilerAyristir(metin: string): SpoilerParcasi[] {
  const parcalar: SpoilerParcasi[] = [];
  let duzBaslangic = 0;
  for (const { start, end } of spoilerTara(metin).parcalar) {
    if (start > duzBaslangic) parcalar.push({ tur: 'metin', metin: metin.slice(duzBaslangic, start) });
    parcalar.push({ tur: 'spoiler', metin: metin.slice(start + AYIRAC.length, end - AYIRAC.length) });
    duzBaslangic = end;
  }
  if (duzBaslangic < metin.length) parcalar.push({ tur: 'metin', metin: metin.slice(duzBaslangic) });
  return parcalar;
}

export function spoilerMaskele(metin: string): string {
  return spoilerAyristir(metin).map((parca) => parca.tur === 'spoiler' ? SPOILER_MASKESI : parca.metin).join('');
}

export function spoilerVar(metin: string): boolean {
  return spoilerTara(metin).parcalar.length > 0;
}

export function spoilerSar(metin: string, secim: SpoilerSecimi, yerTutucu = 'spoiler') {
  const bas = Math.max(0, Math.min(secim.start, secim.end, metin.length));
  const son = Math.min(metin.length, Math.max(bas, secim.start, secim.end));
  const { parcalar } = spoilerTara(metin);
  const kesisenler = parcalar.filter((parca) => parca.start < son && bas < parca.end);
  const ilk = kesisenler[0];
  const sonParca = kesisenler.at(-1);
  const kaldir = ilk && (
    (bas === ilk.start && son === ilk.end)
    || (bas >= ilk.start + AYIRAC.length && son <= ilk.end - AYIRAC.length)
  );
  const kesimBasi = Math.min(bas, ilk?.start ?? bas);
  const kesimSonu = Math.max(son, sonParca?.end ?? son);
  let ic = '';
  let oncekiSon = kesimBasi;
  for (const { start, end } of kesisenler) {
    ic += metin.slice(oncekiSon, start) + metin.slice(start + AYIRAC.length, end - AYIRAC.length);
    oncekiSon = end;
  }
  ic += metin.slice(oncekiSon, kesimSonu);
  if (kesimBasi === kesimSonu) ic = yerTutucu;

  const ayirac = kaldir ? '' : AYIRAC;
  const yeniParca = ayirac + ic + ayirac;
  const yeniMetin = metin.slice(0, kesimBasi) + yeniParca + metin.slice(kesimSonu);
  const fark = yeniParca.length - (kesimSonu - kesimBasi);
  const beklenen = parcalar.filter(({ end }) => end <= kesimBasi);
  if (!kaldir) beklenen.push({ start: kesimBasi, end: kesimBasi + yeniParca.length });
  for (const { start, end } of parcalar) {
    if (start >= kesimSonu) beklenen.push({ start: start + fark, end: end + fark });
  }
  // Bitişik veya eşleşmeyen ayraçlar yeni sınırları kaydırırsa metne dokunma.
  const yeniParcalar = spoilerTara(yeniMetin).parcalar;
  if (yeniParcalar.length !== beklenen.length || yeniParcalar.some(
    ({ start, end }, i) => start !== beklenen[i].start || end !== beklenen[i].end,
  )) return { metin, secim: { start: bas, end: son } };

  const start = kesimBasi + ayirac.length;
  return { metin: yeniMetin, secim: { start, end: start + ic.length } };
}
