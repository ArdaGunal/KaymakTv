import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { incelemeKartiOku, incelemeSayfasiOku, type IncelemeImleci, type IncelemeSiralama } from '../features/feed/services/feedApi';
import { useAkisBegenisi } from '../features/feed/hooks/useAkisBegenisi';
import type { FeedActivity, FeedMediaType } from '../features/feed/types';

interface Secenekler {
  mediaId: number;
  mediaType: FeedMediaType;
  episodeNumber?: string;
  siralama: IncelemeSiralama;
  /** Bağlantıyla gelinen inceleme: hangi sayfada olursa olsun ayrı okunur ve en üste konur. */
  odakId?: string | null;
}

interface Okunan { anahtar: string; kartlar: FeedActivity[]; imlec: IncelemeImleci | null; odak: string | null }

/**
 * «Tümünü gör» sayfasının listesi: sayfa sayfa okunur, sıralaması seçilir.
 * Kendi incelemem burada AYIKLANMAZ; onu `useMediaReviews` okur, sayfa birleştirir.
 */
export function useIncelemeListesi({ mediaId, mediaType, episodeNumber, siralama, odakId }: Secenekler) {
  const { accessToken, isGuest } = useAuth();
  const uye = !!accessToken && !isGuest;
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const anahtar = `${epoch}:${mediaType}:${mediaId}:${episodeNumber ?? ''}:${siralama}:${uye}`;
  const [okunan, setOkunan] = useState<Okunan | null>(null);
  const [hata, setHata] = useState<{ anahtar: string; yer: 'ilk' | 'devam' } | null>(null);
  const [devamYolda, setDevamYolda] = useState(false);
  const veri = okunan?.anahtar === anahtar ? okunan : null;
  const { begeniler, degistir } = useAkisBegenisi();
  /** Her ilk okuma artırır; ondan önce başlayan okumanın sonucu yazılmaz. */
  const istek = useRef(0);
  const yoldaki = useRef<number | null>(null);

  const oku = useCallback(async () => {
    const no = ++istek.current;
    yoldaki.current = null;
    setDevamYolda(false);
    if (!uye || !mediaId) return;
    setHata(null);
    try {
      const [sayfa, odak] = await Promise.all([
        incelemeSayfasiOku({ showId: mediaId, mediaType, episodeNumber, siralama }),
        odakId && siralama === 'yeni' ? incelemeKartiOku(odakId).catch(() => null) : null,
      ]);
      if (no !== istek.current) return;
      // Adresteki kimlik başka bir yapımın incelemesi olabilir.
      const uygun = odak?.showId === mediaId && odak.mediaType === mediaType
        && (odak.episodeNumber ?? undefined) === episodeNumber ? odak : null;
      setOkunan({
        anahtar, imlec: sayfa.imlec, odak: uygun?.id ?? null,
        kartlar: uygun ? [uygun, ...sayfa.kartlar.filter((k) => k.id !== uygun.id)] : sayfa.kartlar,
      });
    } catch (error) {
      if (no !== istek.current) return;
      console.warn('[Reviews] İnceleme sayfası okunamadı:', error);
      setHata({ anahtar, yer: 'ilk' });
    }
  }, [uye, mediaId, mediaType, episodeNumber, siralama, odakId, anahtar]);

  useEffect(() => {
    void oku();
    return () => { istek.current++; };
  }, [oku]);

  const devam = async () => {
    const no = istek.current;
    if (!veri?.imlec || yoldaki.current === no) return;
    yoldaki.current = no;
    setDevamYolda(true);
    setHata(null);
    try {
      const sayfa = await incelemeSayfasiOku({ showId: mediaId, mediaType, episodeNumber, siralama, imlec: veri.imlec });
      if (no !== istek.current) return;
      setOkunan((o) => {
        if (o?.anahtar !== anahtar) return o;
        // Beğeni sayısı arada değişen inceleme iki sayfada da gelebilir.
        const var_ = new Set(o.kartlar.map((k) => k.id));
        return { ...o, imlec: sayfa.imlec, kartlar: [...o.kartlar, ...sayfa.kartlar.filter((k) => !var_.has(k.id))] };
      });
    } catch (error) {
      if (no !== istek.current) return;
      console.warn('[Reviews] İncelemelerin devamı okunamadı:', error);
      setHata({ anahtar, yer: 'devam' });
    } finally {
      if (yoldaki.current === no) { yoldaki.current = null; setDevamYolda(false); }
    }
  };

  /** Yanıt sayfasından dönünce yalnız o kart okunur; liste ve kaydırma yeri korunur. */
  const kartiTazele = useCallback(async (id: string) => {
    try {
      const kart = await incelemeKartiOku(id);
      setOkunan((o) => (o?.anahtar !== anahtar ? o
        : { ...o, kartlar: o.kartlar.flatMap((k) => (k.id !== id ? [k] : kart ? [kart] : [])) }));
    } catch (error) {
      console.warn('[Reviews] İnceleme tazelenemedi:', error);
    }
  }, [anahtar]);

  const kartlar = (veri?.kartlar ?? []).flatMap((kart) => {
    const begeni = begeniler.get(`activity:${kart.id}`);
    if (begeni?.sayac === null) return [];
    return [begeni ? { ...kart, isLikedByMe: begeni.begendim, likeCount: begeni.sayac } : kart];
  });
  const hataYeri = hata?.anahtar === anahtar ? hata.yer : null;

  return {
    kartlar,
    odakId: veri?.odak ?? null,
    isLoading: uye && !!mediaId && !veri && hataYeri !== 'ilk',
    hasError: hataYeri === 'ilk' || (uye && !mediaId),
    devamYolda,
    devamHatasi: hataYeri === 'devam',
    devam,
    yenile: oku,
    kartiTazele,
    begen: async (id: string) => {
      const hedef = kartlar.find((k) => k.id === id);
      if (hedef) await degistir('activity', id, hedef.isLikedByMe ?? false, hedef.likeCount);
    },
  };
}
