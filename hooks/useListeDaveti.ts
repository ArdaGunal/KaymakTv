import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { oturumKorumasiniAl, oturumKusagi } from '../services/auth/sessionEpoch';
import { davetCevabiniYaz, davetSorulsunMu } from '../services/lists/listeDaveti';
import type { ListeDaveti } from '../utils/listeDaveti';
import { confirmAsync } from '../utils/confirmDialog';

/**
 * Liste aktarma daveti; açılış sorularının üçüncüsü (`app/(protected)/_layout.tsx`): ad onayı → kural onayı →
 * davet → bildirim izni. `profil` ad onaylanınca gelir. Dönüş: davet bitti mi (sıradaki soru açılabilir).
 * Okuma hatasında bu açılışta sorulmaz.
 */
export function useListeDaveti(profil: { userId: string; listeDaveti: ListeDaveti } | null, hazir: boolean): boolean {
  const { authProvider } = useAuth();
  const router = useRouter();
  const { t } = useTranslation('media');
  const [biten, setBiten] = useState<string | null>(null);
  const suren = useRef<string | null>(null);
  const sahip = authProvider === 'trakt' ? profil?.userId ?? null : null;
  const hesapta = profil?.listeDaveti;
  const anahtar = sahip && `${oturumKusagi()}:${sahip}`;
  useEffect(() => {
    if (!sahip || !hazir || suren.current === anahtar) return;
    suren.current = anahtar;
    const guncel = oturumKorumasiniAl();
    void (async () => {
      if (!await davetSorulsunMu(sahip, hesapta) || !guncel()) return;
      const basla = await confirmAsync(t('listeAktarBaslik'), t('listeAktarDavet'), t('listeAktarBaslat'), t('listeAktarSonra'),
        { destructive: false });
      if (!guncel()) return;
      await davetCevabiniYaz(sahip, basla);
      if (basla && guncel()) router.navigate('/liste-aktar');
    })().catch((error) => console.warn('[ListeDaveti] Bu açılışta sorulmadı:', error))
      .finally(() => setBiten(anahtar));
  }, [sahip, hazir, hesapta, anahtar, router, t]);
  return !!profil && (!sahip || biten === anahtar);
}
