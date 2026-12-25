import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import uygulamaDili from '../locales/index';
import { dilKodu } from '../locales/diller';
import { detayAnahtari, detayAnahtarlari } from '../utils/icerikOnbellekAnahtari';
import { cacheManager } from '../utils/cacheManager';
import { OKUMA_SURESI, sureyleSinirla, type OkumaSecenegi } from '../utils/okumaSuresi';

export type ParcaDurum = 'yukleniyor' | 'tamam' | 'dustu';
type ParcaAdi = 'sezonlar' | 'kadro' | 'benzerler';
type Parcalar<K extends ParcaAdi> = Record<K, any[]>;
type Yukleyici = (id: number, secenek: OkumaSecenegi, tmdbId: number, dil: string) => Promise<any[]>;
type Tanim<K extends ParcaAdi> = {
  tur: 'show' | 'movie';
  ttl?: number;
  ozet: (id: number, secenek: OkumaSecenegi) => Promise<any>;
  parcalar: Record<K, Yukleyici>;
  gecersizKil: (id: number) => Promise<unknown>;
};

const alanlar = { sezonlar: 'seasons', kadro: 'cast', benzerler: 'related' } as const;
const sureler = { sezonlar: OKUMA_SURESI.sezonlar, kadro: OKUMA_SURESI.tmdb, benzerler: OKUMA_SURESI.benzerler };
const bos: any[] = [];
const yazmalar = new Map<string, Promise<void>>();

export const benzerleriKisalt = (liste: any[]) => liste.map((r) => ({
  title: r.title, language: r.language, original_title: r.original_title,
  ids: { trakt: r.ids?.trakt, tmdb: r.ids?.tmdb, slug: r.ids?.slug },
}));

/**
 * Dizi ve film detayının ortak yükleyicisi (EKRAN-KILIT). Sayfa yalnız ÖZETİ bekler; öbür parçalar
 * ayrı gelir, ayrı düşer, ayrı yenilenir (`parcayiYenile`).
 *  - `hasError` yalnız özet gelmeyince (Y17: «bulunamadı» değil «yüklenemedi»).
 *  - Düşen parça kayda YAZILMAZ (alan yok = bilinmiyor), gerçek boş yanıt `[]` yazılır.
 *  - `kapsam` yapım ve dile bağlıdır: eski kapsamın geç yanıtı ekrana da diske de yazılmaz.
 */
