import axios from 'axios';
import * as SecureStore from '../../utils/secureStorage';
import { oturumDiskIsi, oturumKorumasiniAl } from '../auth/sessionEpoch';
import type { TraktKonumu } from './traktKonumu';

export type ListeGizliligi = 'herkes' | 'gizli';
export type ListeOzeti = {
  id: string; sahip_id: string; ad: string; aciklama: string; gizlilik: ListeGizliligi; sirali: boolean;
  kaynak: 'kaymak' | 'trakt'; olusturuldu: string; guncellendi: string; oge_sayisi: number; onizleme: string[];
  mod_gizli?: boolean; trakt_list_id?: number | null;
  /** Raf uçlarında kapak afişleri (ilk 4 öğe, Worker katalogdan ekler); yoksa ya da bozuksa boş. */
  kapaklar?: ListeKapagi[];
};
export type ListeKapagi = { kaymak_id: string; tip: 'show' | 'movie'; tmdb_id: number };
export type ListeLimitleri = { plan: string; en_cok_liste: number; liste_basi_oge: number; izleme_listesi: number };
export type ListeRafi = { listeler: ListeOzeti[]; sayi: number; limitler?: ListeLimitleri };
export type ListeOgeleri = {
  kaymak_id: string; trakt_id: number | null; tip: 'show' | 'movie'; baslik: string; yil: number | null; tmdb_id: number | null;
  sira: number; trakt_rank: number | null; eklendi_at: string;
};
export type ListeDetayi = {
  liste: ListeOzeti & { sahip: { id: string; username: string; display_name: string | null; avatar_url: string | null } };
  ogeler: ListeOgeleri[]; sonraki_imlec: number | null;
};
export type ListeFormu = { ad: string; aciklama: string; gizlilik: ListeGizliligi; sirali: boolean };
export type ListeYonu = 'yukari' | 'asagi';
export type ListeSikayetNedeni = 'spam' | 'harassment' | 'hate_speech' | 'spoiler' | 'illegal' | 'other';
export type ListeYapimi = { kaymakId: string } | { trakt: TraktKonumu };
export type ListeUyelikleri = { kaymak_id: string | null; listeler: string[] };
export type TraktListeOzeti = {
  traktListId: number; ad: string; tur: 'liste' | 'begenilen'; durum: 'hazirlanacak' | 'tamamlanmis' | 'kararsiz';
};
export type TraktListeSonucu = {
  traktListId: number; bitti: true; zaten?: boolean; eslesen?: number; eslesmeyen?: number;
  atlanan?: { sezon: number; bolum: number; kisi: number; diger: number };
} & ({ tur: 'liste'; listId: string; ogeSayisi: number } | { tur: 'begenilen'; favoriEklenen: number });

const kodlar = [
  'liste_limit', 'oge_limit', 'izleme_limit', 'liste_bulunamadi', 'yetki_yok', 'iceal_degisti',
  'iceal_kararsiz', 'iceal_eski', 'liste_cok_buyuk', 'trakt_hata', 'trakt_ag', 'trakt_yetki',
  'trakt_gerekli', 'trakt_hesap_uyusmuyor', 'trakt_limit', 'katalog_gecici', 'gecersiz_istek',
  'cok_istek', '55000', 'sunucu_hatasi', 'liste_ad_bos', 'liste_ad_uzun', 'liste_aciklama_uzun',
  'liste_gizlilik_gecersiz', 'liste_degisim_gecersiz', 'yapim_gecersiz', 'liste_sirali_degil',
  'oge_bulunamadi', 'hedef_yok', 'kendi_icerigin', 'katalogda_yok', 'sahip_uyusmuyor',
] as const;
export type ListeHataKodu = typeof kodlar[number] | 'oturum_gerekli' | 'bilinmeyen';
const bilinenKodlar = new Set<string>(kodlar);

export class KaymakListeHatasi extends Error {
  constructor(public readonly code: ListeHataKodu, public readonly ayrinti: {
    toplam?: number; sinir?: number; listId?: string; retryAfter?: number;
  } = {}) {
    super(code);
    this.name = 'KaymakListeHatasi';
    if (ayrinti.retryAfter) this.bitis = Date.now() + ayrinti.retryAfter * 1000;
  }

