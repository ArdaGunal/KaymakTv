/**
 * Maraton kartı bölüm aralığı (M728).
 *
 * Sunucu `bolumler` dizisini izleme zamanına göre kurar (mühürlü
 * `gizli.akis_maraton_karti`): toplu içe alımda damgalar eşit olduğundan sıra
 * fiilen rastgele kimlik sırasıdır, tekrar izlemeler de sona düşer. Aralık bu
 * yüzden dizinin ucundan değil, bölüm numarasından kurulur (v1.0.2 davranışı).
 *
 * Aynı sezonda kopuk bölümler varsa (E01, E02, E08) «arası» metni yanıltır:
 * `episodeRange` boş döner, kart yalnız bölüm sayısını gösterir. Sezon geçişleri
 * kopukluk sayılmaz (sezonun bölüm sayısı istemcide bilinmiyor; v1.0.4).
 */

export type BolumKodu = { sezon: number; bolum: number };
export type MaratonAraligi = { firstEpisode: string; lastEpisode: string; episodeRange: string };

export function bolumKodunuCoz(kod: string): BolumKodu | null {
  const m = /^S(\d+)E(\d+)$/i.exec(kod.trim());
  return m ? { sezon: Number(m[1]), bolum: Number(m[2]) } : null;
}

/** (sezon, bölüm) artan; çözülemeyen kodlar sona, kendi aralarında metin sırasıyla. */
export function bolumKoduKarsilastir(a: string, b: string): number {
  const x = bolumKodunuCoz(a);
  const y = bolumKodunuCoz(b);
  if (x && y) return x.sezon - y.sezon || x.bolum - y.bolum;
  if (x) return -1;
  if (y) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function maratonAraligi(kodlar: string[]): MaratonAraligi {
  const sirali = [...new Set(kodlar.filter(Boolean))].sort(bolumKoduKarsilastir);
  const firstEpisode = sirali[0] ?? '';
  const lastEpisode = sirali[sirali.length - 1] ?? '';
  if (firstEpisode === lastEpisode) return { firstEpisode, lastEpisode, episodeRange: firstEpisode };
  const cozulen = sirali.map(bolumKodunuCoz);
  const kopuk = cozulen.some((k, i) => {
    const onceki = i > 0 ? cozulen[i - 1] : null;
    return !!k && !!onceki && k.sezon === onceki.sezon && k.bolum - onceki.bolum > 1;
  });
  return { firstEpisode, lastEpisode, episodeRange: kopuk ? '' : `${firstEpisode} – ${lastEpisode}` };
}
