import { nativeColor } from '../../../constants/mobilePalette';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getPermissionStatus, requestPermission } from '../permissions';
import type { NotificationPermissionStatus } from '../types';

export function NotificationDebugCard() {
  const { t } = useTranslation('notifications');
  const [status, setStatus] = useState<string>('');
  const [permission, setPermission] = useState<NotificationPermissionStatus | null>(null);

  const refreshPermission = useCallback(async () => {
    setPermission(await getPermissionStatus());
  }, []);

  React.useEffect(() => {
    void refreshPermission();
  }, [refreshPermission]);

  const handleRequestPermission = useCallback(async () => {
    const result = await requestPermission();
    setPermission(result);
    setStatus(t('debug.permissionResult', { status: result }));
  }, [t]);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{t('debug.title')}</Text>
        <View style={styles.permissionBadge}>
          <Text style={styles.meta}>
            {t('debug.permissionLabel')}: <Text style={styles.permissionValue}>{permission ?? '…'}</Text>
          </Text>
        </View>
      </View>

      <TouchableOpacity style={styles.button} onPress={() => void handleRequestPermission()} activeOpacity={0.8}>
        <Text style={styles.buttonText}>{t('debug.requestPermission')}</Text>
      </TouchableOpacity>

      {status ? <Text style={styles.status}>{status}</Text> : null}

    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(27, 32, 42, 0.75)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 12,
    gap: 10,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: nativeColor('text', '#e2e8f0'),
    fontSize: 13,
    fontWeight: '700',
  },
  permissionBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  meta: {
    color: nativeColor('muted', '#8c90a0'),
    fontSize: 11,
  },
  permissionValue: {
    color: nativeColor('steel', '#93c5fd'),
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  button: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  buttonText: {
    color: nativeColor('body', '#cbd5e1'),
    fontSize: 11.5,
    fontWeight: '600',
  },
  status: {
    color: '#f59e0b',
    fontSize: 11.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
});
