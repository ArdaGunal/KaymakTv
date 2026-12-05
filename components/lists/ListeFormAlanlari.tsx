import React from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeFormu } from '../../services/api/kaymakListeler';
import { listeMetinYonu } from './ListeMetni';

export const BOS_LISTE_FORMU: ListeFormu = { ad: '', aciklama: '', gizlilik: 'gizli', sirali: false };
export function listeFormuGecerli(form: ListeFormu) {
  const ad = form.ad.trim();
  return ad.replace(/[\s\p{Cf}\p{Cc}]/gu, '') !== '' && Array.from(ad).length <= 60
    && Array.from(form.aciklama.trim()).length <= 300;
}

export default function ListeFormAlanlari({ form, degistir, sadeceAd = false }: {
  form: ListeFormu; degistir: (form: ListeFormu) => void; sadeceAd?: boolean;
}) {
  const { t } = useTranslation('media');
  return (
    <View style={styles.form}>
      <TextInput {...listeMetinYonu} style={styles.input} value={form.ad} onChangeText={ad => degistir({ ...form, ad })}
        placeholder={t('listeAd')} accessibilityLabel={t('listeAd')} placeholderTextColor={nativeColor('muted', '#94a3b8')} />
      {!sadeceAd && <>
        <TextInput {...listeMetinYonu} style={styles.input} value={form.aciklama} multiline
          onChangeText={aciklama => degistir({ ...form, aciklama })} placeholder={t('listeAciklama')}
          accessibilityLabel={t('listeAciklama')} placeholderTextColor={nativeColor('muted', '#94a3b8')} />
        <View style={styles.satir}>
          <Text style={styles.metin}>{t('listeAcik')}</Text>
          <Switch accessibilityLabel={t('listeAcik')} value={form.gizlilik === 'herkes'}
            onValueChange={acik => degistir({ ...form, gizlilik: acik ? 'herkes' : 'gizli' })} />
        </View>
        <View style={styles.satir}>
          <Text style={styles.metin}>{t('listeSirali')}</Text>
          <Switch accessibilityLabel={t('listeSirali')} value={form.sirali}
            onValueChange={sirali => degistir({ ...form, sirali })} />
        </View>
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  input: { writingDirection: 'auto', color: nativeColor('text', '#fff'), backgroundColor: nativeColor('raised', '#26354c'),
    borderRadius: 8, padding: 10, minHeight: 40 },
  satir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metin: { color: nativeColor('text', '#fff'), flexShrink: 1 },
});
