import { useEffect, useMemo, useRef } from 'react';
import { oturumKusagi } from '../services/auth/sessionEpoch';
import { useBitisAniStore, bitenKimlikler } from '../store/bitisAniStore';
import { useBolumSeridiStore } from '../store/bolumSeridiStore';
import type { ShowCategories } from '../store/tracking/trackingLogic';
import { siraAl, sirayiTut, yukselenler, type Sira, type Tasinan } from '../utils/kartSirasi';

/**
 * Takip listesinin EKRANDAKİ sırası. Bir kartın bölümü yazılırken, şeridi ya da
 * bitiş anı ekrandayken bütün liste yerinde durur; sonuncusu da kapanınca gerçek
 * sıraya geçilir ve yükselen kartlar `tasinan` ile çizene bildirilir.
 */
export function useKartYeri(gercek: ShowCategories): { categories: ShowCategories; tasinan: Tasinan | null } {
  const seritler = useBolumSeridiStore((s) => s.kayitlar);
  const kilitler = useBolumSeridiStore((s) => s.kilitler);
  const bitisler = useBitisAniStore((s) => s.kayitlar);
  const ekranda = useRef<{ sira: Sira; kusak: number; tutulan: Set<number> } | null>(null);

  const tutulan = useMemo(
    () => new Set<number>([...Object.keys(seritler), ...Object.keys(kilitler), ...bitenKimlikler(bitisler, 'show')].map(Number)),
    [seritler, kilitler, bitisler]
  );

  const sonuc = useMemo(() => {
    const once = ekranda.current;
    if (!once || once.kusak !== oturumKusagi()) return { categories: gercek, tasinan: null };
    if (tutulan.size) return { categories: sirayiTut(gercek, once.sira), tasinan: null };
    return { categories: gercek, tasinan: once.tutulan.size ? yukselenler(once.sira, gercek, once.tutulan) : null };
  }, [gercek, tutulan]);

  useEffect(() => {
    const kusak = oturumKusagi();
    const onceki = ekranda.current?.kusak === kusak ? ekranda.current.tutulan : [];
    ekranda.current = {
      sira: siraAl(sonuc.categories),
      kusak,
      tutulan: tutulan.size ? new Set([...onceki, ...tutulan]) : new Set(),
    };
    if (sonuc.tasinan) useBolumSeridiStore.getState().kaymaBasladi();
  }, [sonuc, tutulan]);

  return sonuc;
}
