import { akisUyeBelgesiniDogrula, supabase } from './supabaseClient';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { begeniOkumaSurumu } from './begeniKuyrugu';
import type { FeedActivity, FeedItem, FeedActivityType } from '../types';
import { maratonAraligi } from '../utils/maratonAraligi';
import { TEK_DENEME_BASLIGI } from './supabaseSinirliFetch';

export type AkisSekmesi = 'takip' | 'kesfet';
export type AkisKaynagi = AkisSekmesi | { yazar: string };
type Imlec = { at: string; id: string };
export type AkisDevami = { anlik: string; imza: string; imlec: Imlec };
export type AkisSayfasi = { kartlar: FeedItem[]; devam: AkisDevami | null; begeniSurumu?: number };

export class AkisImleciGecersiz extends Error {}

const turler: Record<string, FeedActivityType> = {
  gonderi: 'posted',
  inceleme: 'reviewed',
  izleme_bolum: 'watched_episode',
  izleme_film: 'watched_movie',
  puan: 'rated',
};

export const akisKimligiMi = (x: unknown): x is string =>
  typeof x === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const tarihMi = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(Date.parse(x));
const sayacMi = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const kayitMi = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const metin = (x: unknown) => typeof x === 'string' ? x : undefined;
const sayi = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : undefined;

export function akisKartiniDonustur(kart: unknown): FeedItem | null {
  if (!kayitMi(kart)) throw new Error('Geçersiz akış kartı');
  const { kart_id: id, kart_turu: kartTuru, sirala_at: activityAt, yazar, tur,
    begendim, like_count: likeCount, comment_count: commentCount, tekrar } = kart;

  if (typeof kartTuru !== 'string' || typeof tur !== 'string') throw new Error('Akış kartı türü geçersiz');
  const gonderi = kartTuru === 'gonderi';
  const taninan = gonderi && (tur === 'gonderi' || tur === 'inceleme' || tur === 'izleme_notu') ||
    kartTuru === 'sistem' && (tur === 'izleme_bolum' || tur === 'izleme_film' || tur === 'puan') ||
    kartTuru === 'maraton' && tur === 'izleme_bolum';
  if (!taninan) return null;
  const activityType = tur === 'izleme_notu'
    ? kart.media_type === 'movie' ? 'watched_movie' : 'watched_episode'
    : typeof tur === 'string' && Object.prototype.hasOwnProperty.call(turler, tur) ? turler[tur] : undefined;

  if (!akisKimligiMi(id) || !tarihMi(activityAt) || !activityType ||
      !kayitMi(yazar) || !akisKimligiMi(yazar.id) || yazar.id !== kart.user_id ||
      typeof yazar.username !== 'string' || !yazar.username ||
      typeof begendim !== 'boolean' || typeof tekrar !== 'boolean' ||
      !sayacMi(likeCount) || !sayacMi(commentCount)) {
    throw new Error('Akış kartı alanları geçersiz');
  }

  const ortak = {
    id, activityAt, tekrar, kartTuru,
    user: { id: yazar.id, username: yazar.username, traktSlug: '',
      displayName: metin(yazar.display_name) ?? null, avatarUrl: metin(yazar.avatar_url) ?? null },
    tmdbId: sayi(kart.tmdb_id),
    showTitle: metin(kart.show_title),
    showPosterUrl: metin(kart.show_poster_url) ?? null,
  };

  if (kartTuru === 'maraton') {
    const { bolumler, tekrar_sayisi: tekrarSayisi } = kart;
    if (!Array.isArray(bolumler) || !bolumler.length || tur !== 'izleme_bolum' ||
        !sayacMi(tekrarSayisi) || tekrarSayisi > bolumler.length) throw new Error('Geçersiz maraton');
    const bolum = bolumler.map((b: unknown) => {
      if (!kayitMi(b) || !akisKimligiMi(b.kart_id) || !tarihMi(b.sirala_at) ||
          typeof b.tekrar !== 'boolean' || typeof b.kaymak_id !== 'string') {
        throw new Error('Geçersiz maraton bölümü');
      }
      return { id: b.kart_id, kaymakId: b.kaymak_id, kod: metin(b.episode_number) ?? '' };
    });
    // Sunucu sırası zamana göre; aralık bölüm numarasından (M728).
    const { firstEpisode, lastEpisode, episodeRange } = maratonAraligi(bolum.map((b) => b.kod));
    return {
      ...ortak, kartTuru, mediaType: 'show', showId: sayi(kart.show_id),
      showTitle: ortak.showTitle ?? '', episodeCount: new Set(bolum.map((b) => b.kaymakId)).size, tekrarSayisi,
      firstEpisode, lastEpisode, episodeRange,
      originalActivityIds: bolum.map((b) => b.id),
    };
  }

  const sonuc: FeedActivity = {
    ...ortak, kartTuru: gonderi ? 'gonderi' : 'sistem', activityType,
    showId: sayi(kart.show_id),
    mediaType: kart.media_type === 'show' || kart.media_type === 'movie' ? kart.media_type : undefined,
    episodeNumber: metin(kart.episode_number), rating: sayi(kart.rating),
    kaynakOlayId: akisKimligiMi(kart.kaynak_olay_id) ? kart.kaynak_olay_id : undefined,
    note: metin(kart.note) ?? null, noteSpoiler: kart.note_spoiler === true,
    likeCount, commentCount, isLikedByMe: begendim,
  };
  return sonuc;
}

