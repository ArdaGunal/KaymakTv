/**
 * v1.0.4 · P1 · Liste aktarma davetinin hesaptaki durumu (`users.liste_daveti`, şema 108; K-74, K-76/1, K-83/3).
 *   `null` cevap yok · `soruldu` cevaplandı · `tamamlandi` aktarıldı ya da Trakt'ta alınacak liste yok
 *   `undefined` eski Worker ya da 108 yok → yalnız cihaz kaydına bakılır
 */
export type ListeDaveti = 'soruldu' | 'tamamlandi' | null | undefined;

export const listeDavetiniCoz = (yanit: { listeDaveti?: unknown } | null | undefined): ListeDaveti => {
  const deger = yanit?.listeDaveti;
  return deger === null || deger === 'soruldu' || deger === 'tamamlandi' ? deger : undefined;
};
