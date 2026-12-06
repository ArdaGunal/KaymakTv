import React from 'react';
import { Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeFormu } from '../../services/api/kaymakListeler';
import { listeMetinYonu } from './ListeMetni';

// Yeni liste herkese açık başlar (kullanıcı kararı, M722); Trakt'tan içe alınan liste SQL'de gizli başlar, burası değil.
export const BOS_LISTE_FORMU: ListeFormu = { ad: '', aciklama: '', gizlilik: 'herkes', sirali: false };
export function listeFormuGecerli(form: ListeFormu) {
  const ad = form.ad.trim();
  return ad.replace(/[\s\p{Cf}\p{Cc}]/gu, '') !== '' && Array.from(ad).length <= 60
    && Array.from(form.aciklama.trim()).length <= 300;
}

/** `kisa`: «Listeye Ekle» çekmecesinde yalnız ad + «Listeyi gizle». */
export default function ListeFormAlanlari({ form, degistir, kisa = false }: {
  form: ListeFormu; degistir: (form: ListeFormu) => void; kisa?: boolean;
}) {
  const { t } = useTranslation('media');
  const anahtar = (etiket: string, alt: string, deger: boolean, degis: (v: boolean) => void) => (
    <View style={styles.satir}>
      <View style={styles.anahtarMetni}>
        <Text style={styles.metin}>{etiket}</Text>
        <Text style={styles.alt}>{alt}</Text>
      </View>
      <Switch accessibilityLabel={etiket} value={deger} onValueChange={degis}
        trackColor={{ false: nativeColor('border', '#263B4F'), true: nativeColor('primary', '#0F4A80') }}
        thumbColor={deger ? nativeColor('text', '#E6E9E8') : nativeColor('muted', '#9AAAB8')} />
    </View>
  );
  return (
    <View style={styles.form}>
      <TextInput {...listeMetinYonu} style={styles.input} value={form.ad} onChangeText={ad => degistir({ ...form, ad })}
        placeholder={t('listeAd')} accessibilityLabel={t('listeAd')} placeholderTextColor={nativeColor('muted', '#94a3b8')} />
      {!kisa && <TextInput {...listeMetinYonu} style={[styles.input, styles.cokSatir]} value={form.aciklama} multiline
        onChangeText={aciklama => degistir({ ...form, aciklama })} placeholder={t('listeAciklama')}
        accessibilityLabel={t('listeAciklama')} placeholderTextColor={nativeColor('muted', '#94a3b8')} />}
      {anahtar(t('listeGizle'), t('listeGizleAlt'), form.gizlilik === 'gizli',
        gizle => degistir({ ...form, gizlilik: gizle ? 'gizli' : 'herkes' }))}
      {!kisa && anahtar(t('listeSirali'), t('listeSiraliAlt'), form.sirali, sirali => degistir({ ...form, sirali }))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  input: { writingDirection: 'auto', color: nativeColor('text', '#E6E9E8'), backgroundColor: nativeColor('background', '#0C1D2B'),
    borderRadius: 12, borderWidth: 1, borderColor: nativeColor('border', '#263B4F'), paddingHorizontal: 12, paddingVertical: 10,
    minHeight: 44, fontSize: 15, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  cokSatir: { minHeight: 72, textAlignVertical: 'top' },
  satir: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  anahtarMetni: { flex: 1, minWidth: 0, gap: 2 },
  metin: { color: nativeColor('text', '#E6E9E8'), fontSize: 15, fontWeight: '600' },
  alt: { color: nativeColor('muted', '#9AAAB8'), fontSize: 12 },
});
