import { useEffect } from 'react';
import { AppState } from 'react-native';
import { akisCanliliginaAboneOl } from '../services/akisCanlilik';
import { useFeedStore } from '../store/feedStore';

export function useFeedRealtime(etkin: boolean, misafir: boolean, epoch: number): void {
  useEffect(() => {
    if (!etkin) return;
    const canlilik = akisCanliliginaAboneOl(misafir, epoch, useFeedStore.getState().guncellemeBildir);
    const app = AppState.addEventListener('change', (durum) => {
      if (durum === 'active') canlilik.oneGeldi();
    });
    return () => {
      canlilik.birak();
      app.remove();
    };
  }, [etkin, misafir, epoch]);
}
