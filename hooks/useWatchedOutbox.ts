import { useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '../context/AuthContext';
import { startWatchedOutbox, stopWatchedOutbox, resumeWatchedOutbox } from '../services/library/outbox/runtime';
import { useWatchedOutboxStore } from '../store/watchedOutboxStore';
import { agDonusu } from '../services/library/kuyrukSeridi';
import { logError } from '../utils/errorLog';

export function useWatchedOutbox() {
  const { accessToken, isGuest, oturumSahibi } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  useEffect(() => {
    if (!accessToken || isGuest) { stopWatchedOutbox(); return; }
    let stopped = false;
    const start = () => startWatchedOutbox(accessToken, oturumSahibi).catch((error) => {
      if (stopped || epoch !== oturumKusagi()) return;
      useWatchedOutboxStore.setState({ hasError: true });
      logError('watchedOutbox.start', error);
    });
    void start();
    const retry = (agGeldi = false) => {
      if (stopped) return;
      if (useWatchedOutboxStore.getState().ready) resumeWatchedOutbox(agGeldi);
      else void start();
    };
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') retry(); });
    const dondu = agDonusu();
    const net = NetInfo.addEventListener((state) => {
      const bagli = !!state.isConnected && state.isInternetReachable !== false;
      const agGeldi = dondu(bagli);
      if (bagli) retry(agGeldi);
    });
    // Çevrimiçi/geçici 5xx için de bekleme; sonsuz sıkı retry döngüsü yok.
    const timer = setInterval(() => retry(), 30000);
    return () => { stopped = true; app.remove(); net(); clearInterval(timer); stopWatchedOutbox(); };
  }, [accessToken, isGuest, epoch, oturumSahibi]);
}
