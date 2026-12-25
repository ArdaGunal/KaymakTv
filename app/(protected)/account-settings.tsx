import { nativeColor } from '../../constants/mobilePalette';
import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';


import { useAppBack } from '../../hooks/useAppBack';
import { SettingsHeader } from '../../components/settings/SettingsHeader';
import { SettingsSection } from '../../components/settings/SettingsSection';
import SettingsRow from '../../components/settings/SettingsRow';
import SettingsSwitchRow from '../../components/settings/SettingsSwitchRow';
import OkunamadiNotu from '../../components/settings/OkunamadiNotu';
import DeleteAccountModal from '../../components/settings/DeleteAccountModal';
import { GirisYontemleriSection } from '../../components/settings/GirisYontemleriSection';
import TraktImportSection from '../../components/settings/TraktImportSection';
import { Lock, LogOut, MonitorSmartphone } from '../../components/icons';
import { confirmAsync, notify } from '../../utils/confirmDialog';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../hooks/useSettings';
import { useProfilePrivacy } from '../../hooks/useProfilePrivacy';
import { useDigerCihazlardanCik } from '../../hooks/useDigerCihazlardanCik';
import { useGirisYontemleri } from '../../hooks/useGirisYontemleri';

const DESKTOP_BREAKPOINT = 768;

