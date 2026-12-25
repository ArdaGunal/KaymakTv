import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { akisCanliliginaAboneOl, akisCanlilikSekmeleri } from '../services/akisCanlilik';
import { useFollowStore } from '../../../store/followStore';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { akisBakisiIste } from '../services/akisBakis';

export function useFeedRealtime(etkin: boolean, misafir: boolean, epoch: number, token: string | null, sahip: string | null): void {
  const sahipRef = useRef(sahip);
  sahipRef.current = sahip;
  useEffect(() => {
    if (!etkin) return;
    if (!misafir) void useFollowStore.getState().fetchFollowGraph();
    let etkinAbonelik = true;
    const canlilik = akisCanliliginaAboneOl(misafir, epoch, (yazar, tablo, olayAt) => {
      const takipte = !!yazar && useFollowStore.getState().connectionStates[yazar] === 'following';
      void akisCanlilikSekmeleri(tablo, yazar, sahipRef.current, takipte, misafir).then((sekmeler) => {
        if (!etkinAbonelik || epoch !== oturumKusagi()) return;
        // AKIS-BALON: olay sayacı artırmaz, «bir bak» işareti bırakır (birleştirme, 30 sn ve 30 gün kuralı).
        sekmeler.forEach((sekme) => akisBakisiIste(sekme, olayAt));
      }).catch((error) => {
        if (etkinAbonelik && epoch === oturumKusagi()) console.warn("[Akış] Güncelleme denetlenemedi:", error);
      });
    });
    const app = AppState.addEventListener('change', (durum) => {
      if (durum === 'active') canlilik.oneGeldi();
    });
    return () => {
      etkinAbonelik = false;
      canlilik.birak();
      app.remove();
    };
  }, [etkin, misafir, epoch, token]);
}
