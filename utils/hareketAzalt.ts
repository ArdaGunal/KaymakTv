import { AccessibilityInfo } from 'react-native';

// Cihazın «hareketi azalt» ayarı. Animasyon anında eşzamanlı okunabilsin diye
// değer bir kez alınır ve ayar değişince güncellenir.
let azalt = false;

AccessibilityInfo.isReduceMotionEnabled().then((v) => { azalt = !!v; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { azalt = !!v; });

export const hareketAzaltilsinMi = (): boolean => azalt;