export function useDetayParcalari<K extends ParcaAdi>(id: number, tmdbId: number, tanim: Tanim<K>) {
  const { i18n } = useTranslation();
  const dil = dilKodu(i18n.language);
  const anahtar = detayAnahtari(tanim.tur, id, dil);
  const [deneme, setDeneme] = useState(0);
  const kapsam = useMemo(() => ({
    yenile: undefined as ((ad: K) => Promise<void>) | undefined,
    durdur: undefined as (() => void) | undefined,
    kapandi: false,
  }), [id, tmdbId, deneme, tanim, dil]);
  const adlar = Object.keys(tanim.parcalar) as K[];
  const ilkDurum = () => ({
    kapsam, summary: null as any, degerler: {} as Partial<Parcalar<K>>,
    parcalar: Object.fromEntries(adlar.map((ad) => [ad, 'yukleniyor'])) as Record<K, ParcaDurum>,
    isLoading: !!id, hasError: false, isCircuitBreakerError: false,
  });
  const [durum, setDurum] = useState(ilkDurum);
  const guncel = durum.kapsam === kapsam ? durum : ilkDurum();

  useEffect(() => {
    let aktif = true;
    // Trakt dili çağrı anında okur, önbellek beklerken dil değişmiş olabilir.
    const guncelDil = () => aktif && dilKodu(uygulamaDili.language) === dil;
    kapsam.kapandi = false;
    kapsam.durdur = () => { aktif = false; kapsam.yenile = undefined; };
    const kapat = () => { kapsam.kapandi = true; kapsam.durdur?.(); };
    setDurum(ilkDurum());
    if (!id) return kapat;

    let summary: any = null;
    const kayit: Partial<Parcalar<K>> = {};
    const siralar: Partial<Record<K, object>> = {};
    const sakla = () => {
      if (!guncelDil() || !summary) return;
      const veri: Record<string, any> = { summary };
      for (const ad of adlar) {
        if (kayit[ad] !== undefined) veri[alanlar[ad]] = kayit[ad];
      }
      const yazma = Promise.resolve(yazmalar.get(anahtar))
        .then(() => { if (guncelDil()) return cacheManager.set(anahtar, veri); })
        .catch(() => {});
      yazmalar.set(anahtar, yazma);
      void yazma.then(() => { if (yazmalar.get(anahtar) === yazma) yazmalar.delete(anahtar); });
    };
    const yayinla = (ad: K, parca: ParcaDurum) => {
      const degerler = { ...kayit };
      setDurum((onceki) => ({ ...onceki, degerler, parcalar: { ...onceki.parcalar, [ad]: parca } }));
    };
    const yukle = async (ad: K) => {
      if (!guncelDil()) return;
      const sira = {};
      siralar[ad] = sira;
      delete kayit[ad];
      yayinla(ad, 'yukleniyor');
      const sureMs = sureler[ad];
      try {
        const deger = await sureyleSinirla(tanim.parcalar[ad](id, { sureMs }, tmdbId || summary?.ids?.tmdb, dil), sureMs);
        if (!guncelDil() || siralar[ad] !== sira) return;
        if (!Array.isArray(deger)) throw new Error('Detay parçası okunamadı.');
        Object.assign(kayit, { [ad]: deger });
        yayinla(ad, 'tamam');
        sakla();
      } catch {
        if (!guncelDil() || siralar[ad] !== sira) return;
        yayinla(ad, 'dustu');
        sakla();
      }
    };

    void (async () => {
      try {
        const sureMs = OKUMA_SURESI.ozet;
        const sonTarih = Date.now() + sureMs;
        const onbellek = await sureyleSinirla(
          Promise.resolve(yazmalar.get(anahtar)).then(() => cacheManager.get<Record<string, any>>(anahtar, tanim.ttl)),
          sureMs,
        );
        if (!guncelDil()) return;
        kapsam.yenile = yukle;
        if (onbellek?.summary) {
          summary = onbellek.summary;
          for (const ad of adlar) {
            if (!Array.isArray(onbellek[alanlar[ad]])) continue;
            Object.assign(kayit, { [ad]: onbellek[alanlar[ad]] });
            yayinla(ad, 'tamam');
          }
        }
        for (const ad of adlar) {
          if (kayit[ad] !== undefined || (ad === 'kadro' && !tmdbId && !summary)) continue;
          void yukle(ad);
        }
        if (!summary) {
          const kalan = sonTarih - Date.now();
          if (kalan <= 0) throw new Error('Özet süresi doldu.');
          summary = await sureyleSinirla(tanim.ozet(id, { sureMs: kalan }), kalan);
          if (!guncelDil()) return;
          if (!summary) throw new Error('Özet okunamadı.');
          sakla();
        }
        setDurum((onceki) => ({ ...onceki, summary, isLoading: false }));
        const kadro = adlar.find((ad) => ad === 'kadro');
        if (kadro && kayit[kadro] === undefined && !siralar[kadro]) {
          void yukle(kadro);
        }
      } catch (error: any) {
        if (!guncelDil()) return;
        setDurum((onceki) => ({
          ...onceki, isLoading: false, hasError: true, isCircuitBreakerError: !!error?.isCircuitBreakerRejection,
        }));
      }
    })();
    return kapat;
  }, [kapsam]);

  return {
    summary: guncel.summary,
    isLoading: guncel.isLoading,
    hasError: guncel.hasError,
    isCircuitBreakerError: guncel.isCircuitBreakerError,
    parcalar: guncel.parcalar,
    deneme,
    dil,
    parca: (ad: K) => guncel.degerler[ad] ?? bos,
    parcayiYenile: (ad: K) => kapsam.yenile?.(ad),
    refreshData: async () => {
      if (!kapsam.durdur) return;
      const durdur = kapsam.durdur;
      durdur();
      kapsam.durdur = undefined;
      await Promise.all(detayAnahtarlari(tanim.tur, id).map((key) => yazmalar.get(key)));
      await tanim.gecersizKil(id);
      // Kapsam kapanmışsa yenileme yeni yapım veya dile taşınmaz.
      if (!kapsam.kapandi) setDeneme((n) => n + 1);
    },
  };
}
