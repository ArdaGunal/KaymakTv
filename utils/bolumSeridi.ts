// ==========================================================================
// BÖLÜM ŞERİDİ — «S02 | E01 izlendi · 9 bölüm kaldı» (SAF)
// ==========================================================================
// Kullanıcı kararı 2026-12-25: bölüm işaretlenince kart hemen sıradaki bölüme
// geçer, altında ince yeşil bir şerit 2 sn kalır.

/** Şeridin yazdığı bilgi. `kalan` bilinmiyorsa `null` («kaldı» kısmı hiç yazılmaz). */
export interface SeritBilgisi {
  season: number;
  episode: number;
  /** Şerit açıkken işaretlenen toplam bölüm sayısı. */
  adet: number;
  kalan: number | null;
}

export const bolumKodu = (season: number, episode: number): string =>
  `S${String(season).padStart(2, '0')} | E${String(episode).padStart(2, '0')}`;

/** `optimistikIlerleme.ts` → `yayinda` ile aynı kural: tarih yoksa yayınlandı sayılır. */
const yayinda = (firstAired: unknown, simdi: number): boolean => {
  if (!firstAired) return true;
  const t = Date.parse(firstAired as string);
  return !Number.isFinite(t) || t <= simdi;
};

/**
 * Yayınlanmış ve izlenmemiş bölüm sayısı (sıradaki dahil; yayınlanmamış ve özel
 * bölümler hariç) ya da bilinmiyorsa `null`.
 *
 * `aired - completed` KULLANILMAZ: `completed` erken izlenmiş (henüz yayınlanmamış)
 * bölümü de sayar, fark o kadar eksik çıkardı. Yerel liste sunucunun bildirdiği
 * yayınlanmış sayısını kapsamıyorsa (`catalogIncomplete` ya da kısmi liste) tahmin yok.
 */
export function kalanBolum(ilerleme: any, simdi: number = Date.now()): number | null {
  if (!ilerleme || ilerleme.catalogIncomplete || typeof ilerleme.aired !== 'number') return null;
  let yayinlanan = 0;
  let kalan = 0;
  for (const sezon of ilerleme.seasons || []) {
    if (!sezon || sezon.number === 0) continue;
    for (const b of sezon.episodes || []) {
      if (!yayinda(b?.first_aired, simdi)) continue;
      yayinlanan++;
      if (!b.completed) kalan++;
    }
  }
  return yayinlanan === 0 || yayinlanan < ilerleme.aired ? null : kalan;
}

/** Bölüm yerel ilerlemede izlenmiş mi; ilerleme o bölümü bilmiyorsa `null`. */
export function bolumIzlendiMi(ilerleme: any, season: number, episode: number): boolean | null {
  const b = ilerleme?.seasons?.find((s: any) => s?.number === season)
    ?.episodes?.find((e: any) => e?.number === episode);
  return b ? !!b.completed : null;
}

type Cevir = (anahtar: string, secenek?: any) => string;

/** Şeridin iki parçası: ne izlendi, ne kaldı (`null` = yazma). */
export function seritMetinleri(t: Cevir, k: SeritBilgisi): { izlendi: string; kalan: string | null } {
  return {
    izlendi: k.adet > 1
      ? t('media:seritBolumSayisi', { count: k.adet })
      : t('media:seritBolum', { kod: bolumKodu(k.season, k.episode) }),
    kalan: k.kalan ? t('media:seritKalan', { count: k.kalan }) : null,
  };
}

export const seritMetni = (t: Cevir, k: SeritBilgisi): string => {
  const m = seritMetinleri(t, k);
  return m.kalan ? `${m.izlendi} · ${m.kalan}` : m.izlendi;
};
