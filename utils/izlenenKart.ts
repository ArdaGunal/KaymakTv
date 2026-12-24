import { gorunenBaslik } from './gorunenBaslik';

// ==========================================================================
// İZLENEN YAPIM KARTI — profil raflarının ve karşılaştırmanın saf hesabı
// ==========================================================================
// Kendi profilim ve başkasının profili AYNI kart biçimini kullanır (v1.0.4 UI).
// Kaynak kayıt `{ last_watched_at, show | movie }` (Trakt ve kütüphane deposu
// aynı biçimde). SAF — React Native bağımlılığı yok, testte doğrudan çalışır.

export type YapimTuru = 'show' | 'movie';

export interface YapimKarti {
  /** Tür + kimlik; karışık listede de eşsiz. */
  key: string;
  id: number | undefined;
  tmdbId: number | undefined;
  title: string;
  tur: YapimTuru;
  /** Son izleme anı (ms); bilinmiyorsa 0. */
  izlendi: number;
  /** Başkasının profilinde: bunu ben de izledim. */
  sendeVar: boolean;
}

const yapimi = (kayit: any, tur: YapimTuru) => (tur === 'show' ? kayit?.show : kayit?.movie);

/** Dizi ve film kimlikleri çakışabilir (TMDB ayrı sayar): anahtarda tür var. */
const kimlikAnahtarlari = (ids: any, tur: YapimTuru): string[] => [
  ...(ids?.trakt ? [`${tur}:trakt:${ids.trakt}`] : []),
  ...(ids?.tmdb ? [`${tur}:tmdb:${ids.tmdb}`] : []),
];

/** Bir kitaplığın hızlı «bunda var mı» kümesi. */
export function kitaplikKumesi(diziler: readonly any[] | null | undefined, filmler: readonly any[] | null | undefined): ReadonlySet<string> {
  const kume = new Set<string>();
  (diziler ?? []).forEach((k) => kimlikAnahtarlari(k?.show?.ids, 'show').forEach((a) => kume.add(a)));
  (filmler ?? []).forEach((k) => kimlikAnahtarlari(k?.movie?.ids, 'movie').forEach((a) => kume.add(a)));
  return kume;
}

/** Kayıtları karta çevirir: son izlenen başta, yinelenen kayıt tek kart. */
export function izlenenKartlari(
  kayitlar: readonly any[] | null | undefined,
  tur: YapimTuru,
  dil: string,
  benimkiler?: ReadonlySet<string>,
): YapimKarti[] {
  const gorulen = new Set<string>();
  const kartlar: YapimKarti[] = [];
  (kayitlar ?? []).forEach((kayit, sira) => {
    const yapim = yapimi(kayit, tur);
    if (!yapim) return;
    const kimlik = yapim.ids?.trakt ?? yapim.ids?.tmdb;
    const key = kimlik != null ? `${tur}-${kimlik}` : `${tur}-sira${sira}`;
    if (gorulen.has(key)) return;
    gorulen.add(key);
    kartlar.push({
      key,
      id: yapim.ids?.trakt,
      tmdbId: yapim.ids?.tmdb,
      title: gorunenBaslik(yapim, dil),
      tur,
      izlendi: Date.parse(kayit.last_watched_at) || 0,
      sendeVar: !!benimkiler && kimlikAnahtarlari(yapim.ids, tur).some((a) => benimkiler.has(a)),
    });
  });
  return kartlar.sort((a, b) => b.izlendi - a.izlendi);
}

/** Dizi ve filmleri tek sırada birleştirir: son izlenen başta. */
export const kartlariBirlestir = (...listeler: readonly YapimKarti[][]): YapimKarti[] =>
  listeler.flat().sort((a, b) => b.izlendi - a.izlendi);
