import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { getFeedPrivacySettings } from '../features/feed/services/feedPrivacy';

/**
 * Puan paylaşımım kapalı mı? Yalnız kendi incelememdeki kısa not içindir; puanı kimin göreceğine sunucu karar verir.
 * Ayar başka ekranda değişebilir, sayfaya her dönüşte yeniden okunur. Okunamazsa not çıkmaz.
 */
export function usePuanGizli(etkin: boolean): boolean {
  const { accessToken, isGuest } = useAuth();
  const token = etkin && !isGuest ? accessToken : null;
  const [gizli, setGizli] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!token) return;
    let iptal = false;
    getFeedPrivacySettings(token).then(
      (ayar) => { if (!iptal) setGizli(ayar.publishRatings ? null : token); },
      () => { if (!iptal) setGizli(null); },
    );
    return () => { iptal = true; };
  }, [token]));
  return !!token && gizli === token;
}
