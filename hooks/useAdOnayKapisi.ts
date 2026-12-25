import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { getMyProfile } from '../features/feed/services/profile';
import { benKimliginiDogrula, onKimlikDegisti } from '../services/auth/benKimligi';
import { oturumKusagi } from '../services/auth/sessionEpoch';
import type { ListeDaveti } from '../utils/listeDaveti';
import { normalizeNotificationId } from '../features/notifications/services/notificationRoutes';
import { useOneGelince } from '../features/feed/hooks/useOneGelince';

/** P1: okuma düşerse sırayla bu aralıklarla yeniden denenir; sonrası öne gelişe ya da ağ dönüşüne kalır. */
export const PROFIL_DENEME_ARALIKLARI_MS = [5_000, 15_000, 45_000];
export type OnayliProfil = { userId: string; listeDaveti: ListeDaveti };

/**
 * M492 · İsim ekranı kapısı — korumalı düzende (`app/(protected)/_layout.tsx`) çalışır.
 *
 * Kullanıcı kararı (2026-10-12): «isim koymadan girememesi lazım» · «her ikisinde de
 * gösterilsin» (Trakt + Google). Worker hesap açarken adı otomatik türetiyor; kullanıcı
 * onu görüp onaylayana (ya da değiştirene) kadar `adOnaylandi === false` döner ve bu kapı
 * isim ekranına (`app/(public)/profil-olustur.tsx`) yönlendirir. Kurallardan önce açılmış
 * KURAL DIŞI adlı eski hesaplar da `063`'te onaysız bırakıldığı için buraya düşer.
 *
 * 🔒 Kimseyi KİLİTLEMEZ: ağ hatası, eski Worker (alan yok → `true`) ya da 063 uygulanmamış
 * olması → yönlendirme yok. Misafirde çalışmaz. `getMyProfile` tek uçuşlu (M461) —
 * profil ekranıyla aynı anda çağrılsa da tek istek.
 *
 * Dönüş: adı onaylı hesabın kimliği ve liste daveti durumu; açılıştaki sonraki sorular bunu bekler.
 */
export function useAdOnayKapisi(): OnayliProfil | null {
  const { accessToken, isGuest } = useAuth();
  const router = useRouter();
  const [hazirOturum, setHazirOturum] = useState<{ token: string; epoch: number; profil: OnayliProfil } | null>(null);
  const retry = useRef<() => void>(() => {});
  useOneGelince(() => retry.current(), !!accessToken && !isGuest);

  useEffect(() => {
    if (!accessToken || isGuest) return;
    let iptal = false;
    let pending = false;
    let revision = 0;
    let deneme = 0;
    let zamanlayici: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      if (pending || iptal) return;
      const started = revision;
      const epoch = oturumKusagi();
      pending = true;
      clearTimeout(zamanlayici);
      try {
        const p = await getMyProfile(accessToken);
        if (iptal || started !== revision || epoch !== oturumKusagi()) return;
        // M525 (c): oturum başına bir kez — cihazdaki «ben» sunucuyla aynı mı (Hesap Seç sonrası başka cihaz).
        await benKimliginiDogrula(p.userId);
        if (iptal || started !== revision || epoch !== oturumKusagi()) return;
        if (p.adOnaylandi === false) router.replace('/(public)/profil-olustur');
        else {
          const userId = normalizeNotificationId(p.userId);
          if (userId) setHazirOturum({ token: accessToken, epoch: oturumKusagi(), profil: { userId, listeDaveti: p.listeDaveti } });
        }
        retry.current = () => {};
      } catch (error) {
        console.warn('[AdOnay] Profil okunamadı, kapı atlandı:', error);
        if (!iptal && started === revision && epoch === oturumKusagi() && deneme < PROFIL_DENEME_ARALIKLARI_MS.length) {
          zamanlayici = setTimeout(refresh, PROFIL_DENEME_ARALIKLARI_MS[deneme++]);
        }
      } finally {
        pending = false;
        if (started !== revision) void check();
      }
    };
    const refresh = () => void check();
    retry.current = refresh;
    const unsubscribe = onKimlikDegisti(() => {
      revision++;
      deneme = 0;
      setHazirOturum(null);
      retry.current = refresh;
      refresh();
    });
    refresh();
    return () => {
      iptal = true;
      clearTimeout(zamanlayici);
      retry.current = () => {};
      unsubscribe();
    };
  }, [accessToken, isGuest, router]);
  return !isGuest && hazirOturum?.token === accessToken && hazirOturum.epoch === oturumKusagi() ? hazirOturum.profil : null;
}
