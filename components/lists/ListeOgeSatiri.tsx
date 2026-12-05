import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeOgeleri } from '../../services/api/kaymakListeler';
import MediaPoster from '../MediaPoster';
import { ChevronDown, ChevronRight, ChevronUp, X } from '../icons';
import ListeDugmesi, { TEHLIKE } from './ListeDugmesi';
import ListeMetni from './ListeMetni';

const STEEL = nativeColor('steel', '#8CA5B5');

type Props = {
  oge: ListeOgeleri;
  sirali: boolean;
  /** Sahibin satır eylemleri; verilmezse satır salt okunur. */
  eylem?: { yukariKapali: boolean; asagiKapali: boolean; kapali: boolean;
    yukari: () => void; asagi: () => void; cikar: () => void };
  onAc?: () => void;
};

/** Liste öğesi: sıra numarası, afiş, ad + yıl/tür; dokununca yapım sayfası, sahibe küçük ikon eylemleri. */
export default function ListeOgeSatiri({ oge, sirali, eylem, onAc }: Props) {
  const { t } = useTranslation(['media', 'common']);
  const tur = t(oge.tip === 'show' ? 'media:show' : 'media:movie');
  return (
    <View style={styles.satir}>
      {sirali && <Text style={styles.sira}>{oge.sira}</Text>}
      <Pressable accessibilityRole="link" disabled={!onAc} onPress={onAc}
        style={({ pressed }) => [styles.govde, pressed && styles.basili]}>
        <MediaPoster tmdbId={oge.tmdb_id ?? undefined} type={oge.tip} title={oge.baslik} style={styles.afis} />
        <View style={styles.metinler}>
          <ListeMetni style={styles.baslik} numberOfLines={2}>{oge.baslik}</ListeMetni>
          <Text style={styles.alt} numberOfLines={1}>{oge.yil != null ? `${oge.yil} · ${tur}` : tur}</Text>
        </View>
        {!eylem && !!onAc && <ChevronRight size={18} color={nativeColor('mutedDeep', '#748898')} />}
      </Pressable>
      {eylem && <View style={styles.eylemler}>
        {sirali && <>
          <ListeDugmesi etiket={t('media:listeYukari')} sadeceIkon ikon={<ChevronUp size={16} color={STEEL} />}
            onPress={eylem.yukari} kapali={eylem.kapali || eylem.yukariKapali} />
          <ListeDugmesi etiket={t('media:listeAsagi')} sadeceIkon ikon={<ChevronDown size={16} color={STEEL} />}
            onPress={eylem.asagi} kapali={eylem.kapali || eylem.asagiKapali} />
        </>}
        <ListeDugmesi etiket={t('media:listeOgeCikar')} sadeceIkon tur="tehlike"
          ikon={<X size={15} color={TEHLIKE} />} onPress={eylem.cikar} kapali={eylem.kapali} />
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14,
    backgroundColor: nativeColor('surface', '#15222E'), borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
  },
  sira: { width: 26, textAlign: 'center', fontSize: 17, fontWeight: '800', color: STEEL },
  govde: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.7 },
  afis: { width: 46, height: 69, borderRadius: 8, overflow: 'hidden' },
  metinler: { flex: 1, minWidth: 0, gap: 4 },
  baslik: { fontSize: 15, fontWeight: '700', color: nativeColor('text', '#E6E9E8') },
  alt: { fontSize: 12, color: nativeColor('muted', '#9AAAB8') },
  eylemler: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
