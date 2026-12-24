/** Trakt tür kısa adını (`science-fiction`) okunur hale getirir; çevirisi olmayan tür için yedek. */
export function prettifySlug(slug: string): string {
  return slug
    .split('-')
    .map((part) => (part ? part[0].toLocaleUpperCase() + part.slice(1) : part))
    .join(' ');
}

/** Tür listesini uygulama dilinde yazar: «Dram, Bilim Kurgu». `t` `media` ad alanından gelir. */
export function turAdlari(turler: unknown, t: (anahtar: string, yedek: string) => string): string {
  if (!Array.isArray(turler)) return '';
  return turler.filter((s) => typeof s === 'string' && s).map((s) => t(`genres.${s}`, prettifySlug(s))).join(', ');
}
