import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';
import { AlertTriangle, Bell, Film, MessageCircle, Sparkles, Tv } from '../../components/icons';
import { SettingsHeader } from '../../components/settings/SettingsHeader';
import { SettingsSection, SettingsSectionDivider } from '../../components/settings/SettingsSection';
import SettingsSwitchRow from '../../components/settings/SettingsSwitchRow';
import { useAppBack } from '../../hooks/useAppBack';
import { useNotificationPrefs } from '../../features/notifications/hooks/useNotificationPrefs';
import { PREFERENCE_KEYS } from '../../features/notifications/services/notificationApi';

const ICONS = { tumu: Bell, sezon_duyuru: Sparkles, yayin: Tv, film: Film, sosyal: MessageCircle };

export default function NotificationSettingsScreen() {
  const { t } = useTranslation('notifications');
  const onBack = useAppBack();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const { prefs, permission, permissionError, requestingPermission, askPermission, error, saving,
    authenticated, reload, toggle, openSystemNotificationSettings } = useNotificationPrefs();
  const tint = nativeColor('steel', '#3b82f6');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <SettingsHeader title={t('screenTitle')} isDesktop={isDesktop} onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.content, isDesktop && styles.desktop]} showsVerticalScrollIndicator={false}>
        {permission === 'denied' && (
          <View style={styles.notice}>
            <AlertTriangle size={18} color="#f59e0b" />
            <View style={styles.noticeContent}>
              <Text style={styles.body}>{t('permission.denied')}</Text>
              <TouchableOpacity onPress={() => void openSystemNotificationSettings()} accessibilityRole="button" style={styles.touch}>
                <Text style={styles.action}>{t('permission.openSettings')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        {authenticated && permission === 'undetermined' && (
          <View style={styles.noticeContent}>
            <TouchableOpacity onPress={() => void askPermission()} accessibilityRole="button" style={styles.touch}
              disabled={requestingPermission}>
              <Text style={styles.action}>{t('prompt.allow')}</Text>
            </TouchableOpacity>
            {permissionError && <Text style={styles.body} accessibilityRole="alert">{t('permission.requestError')}</Text>}
          </View>
        )}
        {/* Satırlar tercihler gelmeden çizilir (anahtar yerinde gösterge); ekran sonradan dolmaz. */}
        {(prefs || (authenticated && !error)) && (
          <SettingsSection>
            {PREFERENCE_KEYS.map((key, index) => {
              const Icon = ICONS[key];
              return (
                <React.Fragment key={key}>
                  {index > 0 && <SettingsSectionDivider />}
                  <SettingsSwitchRow icon={<Icon size={20} color={tint} />}
                    label={t(`preferences.${key}`)} value={prefs?.[key] ?? false} isLoading={!prefs}
                    disabled={!!prefs && (saving || (key !== 'tumu' && !prefs.tumu))}
                    onValueChange={(enabled) => void toggle(key, enabled)} />
                </React.Fragment>
              );
            })}
          </SettingsSection>
        )}
        {!authenticated && <Text style={styles.body}>{t('preferences.signIn')}</Text>}
        {error && (
          <View style={styles.noticeContent}>
            <Text style={styles.body}>{error === 'load' ? t('preferences.loadError') : t('preferences.saveError')}</Text>
            {error === 'load' && (
              <TouchableOpacity onPress={() => void reload()} accessibilityRole="button" style={styles.touch}>
                <Text style={styles.action}>{t('retry')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: nativeColor('background', '#0e131d') },
  content: { width: '100%', paddingHorizontal: 16, paddingBottom: 40, gap: 16 },
  desktop: { maxWidth: 600, alignSelf: 'center' },
  notice: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 12, backgroundColor: nativeTint('primary', 0.12, '#18283f') },
  noticeContent: { flexShrink: 1, gap: 8 },
  body: { color: nativeColor('body', '#cbd5e1'), fontSize: 14 },
  touch: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  action: { color: nativeColor('steel', '#60a5fa'), fontWeight: '700' },
});
