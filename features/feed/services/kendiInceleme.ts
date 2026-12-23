import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { begeniOkumaSurumu, begeniOkumasiniUygula } from './begeniKuyrugu';
import { akisKartlariniOku } from './akisOku';
import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import { getMySupabaseUserId } from './userBlocks';
import type { FeedActivity, FeedMediaType } from '../types';

/**
 * Kişinin bu yapımdaki KENDİ incelemesi; yapım listesinin sınırından bağımsız, kendi kimliğiyle okunur.
 *
 * `okundu` + `kart: null` → gerçekten yok, yeni inceleme yazılabilir.
 * `okunamadi` → kimlik çözülemedi ya da okuma düştü. «Yok» SAYILMAZ: boş açılan pencere eskisinin üstüne yazardı.
 * `bekliyor` → yapımın TMDB numarası henüz bilinmiyor.
 */
export interface KendiInceleme {
  durum: 'okundu' | 'okunamadi' | 'bekliyor';
  kullanici: string | null;
  kart: FeedActivity | null;
}

interface Yapim { showId: number; mediaType: FeedMediaType; tmdbId?: number; episodeNumber?: string }

/** Sunucu bölüm kodunu baştaki sıfırlara bakmadan eşler; eski kayıtlar «S1E2» biçiminde olabilir. */
function bolumBicimleri(kod: string): string[] {
  const m = /^S0*(\d+)E0*(\d+)$/.exec(kod);
  if (!m) return [kod];
  const [, s, b] = m;
  return [...new Set([kod, `S${s}E${b}`, `S${s.padStart(2, '0')}E${b}`, `S${s}E${b.padStart(2, '0')}`])];
}

/** ASLA THROW ETMEZ: kendi okumamın düşmesi başkalarının listesini götürmesin. */
export async function kendiIncelememiOku({ showId, mediaType, tmdbId, episodeNumber }: Yapim): Promise<KendiInceleme> {
  const epoch = oturumKusagi();
  let kullanici: string | null = null;
  try {
    kullanici = await getMySupabaseUserId();
    if (!kullanici) throw new Error('Kimlik çözülemedi');
    if (!tmdbId) return { durum: 'bekliyor', kullanici, kart: null };
    await akisUyeBelgesiniDogrula();
    // Sunucu yazarken satırı TMDB numarasıyla bulur; kayıttaki Trakt numarası sayfadakinden farklı olabilir.
    const sorgu = supabase.from('feed_posts').select('id,tmdb_id').eq('tur', 'inceleme')
      .eq('user_id', kullanici).eq('media_type', mediaType).or(`tmdb_id.eq.${tmdbId},show_id.eq.${showId}`);
    const { data, error } = await (episodeNumber
      ? sorgu.in('episode_number', bolumBicimleri(episodeNumber)) : sorgu.is('episode_number', null));
    if (error) throw error;
    if (epoch !== oturumKusagi() || !Array.isArray(data)) throw new Error('Yanıt geçersiz');
    const satir = data.find((s) => s.tmdb_id === tmdbId) ?? data[0];
    if (!satir) return { durum: 'okundu', kullanici, kart: null };
    const begeniSurumu = begeniOkumaSurumu();
    const [kart] = await akisKartlariniOku([satir.id], false);
    if (kart?.kartTuru !== 'gonderi' || kart.activityType !== 'reviewed' || kart.user.id !== kullanici) throw new Error('Kart gelmedi');
    begeniOkumasiniUygula(begeniSurumu, [kart]);
    return { durum: 'okundu', kullanici, kart };
  } catch (error) {
    console.warn('[Reviews] Kendi incelemem okunamadı:', error);
    return { durum: 'okunamadi', kullanici, kart: null };
  }
}