  /** İstek sınırının bittiği an (epoch ms); sunucu süre söylemediyse yok. */
  readonly bitis?: number;
}

export function listeHatasiniEsle(govde: unknown, status?: number) {
  const d = (govde ?? {}) as Record<string, unknown>;
  const code = typeof d.code === 'string' && bilinenKodlar.has(d.code) ? d.code as ListeHataKodu
    : status === 401 ? 'oturum_gerekli' : 'bilinmeyen';
  return new KaymakListeHatasi(code, {
    ...(typeof d.toplam === 'number' && { toplam: d.toplam }),
    ...(typeof d.sinir === 'number' && { sinir: d.sinir }),
    ...(typeof d.listId === 'string' && { listId: d.listId }),
    ...(typeof d.retryAfter === 'number' && { retryAfter: d.retryAfter }),
  });
}

const kaymakKimligiGecerli = (id: unknown): id is string =>
  typeof id === 'string' && /^(show|movie)_[0-9a-f]{32}$/.test(id);

/**
 * MISAFIR-1B I-d · Misafire açık TEK kapı (K-39, K-62). Yalnız iki okuma ucu ve onların depo
 * anahtarları: başkasının açık listeleri (`user:`) ve liste detayı (`detail:`). Kendi listelerim
 * (`mine`), eski Trakt bağlantısı (`trakt:`), üyelik, ekleme, düzenleme, taşıma, bildirme ve
 * aktarım KAPALI. Kanca (`useKaymakListeleri`) ve `gonder` bu tabloyu okur; başka kopya yok.
 */
const MISAFIRE_ACIK = { '/list/user': 'user:', '/list/detail': 'detail:' } as const;
export const misafireAcikListeAnahtariMi = (anahtar: string) =>
  Object.values(MISAFIRE_ACIK).some(onek => anahtar.startsWith(onek));
const misafireAcikUcMu = (yol: string) => Object.prototype.hasOwnProperty.call(MISAFIRE_ACIK, yol);

const worker = process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL;
async function gonder<T>(yol: string, govde: object, timeout = 15000): Promise<T> {
  const guncel = oturumKorumasiniAl();
  const [token, kip] = await oturumDiskIsi(() => Promise.all([
    SecureStore.getItemAsync('traktAccessToken'), SecureStore.getItemAsync('traktGuestMode'),
  ]));
  guncel.dogrula();
  // Misafir: kip açık VE belge yok. Belgesiz istek yalnız açık iki uca gider (sunucu zaten
  // belgesiz okumaya hazır); gövdeye belge alanı hiç konmaz.
  const misafir = kip === 'true' && !token;
  if (misafir ? !misafireAcikUcMu(yol) : !token || kip === 'true') throw new KaymakListeHatasi('oturum_gerekli');
  if (!worker) throw new KaymakListeHatasi('sunucu_hatasi');
  try {
    const { data } = await axios.post<T & { success: boolean }>(worker + yol,
      misafir ? { ...govde } : { ...govde, traktAccessToken: token }, { timeout });
    guncel.dogrula();
    if (data?.success !== true) throw listeHatasiniEsle(data);
    return data;
  } catch (error) {
    guncel.dogrula();
    if (error instanceof KaymakListeHatasi) throw error;
    const response = (error as { response?: { data?: unknown; status?: number } })?.response;
    throw listeHatasiniEsle(response?.data, response?.status);
  }
}

function listeOzetiniDogrula(liste: ListeOzeti) {
  if (!Array.isArray(liste?.onizleme) || !liste.onizleme.every(kaymakKimligiGecerli)) {
    throw new KaymakListeHatasi('sunucu_hatasi');
  }
  // Kapak süs: eski Worker göndermez, bozuk öğe sessizce düşer (liste okunur kalır).
  liste.kapaklar = (Array.isArray(liste.kapaklar) ? liste.kapaklar : []).filter(k =>
    kaymakKimligiGecerli(k?.kaymak_id) && (k.tip === 'show' || k.tip === 'movie')
    && Number.isInteger(k.tmdb_id) && k.tmdb_id > 0).slice(0, 4);
}