/**
 * `tekDeneme` (AKIS-BALON sessiz bakışı): ağa TAM BİR istek. Yedek kopya ve açık hata tekrarı yok
 * (`TEK_DENEME_BASLIGI`, isteğe çıkmadan sökülür), supabase-js tekrarı yok (`.retry(false)`), 10 sn sınırı.
 * Kullanıcının yenilemesi ve ilk açılış bu bayraksız, bugünkü yedekli yoldan okur.
 */
export async function akisSayfasiniOku(kaynak: AkisKaynagi, misafir: boolean, devam?: AkisDevami, tekDeneme = false): Promise<AkisSayfasi> {
  if (kaynak === 'takip' && misafir || typeof kaynak === 'object' && !akisKimligiMi(kaynak.yazar)) return { kartlar: [], devam: null };
  const epoch = oturumKusagi();
  if (!misafir) await akisUyeBelgesiniDogrula();
  if (epoch !== oturumKusagi()) throw new Error('Oturum değişti');
  const begeniSurumu = begeniOkumaSurumu();
  const parametreler = {
    p_limit: 30,
    ...(devam && { p_anlik: devam.anlik, p_imza: devam.imza,
      p_imlec_at: devam.imlec.at, p_imlec_id: devam.imlec.id }),
  };
  const yapici = typeof kaynak === 'string'
    ? supabase.rpc('akis_sayfasi', { ...parametreler, p_sekme: kaynak }, { get: true })
    : supabase.rpc('akis_profil_sayfasi', { ...parametreler, p_yazar: kaynak.yazar }, { get: true });
  const sorgu = tekDeneme ? yapici.retry(false).setHeader(TEK_DENEME_BASLIGI, '1') : yapici;
  const { data, error } = await sorgu;
  if (epoch !== oturumKusagi()) throw new Error('Oturum değişti');
  if (devam && error?.code === '22023') throw new AkisImleciGecersiz();
  if (error) throw error;
  if (!kayitMi(data) || !tarihMi(data.anlik) || typeof data.imza !== 'string' || !data.imza ||
      !Array.isArray(data.kartlar)) throw new Error('Geçersiz akış sayfası');
  const { anlik, imza, imlec } = data;
  let sonraki: Imlec | null = null;
  if (imlec !== null) {
    if (!kayitMi(imlec) || !tarihMi(imlec.at) || !akisKimligiMi(imlec.id)) throw new Error('Geçersiz akış imleci');
    sonraki = { at: imlec.at, id: imlec.id };
  }
  const kartlar = gorulebilirKartlar(data.kartlar, misafir);
  if (typeof kaynak === 'object' && kartlar.some((kart) => kart.user.id !== kaynak.yazar ||
      kart.kartTuru === 'gonderi' && kart.activityType === 'reviewed')) {
    throw new Error('Profil kartı kapsamı geçersiz');
  }
  return { kartlar, begeniSurumu, devam: sonraki ? { anlik, imza, imlec: sonraki } : null };
}

export async function akisKartiniOku(id: string, misafir: boolean): Promise<FeedItem | null> {
  if (!akisKimligiMi(id)) return null;
  const epoch = oturumKusagi();
  if (!misafir) await akisUyeBelgesiniDogrula();
  if (epoch !== oturumKusagi()) return null;
  const { data, error } = await supabase.rpc('akis_kart_oku', { p_id: id }, { get: true });
  if (epoch !== oturumKusagi()) return null;
  if (error) throw error;
  if (data == null) return null;
  const kart = akisKartiniDonustur(data);
  return kart && misafirGorebilirMi(kart, misafir) ? kart : null;
}

function misafirGorebilirMi(kart: FeedItem, misafir: boolean): boolean {
  return !misafir || kart.kartTuru === 'gonderi' && kart.activityType === 'posted';
}

function gorulebilirKartlar(veri: unknown[], misafir: boolean): FeedItem[] {
  return veri.map(akisKartiniDonustur).filter((kart): kart is FeedItem => kart !== null && misafirGorebilirMi(kart, misafir));
}

export async function akisKartlariniOku(ids: string[], misafir: boolean): Promise<FeedItem[]> {
  if (!ids.length) return [];
  if (ids.length > 50 || ids.some((id) => !akisKimligiMi(id))) throw new Error('Geçersiz kart kimlikleri');
  const epoch = oturumKusagi();
  if (!misafir) await akisUyeBelgesiniDogrula();
  if (epoch !== oturumKusagi()) return [];
  const { data, error } = await supabase.rpc('akis_kartlari_oku', { p_ids: ids }, { get: true });
  if (epoch !== oturumKusagi()) return [];
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Geçersiz kart dizisi');
  return gorulebilirKartlar(data, misafir);
}
