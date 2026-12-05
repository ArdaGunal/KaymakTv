import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAppBack } from '../../hooks/useAppBack';
import { useListeAktarimi } from '../../hooks/useListeAktarimi';
import { SettingsHeader } from '../../components/settings/SettingsHeader';
import ListeAktarimSonuclari from '../../components/lists/ListeAktarimSonuclari';
import { listeHataMetni } from '../../utils/listeHataMetni';
import { nativeColor } from '../../constants/mobilePalette';

export default function ListeAktarimScreen() {
  const { t } = useTranslation(['media', 'common']);
  const geri = useAppBack();
  const { uygun, durum, baslat } = useListeAktarimi();
  const devamEdildi = useRef(false);
  useEffect(() => {
    if (uygun && !devamEdildi.current && durum?.kayit?.durum === 'suruyor' && !durum.calisiyor) {
      devamEdildi.current = true;
      void baslat();
    }
  }, [uygun, durum, baslat]);
  return (
    <SafeAreaView style={styles.arka}>
      <SettingsHeader title={t('media:listeAktarBaslik')} isDesktop={false} onBack={geri} />
      <ScrollView contentContainerStyle={styles.govde}>
        {!uygun ? <Text style={styles.metin}>{t('media:listeAktarYetki')}</Text> : <>
          <Text style={styles.metin}>{t('media:listeAktarDavet')}</Text>
          <Pressable accessibilityRole="button" style={styles.satir} disabled={durum?.calisiyor}
            onPress={() => { devamEdildi.current = true; void baslat(); }}>
            <Text style={styles.metin}>{t(durum?.kayit?.satirlar.length ? 'media:listeAktarYeniden' : 'media:listeAktarBaslat')}</Text>
          </Pressable>
          {durum?.calisiyor && <ActivityIndicator />}
          {!!durum?.hata && <Text accessibilityRole="alert" style={styles.metin}>{listeHataMetni(t, durum.hata)}</Text>}
          {durum?.kayit && <ListeAktarimSonuclari kayit={durum.kayit} />}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  arka: { flex: 1, backgroundColor: nativeColor('background', '#0b1220') },
  govde: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 12 },
  satir: { backgroundColor: nativeColor('surface', '#172033'), borderRadius: 8, padding: 12 },
  metin: { color: nativeColor('text', '#fff') },
});
