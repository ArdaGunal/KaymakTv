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
      {!tam && <Text accessibilityRole="header" style={styles.baslik}>{t(userId ? 'media:listeRafBaslik' : 'media:myLists')}</Text>}
      <ScrollView horizontal={!tam} contentContainerStyle={tam ? styles.izgara : styles.satir}>
        {raf.veri.listeler.map(liste => <ListCard key={liste.id} data={liste} />)}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  raf: { padding: 16, gap: 12 },
  satir: { flexDirection: 'row' },
  izgara: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  metin: { color: nativeColor('text', '#fff') },
  baslik: { color: nativeColor('text', '#E6E9E8'), fontSize: 17, fontWeight: '700' },
});
