import type { KutuphaneYaniti } from './libraryTypes';

const ALANLAR = ['diziler', 'filmler', 'puanDiziler', 'puanFilmler', 'puanBolumler', 'izlemeListesiDiziler',
  'izlemeListesiFilmler', 'favoriDiziler', 'favoriFilmler', 'gizliDiziler', 'gizliFilmler'] as const;

/**
 * SAF — `/library/sync` gövdesinin tek doğrulayıcısı (genel eşitleme ve işaretleme kuyruğu).
 * Boş yanıt önbelleği boşaltır; bu yüzden alanı eksik yanıt «boş» değil, başarısız sayılır.
 */
export const kutuphaneYaniti = (govde: any): KutuphaneYaniti => {
  const d = govde || {};
  const listeler = Object.fromEntries(ALANLAR.map((a) => [a, Array.isArray(d[a]) ? d[a] : []]));
  return {
    ...(listeler as Pick<KutuphaneYaniti, (typeof ALANLAR)[number]>),
    success: d.success === true && ALANLAR.every((a) => Array.isArray(d[a])),
    kirpildi: d.kirpildi === true,
  };
};
