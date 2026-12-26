// AKIS-BALON (v1.0.4) · Sessiz bakışın zamanlaması: saf, saat ve zamanlayıcı dışarıdan verilir.
// - İşaret ~2 sn birleştirilir; iki bakış arası en az 30 sn. Süre içinde gelen işaret kaybolmaz, süre dolunca bakılır.
// - 30 günden eski olay işaret bırakmaz.
// - Bakış yalnız `uygun(sekme)` doğruyken (uygulama önde, Akış ekranı açık, sekme seçili, balon görünmüyor).
//   Uygun değilken işaret birikir; `uygunlukDegisti()` gelince TEK bakış planlanır.
// - Uçan bakış varken yeni bakış başlamaz; uçarken gelen işaret bakış bitince sıraya girer (yine 30 sn kuralıyla).
// - Bakış başarısız olsa da sonraki bakış en erken 30 sn sonra (başlangıç anı sayılır); hata işaret bırakmaz.
// - Kullanıcının kendi yenilemesi bekleyen işareti karşılar (`karsilandi`).
// - Bakış sonucu ATILDIYSA (`BAKIS_ATILDI`: uçarken liste, ekran ya da sekme değişti) işaret geri konur; sonraki bakış
//   yine 30 sn kuralıyla. Bakış uçarken aynı sekme karşılandıysa ya da zamanlayıcı kapandıysa (oturum) geri konmaz.

export const BIRLESTIRME_MS = 2_000;
export const BAKIS_ARALIGI_MS = 30_000;
export const ESKI_OLAY_MS = 30 * 24 * 60 * 60 * 1000;
/** `bak` bunu döndürürse sonuç atıldı demektir: işaret geri konur (hata ise geri konmaz). */
export const BAKIS_ATILDI = 'atildi' as const;

export interface ZamanlayiciOrtami<S extends string> {
  simdi: () => number;
  zamanla: (ms: number, is: () => void) => unknown;
  iptal: (tutamak: unknown) => void;
  uygun: (sekme: S) => boolean;
  bak: (sekme: S) => Promise<unknown>;
  birlestirmeMs?: number;
  aralikMs?: number;
}

interface SekmeDurumu {
  bekliyor: boolean;
  sonBakis: number;
  ucusta: boolean;
  /** Bakış uçarken kullanıcının kendi okuması işareti karşıladı: atılan sonuç işareti geri koymaz. */
  ucustaKarsilandi: boolean;
  tutamak: unknown;
}

export function bakisZamanlayicisi<S extends string>(o: ZamanlayiciOrtami<S>) {
  const birlestir = o.birlestirmeMs ?? BIRLESTIRME_MS;
  const aralik = o.aralikMs ?? BAKIS_ARALIGI_MS;
  const durumlar = new Map<S, SekmeDurumu>();
  let kapali = false;
  const durum = (sekme: S) => {
    let d = durumlar.get(sekme);
    if (!d) durumlar.set(sekme, d = { bekliyor: false, sonBakis: -Infinity, ucusta: false, ucustaKarsilandi: false, tutamak: null });
    return d;
  };

  const planla = (sekme: S) => {
    const d = durum(sekme);
    if (kapali || !d.bekliyor || d.ucusta || d.tutamak !== null || !o.uygun(sekme)) return;
    const simdi = o.simdi();
    const hedef = Math.max(simdi + birlestir, d.sonBakis + aralik);
    d.tutamak = o.zamanla(hedef - simdi, () => {
      d.tutamak = null;
      if (kapali || !d.bekliyor || !o.uygun(sekme)) return;
      d.bekliyor = false;
      d.ucusta = true;
      d.ucustaKarsilandi = false;
      d.sonBakis = o.simdi();
      let is: Promise<unknown>;
      try { is = Promise.resolve(o.bak(sekme)); } catch { is = Promise.resolve(); }
      void is.catch(() => undefined).then((sonuc) => {
        d.ucusta = false;
        if (sonuc === BAKIS_ATILDI && !d.ucustaKarsilandi && !kapali) d.bekliyor = true;
        planla(sekme);
      });
    });
  };

  return {
    /** Bir olay ya da öne geliş: «bir bak» işareti. `olayAt` verilirse 30 günden eskisi yok sayılır. */
    isaretle(sekme: S, olayAt?: string | number | null) {
      if (kapali) return;
      if (olayAt != null) {
        const t = typeof olayAt === 'number' ? olayAt : Date.parse(olayAt);
        if (Number.isFinite(t) && o.simdi() - t > ESKI_OLAY_MS) return;
      }
      durum(sekme).bekliyor = true;
      planla(sekme);
    },
    /** Ekran, sekme, ön plan ya da balon değişti: bekleyen işaret varsa planla, uygun değilse planı bırak. */
    uygunlukDegisti() {
      for (const [sekme, d] of durumlar) {
        if (d.tutamak !== null && !o.uygun(sekme)) {
          o.iptal(d.tutamak);
          d.tutamak = null;
        }
        planla(sekme);
      }
    },
    /** Kullanıcının kendi okuması bekleyen işareti karşıladı (yenileme, ilk açılış). */
    karsilandi(sekme: S) {
      const d = durum(sekme);
      d.bekliyor = false;
      if (d.ucusta) d.ucustaKarsilandi = true;
      if (d.tutamak !== null) {
        o.iptal(d.tutamak);
        d.tutamak = null;
      }
    },
    bekliyorMu: (sekme: S) => durum(sekme).bekliyor,
    kapat() {
      kapali = true;
      for (const d of durumlar.values()) if (d.tutamak !== null) o.iptal(d.tutamak);
      durumlar.clear();
    },
  };
}

export type BakisZamanlayicisi<S extends string> = ReturnType<typeof bakisZamanlayicisi<S>>;
