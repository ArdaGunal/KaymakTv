import React from 'react';
import { Pressable, StyleSheet, Text, View, type Animated } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import ProgressBar from '../ProgressBar';
import TrackingCardMenu from '../tracking/TrackingCardMenu';
import BitisIcerigi, { BITIS_RENK } from '../tracking/BitisIcerigi';
import BolumSeridi from '../tracking/BolumSeridi';
import { kartIsareti, KENAR_YUZEYI } from '../tracking/KartKaymasiWeb';
import type { SeritBilgisi } from '../../utils/bolumSeridi';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import Afis from './Afis';
import { isaret } from './MasaustuStili';

interface Props {
  tur: 'show' | 'movie';
  id: number;
  tmdbId?: number;
  slug?: string;
  /** Yapımın adı; afişte normalde yazmaz, fareyle gelince görünür. */
  ad: string;
  adres: Href;
  /** Afişin sol altındaki küçük etiket (`S05 | E04`). Yoksa afiş boş kalır. */
  etiket?: string | null;
  /** Fareyle gelince adın altında sırayla yazan satırlar. */
  satirlar: { metin: string; vurgu?: 'kalin' | 'yesil' }[];
  yuzde?: number | null;
  renk?: string;
  serit?: SeritBilgisi | null;
  ilerleyis?: Animated.Value;
  /** ✓ düğmesi. */
  dugme?: React.ReactNode;
  onToggleDropped?: (id: number) => void | Promise<void>;
  /** Az önce bitti: kart yerinde mavi «bitti» görünümünde. */
  bitti?: boolean;
  film?: any;
}

/**
 * Masaüstü webin afiş kartı. Normalde yalnız afiş, bölüm etiketi ve ilerleme; fareyle ya da
 * klavyeyle üzerine gelince ad, bölüm adı, ⋮ ve ✓ çıkar (`MasaustuStili`). Düğmeler
 * bağlantının içinde değil üstündedir: basınca sayfa açılmaz.
 */
export default function AfisKarti(k: Props) {
  const { t } = useTranslation('media');
  const afis = <Afis tur={k.tur} tmdbId={k.tmdbId} ad={k.ad} />;

  if (k.bitti) {
    return (
      <View {...kartIsareti(k.id)}>
        <View {...KENAR_YUZEYI} style={[styles.yuzey, styles.bittiYuzey]}>
          {afis}
          <View style={styles.bitti}><BitisIcerigi tur={k.tur} id={k.id} ad={k.ad} film={k.film} yerlesim="afis" /></View>
        </View>
      </View>
    );
  }

  return (
    <View {...isaret({ kart: String(k.id), ktKart: '' })} style={styles.kart}>
      <Link href={k.adres} push asChild>
        <Pressable role="link" aria-label={k.etiket ? `${k.ad}, ${k.etiket}` : k.ad}>
          <View {...KENAR_YUZEYI} style={styles.yuzey}>
            {afis}
            <View {...isaret({ ktUst: '' })} style={styles.golge} />
            {k.yuzde != null && (
              <ProgressBar percentage={k.yuzde} height={5} fillColor={k.renk} trackColor="rgba(255,255,255,0.2)" style={styles.ilerleme} />
            )}
          </View>
        </Pressable>
      </Link>

      {!k.serit && !!k.etiket && (
        <View {...isaret({ ktDinlenme: '' })} style={styles.etiket} aria-hidden>
          <Text style={styles.etiketMetni}>{k.etiket}</Text>
        </View>
      )}
      {/* Şerit ✓'nin üstünde tam genişlikte: yazısı kesilmez, düğmeye arka arkaya basılabilir. */}
      <View style={[styles.alt, !!k.dugme && (k.serit ? styles.altSerit : styles.altDugmeli)]} aria-hidden>
        {k.serit && k.ilerleyis && <BolumSeridi serit={k.serit} ilerleyis={k.ilerleyis} yerlesim="afisIci" />}
        {/* Şerit açıkken yazılar yer açar: «izlendi» bilgisi tek başına okunur. */}
        {!k.serit && (
          <View {...isaret({ ktUst: '' })} style={styles.bilgi}>
            <Text style={styles.ad} numberOfLines={2}>{k.ad}</Text>
            {k.satirlar.map((s, i) => (
              <Text key={i} style={[styles.satir, s.vurgu && styles[s.vurgu]]} numberOfLines={s.vurgu ? 1 : 2}>{s.metin}</Text>
            ))}
          </View>
        )}
      </View>
      {!!k.dugme && <View {...isaret({ ktUst: 'dugme' })} style={styles.dugme}>{k.dugme}</View>}
      {k.onToggleDropped && (
        <View {...isaret({ ktUst: 'dugme' })} style={styles.menu}>
          <TrackingCardMenu
            style={styles.menuDugmesi}
            etiket={t('kartSecenekleri', { ad: k.ad })}
            id={k.id}
            title={k.ad}
            mediaType={k.tur}
            tmdbId={k.tmdbId}
            slug={k.slug}
            onToggleDropped={() => k.onToggleDropped!(k.id)}
          />
        </View>
      )}
    </View>
  );
}

/** ✓ düğmesinin görünümü (dizide `EpisodeCheckButton`, filmde `FilmAfisi`). */
export const TIK_DUGMESI = {
  width: 46,
  height: 46,
  borderRadius: 23,
  backgroundColor: MOBILE_PALETTE.primary,
  borderWidth: 1,
  borderColor: '#2B6BA6',
} as const;

const styles = StyleSheet.create({
  kart: { position: 'relative' },
  yuzey: { width: '100%', aspectRatio: 2 / 3, borderRadius: 12, overflow: 'hidden', backgroundColor: MOBILE_PALETTE.raised },
  golge: {
    ...StyleSheet.absoluteFillObject,
    ...({ backgroundImage: 'linear-gradient(180deg, rgba(8,18,28,0.1) 20%, rgba(8,18,28,0.88) 66%, rgba(8,18,28,0.97))' } as object),
  },
  ilerleme: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  etiket: {
    position: 'absolute',
    left: 9,
    bottom: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(8,18,28,0.88)',
    pointerEvents: 'none',
  },
  etiketMetni: { color: '#ffffff', fontSize: 15, fontWeight: '800', letterSpacing: 0.3 },
  alt: { position: 'absolute', left: 12, right: 12, bottom: 14, pointerEvents: 'none' },
  altDugmeli: { right: 64 },
  altSerit: { left: 9, right: 9, bottom: 70 },
  bilgi: { gap: 2 },
  ad: { color: '#ffffff', fontSize: 16, fontWeight: '700', lineHeight: 21 },
  satir: { color: MOBILE_PALETTE.body, fontSize: 14, lineHeight: 19 },
  kalin: { color: '#ffffff', fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
  yesil: { color: '#34D399', fontWeight: '600' },
  dugme: { position: 'absolute', right: 12, bottom: 16 },
  menu: { position: 'absolute', top: 9, right: 9 },
  menuDugmesi: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(8,18,28,0.88)' },
  bittiYuzey: { borderWidth: 1, borderColor: BITIS_RENK.kenar },
  bitti: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 12,
    backgroundColor: 'rgba(21, 34, 46, 0.96)',
    borderTopWidth: 1,
    borderTopColor: BITIS_RENK.kenar,
  },
});
