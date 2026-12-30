import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import ProgressBar from '../ProgressBar';
import BolumSeridi from '../tracking/BolumSeridi';
import { BITIS_RENK } from '../tracking/BitisIcerigi';
import { KENAR_YUZEYI } from '../tracking/KartKaymasiWeb';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import Afis from './Afis';
import { BittiPaneli, KartMenusu, TIK_DUGMESI, type KartOrtak } from './AfisKarti';
import { isaret } from './MasaustuStili';
import { TON } from './olculer';

interface Props extends KartOrtak {
  /** Görselin sol altındaki bölüm (`S05 | E04`). */
  etiket: string | null;
  /** Adın altındaki satır: bölümün adı. */
  altMetin?: string;
  yuzde: number | null;
  renk?: string;
}

/** Aktif izlenen dizinin yatay kartı: görsel, bölüm, ilerleme; altında ad, bölüm adı ve hep görünen ✓. */
export default function YatayKart(k: Props) {
  const { t } = useTranslation('common');
  const gorsel = (
    <View style={styles.gorsel}>
      <Afis tur={k.tur} tmdbId={k.tmdbId} ad={k.ad} yatay />
      {!k.bitti && !k.serit && !!k.etiket && <View style={styles.etiket}><Text style={styles.etiketMetni}>{k.etiket}</Text></View>}
      {!k.bitti && !k.serit && k.yuzde !== null && (
        <View {...isaret({ ktUst: '' })} style={[styles.etiket, styles.yuzde]}>
          <Text style={styles.yuzdeMetni}>{t('watchedPercent', { pct: Math.round(k.yuzde) })}</Text>
        </View>
      )}
      {k.yuzde !== null && <ProgressBar percentage={k.yuzde} height={5} fillColor={k.renk} trackColor="rgba(0,0,0,0.65)" style={styles.ilerleme} />}
    </View>
  );
  const govde = (
    <View style={styles.govde}>
      <Text style={styles.ad} numberOfLines={1}>{k.ad}</Text>
      <Text style={styles.altMetin} numberOfLines={1}>{k.altMetin || ' '}</Text>
    </View>
  );
  const yuzey = (
    <View {...isaret({ ktYuzey: '' })} style={styles.dolgu}>{gorsel}{govde}</View>
  );
  if (k.bitti) {
    return (
      <View {...isaret({ kart: String(k.id) })} style={styles.kart}>
        <View {...KENAR_YUZEYI} style={[styles.yuzey, styles.bittiYuzey]}>{yuzey}<BittiPaneli {...k} /></View>
      </View>
    );
  }
  return (
    <View {...isaret({ kart: String(k.id), ktKart: '' })} style={styles.kart}>
      <View {...KENAR_YUZEYI} style={styles.yuzey}>
        <Link href={k.adres} push asChild>
          <Pressable role="link" aria-label={k.etiket ? `${k.ad}, ${k.etiket}` : k.ad}>{yuzey}</Pressable>
        </Link>
        {k.serit && k.ilerleyis && (
          <View style={styles.serit} aria-hidden><BolumSeridi serit={k.serit} ilerleyis={k.ilerleyis} yerlesim="afisIci" /></View>
        )}
        {!!k.dugme && <View {...isaret({ ktTik: '' })} style={styles.dugme}>{k.dugme}</View>}
        <KartMenusu {...k} />
      </View>
    </View>
  );
}

/** Yazının yanında duran sakin ✓; fareyle gelince mavi olur. */
export const SAKIN_TIK = { ...TIK_DUGMESI, backgroundColor: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.2)' } as const;

const GOVDE = 78;

const styles = StyleSheet.create({
  kart: { position: 'relative' },
  yuzey: { borderRadius: 14, overflow: 'hidden', position: 'relative' },
  dolgu: { backgroundColor: TON.kart, ...({ transition: 'background-color .15s' } as object) },
  gorsel: { width: '100%', aspectRatio: 16 / 9, backgroundColor: MOBILE_PALETTE.raised, position: 'relative' },
  ilerleme: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: 0 },
  etiket: { position: 'absolute', left: 12, bottom: 16, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(7,16,27,0.85)' },
  etiketMetni: { color: '#ffffff', fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  yuzde: { left: 'auto', right: 12 },
  yuzdeMetni: { color: TON.ikincil, fontSize: 14, fontWeight: '600' },
  govde: { height: GOVDE, justifyContent: 'center', paddingLeft: 16, paddingRight: 72 },
  ad: { color: TON.parlak, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  altMetin: { color: TON.ikincil, fontSize: 16, fontWeight: '500', lineHeight: 22, marginTop: 2 },
  serit: { position: 'absolute', left: 12, right: 12, bottom: GOVDE + 8, pointerEvents: 'none' },
  dugme: { position: 'absolute', right: 14, bottom: (GOVDE - 44) / 2 },
  bittiYuzey: { borderWidth: 1, borderColor: BITIS_RENK.kenar },
});
