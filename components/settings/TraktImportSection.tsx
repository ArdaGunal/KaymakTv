import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';

import SettingsRow from './SettingsRow';
import { SettingsSection, SettingsSectionDivider } from './SettingsSection';
import { useTraktImport } from '../../hooks/useTraktImport';
import { aktarimMotoru } from '../../services/import/aktarimBaglanti';
import { useAktarimStore } from '../../store/aktarimStore';
import { List, RefreshCw } from '../icons';

/** Motorun "şu an aktarıyor" fazları — bu sırada elle düğme GÖSTERİLMEZ. */
const MOTOR_SURUYOR = new Set(['kontrol', 'suruyor', 'ag_bekleniyor', 'baska_cihaz']);
const ACIKLAMA_SATIRI = 17;

/**
 * Hesap Ayarları → "Trakt Verilerim": iki satır (v1.0.4, kullanıcı kararı 2026-12-22).
 *
 * • İzleme geçmişi: son 30 günü `/feed/sync` açılışta kendiliğinden getirir. "Karşılaştır" bütün geçmişi okuyan
 *   kapanış turudur: eksikleri ekler, Trakt'ta silinen `source='trakt'` satırları kaldırır (K-34).
 * • Trakt listelerim: özel listelerin bir kezlik kopyası (`/liste-aktar`).
 *
 * "Yeniden Senkronize Et" kalktı: istediği aileler K-58'den beri tek seferlik, sunucu isteği 400 ile reddediyordu.
 * Yalnız Trakt oturumunda çizilir; başka oturumda iki satır da iş görmez.
 */
