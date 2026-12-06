import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeOgeleri } from '../../services/api/kaymakListeler';
import MediaPoster from '../MediaPoster';
import { Check, ChevronDown, ChevronUp } from '../icons';
import ListeDugmesi from './ListeDugmesi';
import ListeMetni from './ListeMetni';

const STEEL = nativeColor('steel', '#8CA5B5');

type Props = {
  oge: ListeOgeleri;
  sirali: boolean;
  onAc?: () => void;
  /** Düzenleme kipi: satıra dokunuş seçer; sıralı listede taşıma okları. */
  duzenleme?: {
    secili: boolean; sec: () => void; kapali: boolean;
    yukari?: () => void; asagi?: () => void; yukariKapali: boolean; asagiKapali: boolean;
  };
};

/** Liste öğesi: sıra numarası (sıralıysa), afiş, ad + «yıl · Dizi/Film». Silme sarmalayıcıda (KaydirilabilirSatir). */
export default function ListeOgeSatiri({ oge, sirali, onAc, duzenleme }: Props) {
  const { t } = useTranslation(['media', 'common']);
  const tur = t(oge.tip === 'show' ? 'media:show' : 'media:movie');
  const dokun = duzenleme ? duzenleme.sec : onAc;
  return (
    <View style={[styles.satir, duzenleme?.secili && styles.seciliSatir]}>
      <Pressable accessibilityRole={duzenleme ? 'checkbox' : 'link'}
        aria-checked={duzenleme ? duzenleme.secili : undefined}
        accessibilityState={duzenleme ? { checked: duzenleme.secili } : undefined}
        disabled={!dokun || duzenleme?.kapali} onPress={dokun}
        style={({ pressed }) => [styles.govde, pressed && styles.basili]}>
        {duzenleme && <View style={[styles.kutucuk, duzenleme.secili && styles.kutucukSecili]}>
          {duzenleme.secili && <Check size={13} color={nativeColor('text', '#E6E9E8')} />}
        </View>}
        {sirali && <Text style={styles.sira}>{oge.sira}</Text>}
        <MediaPoster tmdbId={oge.tmdb_id ?? undefined} type={oge.tip} title={oge.baslik} style={styles.afis} />
        <View style={styles.metinler}>
          <ListeMetni style={styles.baslik} numberOfLines={2}>{oge.baslik}</ListeMetni>
          <Text style={styles.alt} numberOfLines={1}>{oge.yil != null ? `${oge.yil} · ${tur}` : tur}</Text>
        </View>
      </Pressable>
      {duzenleme && sirali && <View style={styles.eylemler}>
        <ListeDugmesi etiket={t('media:listeYukari')} sadeceIkon ikon={<ChevronUp size={16} color={STEEL} />}
          onPress={() => duzenleme.yukari?.()} kapali={duzenleme.kapali || duzenleme.yukariKapali} />
        <ListeDugmesi etiket={t('media:listeAsagi')} sadeceIkon ikon={<ChevronDown size={16} color={STEEL} />}
          onPress={() => duzenleme.asagi?.()} kapali={duzenleme.kapali || duzenleme.asagiKapali} />
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14,
    backgroundColor: nativeColor('surface', '#15222E'),
  },
  seciliSatir: { backgroundColor: nativeColor('raised', '#1D2C3A') },
  govde: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.7 },
  kutucuk: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: STEEL,
    alignItems: 'center', justifyContent: 'center',
  },
  kutucukSecili: { backgroundColor: '#B4443C', borderColor: '#B4443C' },
  sira: { minWidth: 22, textAlign: 'center', fontSize: 15, fontWeight: '700', color: nativeColor('mutedDeep', '#748898') },
  afis: { width: 44, height: 66, borderRadius: 8, overflow: 'hidden' },
  metinler: { flex: 1, minWidth: 0, gap: 4 },
  baslik: { fontSize: 15, fontWeight: '700', color: nativeColor('text', '#E6E9E8') },
  alt: { fontSize: 12, color: nativeColor('muted', '#9AAAB8') },
  eylemler: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
