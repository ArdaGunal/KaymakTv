import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { confirmAsync } from '../../../utils/confirmDialog';

/**
 * Başkasının profilinde misafir kuralı (K-39, kullanıcı 2026-12-22): fotoğraf, ad, açıklama,
 * takipçi sayıları, açık listeler ve yazılı gönderiler görünür; İzledikleri, kişi listeleri
 * ve takip giriş ister.
 */
export function useMisafirProfil() {
  const { isGuest } = useAuth();
  const router = useRouter();
  const { t } = useTranslation(['media', 'common']);

  const girisAc = useCallback(() => router.push('/(public)/settings'), [router]);

  /** Misafirse işi yapmaz, neden giriş istendiğini söyler; üyede işin kendisini döndürür. */
  const girisIste = <T extends unknown[]>(is: (...a: T) => void, mesaj: 'misafirTakip' | 'misafirAg') =>
    !isGuest ? is : async () => {
      const tamam = await confirmAsync(t('media:misafirBaslik'), t(`media:${mesaj}`), t('common:login'), t('common:cancel'), { destructive: false });
      if (tamam) girisAc();
    };

  return { misafir: isGuest, girisAc, girisIste };
}
