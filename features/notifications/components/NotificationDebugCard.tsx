import { nativeColor } from '../../../constants/mobilePalette';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getPermissionStatus } from '../permissions';
import type { NotificationPermissionStatus } from '../types';

export function NotificationDebugCard() {
  const { t } = useTranslation('notifications');
  const [permission, setPermission] = useState<NotificationPermissionStatus | null>(null);

  const refreshPermission = useCallback(async () => {
    setPermission(await getPermissionStatus());
  }, []);

  React.useEffect(() => {
    void refreshPermission();
  }, [refreshPermission]);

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

    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: nativeColor('surface', 'rgba(27, 32, 42, 0.75)'),
    borderRadius: 14,
    borderWidth: 1,
    borderColor: nativeColor('border', 'rgba(255, 255, 255, 0.07)'),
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
    backgroundColor: nativeColor('raised', 'rgba(255, 255, 255, 0.04)'),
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
});
