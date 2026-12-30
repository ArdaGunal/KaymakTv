import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from '../icons';
import { useKademeliListe } from '../../hooks/useKademeliListe';
import { hareketAzaltilsinMi } from '../../utils/hareketAzalt';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import DevamIsareti from './DevamIsareti';
import { isaret } from './MasaustuStili';
import { ARALIK, useKartSutunu } from './olculer';

/** Kayan kabın çevresindeki pay. */
const PAY = 4;

interface Props<T> {
  liste: readonly T[];
  ciz: (oge: T) => React.ReactElement;
  /** Tek sıra durur, sığmayanlar yana kayar. Yoksa hepsi alt alta. */
  kayan?: boolean;
  /** 16:9 kartların sütun sayısı kullanılır. */
  yatay?: boolean;
  /** Alt alta düzende yalnız ilk şu kadar sıra çizilir. */
  satir?: number;
  /** Parça parça değil hepsi çizilir (liste zaten sayfa sayfa geliyorsa). */
  hepsi?: boolean;
}

/** Kartlar: tek kayan sıra ya da alt alta liste. İkisi aynı kap olduğu için geçişte kartlar yeniden kurulmaz. */
export default function AfisIzgarasi<T extends { id: number | string }>({ liste, ciz, kayan = false, yatay = false, satir, hepsi = false }: Props<T>) {
  const { t } = useTranslation('media');
  const sutun = useKartSutunu(yatay);
  const { gorunen, dahasiVar, dahaCiz } = useKademeliListe(satir ? liste.slice(0, satir * sutun) : liste, hepsi ? Infinity : sutun * 3, sutun * 3);
  const kap = useRef<View>(null);
  const [oklar, setOklar] = useState({ sol: false, sag: false });

  const olc = useCallback(() => {
    const e = kap.current as unknown as HTMLElement | null;
    if (!e) return;
    const kalan = e.scrollWidth - e.clientWidth - e.scrollLeft;
    if (kayan && dahasiVar && kalan < e.clientWidth * 1.5) dahaCiz();
    const sol = kayan && e.scrollLeft > 4;
    const sag = kayan && (kalan > 4 || dahasiVar);
    setOklar((o) => (o.sol === sol && o.sag === sag ? o : { sol, sag }));
  }, [kayan, dahasiVar, dahaCiz]);

  useEffect(olc, [olc, gorunen.length, sutun]);
  useEffect(() => {
    if (!kayan) (kap.current as unknown as HTMLElement | null)?.scrollTo?.({ left: 0 });
  }, [kayan]);

  const kaydir = (yon: 1 | -1) => {
    const e = kap.current as unknown as HTMLElement | null;
    if (!e) return;
    // Tam afişe hizalı bir ekran ilerler. Tarayıcının `scroll-snap`'i kullanılmıyor: başa yeni kart
    // girince sırayı eski karta sabitleyip yeni gireni solda gizliyordu.
    const adim = (e.clientWidth - 2 * PAY + ARALIK) / sutun;
    e.scrollTo({ left: Math.round(e.scrollLeft / adim + yon * sutun) * adim, behavior: hareketAzaltilsinMi() ? 'auto' : 'smooth' });
  };

  const duzen = kayan
    ? { gridAutoFlow: 'column', gridAutoColumns: `calc((100% - ${(sutun - 1) * ARALIK}px) / ${sutun})`, overflowX: 'auto' }
    : { gridTemplateColumns: `repeat(${sutun}, minmax(0, 1fr))` };

  return (
    <View style={styles.dis}>
      <View ref={kap} {...isaret({ ktKayan: '' })} {...({ onScroll: olc } as object)} style={[styles.kap, duzen as object]}>
        {gorunen.map((oge) => <View key={oge.id} style={styles.hucre}>{ciz(oge)}</View>)}
      </View>
      {!kayan && dahasiVar && <DevamIsareti key={gorunen.length} onYaklas={dahaCiz} />}
      {oklar.sol && (
        <Pressable role="button" aria-label={t('oncekiAfisler')} {...isaret({ ktOk: '' })} style={[styles.ok, styles.sol]} onPress={() => kaydir(-1)}>
          <ChevronLeft size={26} color={MOBILE_PALETTE.text} />
        </Pressable>
      )}
      {oklar.sag && (
        <Pressable role="button" aria-label={t('sonrakiAfisler')} {...isaret({ ktOk: '' })} style={[styles.ok, styles.sag]} onPress={() => kaydir(1)}>
          <ChevronRight size={26} color={MOBILE_PALETTE.text} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dis: { position: 'relative' },
  // İç pay: kartın çerçevesi ve klavye odağı kayan sıranın kenarında kesilmesin.
  kap: { ...({ display: 'grid', columnGap: ARALIK, rowGap: 24, padding: PAY, margin: -PAY, scrollbarWidth: 'none' } as object) },
  hucre: { minWidth: 0 },
  ok: {
    position: 'absolute',
    top: '50%',
    marginTop: -26,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MOBILE_PALETTE.raised,
    borderWidth: 1,
    borderColor: '#3A5266',
    zIndex: 6,
  },
  sol: { left: -22 },
  sag: { right: -22 },
});
