import type { ListeOzeti } from '../services/api/kaymakListeler';

export type ListeBolumuHedefi =
  | { pathname: '/list/[id]'; params: { id: string } }
  | '/(protected)/library/lists';

/**
 * Profildeki liste bölümünün başlığı ve dokunma hedefi (mobil + web ortak).
 * Tek liste varsa bölüm o listenin kendisidir: başlık listenin adı (ör. «Koleksiyonum»), dokunuş listeyi doğrudan
 * açar — ara «Listelerim» ekranında tek kart görmek kafa karıştırıyordu. Birden çok listede başlık «Listelerim»,
 * dokunuş tüm listeler ekranı. Kota («3 listeden 1’i») başlıkta gösterilmez.
 */
export function listeBolumu(listeler: readonly Pick<ListeOzeti, 'id' | 'ad'>[], varsayilanBaslik: string): {
  baslik: string; hedef: ListeBolumuHedefi | null; tekListe: boolean;
} {
  if (listeler.length === 0) return { baslik: varsayilanBaslik, hedef: null, tekListe: false };
  if (listeler.length === 1) {
    const [liste] = listeler;
    return { baslik: liste.ad.trim() || varsayilanBaslik, hedef: { pathname: '/list/[id]', params: { id: liste.id } }, tekListe: true };
  }
  return { baslik: varsayilanBaslik, hedef: '/(protected)/library/lists', tekListe: false };
}
