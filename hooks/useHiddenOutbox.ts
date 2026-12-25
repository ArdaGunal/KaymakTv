import { useSyncExternalStore } from 'react';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '../context/AuthContext';
import { startHiddenOutbox, stopHiddenOutbox, resumeHiddenOutbox } from '../services/library/hiddenOutbox/runtime';
import { useHiddenOutboxStore } from '../store/hiddenOutboxStore';
import { agDonusu } from '../services/library/kuyrukSeridi';
import { logError } from '../utils/errorLog';

export function useHiddenOutbox() {
  const { accessToken, isGuest, oturumSahibi } = useAuth();
  const epoch = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  useEffect(() => {
    if (!accessToken || isGuest) { stopHiddenOutbox(); return; }
    let stopped = false;
    const start = () => startHiddenOutbox(accessToken, oturumSahibi).catch(() => {
      if (stopped || epoch !== oturumKusagi()) return;
      useHiddenOutboxStore.setState({ hasError: true });
      logError('hiddenOutbox.start', new Error('Gizleme günlüğü açılamadı; veri korunuyor.'));
    });
    void start();
    const retry = (agGeldi = false) => {
      if (stopped) return;
      if (useHiddenOutboxStore.getState().ready) resumeHiddenOutbox(agGeldi ? 'agGeldi' : undefined);
      else void start();
    };
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') retry(); });
    const dondu = agDonusu();
    const net = NetInfo.addEventListener((state) => {
      const bagli = !!state.isConnected && state.isInternetReachable !== false;
      const agGeldi = dondu(bagli);
      if (bagli) retry(agGeldi);
    });
    const timer = setInterval(() => retry(), 30000);
    return () => { stopped = true; app.remove(); net(); clearInterval(timer); stopHiddenOutbox(); };
  }, [accessToken, isGuest, epoch, oturumSahibi]);
}
