import type { ShowCategories, TrackingCard } from '../store/tracking/trackingLogic';

/**
 * Takip listesinde kartın yeri (kullanıcı kararı 2026-12-25). Bölüm işaretlenince
 * dizi listenin başına çıkar (SIRA-01); ama şerit ekrandayken HİÇBİR kart yer
 * değiştirmez, yoksa aynı noktaya ikinci basış başka dizinin bölümünü işaretler.
 * Bekleme bitince kart görünür biçimde yukarı kayar. Bu dosya yalnız saf hesaptır.
 */

export const TAKIP_BOLUMLERI = ['upNext', 'paused', 'notStarted'] as const;
export type Sira = Record<(typeof TAKIP_BOLUMLERI)[number], number[]>;
/** Beklemesi biten ve yeri değişen kartlar; her olay yeni bir nesnedir. */
export interface Tasinan { ids: number[] }

/** Kartların yeni yerine kayma süresi; bu sırada gelen basış da yok sayılır. */
export const KAYMA_MS = 520;
/** Yukarı çıkan kartın parlak kenarının kayma bittikten sonra sönme süresi. */
export const VURGU_SONME_MS = 700;

export const siraAl = (k: ShowCategories): Sira => ({
  upNext: k.upNext.map((x) => x.id), paused: k.paused.map((x) => x.id), notStarted: k.notStarted.map((x) => x.id),
});

const duz = (s: Sira): string[] => TAKIP_BOLUMLERI.flatMap((b) => s[b].map((id) => `${b}:${id}`));
const ayniMi = (a: Sira, b: Sira) => duz(a).join() === duz(b).join();

/** Taze kart verisi, eski yerler. Listeden düşen çıkar; yeni gelen bölümünün sonuna eklenir. */
export function sirayiTut(yeni: ShowCategories, eski: Sira): ShowCategories {
  const kartlar = new Map<number, TrackingCard>();
  for (const b of TAKIP_BOLUMLERI) for (const k of yeni[b]) kartlar.set(k.id, k);
  const eskiler = new Set(TAKIP_BOLUMLERI.flatMap((b) => eski[b]));
  const sonuc = { ...yeni };
  for (const b of TAKIP_BOLUMLERI) {
    sonuc[b] = [
      ...eski[b].flatMap((id) => kartlar.get(id) ?? []),
      ...yeni[b].filter((k) => !eskiler.has(k.id)),
    ];
  }
  return ayniMi(siraAl(sonuc), siraAl(yeni)) ? yeni : sonuc;
}

/** Bekletilen kartlardan yukarı çıkanlar; hiçbiri çıkmadıysa `null` (animasyon yok). */
export function yukselenler(eski: Sira, yeni: ShowCategories, tutulan: ReadonlySet<number>): Tasinan | null {
  const sade = (s: Sira) => duz(s).map((x) => Number(x.split(':')[1]));
  const once = sade(eski);
  const simdi = siraAl(yeni);
  const sonra = sade(simdi);
  const ids = [...tutulan].filter((id) => {
    const a = once.indexOf(id);
    const b = sonra.indexOf(id);
    if (a < 0 || b < 0) return false;
    // Üstünden en az bir kart ALTINA geçtiyse ya da bölümü değiştiyse yükselmiştir.
    return once.slice(0, a).some((x) => sonra.indexOf(x) > b) || TAKIP_BOLUMLERI.some((s) => eski[s].includes(id) && !simdi[s].includes(id));
  });
  return ids.length ? { ids } : null;
}

/**
 * Satırların yeni yerlerine göre eski yerleri (px): `translateY` bununla başlar, 0'a iner.
 * Ölçüsü bilinmeyen (çizilmemiş) satır bilinenlerin ortancası sayılır.
 */
export function kaymaHesapla(once: string[], sonra: string[], boy: (satir: string) => number | undefined): Map<string, number> {
  const bilinen = [...once, ...sonra].flatMap((s) => (s[0] === '#' ? [] : boy(s) ?? [])).sort((a, b) => a - b);
  const varsayilan = bilinen[bilinen.length >> 1] ?? 0;
  const yerler = (satirlar: string[]) => {
    const m = new Map<string, number>();
    let y = 0;
    for (const s of satirlar) { m.set(s, y); y += boy(s) ?? varsayilan; }
    return m;
  };
  const a = yerler(once);
  const b = yerler(sonra);
  const sonuc = new Map<string, number>();
  for (const [s, y] of b) {
    const fark = (a.get(s) ?? y) - y;
    if (fark) sonuc.set(s, fark);
  }
  return sonuc;
}
