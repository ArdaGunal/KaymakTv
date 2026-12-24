import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

const kilitle = (kilit: ScreenOrientation.OrientationLock) => {
  ScreenOrientation.lockAsync(kilit).catch(() => {});
};
const dikeyeAl = () => kilitle(ScreenOrientation.OrientationLock.PORTRAIT_UP);

/**
 * Oynatıcı ekranının yön kilidi. Uygulama hep dikey; yatay YALNIZ tam ekran videoda.
 * Tam ekrandan çıkınca, ekran sökülünce ve uygulama öne gelince dikey kilit yeniden kurulur.
 * `unlockAsync` KULLANILMAZ: yönü serbest bırakır, manifestteki dikeye dönmez.
 */
export function useDikeyKilit({ arkaPlana, oneGelince }: { arkaPlana: () => void; oneGelince: () => void }) {
  const geriCagrilar = useRef({ arkaPlana, oneGelince });
  geriCagrilar.current = { arkaPlana, oneGelince };

  useEffect(() => {
    const abonelik = AppState.addEventListener('change', (durum) => {
      if (durum === 'active') {
        geriCagrilar.current.oneGelince();
        dikeyeAl();
      } else {
        geriCagrilar.current.arkaPlana();
      }
    });
    return () => {
      abonelik.remove();
      dikeyeAl();
    };
  }, []);

  return useCallback((tamEkran: boolean) => {
    if (tamEkran) kilitle(ScreenOrientation.OrientationLock.LANDSCAPE);
    else dikeyeAl();
  }, []);
}
