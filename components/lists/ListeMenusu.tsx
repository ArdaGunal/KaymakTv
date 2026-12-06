import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeGizliligi, ListeSikayetNedeni } from '../../services/api/kaymakListeler';
import { ChevronRight, EyeOff, Flag, Globe, Pencil, SlidersHorizontal, Trash2 } from '../icons';
import AltCekmece from './AltCekmece';
import { TEHLIKE } from './ListeDugmesi';

const STEEL = nativeColor('steel', '#8CA5B5');
export const SIKAYET_NEDENLERI = {
  spam: 'media:listeSikayetNedeni_spam', harassment: 'media:listeSikayetNedeni_harassment',
  hate_speech: 'media:listeSikayetNedeni_hate_speech', spoiler: 'media:listeSikayetNedeni_spoiler',
  illegal: 'media:listeSikayetNedeni_illegal', other: 'media:listeSikayetNedeni_other',
} satisfies Record<ListeSikayetNedeni, string>;

type Props = {
  gorunur: boolean;
  kapat: () => void;
  benim: boolean;
  gizlilik: ListeGizliligi;
  sirali: boolean;
  bosListe: boolean;
  /** Başkasının açık listesinde şikâyet (oturum açıkken). */
  sikayetEdilebilir: boolean;
  duzenle: () => void;
  icerikDuzenle: () => void;
  gizlilikDegistir: () => void;
  sil: () => void;
  sikayet: (neden: ListeSikayetNedeni) => void;
};

/** Liste detayının ⋮ menüsü (alt çekmece): sahibe düzenle / içerikler / gizlilik / sil; başkasına şikâyet. */
export default function ListeMenusu(p: Props) {
  const { t } = useTranslation(['media', 'common']);
  const [nedenler, setNedenler] = useState(false);
  const kapat = () => { setNedenler(false); p.kapat(); };
  const sec = (islem: () => void) => () => { kapat(); islem(); };
  const satir = (ikon: React.ReactNode, etiket: string, onPress: () => void, tehlike = false, ileri = false) => (
    <Pressable key={etiket} accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.satir, pressed && styles.basili]}>
      <View style={[styles.ikon, tehlike && styles.ikonTehlike]}>{ikon}</View>
      <Text style={[styles.etiket, tehlike && { color: TEHLIKE }]}>{etiket}</Text>
      {ileri && <ChevronRight size={18} color={nativeColor('mutedDeep', '#748898')} />}
    </Pressable>
  );
  return (
    <AltCekmece gorunur={p.gorunur} kapat={kapat} baslik={nedenler ? t('media:listeSikayet') : t('media:listeMenu')}>
      <View style={styles.liste}>
        {p.benim ? <>
          {satir(<Pencil size={17} color={STEEL} />, t('media:listeDuzenle'), sec(p.duzenle))}
          {!p.bosListe && satir(<SlidersHorizontal size={17} color={STEEL} />,
            t(p.sirali ? 'media:listeIcerikSirala' : 'media:listeIcerikDuzenle'), sec(p.icerikDuzenle))}
          {satir(p.gizlilik === 'herkes' ? <EyeOff size={17} color={STEEL} /> : <Globe size={17} color={STEEL} />,
            t(p.gizlilik === 'herkes' ? 'media:listeGizle' : 'media:listeAcikYap'), sec(p.gizlilikDegistir))}
          {satir(<Trash2 size={17} color={TEHLIKE} />, t('media:listeSilEylem'), sec(p.sil), true)}
        </> : nedenler ? (Object.keys(SIKAYET_NEDENLERI) as ListeSikayetNedeni[]).map(neden =>
          satir(<Flag size={17} color={STEEL} />, t(SIKAYET_NEDENLERI[neden]), sec(() => p.sikayet(neden))))
          : p.sikayetEdilebilir ? satir(<Flag size={17} color={TEHLIKE} />, t('media:listeSikayet'), () => setNedenler(true), true, true)
          : <Text style={styles.bos}>{t('media:listeMenuBos')}</Text>}
      </View>
    </AltCekmece>
  );
}

const styles = StyleSheet.create({
  liste: { paddingBottom: 6 },
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: 6, borderRadius: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.6 },
  ikon: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: nativeColor('raised', '#1D2C3A'),
  },
  ikonTehlike: { backgroundColor: 'rgba(224,122,115,0.12)' },
  etiket: { flex: 1, fontSize: 15, fontWeight: '600', color: nativeColor('text', '#E6E9E8') },
  bos: { color: nativeColor('muted', '#9AAAB8'), paddingVertical: 12 },
});
