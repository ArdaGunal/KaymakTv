// Hangi sekme seçili? Yan menü (`Sidebar`) ile masaüstü üst çubuğu (`UstCubuk`) aynı kuralı kullanır.

/** Expo Router yolundan görünmeyen grupları çıkarıp detay sayfalarını sekmesine eşler. */
export function sekmeYolu(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/, 1)[0] || '/';
  const segments = pathOnly
    .split('/')
    .filter(Boolean)
    .filter((segment) => !(segment.startsWith('(') && segment.endsWith(')')));
  const path = `/${segments.join('/')}`;

  if (path === '/show' || path.startsWith('/show/') || path === '/episode' || path.startsWith('/episode/')) {
    return '/shows';
  }
  if (path === '/movie' || path.startsWith('/movie/')) return '/movies';
  return path;
}

export const sekmeSeciliMi = (etkinYol: string, sekme: string): boolean =>
  etkinYol === sekme || etkinYol.startsWith(`${sekme}/`);

/** Sekmelerden birinde miyiz (üstüne detay ya da ayar sayfası açılmamış)? */
export const sekmelerdeMi = (segments: readonly string[]): boolean =>
  segments[0] === '(protected)' && segments[1] === '(tabs)';

interface GezintiDurumu {
  routes: readonly { name: string; state?: unknown }[];
}

/**
 * Açık sayfanın ARKASINDA sekmeler duruyor mu? Listeden girilen detayda evet; paylaşılan bağlantıyla
 * doğrudan açılan sayfada hayır.
 */
export function sekmelerArkadaMi(durum: GezintiDurumu | undefined): boolean {
  const ic = (d: GezintiDurumu | undefined, ad: string) => d?.routes?.find((r) => r.name === ad)?.state as GezintiDurumu | undefined;
  // Expo Router uygulamanın yığınını `__root` adlı bir kutunun içinde tutar.
  return !!ic(ic(durum, '__root'), '(protected)')?.routes?.some((r) => r.name === '(tabs)');
}

/** Kökte duran, girişten bağımsız açılan sayfalar. */
const DETAY_KOKLERI = new Set(['show', 'movie', 'episode', 'reviews', 'activity', 'u']);

/**
 * Üst çubuk hangi sayfada görünür: uygulamanın içi ve detaylar. Karşılama, giriş, indirme ve yasal
 * sayfalarda, tam ekran fragmanda ve giriş akışının parçası olan «Hesap Seç»te görünmez.
 */
export function ustCubukGorunurMu(segments: readonly string[]): boolean {
  if (segments[0] === '(protected)') return segments[1] !== 'hesap-sec';
  return DETAY_KOKLERI.has(segments[0]);
}
