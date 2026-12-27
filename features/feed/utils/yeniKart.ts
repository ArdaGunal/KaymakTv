import { isMarathonActivity, type FeedItem } from '../types';
import { ikiBolumBirlestir } from './ikiBolumBirlestir';

// AKIS-BALON (v1.0.4) · Sessiz bakışın kararı: saf, ağsız, depo görmeden.
// Balon yalnız gerçekten yeni kartta: başkalarına ait en üst UST_PENCERE kart içinde ekranda yüklü olmayan kart.
// «Yüklü» kart kimliğiyle denetlenir, saatle değil: maraton büyüyünce saati değişir, kimliği değişmez; ilk
// bölümü silinince kimliği kayar ama bölümlerinden biri ekranda yüklüdür. Kişinin kendi kartı balon açmaz.
// Yeni kart yoksa ama ilk sayfa değiştiyse: en üstteyse sessizce tazelenir, aşağıdaysa hiçbir şey kıpırdamaz.
// AKIS-IKI-BOLUM (K-72 D4): «yeni kart» birleşmiş ilk sayfada aranır; arkadaşın 2. bölümü ekrandaki 1. bölüm
// kartına katılıyorsa balon çıkmaz (3 → 4 gibi). «Değişti» karşılaştırması ham kalır.
// K-94: yeni sayfanın devamı yoksa sunucu akışın tamamını verdi; ekrandaki liste daha uzunsa fazlası silinmiş ya
// da görünürlüğü kalkmıştır, «değişti» sayılır. Devamı varsa ekrandaki fazlalık sonraki sayfalardır, sayılmaz.
// Yalnız eksilme balon açmaz (K-79): balon kararı yukarıda, yalnız yeni kartla verilir.

export const UST_PENCERE = 5;

export type BakisKarari = 'balon' | 'sessiz-tazele' | 'dokunma';

/** Ekrandaki kartların kimlikleri: tekil kart kimliği + maraton kimliği ve bütün bölüm kimlikleri. */
export function yukluKimlikler(kartlar: readonly FeedItem[]): Set<string> {
  const kume = new Set<string>();
  for (const kart of kartlar) {
    kume.add(kart.id);
    if (isMarathonActivity(kart)) kart.originalActivityIds.forEach((id) => kume.add(id));
  }
  return kume;
}

function yukluMu(kart: FeedItem, yuklu: Set<string>): boolean {
  if (yuklu.has(kart.id)) return true;
  return isMarathonActivity(kart) && kart.originalActivityIds.some((id) => yuklu.has(id));
}

/** Kartın ekranda görünen hâlinin özeti: değiştiyse ilk sayfa «değişti» sayılır. */
function ozet(kart: FeedItem): string {
  const ortak = `${kart.id}|${kart.activityAt}|${kart.user.id}`;
  if (isMarathonActivity(kart)) return `${ortak}|m|${kart.episodeCount}|${kart.originalActivityIds.join(',')}|${kart.tekrarSayisi}`;
  return `${ortak}|${kart.note ?? ''}|${kart.noteSpoiler ? 1 : 0}|${kart.rating ?? ''}|${kart.likeCount}|${kart.commentCount}|${kart.tekrar ? 1 : 0}`;
}

export function ilkSayfaDegisti(yeni: readonly FeedItem[], ekrandaki: readonly FeedItem[], tamami: boolean): boolean {
  if (yeni.length > ekrandaki.length) return true;
  if (tamami && yeni.length < ekrandaki.length) return true;
  return yeni.some((kart, i) => ozet(kart) !== ozet(ekrandaki[i]!));
}

export function bakisKarari(
  yeniIlkSayfa: readonly FeedItem[],
  ekrandaki: readonly FeedItem[],
  sahip: string | null,
  enUstte: boolean,
  yeniSayfaTamami: boolean,
): BakisKarari {
  const yuklu = yukluKimlikler(ekrandaki);
  const baskalari = ikiBolumBirlestir(yeniIlkSayfa as FeedItem[]).filter((kart) => !sahip || kart.user.id !== sahip).slice(0, UST_PENCERE);
  if (baskalari.some((kart) => !yukluMu(kart, yuklu))) return 'balon';
  if (!ilkSayfaDegisti(yeniIlkSayfa, ekrandaki, yeniSayfaTamami)) return 'dokunma';
  return enUstte ? 'sessiz-tazele' : 'dokunma';
}
