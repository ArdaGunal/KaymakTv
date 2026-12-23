// 🛡️ EŞİTLEME YENİ PUANI EZMESİN (v1.0.4)
// Eşitleme yanıtı, isteğin sunucuya vardığı andaki puanları taşır. O istek yoldayken verilen ya da kaldırılan puan
// yanıtta yoktur; liste olduğu gibi yazılınca ekran ve disk eski puana dönüyordu. Yazım kapısı (`puanYazimi.ts`)
// her yazımı buraya işler, eşitleme (`kaymakSync.ts`) yanıtı buradan geçirir. Gizlenenlerdeki karşılığı `hiddenSyncGuard.ts`.
import { onOturumKusagiDegisti } from '../auth/sessionEpoch';

export type PuanTuru = 'show' | 'movie' | 'episode';

export interface PuanKaydi {
  tur: PuanTuru;
  id: number;
  /** Aynı kayda art arda verilen puanlar sırayla gider. */
  zincir: Promise<unknown>;
  sonSira: number;
  /** Yoldaki yazım sayısı. */
  acik: number;
  /** Ekranda görünen, son istenen puan. */
  istenen: number | null;
  /** Sunucunun bilinen son puanı; yazım düşerse buna dönülür. */
  onayli: number | null;
  /** Sunucunun bir yazımı en son kabul ettiği an (`puanAni`); 0 = hiç. */
  onayAni: number;
}

const kayitlar = new Map<string, PuanKaydi>();
let an = 0;

// Yeni hesap öncekinin puanını görmez ve yoldaki yazımını beklemez.
onOturumKusagiDegisti(() => kayitlar.clear());

export function puanKaydi(tur: PuanTuru, id: number): PuanKaydi {
  const anahtar = `${tur}:${id}`;
  let kayit = kayitlar.get(anahtar);
  if (!kayit) {
    kayit = { tur, id, zincir: Promise.resolve(), sonSira: 0, acik: 0, istenen: null, onayli: null, onayAni: 0 };
    kayitlar.set(anahtar, kayit);
  }
  return kayit;
}

/** Eşitleme isteği atılmadan HEMEN ÖNCE alınır. Saat değil sayaç: cihaz saati değişse de sıra bozulmaz. */
export const puanAni = () => an;

export function puanOnaylandi(kayit: PuanKaydi, puan: number | null) {
  kayit.onayli = puan;
  kayit.onayAni = ++an;
}

/**
 * Eşitleme yanıtındaki puan listesini, `baslangic`tan sonra yazılanları koruyarak döndürür.
 * Yoldaki yazımda ekrandaki puan kalır, yanıttaki değer geri dönülecek puan olur. Diğer her puanda sunucu geçerlidir.
 */
export function puanlariKoru<T extends { rating: number }>(tur: PuanTuru, sunucu: T[], baslangic: number): T[] {
  let liste = sunucu;
  for (const k of kayitlar.values()) {
    const yanittanYeni = k.onayAni > baslangic;
    if (k.tur !== tur || (!k.acik && !yanittanYeni)) continue;
    const buMu = (r: any) => r?.[tur]?.ids?.trakt === k.id;
    const satir = liste.find(buMu);
    if (!yanittanYeni) k.onayli = satir?.rating ?? null;
    const puan = k.acik ? k.istenen : k.onayli;
    if (puan == null) liste = liste.filter((r) => !buMu(r));
    else if (satir) liste = liste.map((r) => (buMu(r) ? { ...r, rating: puan } : r));
    else liste = [...liste, { rating: puan, [tur]: { ids: { trakt: k.id } } } as unknown as T];
  }
  return liste;
}
