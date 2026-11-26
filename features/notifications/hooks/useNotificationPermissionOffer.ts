import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { oturumKusagi } from '../../../services/auth/oturumDenetimi';
import { logWarning } from '../../../utils/errorLog';
import { getPermissionStatus } from '../permissions';
import { recordPermissionChoice, readPermissionOffer, type PermissionOffer } from '../services/permissionOffer';
import { requestNotificationPermission } from '../services/requestNotificationPermission';

type VisibleOffer = { userId: string; token: string; epoch: number; phase: PermissionOffer };

export function useNotificationPermissionOffer(token: string | null, userId: string | null) {
  const { i18n } = useTranslation('notifications');
  const [offer, setOffer] = useState<VisibleOffer | null>(null);
  const [error, setError] = useState(false);
  const current = useRef<VisibleOffer | null>(null);
  const shown = useRef<VisibleOffer | null>(null);
  const action = useRef<VisibleOffer | null>(null);
  const refresh = useRef<() => void>(() => {});
  const update = (value: VisibleOffer | null) => {
    current.current = value;
    shown.current = null;
    setOffer(value);
    setError(false);
  };

  useFocusEffect(useCallback(() => {
    if (!token || !userId || Platform.OS === 'web') return;
    let live = true;
    let checking = false;
    const epoch = oturumKusagi();
    const foreground = () => AppState.currentState !== 'inactive' && AppState.currentState !== 'background';
    const valid = () => live && epoch === oturumKusagi() && !action.current && foreground();
    const check = async () => {
      if (checking || !valid()) return;
      checking = true;
      try {
        const permission = await getPermissionStatus();
        if (!valid()) return;
        if (permission !== 'undetermined') return update(null);
        if (current.current) return;
        const phase = await readPermissionOffer(userId, permission);
        if (valid() && phase) update({ token, userId, epoch, phase });
      } catch {
        logWarning('notifications.permissionOffer', new Error('Bildirim izin kartı okunamadı'));
      } finally {
        checking = false;
      }
    };
    refresh.current = () => void check();
    refresh.current();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refresh.current(); });
    return () => {
      live = false;
      update(null);
      action.current = null;
      sub.remove();
      refresh.current = () => {};
    };
  }, [token, userId]));

  const respond = async (allow: boolean) => {
    const visible = current.current;
    if (!visible || visible !== shown.current || visible.token !== token || visible.userId !== userId ||
      visible.epoch !== oturumKusagi() || action.current) return;
    const isCurrent = () => current.current === visible && visible.epoch === oturumKusagi();
    action.current = visible;
    setError(false);
    try {
      if (allow) {
        const language = i18n.resolvedLanguage ?? i18n.language ?? 'en';
        await requestNotificationPermission(language, i18n.getFixedT(language, 'notifications'), isCurrent);
      }
      if (!isCurrent()) return;
      await recordPermissionChoice(visible.userId, visible.phase, allow);
      if (isCurrent()) update(null);
    } catch {
      if (isCurrent()) setError(true);
      logWarning('notifications.permissionOffer', new Error('Bildirim izin seçimi tamamlanamadı'));
    } finally {
      if (action.current === visible) {
        action.current = null;
        refresh.current();
      }
    }
  };
  return {
    visible: !!offer && offer.token === token && offer.userId === userId && offer.epoch === oturumKusagi(),
    onShow: () => { if (current.current === offer) shown.current = offer; },
    error,
    respond,
  };
}
