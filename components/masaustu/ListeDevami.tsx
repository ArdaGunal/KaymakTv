import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import DevamIsareti from './DevamIsareti';
import { TON } from './olculer';

interface Props {
  adet: number;
  yukleniyor: boolean;
  /** Düşen sayfa kendiliğinden denenmez (sonsuz istek kapısı); düğme gösterilir. */
  dustu: boolean;
  onDevam: () => void;
  onTekrar: () => void;
}

/** Sonu gelmeyen listenin altı: ekrana yaklaşınca devamını ister. */
export default function ListeDevami({ adet, yukleniyor, dustu, onDevam, onTekrar }: Props) {
  const { t } = useTranslation('media');
  return (
    <View style={styles.kap}>
      {dustu ? <HataNotu metin={t('exploreLoadMoreFailed')} onTekrar={onTekrar} /> : <DevamIsareti key={adet} onYaklas={onDevam} />}
      {yukleniyor && <ActivityIndicator size="small" />}
    </View>
  );
}

/** Kısa hata yazısı ve «Tekrar Dene». */
export function HataNotu({ metin, onTekrar }: { metin: string; onTekrar: () => void }) {
  const { t } = useTranslation('common');
  return (
    <View style={styles.hata}>
      <Text style={styles.metin}>{metin}</Text>
      <Pressable role="button" style={styles.dugme} onPress={onTekrar}><Text style={styles.dugmeMetni}>{t('retry')}</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { minHeight: 90, justifyContent: 'center' },
  hata: { alignItems: 'center', gap: 14, paddingVertical: 28 },
  metin: { color: TON.ikincil, fontSize: 16, textAlign: 'center' },
  dugme: { borderRadius: 10, paddingHorizontal: 22, paddingVertical: 11, backgroundColor: MOBILE_PALETTE.primary },
  dugmeMetni: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
