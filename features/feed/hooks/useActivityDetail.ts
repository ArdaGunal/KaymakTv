import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';
import { begeniOkumaSurumu, begeniOkumasiniUygula } from '../services/begeniKuyrugu';
import { akisKartiniOku } from '../services/akisOku';
import { isMarathonActivity, type FeedActivity, type FeedItem } from '../types';
import { useFeedStore } from '../store/feedStore';
import { useOneGelince } from './useOneGelince';

export function useActivityDetail(id: string | null) {
  const { accessToken, isGuest, isLoading } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  const kapsam = id && !isLoading ? `${epoch}:${isGuest}:${id}` : null;
  const [sonuc, setSonuc] = useState<{ kapsam: string; kart: FeedItem | null; hata?: boolean } | null>(null);
  const sira = useRef(0);
  const degisiklik = useFeedStore((s) => s.degisiklik);

  const oku = useCallback(async () => {
    if (!id || !kapsam || epoch !== oturumKusagi()) return;
    const tur = ++sira.current;
    const begeniSurumu = begeniOkumaSurumu();
    let kart: FeedItem | null = null;
    try {
      kart = await akisKartiniOku(id, isGuest || !accessToken);
    } catch (error) {
      console.warn('[Akış] Kart okunamadı:', error);
      if (tur === sira.current && epoch === oturumKusagi()) {
        setSonuc((onceki) => ({ kapsam, kart: onceki?.kapsam === kapsam ? onceki.kart : null, hata: true }));
      }
      return;
    }
    if (tur !== sira.current || epoch !== oturumKusagi()) return;
    if (kart) begeniOkumasiniUygula(begeniSurumu, [kart]);
    setSonuc({ kapsam, kart });
    if (!kart) useFeedStore.getState().removeActivity(id);
  }, [id, kapsam, epoch, isGuest, accessToken]);

  useEffect(() => {
    void oku();
    return () => { sira.current++; };
  }, [oku, degisiklik]);
  useOneGelince(oku, !!kapsam);

  const patchLocal = useCallback((patch: Partial<FeedActivity>) => {
    if (epoch !== oturumKusagi()) return;
    setSonuc((s) => s && s.kapsam === kapsam && s.kart && !isMarathonActivity(s.kart)
      ? { ...s, kart: { ...s.kart, ...patch } } : s);
  }, [epoch, kapsam]);

  const guncel = sonuc?.kapsam === kapsam ? sonuc : null;
  return { activity: guncel?.kart ?? null, isLoading: isLoading || !!kapsam && !guncel, patchLocal, hasError: !!guncel?.hata, retry: oku };
}
