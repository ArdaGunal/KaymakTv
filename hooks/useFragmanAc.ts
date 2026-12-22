import { useCallback } from 'react';
import { Linking, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { youtubeAdresi, type Fragman } from '../utils/fragmanSec';

/**
 * Fragmanı açar: uygulamada oynatıcı ekranı (`app/fragman/[key]`), web'de YouTube — sunucunun
 * CSP'si gömmeye henüz izin vermiyor.
 */
export function useFragmanAc() {
  const router = useRouter();
  return useCallback((fragman: Fragman, yapimAdi?: string | null) => {
    if (Platform.OS === 'web') {
      Linking.openURL(youtubeAdresi(fragman.key));
      return;
    }
    router.push({ pathname: '/fragman/[key]', params: { key: fragman.key, ad: yapimAdi ?? '' } } as any);
  }, [router]);
}