async function rafOku<T extends ListeRafi>(yol: string, govde: object) {
  const raf = await gonder<T>(yol, govde);
  if (!Array.isArray(raf.listeler)) throw new KaymakListeHatasi('sunucu_hatasi');
  raf.listeler.forEach(listeOzetiniDogrula);
  return raf;
}

export const listelerimiOku = () => rafOku<ListeRafi & { limitler: ListeLimitleri }>('/list/mine', {});
export const kullaniciListeleriniOku = (userId: string) => rafOku<ListeRafi>('/list/user', { userId });
export async function listeyiOku(listId: string, cursor?: number) {
  const detay = await gonder<ListeDetayi>('/list/detail', { listId, cursor });
  listeOzetiniDogrula(detay.liste);
  if (!Array.isArray(detay.ogeler) || detay.ogeler.some(oge => !kaymakKimligiGecerli(oge.kaymak_id))) {
    throw new KaymakListeHatasi('sunucu_hatasi');
  }
  return detay;
}
export const eskiListeyiCoz = (traktListId: number) => gonder<{ id: string }>('/list/trakt', { traktListId });
export const listeOlustur = (form: ListeFormu) => gonder<{ liste: ListeOzeti; limitler: ListeLimitleri }>('/list/create', form);
export const listeyiGuncelle = (listId: string, degisim: Partial<ListeFormu>) =>
  gonder<{ liste: ListeOzeti }>('/list/update', { listId, degisim });
export const listeyiSil = (listId: string) => gonder<{ silindi: true; id: string }>('/list/delete', { listId });
export async function uyelikleriOku(yapim: ListeYapimi) {
  const veri = await gonder<ListeUyelikleri>('/list/memberships', yapim);
  if (!(veri.kaymak_id === null || kaymakKimligiGecerli(veri.kaymak_id))
    || !Array.isArray(veri.listeler) || veri.listeler.some(id => typeof id !== 'string')
    || (veri.kaymak_id === null && veri.listeler.length > 0)) {
    throw new KaymakListeHatasi('sunucu_hatasi');
  }
  return veri;
}
export async function uyelikleriYaz(yapim: ListeYapimi, listIds: string[]) {
  const veri = await gonder<{ kaymak_id: string; eklenen: string[]; cikarilan: string[]; listeler: string[] }>(
    '/list/membership', { ...yapim, listIds });
  if (!kaymakKimligiGecerli(veri.kaymak_id) || !Array.isArray(veri.eklenen) || !Array.isArray(veri.cikarilan)
    || !Array.isArray(veri.listeler) || veri.listeler.some(id => typeof id !== 'string')) {
    throw new KaymakListeHatasi('sunucu_hatasi');
  }
  return veri;
}
export const listeOgesiniCikar = (listId: string, kaymakId: string) =>
  gonder<{ degisti: boolean }>('/list/item/remove', { listId, kaymakId });
export const listeOgesiniTasi = (listId: string, kaymakId: string, yon: ListeYonu) =>
  gonder<{ degisti: boolean; sira: number }>('/list/item/move', { listId, kaymakId, yon });
export const listeyiSikayetEt = (listId: string, reason: ListeSikayetNedeni, detail?: string) =>
  gonder<{ success: true; duplicate: boolean }>('/list/report', { listId, reason, detail });
// Ç7 Kenar 2: kayıt sahibi (`users.id`) gider; belgedeki kişi başkaysa Worker yazmadan 412 döner.
export const listeAktariminiBaslat = (beklenenSahip: string) =>
  gonder<{ listeler: TraktListeOzeti[] }>('/list/import', { adim: 'basla', beklenenSahip }, 90000);
export const traktListesiniAktar = (traktListId: number, beklenenSahip: string) =>
  gonder<TraktListeSonucu>('/list/import', { adim: 'liste', traktListId, beklenenSahip }, 180000);
