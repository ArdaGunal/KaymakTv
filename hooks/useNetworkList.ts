import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchKaymakGraph, type KaymakUserSonucu } from '../services/api/kaymakSocial';
import { useAuth } from '../context/AuthContext';
import { takipMutasyonNesli, useFollowStore } from '../store/followStore';

export type NetworkUser = KaymakUserSonucu & { userId: string };
type KaymakGraph = Awaited<ReturnType<typeof fetchKaymakGraph>>;
const BOS: NetworkUser[] = [];

/**
 * Takipçi / takip edilen listesi — **BİZİM** graftan (Faz T · T3.3, M337).
 *
 * ⛔ ESKİDEN TRAKT'TAN GELİYORDU (`getFollowers`/`getFollowing`) ve 20'şerlik
 * sayfalama yapıyordu. Google-only kullanıcı o listelerde HİÇ görünmüyordu.
 *
 * ⚠️ SAYFALAMA KALDIRILDI — bilinçli. `/social/graph` her iki yönü TEK
 * yanıtta, 100 kişiye kadar döndürüyor. Sahte bir sayfalama arayüzü tutmak
 * (tek istek, sonra "sonraki sayfa yok") çağıranı yanıltırdı. 100'ü aşan bir
 * kullanıcı çıktığında ucun kendisine imleç eklenmeli — o gün gelmeden
 * istemciye sayfalama iskeleti yazmak erken soyutlama olur.
 *
 * Tek yanıt iki sekmeyi de taşır: graf hedef başına BİR KEZ okunur, sekme yalnız süzer.
 * Arada takip değiştiyse (listeden birini takip etmek) sekme geçişinde sessizce tazelenir.
 *
 * @param targetUserId Profili görüntülenen kişinin `users.id`'si. `null` → kendi ağım.
 *                     `undefined` → kimlik henüz bilinmiyor: HİÇ istek atılmaz.
 */
export function useNetworkList(targetUserId: string | null | undefined, type: 'followers' | 'following') {
  const { accessToken, isGuest } = useAuth();
  const [kayit, setKayit] = useState<{ hedef: string | null; graf: KaymakGraph | null; nesil: number } | null>(null);
  const [deneme, setDeneme] = useState(0);
  const okunan = useRef(kayit);
  okunan.current = kayit;

  // Seçicilerle abone olunuyor (bkz. hooks/useFollowState.ts'teki aynı not) —
  // bu ekran `connectionStates`'in tamamına ihtiyaç duymuyor. Whole-store
  // abonelik, listedeki herhangi bir kullanıcının takip durumu değiştiğinde
  // bu ekranın (ve altındaki FlatList'in) gereksiz yere yeniden render
  // olmasına yol açardı.
  const isFetched = useFollowStore((s) => s.isFetched);
  const fetchFollowGraph = useFollowStore((s) => s.fetchFollowGraph);

  // Kendi takip durumlarım — kartlardaki "Takip Et" düğmesi bunu okuyor.
  useEffect(() => {
    if (!accessToken || isGuest) return;
    if (!isFetched) {
      fetchFollowGraph();
    }
  }, [accessToken, isGuest, isFetched, fetchFollowGraph]);

  useEffect(() => {
    if (targetUserId === undefined) return;
    const eldeki = okunan.current?.hedef === targetUserId ? okunan.current : null;
    const nesil = takipMutasyonNesli();
    if (eldeki?.graf && eldeki.nesil === nesil) return;
    let cancelled = false;

    fetchKaymakGraph(targetUserId ?? undefined)
      .then((graf) => {
        if (!cancelled) setKayit({ hedef: targetUserId, graf, nesil });
      })
      .catch((error) => {
        if (cancelled) return;
        // 🔴 SESSİZ BAŞARISIZLIK YASAK (AI_RULES §2): eskiden `.catch(() => {})`
        // vardı ve liste boş kalıyordu — kullanıcı "kimse yok" ile "yüklenemedi"
        // arasındaki farkı GÖREMİYORDU. Tazeleme düşerse eldeki liste kalır.
        console.warn('[useNetworkList] Ağ listesi alınamadı:', error);
        if (!eldeki?.graf) setKayit({ hedef: targetUserId, graf: null, nesil });
      });

    return () => {
      cancelled = true;
    };
  }, [targetUserId, type, deneme]);

  // Başka hedefe geçilince önceki kişinin listesi bir çizim bile görünmez.
  const bu = targetUserId !== undefined && kayit?.hedef === targetUserId ? kayit : null;
  return {
    data: (bu?.graf?.[type] ?? BOS) as NetworkUser[],
    isLoading: !bu,
    hata: !!bu && !bu.graf,
    /** 🔒 Gizli hesabın listesi sunucuda BOŞALTILIYOR (sayılar yine geliyor). */
    gizli: !!bu?.graf?.gizli,
    yenidenDene: useCallback(() => { setKayit(null); setDeneme((n) => n + 1); }, []),
  };
}