export default function AccountSettingsScreen() {
  const { t } = useTranslation(['settings', 'common']);
  const navigateBack = useAppBack();
  const { accessToken, isGuest } = useAuth();
  const { handleLogout, handleDeleteAccount, isLoggingOut, isDeletingAccount } = useSettings();
  const profilePrivacy = useProfilePrivacy();
  const digerCihazlar = useDigerCihazlardanCik();
  // MISAFIR-1B I-f: Trakt bağlıysa gizlilik yalnız bizde geçerli; Trakt'taki açık profil ayrı.
  const { traktBagli } = useGirisYontemleri();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);

  // §C29 (M406) — gizlilik BİZDE. Açığa geçiş bekleyen istekleri otomatik
  // onaylıyor (kullanıcı kararı A) ve geri alınamıyor → önce onay.
  const gizliligiDegistir = async (yeni: boolean) => {
    if (!yeni) {
      const onay = await confirmAsync(
        t('settings:makePublicTitle', 'Hesabını herkese aç'),
        t(
          'settings:makePublicMessage',
          'Hesabın herkese açık olacak ve bekleyen tüm takip istekleri otomatik olarak onaylanacak.'
        ),
        t('settings:makePublicConfirm', 'Herkese Aç'),
        t('common:cancel', 'İptal'),
        // Silme değil, ayar değişikliği: düğme kırmızı olmaz (kullanıcı, 2026-12-25).
        { destructive: false }
      );
      if (!onay) return;
    }
    try {
      const { onaylananIstek } = await profilePrivacy.setPrivacy(yeni);
      if (onaylananIstek > 0) {
        notify(
          t('settings:privacySavedTitle', 'Hesabın artık herkese açık'),
          t('settings:requestsAutoApproved', {
            count: onaylananIstek,
            defaultValue: '{{count}} bekleyen takip isteği onaylandı.',
          })
        );
      }
    } catch (error: any) {
      console.warn('[Settings] Gizlilik ayarı kaydedilemedi:', error);
      notify(t('common:error', 'Hata'), t('settings:privacyChangeFailed', 'Gizlilik ayarı kaydedilemedi.'));
    }
  };

  const handleDeleteConfirm = async () => {
    await handleDeleteAccount();
    setDeleteModalVisible(false);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <SettingsHeader
        title={t('settings:accountSettings', 'Hesap Ayarları')}
        isDesktop={isDesktop}
        onBack={navigateBack}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          isDesktop && styles.contentDesktop,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Bölüm 0: Trakt hesabı + veri aktarımı (kullanıcı kararı, 2026-09-12 —
            ana Ayarlar'dan buraya taşındı).
            🔴 `!!accessToken` DEĞİL: Google-only kullanıcıda `accessToken` DOLU ama
            Trakt token'ı değil; doğru kaynak `authProvider` (2026-08-22 canlı testi).
            Aktarım bölümü kendi kapısını kendi tutuyor (`useTraktImport.uygun`). */}
        {!isGuest && (
          <>
            {/* Kimlik Faz 5 (M520): «Giriş yöntemleri» — eski «Trakt Hesabı» bölümünün yerine. */}
            <GirisYontemleriSection />
            <TraktImportSection />
          </>
        )}

        {/* Bölüm 1: Gizlilik — §C29 (M406): iki hesap türünde de BİZİM ayarımız.
            Eskiden Trakt'tan salt okunuyor ve «Trakt.tv'de yönet» bağlantısı
            veriliyordu; Google-only hesap hiç gizli olamıyordu. */}
        {!isGuest && accessToken && (
          <SettingsSection
            title={t('settings:privacySection', 'Gizlilik')}
            footer={(profilePrivacy.okunamadi || traktBagli) && (
              <>
                {profilePrivacy.okunamadi && <OkunamadiNotu onRetry={profilePrivacy.yenidenDene} />}
                {traktBagli && <Text style={styles.traktUyarisi}>{t('settings:gizliHesapTraktUyarisi')}</Text>}
              </>
            )}
          >
            <SettingsSwitchRow
              icon={<Lock size={20} color={nativeColor('steel', "#60a5fa")} />}
              label={t('settings:privateAccountSwitch', 'Gizli hesap')}
              hint={t(
                'settings:privateAccountHint',
                'Gizli hesapta izlediklerini ve paylaşımlarını yalnızca onayladığın takipçiler görür.'
              )}
              value={profilePrivacy.isPrivate}
              onValueChange={gizliligiDegistir}
              disabled={profilePrivacy.isLoading || profilePrivacy.isSaving}
              isLoading={profilePrivacy.isLoading || profilePrivacy.isSaving}
              okunamadi={profilePrivacy.okunamadi}
            />
          </SettingsSection>
        )}

        {/* Bölüm 2: Oturum */}
        <SettingsSection title={t('settings:accountOptions', 'Oturum')}>
          {isGuest ? (
            <SettingsRow
              icon={<LogOut size={20} color={nativeColor('steel', "#60a5fa")} />}
              label={t('settings:exitGuestMode', 'Misafir Modundan Çık')}
              onPress={handleLogout}
              disabled={isLoggingOut}
            />
          ) : (
            <SettingsRow
              icon={<MonitorSmartphone size={20} color={nativeColor('steel', "#60a5fa")} />}
              label={t('settings:digerCihazlarBaslik')}
              onPress={digerCihazlar.calistir}
              disabled={digerCihazlar.calisiyor}
            />
          )}
        </SettingsSection>

        {/* Kullanıcı kararı (2026-12-25): çıkış ayrı kartta ve yalnız yazısı kırmızı; «Hesabı Sil»
            çıkış sanılıp basılmasın diye kartsız, simgesiz, sönük bir yazı. Adı açık ve yeri
            sabit kalır (Play: hesap silme uygulama içinde kolay bulunmalı). */}
        {!isGuest && (
          <>
            <SettingsSection>
              <SettingsRow
                icon={<LogOut size={20} color={nativeColor('steel', "#60a5fa")} />}
                label={t('logoutReset', 'Çıkış Yap')}
                isDestructive
                onPress={handleLogout}
                disabled={isLoggingOut}
              />
            </SettingsSection>

            <TouchableOpacity
              style={[styles.hesapSil, isDeletingAccount && styles.hesapSilPasif]}
              onPress={() => setDeleteModalVisible(true)}
              disabled={isDeletingAccount}
              accessibilityRole="button"
            >
              <Text style={styles.hesapSilYazi}>{t('settings:deleteAccount', 'Hesabı Sil')}</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      <DeleteAccountModal
        visible={deleteModalVisible}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteModalVisible(false)}
        loading={isDeletingAccount}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: nativeColor('background', '#0e131d'),
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
    width: '100%',
  },
  contentDesktop: {
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 0,
  },
  hesapSil: {
    alignSelf: 'center',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginTop: 8,
  },
  hesapSilPasif: {
    opacity: 0.4,
  },
  hesapSilYazi: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 14,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  // SettingsSection `footerText` ile aynı görünüm.
  traktUyarisi: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 12,
    lineHeight: 16,
    marginTop: 6,
    paddingHorizontal: 4,
  },
});
