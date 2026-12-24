import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { REVIEW_LIST_LIMIT } from '../../../utils/reviewLimits';
import { begeniOkumaSurumu, begeniOkumasiniUygula } from './begeniKuyrugu';
import { akisKartlariniOku } from './akisOku';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import type { FeedActivity, FeedItem, FeedMediaType } from '../types';

export type IncelemeSiralama = 'yeni' | 'begenilen';
/** Okunan son satır; sonraki sayfa bunun altından sürer. */
export interface IncelemeImleci { id: string; at: string; begeni: number }
export interface IncelemeSayfasi { kartlar: FeedActivity[]; imlec: IncelemeImleci | null }
interface Istek {
  showId: number; mediaType: FeedMediaType; episodeNumber?: string;
  siralama: IncelemeSiralama; imlec?: IncelemeImleci | null;
}

/** Görünmeyen kartlar (engellenen, gizlenen) yüzünden boş kalan sayfada en çok bu kadar ileri bakılır. */
const EN_COK_TUR = 5;

const incelemeMi = (kart: FeedItem): kart is FeedActivity =>
  kart.kartTuru === 'gonderi' && kart.activityType === 'reviewed';

function altindakiler({ id, at, begeni }: IncelemeImleci, siralama: IncelemeSiralama): string {
  // Tarihte `:` ve `+` var: tırnaksız gönderilirse süzgeç bozulur.
  if (siralama === 'yeni') return `activity_at.lt."${at}",and(activity_at.eq."${at}",id.lt.${id})`;
  return `like_count.lt.${begeni},and(like_count.eq.${begeni},activity_at.lt."${at}"),`
    + `and(like_count.eq.${begeni},activity_at.eq."${at}",id.lt.${id})`;
}

/** Yapımın incelemelerinden bir sayfa. Hata FIRLATIR: çağıran «okunamadı» ile «yok»u ayırır. */
export async function incelemeSayfasiOku({ showId, mediaType, episodeNumber, siralama, imlec = null }: Istek): Promise<IncelemeSayfasi> {
  const epoch = oturumKusagi();
  await akisUyeBelgesiniDogrula();
  for (let tur = 0; ; tur++) {
    if (epoch !== oturumKusagi()) throw new Error('Oturum değişti');
    let sorgu = supabase.from('feed_posts').select('id,activity_at,like_count').eq('tur', 'inceleme')
      .eq('show_id', showId).eq('media_type', mediaType);
    sorgu = episodeNumber ? sorgu.eq('episode_number', episodeNumber) : sorgu.is('episode_number', null);
    if (imlec) sorgu = sorgu.or(altindakiler(imlec, siralama));
    if (siralama === 'begenilen') sorgu = sorgu.order('like_count', { ascending: false });
    const { data, error } = await sorgu
      .order('activity_at', { ascending: false }).order('id', { ascending: false }).limit(REVIEW_LIST_LIMIT);
    if (error) throw error;
    const satirlar = data ?? [];
    const son = satirlar[satirlar.length - 1];
    imlec = son && satirlar.length === REVIEW_LIST_LIMIT
      ? { id: son.id, at: son.activity_at, begeni: son.like_count } : null;
    const begeniSurumu = begeniOkumaSurumu();
    const bulunan = new Map((await akisKartlariniOku(satirlar.map((s) => s.id), false)).filter(incelemeMi).map((k) => [k.id, k]));
    // Kart okuması sırayı garanti etmez; sıra satır sorgusununkidir.
    const kartlar = satirlar.flatMap((s) => bulunan.get(s.id) ?? []);
    if (epoch !== oturumKusagi()) throw new Error('Oturum değişti');
    if (!kartlar.length && imlec && tur < EN_COK_TUR) continue;
    begeniOkumasiniUygula(begeniSurumu, kartlar);
    return { kartlar, imlec };
  }
}

/** Tek inceleme; silinmiş ya da artık görünmüyorsa `null`. */
export async function incelemeKartiOku(id: string): Promise<FeedActivity | null> {
  const begeniSurumu = begeniOkumaSurumu();
  const kart = (await akisKartlariniOku([id], false)).find(incelemeMi) ?? null;
  if (kart) begeniOkumasiniUygula(begeniSurumu, [kart]);
  return kart;
}