export default function TraktImportSection() {
  const { t } = useTranslation(['settings', 'common', 'media']);
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const { uygun, durum, hata, yuzde, son, aile, aileler, atlanan, silinen, supurmeSorunu, baslat, kapanisTuru, durdur } = useTraktImport();
  const motor = useAktarimStore();

  if (!uygun) return null;

  const suruyor = durum === 'suruyor';
  const bitti = durum === 'bitti';
  const tamamlanmis = durum === 'bos' && (motor.faz === 'tamam' || motor.faz === 'bitti');
  const motorSuruyor = durum === 'bos' && MOTOR_SURUYOR.has(motor.faz);
  const motorErtelendi = durum === 'bos' && motor.faz === 'ertelendi';
  const hatali = durum === 'hata' || (bitti && !!supurmeSorunu);
  // Tek aileli tur yalnız kapanış turudur (`KAPANIS_AILELERI`).
  const karsilastiriyor = suruyor && aileler.toplam === 1;

  const aileEtiketi = (a: typeof aile) => {
    switch (a) {
      case 'gecmis': return t('settings:importFamHistory');
      case 'puan_dizi': case 'puan_sezon': case 'puan_bolum': case 'puan_film': return t('settings:importFamRatings');
      case 'liste_dizi': case 'liste_film': return t('settings:importFamWatchlist');
      case 'favori_trakt_dizi': case 'favori_trakt_film': return t('settings:importFamFavorites');
      case 'gizli_dizi': case 'gizli_film': return t('settings:importFamHidden');
      case 'birakilan': return t('settings:importFamDropped');
      default: return '';
    }
  };

  const durumMetni = () => {
    if (bitti) {
      // "0 silindi" ile "silinenler kontrol edilemedi" ayrı şeyler; ikincisi başarı gibi gösterilmez.
      const sonuc = silinen === null ? t('settings:importDone')
        : supurmeSorunu ? t('settings:importSweepFailed')
          : silinen > 0 ? t('settings:importSwept', { sayi: silinen }) : t('settings:importSweptNone');
      return son && son.bekleyen > 0 ? `${sonuc} ${t('settings:importPending', { sayi: son.bekleyen })}` : sonuc;
    }
    if (durum === 'hata') {
      if (atlanan.length) return t('settings:importPartial', { bolumler: [...new Set(atlanan.map(aileEtiketi))].join(', ') });
      // M490: servis metni (`hata.mesaj`) gösterilmez — tür eşlenir.
      if (hata?.tur === 'yetki') return t('settings:importErrAuth');
      if (hata?.tur === 'trakt_gerekli') return t('settings:importErrTraktRequired');
      return t('settings:importError');
    }
    if (durum === 'duraklatildi') return t('settings:importPaused');
    if (karsilastiriyor) return t('settings:importComparing');
    if (suruyor) {
      return t('settings:importRunningFamily', { bolum: aileEtiketi(aile), sira: aileler.biten + 1, toplam: aileler.toplam });
    }
    if (motorSuruyor) {
      if (motor.faz === 'ag_bekleniyor') return t('settings:importAutoWaitingNet');
      if (motor.faz === 'baska_cihaz') return t('settings:importAutoOtherDevice');
      return t('settings:importAuto');
    }
    if (motorErtelendi) return t('settings:importAutoDeferred');
    return t(tamamlanmis ? 'settings:importRest' : 'settings:importIdle');
  };

  const eylem = suruyor ? { ad: t('settings:importStop'), yap: durdur }
    : motorSuruyor ? null
      : motorErtelendi ? { ad: t('common:retry'), yap: () => void aktarimMotoru().baslat() }
        : tamamlanmis || bitti ? { ad: t('settings:importCompare'), yap: () => void kapanisTuru() }
          : { ad: t('settings:importResume'), yap: () => void baslat() };

  const cubuk = suruyor ? yuzde ?? 0 : motorSuruyor ? motor.yuzde ?? 0 : null;
  const yuzdeMetni = cubuk ? t('common:importBannerPercent', { yuzde: cubuk }) : '';

  return (
    <SettingsSection title={t('settings:importSection')} footerText={t('settings:importFooter')}>
      <View style={styles.satir}>
        <View style={styles.simge}>
          <RefreshCw size={20} color={nativeColor('steel', '#60a5fa')} />
        </View>
        <View style={styles.govde}>
          <View style={styles.baslikSatiri}>
            <Text style={styles.baslik} numberOfLines={1}>{t('settings:importTitle')}</Text>
            {!!yuzdeMetni && <Text style={styles.yuzde}>{yuzdeMetni}</Text>}
          </View>
          {/* Telefonda iki satırlık yer baştan ayrılır: durum değişince altındaki satır oynamasın. */}
          <View style={width < 768 && { minHeight: 2 * ACIKLAMA_SATIRI * fontScale }}>
            <Text style={[styles.aciklama, hatali && styles.hata]} accessibilityLiveRegion="polite">{durumMetni()}</Text>
          </View>
        </View>
        {eylem && (
          <TouchableOpacity style={styles.dugme} onPress={eylem.yap} activeOpacity={0.7} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.dugmeMetni} numberOfLines={1}>{eylem.ad}</Text>
          </TouchableOpacity>
        )}
        {/* Çubuk satırın alt kenarında, akışın dışında: yükseklik eklemez. */}
        {cubuk !== null && (
          <View style={styles.cubukArka} accessibilityRole="progressbar">
            <View style={[styles.cubukDolu, { width: `${Math.max(cubuk, 3)}%` }]} />
          </View>
        )}
      </View>
      <SettingsSectionDivider />
      <SettingsRow
        icon={<List size={20} color={nativeColor('steel', '#60a5fa')} />}
        label={t('media:listeAktarEkran')}
        description={t('media:listeAktarSatir')}
        showChevron
        onPress={() => router.push('/liste-aktar')}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  // Ölçüler `SettingsRow` ile aynı.
  satir: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 14,
  },
  simge: { width: 24, alignItems: 'center' },
  govde: { flex: 1, gap: 2 },
  baslikSatiri: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  baslik: {
    flexShrink: 1,
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  aciklama: {
    color: nativeColor('muted', '#8c90a0'),
    fontSize: 12.5,
    lineHeight: ACIKLAMA_SATIRI,
  },
  hata: { color: '#fca5a5' },
  yuzde: { color: nativeColor('muted', '#8c90a0'), fontSize: 12.5, fontVariant: ['tabular-nums'] },
  // Profildeki "Profili Düzenle" düğmesinin biçimi. En az genişlik: eylem adı değişince metin sütunu oynamasın.
  dugme: {
    minWidth: 90,
    minHeight: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  dugmeMetni: { color: nativeColor('text', '#f1f5f9'), fontSize: 13, fontWeight: '700' },
  cubukArka: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: nativeColor('border', '#263B4F'),
  },
  cubukDolu: { height: 3, backgroundColor: nativeColor('steel', '#3b82f6') },
});
