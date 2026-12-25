import { Platform } from 'react-native';

/**
 * v1.0.4 · karar 5d («web'de bir sekmede hesap değişince diğer sekme de yeni hesaba geçsin») ve eski
 * web sekmesi (B1). Depolar sekmeler arasında ortak, oturum kuşağı ve bellekteki belge sekmeye özel.
 */
export type OturumGorunumu = { token: string | null; misafir: boolean; sahip: string | null };

/**
 * SAF — bellekteki oturum diskteki oturumla nasıl uyumlanır?
 *   ayni   → bir şey yapılmaz
 *   belge  → aynı hesabın yeni belgesi: yalnız belge alınır (kuşak ilerlemez, ekran sıfırlanmaz)
 *   gecis  → başka hesap, çıkış ya da misafir: kuşak ilerler, sekme diskteki oturuma geçer
 * Sahibi bilinmeyen belge değişimi hesap değişimi sayılır (güvenli yön: önbellekler sıfırlanır).
 */
export function uyumKarari(bellek: OturumGorunumu, disk: OturumGorunumu): 'ayni' | 'belge' | 'gecis' {
  if (bellek.misafir !== disk.misafir) return 'gecis';
  if (disk.misafir || bellek.token === disk.token) return 'ayni';
  if (bellek.token && disk.token && bellek.sahip && bellek.sahip === disk.sahip) return 'belge';
  return 'gecis';
}

const OTURUM_ANAHTARLARI = ['traktAccessToken', 'traktGuestMode'];

/** Web: öbür sekme oturum anahtarını değiştirince `denetle`. Çok adımlı yazım bitsin diye kısa bekler. */
export function sekmeDinleyicisiniKur(denetle: () => void, beklemeMs = 400): () => void {
  const w = (globalThis as { window?: { addEventListener?: Function; removeEventListener?: Function } }).window;
  if (Platform.OS !== 'web' || typeof w?.addEventListener !== 'function') return () => {};
  let zaman: ReturnType<typeof setTimeout> | undefined;
  const dinle = (e: { key: string | null }) => {
    if (e.key !== null && !OTURUM_ANAHTARLARI.includes(e.key)) return;
    clearTimeout(zaman);
    zaman = setTimeout(denetle, beklemeMs);
  };
  w.addEventListener('storage', dinle);
  return () => {
    clearTimeout(zaman);
    w.removeEventListener?.('storage', dinle);
  };
}
