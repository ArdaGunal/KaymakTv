import type { ListeOzeti } from '../services/api/kaymakListeler';

/**
 * Profildeki liste bölümünün başlık/hedef kararı (mobil + web ortak). Tek kavram «Liste»: başlık her zaman sabit
 * («Listelerim», başkasının profilinde «Listeler»), tek listede listenin adına dönüşmez (M722 kullanıcı kararı;
 * M721'deki ad başlığı geri alındı). Kart doğrudan listeyi açar; «Tümünü gör ›» her zaman liste rafına gider.
 * Sayı rozeti yalnız birden çok listede. Kota («3 listeden 1’i») başlıkta gösterilmez.
 */
export function listeBolumu(listeler: readonly Pick<ListeOzeti, 'id'>[], baslik: string): {
  baslik: string; hedef: '/(protected)/library/lists' | null; sayi: number | undefined;
} {
  return {
    baslik,
    hedef: listeler.length ? '/(protected)/library/lists' : null,
    sayi: listeler.length > 1 ? listeler.length : undefined,
  };
}
