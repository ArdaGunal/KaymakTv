import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '../context/AuthContext';
import { aktarimMotoru, aktarimYereliniTemizle } from '../services/import/aktarimBaglanti';
import { useAktarimStore } from '../store/aktarimStore';
import { logError } from '../utils/errorLog';

/**
 * 🔄 OTOMATİK TRAKT AKTARIMI (§C33) — `useOtomatikFarkTuru`'nun yerini aldı.
 *
 * ==========================================================================
 * NEDEN (27 Eylül, DalekCan)
 * ==========================================================================
 * T6.3'ten beri kütüphane YALNIZCA bizden okunuyor. Aktarım Ayarlar'daki bir
 * "Evet"e bağlıydı; o soruyu görmemiş bir Trakt kullanıcısı İKİ HAFTA boyunca
 * her açılışta "kütüphanen boş" gördü. Ürün kararı (kullanıcı, 2026-09-28):
 * *"Kullanıcı uygulamaya girdiğinde her şey tamamen otomatik ve arka planda
 * gerçekleşmeli."* Daha önce "Hayır" demiş olanlar DAHİL.
 *
 * ==========================================================================
 * AKIŞ
 * ==========================================================================
 * 1. Trakt oturumu hazır → motor `/import/durum`'a sorar (tamamlanmışta TEK istek).
 * 2. Eksik varsa motor sürer (bant + canlı tazeleme `aktarimMotoru.ts`'te).
 * 3. Tamamlanan listeler periyodik olarak yeniden aktarılmaz (K-58).
 * 4. `ertelendi` (kalıcı hata / oturumda 6 geçici düşüş): uygulama ön plana
 *    her döndüğünde yeniden denenir — kullanıcı hiçbir şeye basmaz.
 */
export function useOtomatikAktarim(hazir: boolean) {
  const { authProvider, isGuest, accessToken, isLoading } = useAuth();
  const uygun = authProvider === 'trakt' && !isGuest && !!accessToken && !isLoading;

  const oncekiUygunRef = useRef(false);

  useEffect(() => {
    const m = aktarimMotoru();

    if (!uygun) {
      // 🔴 YALNIZCA GERÇEK ÇIKIŞTA (true → false). Soğuk açılışta oturum
      // yüklenirken de `uygun` false; orada temizleseydik takılma sayacı her
      // açılışta sıfırlanır ve "3 oturum üst üste" sinyali HİÇ ateşlenmezdi.
      if (oncekiUygunRef.current) {
        m.durdur();
        void aktarimYereliniTemizle();
      }
      oncekiUygunRef.current = false;
      return;
    }
    oncekiUygunRef.current = true;
    if (!hazir) return;

    void m.baslat().catch((e) => logError('useOtomatikAktarim', e));
  }, [uygun, hazir]);

  // Ertelenmiş aktarım: kullanıcı uygulamaya her döndüğünde sessizce yeniden dene.
  useEffect(() => {
    if (!uygun) return;
    const abonelik = AppState.addEventListener('change', (s) => {
      const { faz, bekleme } = useAktarimStore.getState();
      // Vazgeçilen 429 beklemesinin süresi dolmadan kendiliğinden yeniden denenmez.
      if (s === 'active' && faz === 'ertelendi' && (bekleme ?? 0) <= Date.now()) {
        void aktarimMotoru().baslat();
      }
    });
    return () => abonelik.remove();
  }, [uygun]);
}
