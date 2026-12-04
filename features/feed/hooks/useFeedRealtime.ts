import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { akisCanliliginaAboneOl, akisCanlilikSekmeleri } from '../services/akisCanlilik';
import { useFollowStore } from '../../../store/followStore';
import { useFeedStore } from '../store/feedStore';

export function useFeedRealtime(etkin: boolean, misafir: boolean, epoch: number, token: string | null, sahip: string | null): void {
  const sahipRef = useRef(sahip);
  sahipRef.current = sahip;
  useEffect(() => {
    if (!etkin) return;
    if (!misafir) void useFollowStore.getState().fetchFollowGraph();
    const canlilik = akisCanliliginaAboneOl(misafir, epoch, (yazar, tablo) => {
      const takipte = !!yazar && useFollowStore.getState().connectionStates[yazar] === 'following';
      const { guncellemeBildir } = useFeedStore.getState();
      akisCanlilikSekmeleri(tablo, yazar, sahipRef.current, takipte).forEach(guncellemeBildir);
    });
    const app = AppState.addEventListener('change', (durum) => {
      if (durum === 'active') canlilik.oneGeldi();
    });
    return () => {
      canlilik.birak();
      app.remove();
    };
  }, [etkin, misafir, epoch, token]);
}
