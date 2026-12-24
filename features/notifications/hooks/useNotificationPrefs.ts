import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { onKimlikDegisti } from '../../../services/auth/benKimligi';
import { oturumKusagi } from '../../../services/auth/sessionEpoch';
import { useOneGelince } from '../../feed/hooks/useOneGelince';
import { getPermissionStatus, onNotificationPermissionGranted, openSystemNotificationSettings } from '../permissions';
import { ensureNotificationMigration } from '../services/notificationMigration';
import { requestNotificationPermission } from '../services/requestNotificationPermission';
import {
  notificationPreferences, type NotificationPreferences, type PreferenceKey,
} from '../services/notificationApi';
import type { NotificationPermissionStatus } from '../types';

export function useNotificationPrefs() {
  const { accessToken, isGuest } = useAuth();
  const { i18n } = useTranslation('notifications');
  const token = isGuest ? null : accessToken;
  const [permission, setPermission] = useState<NotificationPermissionStatus | null>(null);
  const [result, setResult] = useState<{ token: string; epoch: number; prefs: NotificationPreferences } | null>(null);
  const [error, setError] = useState<'load' | 'save' | null>(null);
  const [saving, setSaving] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const requesting = useRef(false);
  const turn = useRef(0);
  const writing = useRef(false);
  const currentToken = useRef(token);
  currentToken.current = token;
  const prefs = result && result.token === token && result.epoch === oturumKusagi() ? result.prefs : null;

  useEffect(() => {
    let active = true;
    const refresh = () => void getPermissionStatus().then((status) => { if (active) setPermission(status); });
    refresh();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    const unsubscribe = onNotificationPermissionGranted(refresh);
    return () => { active = false; sub.remove(); unsubscribe(); };
  }, []);

  const reload = useCallback(async () => {
    const id = ++turn.current;
    const epoch = oturumKusagi();
    const current = () => currentToken.current === token && turn.current === id && oturumKusagi() === epoch;
    writing.current = false;
    setSaving(false);
    setResult(null);
    setError(null);
    if (!token) return;
    try {
      // İlk aktarımın, ayar ekranındaki ilk yazmadan önce tamamlanması gerekir.
      if (Platform.OS !== 'web' && !await ensureNotificationMigration(token)) throw new Error('Tercih göçü bekliyor');
      if (!current()) return;
      const prefs = await notificationPreferences(token);
      if (current()) setResult({ token, epoch, prefs });
    } catch {
      if (current()) setError('load');
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    void reload();
    const unsubscribe = onKimlikDegisti(() => {
      void Promise.resolve().then(() => { if (active) void reload(); });
    });
    return () => { active = false; turn.current++; unsubscribe(); };
  }, [reload]);
  // Okunamadıysa bağlantı gelince kendiliğinden yeniden okur (öteki ayar ekranlarıyla aynı).
  useOneGelince(() => void reload(), error === 'load');

  const toggle = async (key: PreferenceKey, enabled: boolean) => {
    if (!token || !prefs || writing.current || prefs[key] === enabled) return;
    const id = turn.current;
    const epoch = oturumKusagi();
    const current = () => currentToken.current === token && turn.current === id && oturumKusagi() === epoch;
    writing.current = true;
    setSaving(true);
    setError(null);
    try {
      const confirmed = await notificationPreferences(token, { [key]: enabled });
      if (current()) setResult({ token, epoch, prefs: confirmed });
    } catch {
      if (current()) setError('save');
    } finally {
      if (current()) {
        writing.current = false;
        setSaving(false);
      }
    }
  };
  const askPermission = async () => {
    if (!token || permission !== 'undetermined' || requesting.current) return;
    const epoch = oturumKusagi();
    const isCurrent = () => currentToken.current === token && oturumKusagi() === epoch;
    requesting.current = true;
    setRequestingPermission(true);
    setPermissionError(false);
    try {
      const language = i18n.resolvedLanguage ?? i18n.language ?? 'en';
      const status = await requestNotificationPermission(language, i18n.getFixedT(language, 'notifications'), isCurrent);
      if (status && isCurrent()) setPermission(status);
    } catch {
      if (isCurrent()) setPermissionError(true);
    } finally {
      requesting.current = false;
      setRequestingPermission(false);
    }
  };
  return {
    prefs, permission, permissionError, requestingPermission, askPermission, error, saving,
    authenticated: !!token, reload, toggle, openSystemNotificationSettings,
  };
}
