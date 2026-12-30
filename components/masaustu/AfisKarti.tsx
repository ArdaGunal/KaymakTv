import React from 'react';
import { Pressable, StyleSheet, Text, View, type Animated } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import TrackingCardMenu from '../tracking/TrackingCardMenu';
import BitisIcerigi, { BITIS_RENK } from '../tracking/BitisIcerigi';
import BolumSeridi from '../tracking/BolumSeridi';
import { kartIsareti, KENAR_YUZEYI } from '../tracking/KartKaymasiWeb';
import type { SeritBilgisi } from '../../utils/bolumSeridi';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import Afis from './Afis';
import { isaret } from './MasaustuStili';
import { TON } from './olculer';

export interface KartOrtak {
  tur: 'show' | 'movie';
  id: number;
  tmdbId?: number;
  slug?: string;
  ad: string;
  adres: Href;
  serit?: SeritBilgisi | null;
  ilerleyis?: Animated.Value;
  /** ✓ ya da + düğmesi. */
  dugme?: React.ReactNode;
  onToggleDropped?: (id: number) => void | Promise<void>;
  /** Az önce bitti: kart yerinde mavi «bitti» görünümünde. */
  bitti?: boolean;
  film?: any;
}

interface Props extends KartOrtak {
  yil?: number | string;
  /** Afişin sol altındaki küçük rozet (Keşfet'te puan). */
  kose?: React.ReactNode;
  /** Düğme fare beklemeden de görünsün (Keşfet'te takip edilen yapım). */
  dugmeHep?: boolean;
}

/**
 * Masaüstü webin afiş kartı: afiş, altında ad ve yıl. Düğmeler fareyle ya da klavyeyle üzerine
 * gelince çıkar (`MasaustuStili`) ve bağlantının içinde değil üstündedir: basınca sayfa açılmaz.
 */
export default function AfisKarti(k: Props) {
  const afis = <Afis tur={k.tur} tmdbId={k.tmdbId} ad={k.ad} />;
  const yazi = (
    <>
      <Text style={styles.ad} numberOfLines={1}>{k.ad}</Text>
      <Text style={styles.yil}>{k.yil ?? ' '}</Text>
    </>
  );
  if (k.bitti) {
    return (
      <View {...kartIsareti(k.id)}>
        <View {...KENAR_YUZEYI} style={[styles.yuzey, styles.bittiYuzey]}>
          {afis}
          <BittiPaneli {...k} />
        </View>
        {yazi}
      </View>
    );
  }
  return (
    <View {...isaret({ kart: String(k.id), ktKart: '' })} style={styles.kart}>
      <Link href={k.adres} push asChild>
        <Pressable role="link" aria-label={k.yil ? `${k.ad}, ${k.yil}` : k.ad}>
          <View {...KENAR_YUZEYI} style={styles.yuzey}>
            {afis}
            {!!k.dugme && <View {...isaret({ ktUst: '' })} style={styles.golge} />}
          </View>
          {yazi}
        </Pressable>
      </Link>
      <View style={styles.ust}>
        {!!k.kose && !k.serit && <View style={styles.kose}>{k.kose}</View>}
        {/* Şerit ✓'nin üstünde tam genişlikte: yazısı kesilmez, düğmeye arka arkaya basılabilir. */}
        {k.serit && k.ilerleyis && (
          <View style={styles.serit} aria-hidden><BolumSeridi serit={k.serit} ilerleyis={k.ilerleyis} yerlesim="afisIci" /></View>
        )}
        {!!k.dugme && <View {...isaret({ ...(k.dugmeHep ? {} : { ktUst: 'dugme' }), ktTik: '' })} style={styles.dugme}>{k.dugme}</View>}
        <KartMenusu {...k} />
      </View>
    </View>
  );
}

/** «Bitti» özeti: puan verme ve kısa bilgi, görselin altını kaplar. */
export const BittiPaneli = (k: KartOrtak) => (
  <View style={styles.bitti}><BitisIcerigi tur={k.tur} id={k.id} ad={k.ad} film={k.film} yerlesim="afis" /></View>
);

/** Sağ üstteki ⋮ düğmesi. */
export function KartMenusu(k: KartOrtak) {
  const { t } = useTranslation('media');
  if (!k.onToggleDropped) return null;
  return (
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
  );
}

/** ✓ düğmesinin görünümü (dizide `EpisodeCheckButton`, filmde `FilmAfisi`). */
export const TIK_DUGMESI = {
  width: 44,
  height: 44,
  borderRadius: 22,
  backgroundColor: MOBILE_PALETTE.primary,
  borderWidth: 1,
  borderColor: '#2B6BA6',
} as const;

const styles = StyleSheet.create({
  kart: { position: 'relative' },
  yuzey: { width: '100%', aspectRatio: 2 / 3, borderRadius: 12, overflow: 'hidden', backgroundColor: MOBILE_PALETTE.raised },
  golge: {
    ...StyleSheet.absoluteFillObject,
    ...({ backgroundImage: 'linear-gradient(180deg, rgba(8,18,28,0.3), rgba(8,18,28,0) 30%, rgba(8,18,28,0) 62%, rgba(8,18,28,0.72))' } as object),
  },
  ad: { color: TON.parlak, fontSize: 17, fontWeight: '600', lineHeight: 23, marginTop: 10 },
  yil: { color: TON.sakin, fontSize: 15, lineHeight: 21 },
  // Yalnız afişin üstünü kaplar; kendisi tıklamayı bağlantıya bırakır.
  ust: { position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: 2 / 3, pointerEvents: 'box-none' },
  kose: { position: 'absolute', left: 10, bottom: 10, pointerEvents: 'none' },
  serit: { position: 'absolute', left: 9, right: 9, bottom: 62, pointerEvents: 'none' },
  dugme: { position: 'absolute', right: 11, bottom: 11 },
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
