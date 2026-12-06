import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';
import type { ListeDetayi } from '../../services/api/kaymakListeler';
import { Lock } from '../icons';
import ListeMetni from './ListeMetni';

const UZUN_ACIKLAMA = 110;

/** Liste detayının çerçevesiz başlığı: büyük ad, «@kullanıcı · N yapım» (+kilit, +Sıralı), en çok 2 satır açıklama. */
export default function ListeDetayBasligi({ liste }: { liste: ListeDetayi['liste'] }) {
  const { t } = useTranslation(['media', 'common']);
  const [acik, setAcik] = useState(false);
  const aciklama = liste.aciklama.trim();
  const uzun = aciklama.length > UZUN_ACIKLAMA || aciklama.split('\n').length > 2;
  return (
    <View style={styles.kap}>
      <ListeMetni accessibilityRole="header" style={styles.ad} numberOfLines={3}>{liste.ad}</ListeMetni>
      <View style={styles.meta}>
        <Text style={styles.metaMetin} numberOfLines={1}>
          @{liste.sahip.username} · {t('media:yapimSayisi', { count: liste.oge_sayisi })}
        </Text>
        {liste.gizlilik !== 'herkes' && <View accessible accessibilityLabel={t('media:listeGizli')}>
          <Lock size={13} color={nativeColor('muted', '#9AAAB8')} />
        </View>}
        {liste.sirali && <View style={styles.etiket}><Text style={styles.etiketMetin}>{t('media:listeSiraliKisa')}</Text></View>}
      </View>
      {!!aciklama && <View>
        <ListeMetni style={styles.aciklama} numberOfLines={acik ? undefined : 2}>{aciklama}</ListeMetni>
        {uzun && <Pressable accessibilityRole="button" onPress={() => setAcik(x => !x)} hitSlop={8}>
          <Text style={styles.devam}>{t(acik ? 'media:listeDahaAz' : 'media:listeDevami')}</Text>
        </Pressable>}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { gap: 8, paddingTop: 4, paddingBottom: 18 },
  ad: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, lineHeight: 34, color: nativeColor('text', '#E6E9E8') },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  metaMetin: { fontSize: 14, color: nativeColor('muted', '#9AAAB8'), flexShrink: 1 },
  etiket: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: nativeTint('steel', 0.12, 'rgba(140,165,181,0.12)') },
  etiketMetin: { fontSize: 11, fontWeight: '700', color: nativeColor('steel', '#8CA5B5') },
  aciklama: { fontSize: 14, lineHeight: 20, color: nativeColor('body', '#C7D0D4') },
  devam: { marginTop: 2, fontSize: 13, fontWeight: '700', color: nativeColor('steel', '#8CA5B5') },
});
