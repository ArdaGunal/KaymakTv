import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor, nativeTint } from '../../constants/mobilePalette';
import type { ListeDetayi } from '../../services/api/kaymakListeler';
import { Check, Globe, List as ListIcon, ListVideo, Lock, Pencil, Trash2 } from '../icons';
import ListeDugmesi, { TEHLIKE } from './ListeDugmesi';
import ListeMetni from './ListeMetni';

const STEEL = nativeColor('steel', '#8CA5B5');

type Props = {
  liste: ListeDetayi['liste'];
  benim: boolean;
  mesgul: boolean;
  /** Liste başına öğe sınırı (yalnız sahibine, dolmaya yaklaşınca gösterilir). */
  ogeSiniri?: number;
  izlenmemis: boolean;
  onIzlenmemis: () => void;
  onDuzenle: () => void;
  onSil: () => void;
};

/** Liste detayının üst kartı: ad, sahip, durum çipleri, açıklama, süzgeç ve sahip eylemleri. */
export default function ListeDetayBasligi({ liste, benim, mesgul, ogeSiniri, izlenmemis, onIzlenmemis, onDuzenle, onSil }: Props) {
  const { t } = useTranslation(['media', 'common']);
  const sahip = liste.sahip.display_name || liste.sahip.username;
  const dolmaya = ogeSiniri != null && liste.oge_sayisi >= ogeSiniri * 0.8;
  const cip = (ikon: React.ReactNode, metin: string) => (
    <View style={styles.cip}>{ikon}<Text style={styles.cipMetin}>{metin}</Text></View>
  );
  return (
    <View style={styles.kart}>
      <View style={styles.ust}>
        <View style={styles.rozet}><ListIcon size={22} color={STEEL} /></View>
        <View style={styles.adBlok}>
          <ListeMetni accessibilityRole="header" style={styles.ad} numberOfLines={3}>{liste.ad}</ListeMetni>
          {!!sahip && <Text style={styles.sahip} numberOfLines={1}>@{liste.sahip.username || sahip}</Text>}
        </View>
      </View>
      <View style={styles.cipler}>
        {cip(<ListVideo size={13} color={STEEL} />, dolmaya
          ? t('media:listeOgeKota', { toplam: liste.oge_sayisi, sinir: ogeSiniri })
          : t('media:itemsCount', { count: liste.oge_sayisi }))}
        {cip(liste.gizlilik === 'herkes' ? <Globe size={13} color={STEEL} /> : <Lock size={13} color={STEEL} />,
          t(liste.gizlilik === 'herkes' ? 'media:listeAcik' : 'media:listeGizli'))}
        {liste.sirali && cip(<Text style={styles.siraIsareti}>#</Text>, t('media:listeSirali'))}
      </View>
      {!!liste.aciklama && <ListeMetni style={styles.aciklama}>{liste.aciklama}</ListeMetni>}
      <View style={styles.arac}>
        <Pressable accessibilityRole="checkbox" aria-checked={izlenmemis} accessibilityState={{ checked: izlenmemis }}
          onPress={onIzlenmemis} style={[styles.suzgec, izlenmemis && styles.suzgecAcik]}>
          <View style={[styles.kutucuk, izlenmemis && styles.kutucukAcik]}>
            {izlenmemis && <Check size={12} color={nativeColor('text', '#E6E9E8')} />}
          </View>
          <Text style={styles.suzgecMetin}>{t('media:listeIzlenmemis')}</Text>
        </Pressable>
        {benim && <View style={styles.sahipEylem}>
          <ListeDugmesi etiket={t('media:listeDuzenle')} onPress={onDuzenle} kapali={mesgul}
            ikon={<Pencil size={14} color={STEEL} />} />
          <ListeDugmesi etiket={t('common:delete')} onPress={onSil} kapali={mesgul} tur="tehlike"
            ikon={<Trash2 size={14} color={TEHLIKE} />} />
        </View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kart: {
    gap: 12, padding: 16, borderRadius: 18, marginBottom: 14,
    backgroundColor: nativeColor('surface', '#15222E'), borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
  },
  ust: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rozet: {
    width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: nativeTint('primary', 0.35, 'rgba(15,74,128,0.35)'),
  },
  adBlok: { flex: 1, minWidth: 0, gap: 2 },
  ad: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4, color: nativeColor('text', '#E6E9E8') },
  sahip: { fontSize: 13, color: nativeColor('muted', '#9AAAB8') },
  cipler: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10,
    backgroundColor: nativeTint('steel', 0.1, 'rgba(140,165,181,0.10)'),
  },
  cipMetin: { fontSize: 12, fontWeight: '600', color: nativeColor('body', '#C7D0D4') },
  siraIsareti: { fontSize: 12, fontWeight: '800', color: STEEL },
  aciklama: { fontSize: 14, lineHeight: 20, color: nativeColor('body', '#C7D0D4') },
  arac: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  suzgec: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 12, borderRadius: 18,
    borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
  },
  suzgecAcik: { backgroundColor: nativeTint('primary', 0.4, 'rgba(15,74,128,0.4)'), borderColor: nativeTint('steel', 0.4, 'rgba(140,165,181,0.4)') },
  kutucuk: {
    width: 16, height: 16, borderRadius: 5, borderWidth: 1.5, borderColor: STEEL,
    alignItems: 'center', justifyContent: 'center',
  },
  kutucukAcik: { backgroundColor: nativeColor('primary', '#0F4A80'), borderColor: nativeColor('primary', '#0F4A80') },
  suzgecMetin: { fontSize: 13, fontWeight: '600', color: nativeColor('text', '#E6E9E8') },
  sahipEylem: { flexDirection: 'row', gap: 8 },
});
