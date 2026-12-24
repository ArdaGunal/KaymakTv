import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { ActivityIndicator, View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, LogIn } from '../icons';
import { SettingsSection } from './SettingsSection';
import GoogleBaglaDugmesi from './GoogleBaglaDugmesi';
import { TekrarDeneDugmesi } from './OkunamadiNotu';
import { useGirisYontemleri } from '../../hooks/useGirisYontemleri';
import { GOOGLE_GIRIS_ACIK } from '../../utils/googleGirisBayragi';

/**
 * Ayarlar → Hesap Ayarları → «Giriş yöntemleri» (Kimlik Faz 5, M520 · D3).
 * Eski «Trakt Hesabı» bölümünün YERİNE: Google-only kişinin «Trakt'a bağlan» düğmesi
 * eskiden giriş ekranına götürüyor ve orada AYRI bir hesap açılıyordu (bölünme yolu 2).
 * Trakt adı yalnız burada, bilgi olarak (PROFIL-AD-01). Google satırı Google girişi
 * açık değilken yalnız «bağlı» durumunu gösterir — bağlama düğmesi GIRIS-G-02 ile açılır.
 */
export function GirisYontemleriSection() {
  const { t } = useTranslation(['settings', 'common']);
  const y = useGirisYontemleri();

  // Google satırı üç durumda da (okunuyor, bağlı, bağlı değil) aynı boydadır:
  // yanıt gelince altındaki bölümler kaymaz. Web'de Google'ın kendi düğmesi
  // geniştir, yana sığmaz; orada altta kalır.
  const yanda = Platform.OS !== 'web';

  return (
    <SettingsSection title={t('settings:girisYontemleriBaslik')}>
      <View style={styles.satir}>
        {y.traktBagli ? (
          <Bagli ad="Trakt" metin={y.traktAdi ? t('settings:traktBagliHesap', { ad: y.traktAdi }) : t('settings:traktConnected')} />
        ) : y.okunamadi ? (
          <Okunamadi ad="Trakt" onRetry={y.yenidenDene} />
        ) : (
          <View style={styles.govde}>
            <Text style={styles.ad}>Trakt</Text>
            <Text style={styles.aciklama}>{t('settings:traktBaglaAciklama')}</Text>
            <View>
              <TouchableOpacity style={[styles.dugme, y.yukleniyor && styles.gizli]} onPress={y.traktBaglaBaslat} disabled={y.yukleniyor} activeOpacity={0.85} accessibilityRole="button">
                <LogIn size={15} color="#fff" strokeWidth={2.2} />
                <Text style={styles.dugmeMetin}>{t('settings:traktBagla')}</Text>
              </TouchableOpacity>
              {y.yukleniyor && <ActivityIndicator style={styles.gosterge} size="small" color={nativeColor('steel', '#60a5fa')} />}
            </View>
          </View>
        )}
      </View>
      {(y.googleBagli || GOOGLE_GIRIS_ACIK) && (
        <View style={[styles.satir, styles.ayrac]}>
          {y.googleBagli ? (
            <Bagli ad="Google" metin={t('settings:googleBagliMetin')} />
          ) : y.yukleniyor ? (
            <View style={styles.bagli}>
              <Text style={[styles.ad, styles.bagliMetinler]}>Google</Text>
              <ActivityIndicator size="small" color={nativeColor('steel', '#60a5fa')} />
            </View>
          ) : y.okunamadi ? (
            <Okunamadi ad="Google" onRetry={y.yenidenDene} />
          ) : (
            <View style={yanda ? styles.bagli : styles.govde}>
              <View style={yanda ? styles.bagliMetinler : styles.govde}>
                <Text style={styles.ad}>Google</Text>
                <Text style={styles.aciklama}>{t('settings:googleBaglaAciklama')}</Text>
              </View>
              <View style={yanda && styles.yanDugme}>
                <GoogleBaglaDugmesi onToken={y.googleIleBagla} calisiyor={y.calisiyor} />
              </View>
            </View>
          )}
        </View>
      )}
    </SettingsSection>
  );
}

function Bagli({ ad, metin }: { ad: string; metin: string }) {
  return (
    <View style={styles.bagli}>
      <View style={styles.bagliMetinler}>
        <Text style={styles.ad}>{ad}</Text>
        <Text style={styles.aciklama}>{metin}</Text>
      </View>
      <CheckCircle2 size={20} color="#4ade80" />
    </View>
  );
}

/** Bağlı olup olmadığı bilinmiyor: «Bağla» düğmesi de «bağlı» işareti de yanıltır. */
function Okunamadi({ ad, onRetry }: { ad: string; onRetry: () => void }) {
  const { t } = useTranslation('settings');
  return (
    <View style={styles.bagli}>
      <View style={styles.bagliMetinler}>
        <Text style={styles.ad}>{ad}</Text>
        <Text style={styles.aciklama}>{t('settings:okunamadi')}</Text>
      </View>
      <TekrarDeneDugmesi onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  // En az iki satır açıklama boyu: Trakt adı ya da Google durumu gelince boy değişmez.
  satir: { paddingHorizontal: 16, paddingVertical: 13, minHeight: 84, justifyContent: 'center' },
  ayrac: { borderTopWidth: 1, borderTopColor: nativeColor('raised', '#1D2C3A') },
  ad: { color: nativeColor('text', '#e2e8f0'), fontWeight: '700', fontSize: 14 },
  govde: { gap: 10 },
  aciklama: { color: nativeColor('muted', '#8c90a0'), fontSize: 12.5, lineHeight: 18 },
  bagli: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bagliMetinler: { flex: 1, gap: 2 },
  yanDugme: { maxWidth: 160 },
  gizli: { opacity: 0 },
  gosterge: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  dugme: {
    flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
    backgroundColor: nativeColor('primary', '#2563eb'), paddingVertical: 9, paddingHorizontal: 16, borderRadius: 9,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null),
  },
  dugmeMetin: { color: '#fff', fontWeight: '700', fontSize: 13.5 },
});
