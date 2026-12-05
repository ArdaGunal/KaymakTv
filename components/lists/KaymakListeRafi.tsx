import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useKaymakListeleri } from '../../hooks/useKaymakListeleri';
import { nativeColor } from '../../constants/mobilePalette';
import ListCard from '../profile/ListCard';

export default function KaymakListeRafi({ userId, tam = false }: { userId?: string | null; tam?: boolean }) {
  const { t } = useTranslation(['media', 'common']);
  const raf = useKaymakListeleri(userId);
  if (raf.misafir) return tam ? <Text style={styles.metin}>{t('common:guestRestrictedMessage')}</Text> : null;
  if (raf.yukleniyor && !raf.veri) return <ActivityIndicator />;
  if (raf.hata) return <Pressable onPress={raf.yenile}><Text style={styles.metin}>{t('common:retry')}</Text></Pressable>;
  if (!raf.veri || (!tam && !raf.veri.sayi)) return tam ? <Text style={styles.metin}>{t('media:listsEmptyTitle')}</Text> : null;
  return (
    <View style={styles.raf}>
      <Text accessibilityRole="header" style={styles.metin}>{t(userId ? 'media:listeRafBaslik' : 'media:myLists')}</Text>
      {!!raf.veri.limitler && <Text style={styles.metin}>{t('media:listeKota', { toplam: raf.veri.sayi, sinir: raf.veri.limitler.en_cok_liste })}</Text>}
      <ScrollView horizontal={!tam} contentContainerStyle={tam ? styles.izgara : styles.satir}>
        {raf.veri.listeler.map(liste => <ListCard key={liste.id} data={liste} />)}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  raf: { padding: 12, gap: 8 },
  satir: { flexDirection: 'row' },
  izgara: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  metin: { color: nativeColor('text', '#fff') },
});
