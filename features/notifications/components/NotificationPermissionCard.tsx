import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bell } from '../../../components/icons';
import { nativeColor } from '../../../constants/mobilePalette';
import { useNotificationPermissionOffer } from '../hooks/useNotificationPermissionOffer';

export function NotificationPermissionCard({ token, userId }: { token: string | null; userId: string | null }) {
  const { t } = useTranslation('notifications');
  const { visible, onShow, error, respond } = useNotificationPermissionOffer(token, userId);
  if (!visible) return null;
  return (
    <Modal key={userId} transparent animationType="fade" onShow={onShow} onRequestClose={() => void respond(false)}>
      <View style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal>
          <Bell size={24} color={nativeColor('steel', '#60a5fa')} />
          <Text style={styles.title}>{t('prompt.title')}</Text>
          <Text style={styles.body}>{t('prompt.body')}</Text>
          {error && <Text style={styles.body} accessibilityRole="alert">{t('permission.requestError')}</Text>}
          <TouchableOpacity style={[styles.button, styles.primary]} accessibilityRole="button" onPress={() => void respond(true)}>
            <Text style={styles.allow}>{t('prompt.allow')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={() => void respond(false)}>
            <Text style={styles.body}>{t('prompt.defer')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.65)' },
  card: { width: '100%', maxWidth: 420, gap: 12, padding: 24, borderRadius: 18, backgroundColor: nativeColor('surface', '#111827') },
  title: { color: nativeColor('text', '#f1f5f9'), fontWeight: '700', fontSize: 18 },
  body: { color: nativeColor('body', '#cbd5e1'), fontSize: 14, lineHeight: 20 },
  button: { alignItems: 'center', padding: 12, borderRadius: 10 },
  primary: { backgroundColor: nativeColor('primary', '#2563eb') },
  allow: { color: '#fff', fontWeight: '700' },
});
