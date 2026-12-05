import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import ListeMetni from './ListeMetni';
import type { AktarimKaydi } from '../../services/lists/listeAktarimi';
import { KaymakListeHatasi } from '../../services/api/kaymakListeler';
import { listeHataMetni } from '../../utils/listeHataMetni';
import { nativeColor } from '../../constants/mobilePalette';

export default function ListeAktarimSonuclari({ kayit }: { kayit: AktarimKaydi }) {
  const { t } = useTranslation(['media', 'common']);
  if (kayit.durum === 'bitti' && !kayit.satirlar.length) return <Text style={styles.metin}>{t('media:listeAktarBos')}</Text>;
  return kayit.satirlar.map(({ liste, durum, sonuc, kod, sinir }) => (
    <View key={liste.traktListId} style={styles.satir}>
      <ListeMetni numberOfLines={2} style={styles.metin}>{liste.ad}</ListeMetni>
      <Text style={styles.metin}>{durum === 'bitti' ? sonuc && !sonuc.zaten
        ? t('media:listeAktarAlindi', { sayi: sonuc.tur === 'liste' ? sonuc.ogeSayisi : sonuc.favoriEklenen })
        : t('media:listeAktarOnceki') : listeHataMetni(t, new KaymakListeHatasi(kod ?? 'bilinmeyen', { sinir }))}</Text>
      {!!sonuc?.atlanan && <Text style={styles.metin}>{t('media:listeAktarAtlanan', {
        ...sonuc.atlanan, eslesmeyen: sonuc.eslesmeyen ?? 0,
      })}</Text>}
    </View>
  ));
}
const styles = StyleSheet.create({
  satir: { backgroundColor: nativeColor('surface', '#172033'), borderRadius: 8, padding: 12, gap: 4 },
  metin: { color: nativeColor('text', '#fff') },
});
