import { useCallback, useRef } from 'react';
import { Linking, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { youtubeAdresi, type Fragman } from '../utils/fragmanSec';

/** Çift dokunuş iki oynatıcı ekranı açmasın: ikisi üst üste kalır, alttaki sesi sürebilirdi. */
const CIFT_DOKUNUS_MS = 1000;

/**
 * Fragmanı açar: uygulamada oynatıcı ekranı (`app/fragman/[key]`), web'de YouTube — sunucunun
 * CSP'si gömmeye henüz izin vermiyor.
 */
export function useFragmanAc() {
  const router = useRouter();
  const sonAcilis = useRef(0);
  return useCallback((fragman: Fragman, yapimAdi?: string | null) => {
    if (Date.now() - sonAcilis.current < CIFT_DOKUNUS_MS) return;
    sonAcilis.current = Date.now();
    if (Platform.OS === 'web') {
      Linking.openURL(youtubeAdresi(fragman.key));
      return;
    }
    router.push({ pathname: '/fragman/[key]', params: { key: fragman.key, ad: yapimAdi ?? '' } } as any);
  }, [router]);
}
