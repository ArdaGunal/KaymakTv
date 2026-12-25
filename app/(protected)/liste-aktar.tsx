import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppBack } from '../../hooks/useAppBack';
import { useListeAktarimi } from '../../hooks/useListeAktarimi';
import { SettingsHeader } from '../../components/settings/SettingsHeader';
import ListeAktarimSonuclari from '../../components/lists/ListeAktarimSonuclari';
import { useKalanSure } from '../../hooks/useKalanSure';
import { KaymakListeHatasi } from '../../services/api/kaymakListeler';
import { listeHataMetni } from '../../utils/listeHataMetni';
import { nativeColor } from '../../constants/mobilePalette';

export default function ListeAktarimScreen() {
  const { t } = useTranslation(['media', 'common']);
  const geri = useAppBack();
  const { uygun, durum, baslat } = useListeAktarimi();
  const devamEdildi = useRef(false);
  const satirlar = durum?.kayit?.satirlar ?? [];
  const bekleme = Math.max(durum?.hata instanceof KaymakListeHatasi ? durum.hata.bitis ?? 0 : 0, ...satirlar.map((s) => s.bekleme ?? 0));
  const kalan = useKalanSure(bekleme);
  useEffect(() => {
    if (uygun && !devamEdildi.current && durum?.kayit?.durum === 'suruyor' && !durum.calisiyor) {
      devamEdildi.current = true;
      // İstek sınırı sürerken kendiliğinden vurulmaz; süre yazılır, düğme kişinindir.
      if (bekleme <= Date.now()) void baslat();
    }
  }, [uygun, durum, baslat, bekleme]);
  const calisiyor = !!durum?.calisiyor;
  const dugmeAdi = calisiyor ? 'media:listeAktarSuruyor'
    : satirlar.some((s) => s.durum !== 'bitti') ? 'media:listeAktarYeniden'
      : satirlar.length ? 'media:listeAktarYeniBak' : 'media:listeAktarBaslat';
  return (
    <SafeAreaView style={styles.arka}>
      <SettingsHeader title={t('media:listeAktarEkran')} isDesktop={false} onBack={geri} />
      <ScrollView contentContainerStyle={styles.govde}>
        {!uygun ? <Text style={styles.metin}>{t('media:listeAktarYetki')}</Text> : <>
          <Text style={styles.metin}>{t('media:listeAktarAciklama')}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: calisiyor, busy: calisiyor }}
            style={[styles.dugme, calisiyor && styles.dugmePasif]} disabled={calisiyor}
            onPress={() => { devamEdildi.current = true; void baslat(); }}>
            {calisiyor && <ActivityIndicator size="small" color={nativeColor('text', '#fff')} />}
            <Text style={styles.dugmeMetin}>{t(dugmeAdi)}</Text>
          </Pressable>
          {!!durum?.hata && <Text accessibilityRole="alert" style={styles.hata}>{listeHataMetni(t, durum.hata, kalan)}</Text>}
          {durum?.kayit && <ListeAktarimSonuclari kayit={durum.kayit} kalan={kalan} />}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  arka: { flex: 1, backgroundColor: nativeColor('background', '#0b1220') },
  govde: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 12 },
  metin: { color: nativeColor('muted', '#8c90a0'), fontSize: 13.5, lineHeight: 19 },
  hata: { color: '#fca5a5', fontSize: 13.5, lineHeight: 19 },
  dugme: {
    minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: nativeColor('primary', '#2563eb'), borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10,
  },
  dugmePasif: { backgroundColor: nativeColor('raised', '#1D2C3A') },
  dugmeMetin: { color: nativeColor('text', '#fff'), fontSize: 15, fontWeight: '700' },
});
