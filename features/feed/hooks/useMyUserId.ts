import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { useAuth } from '../../../context/AuthContext';
import { getMySupabaseUserId } from '../services/userBlocks';

/**
 * Bileşen seviyesinde "bu benim mi?" karşılaştırmaları için — Trakt slug'ı
 * yerine KİMLİK (Faz T · M339 · `BACKLOG` §F6).
 *
 * ⛔ NEDEN slug YERİNE BU: Google-only kullanıcının Trakt slug'ı YOK. Kartlar
 * "kendi içeriğim mi" sorusunu slug'la sorduğunda o kullanıcı KENDİ kartında
 * "Sil" yerine "Engelle" görüyordu (ve basarsa Worker kendini engellemeyi
 * reddediyordu). `users.id` her kullanıcıda var ve değişmez.
 *
 * `getMySupabaseUserId` modül seviyesinde + diskte önbellekli — bu hook ek ağ
 * isteği yaratmıyor, yalnızca değeri React state'ine bağlıyor.
 */
export function useMyUserIdDurumu() {
  const { accessToken, isGuest } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const [deneme, setDeneme] = useState(0);
  const [kimlik, setKimlik] = useState<{ id: string | null; epoch: number } | null>(null);
  const yenidenDene = useCallback(() => { setKimlik(null); setDeneme((n) => n + 1); }, []);

  useEffect(() => {
    if (!accessToken || isGuest) {
      setKimlik(null);
      return;
    }
    let cancelled = false;
    getMySupabaseUserId()
      .then((v) => {
        if (!cancelled && epoch === oturumKusagi()) setKimlik({ id: v, epoch });
      })
      .catch((error) => {
        // Sessiz değil: kimlik çözülemezse her kart "başkasının" sayılır.
        if (!cancelled && epoch === oturumKusagi()) {
          console.warn('[useMyUserId] Kimlik çözülemedi:', error);
          setKimlik({ id: null, epoch });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, isGuest, epoch, deneme]);

  const uye = !!accessToken && !isGuest;
  return { id: uye && kimlik?.epoch === epoch ? kimlik.id : null, bekliyor: uye && kimlik?.epoch !== epoch, yenidenDene };
}

export function useMyUserId(): string | null {
  return useMyUserIdDurumu().id;
}
