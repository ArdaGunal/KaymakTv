import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { getMyProfile } from '../features/feed/services/profile';
import { benKimliginiDogrula, onKimlikDegisti } from '../services/auth/benKimligi';
import { oturumKusagi } from '../services/auth/oturumDenetimi';
import { normalizeNotificationId } from '../features/notifications/services/notificationRoutes';
import { useOneGelince } from '../features/feed/hooks/useOneGelince';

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
 */
export function useAdOnayKapisi(): string | null {
  const { accessToken, isGuest } = useAuth();
  const router = useRouter();
  const [hazirOturum, setHazirOturum] = useState<{ token: string; userId: string; epoch: number } | null>(null);
  const retry = useRef<() => void>(() => {});
  useOneGelince(() => retry.current(), !!accessToken && !isGuest);

  useEffect(() => {
    if (!accessToken || isGuest) return;
    let iptal = false;
    let pending = false;
    let revision = 0;
    const check = async () => {
      if (pending || iptal) return;
      const started = revision;
      const epoch = oturumKusagi();
      pending = true;
      try {
        const p = await getMyProfile(accessToken);
        if (iptal || started !== revision || epoch !== oturumKusagi()) return;
        // M525 (c): oturum başına bir kez — cihazdaki «ben» sunucuyla aynı mı (Hesap Seç sonrası başka cihaz).
        await benKimliginiDogrula(p.userId);
        if (iptal || started !== revision || epoch !== oturumKusagi()) return;
        if (p.adOnaylandi === false) router.replace('/(public)/profil-olustur');
        else {
          const userId = normalizeNotificationId(p.userId);
          if (userId) setHazirOturum({ token: accessToken, userId, epoch: oturumKusagi() });
        }
        retry.current = () => {};
      } catch (error) {
        console.warn('[AdOnay] Profil okunamadı, kapı atlandı:', error);
      } finally {
        pending = false;
        if (started !== revision) void check();
      }
    };
    const refresh = () => void check();
    retry.current = refresh;
    const unsubscribe = onKimlikDegisti(() => {
      revision++;
      setHazirOturum(null);
      retry.current = refresh;
      refresh();
    });
    refresh();
    return () => {
      iptal = true;
      retry.current = () => {};
      unsubscribe();
    };
  }, [accessToken, isGuest, router]);
  return !isGuest && hazirOturum?.token === accessToken && hazirOturum.epoch === oturumKusagi() ? hazirOturum.userId : null;
}
