import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import EpisodeCheckButton from '../EpisodeCheckButton';
import TrackingCardMenu from '../tracking/TrackingCardMenu';
import BitisIcerigi, { BITIS_RENK } from '../tracking/BitisIcerigi';
import { useAirCountdown } from '../../hooks/useAirCountdown';
import { generateEpisodeSlug, generateMediaSlug } from '../../utils/slugHelper';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { TIK_DUGMESI } from './AfisKarti';
import { FilmTikDugmesi, filmAdresi } from './FilmAfisi';
import Afis from './Afis';
import { isaret } from './MasaustuStili';

const iki = (n: number) => String(n).padStart(2, '0');

/** Kalan gün; yayınlandıysa ✓. Yayınlanmamış bölüm/film işaretlenemez (`WEB-YAKLASAN-ISARETLEME`). */
function SagKose({ yayin, children }: { yayin?: number; children: React.ReactNode }) {
  const { t } = useTranslation('media');
  const { text: kalan, isAired } = useAirCountdown(yayin);
  if (yayin === undefined || isAired) return <>{children}</>;
  const gun = t('day');
  const gunlu = kalan.includes(gun);
  return (
    <View style={styles.sayac}>
      {gunlu && <Text style={styles.gunSayisi}>{kalan.replace(` ${gun}`, '')}</Text>}
      <Text style={gunlu ? styles.gunAdi : styles.saat}>{gunlu ? gun : kalan}</Text>
    </View>
  );
}

interface KartProps {
  tur: 'show' | 'movie';
  data: any;
  onToggleDropped?: (id: number) => void | Promise<void>;
}

/** Yaklaşanlar'ın satır kartı: afiş, ad, bölüm ve sağda kalan gün. */
function YaklasanKarti({ tur, data, onToggleDropped }: KartProps) {
  const { t, i18n } = useTranslation('media');
  const dizi = tur === 'show';
  const kimlik = data.rawTraktId || data.id;
  const ad = dizi ? data.showName : gorunenBaslik(data.raw, i18n.language) || data.title;
  const kod = dizi ? `S${iki(data.season)} | E${iki(data.episode)}` : null;
  const adres = dizi
    ? `/episode/${generateEpisodeSlug(kimlik, data.slug, data.showName, data.season ?? 1, data.episode ?? 1, 0)}${data.tmdbId ? `?showTmdbId=${data.tmdbId}` : ''}`
    : filmAdresi(data);
  const bitti = !!data.bitti;

  return (
    <View {...isaret({ ktKart: '', ktSatir: '' })} style={[styles.kart, bitti && styles.kartBitti]}>
      {!bitti && (
        <Link href={adres as any} push asChild>
          <Pressable role="link" aria-label={kod ? `${ad}, ${kod}` : ad} style={StyleSheet.absoluteFill} />
        </Link>
      )}
      <View style={styles.afis}>
        <Afis tur={tur} tmdbId={data.tmdbId} ad={ad} />
      </View>
      <View style={styles.govde}>
        {dizi ? (
          <Link href={`/show/${generateMediaSlug(kimlik, data.slug, data.showName)}?tmdbId=${data.tmdbId || ''}` as any} push asChild>
            <Pressable role="link" style={styles.hap}>
              <Text {...isaret({ ktBaglanti: '' })} style={styles.hapMetni} numberOfLines={1}>{ad} ›</Text>
            </Pressable>
          </Link>
        ) : <Text style={styles.filmAdi} numberOfLines={2}>{ad}</Text>}
        {bitti ? <BitisIcerigi tur={tur} id={kimlik} ad={ad} film={data.raw} /> : (
          <>
            {kod && <Text style={styles.kod}>{kod}</Text>}
            <Text style={styles.altMetin} numberOfLines={dizi ? 2 : 1}>{dizi ? data.title : data.releaseDate || data.year}</Text>
          </>
        )}
      </View>
      {!bitti && (
        <View style={styles.sag}>
          <SagKose yayin={data.rawDate}>
            {dizi ? (
              <EpisodeCheckButton key={kimlik} traktId={kimlik} season={data.season} episode={data.episode} style={TIK_DUGMESI} etiket={t('izlediIsaretle', { ad: `${ad} ${kod}` })} serit />
            ) : <FilmTikDugmesi data={data} ad={ad} />}
          </SagKose>
        </View>
      )}
      {onToggleDropped && !bitti && (
        <View {...isaret({ ktUst: 'dugme' })} style={styles.menu}>
          <TrackingCardMenu
            style={styles.menuDugmesi}
            etiket={t('kartSecenekleri', { ad })}
            id={kimlik}
            title={ad}
            mediaType={tur}
            tmdbId={data.tmdbId}
            slug={data.slug}
            onToggleDropped={() => onToggleDropped(kimlik)}
          />
        </View>
      )}
    </View>
  );
}

export default memo(YaklasanKarti);

const AFIS_ENI = 112;
const BOY = 168;

const styles = StyleSheet.create({
  kart: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    height: BOY,
    minWidth: 0,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    backgroundColor: MOBILE_PALETTE.surface,
    overflow: 'hidden',
  },
  kartBitti: { backgroundColor: BITIS_RENK.zemin, borderColor: BITIS_RENK.kenar },
  // Afiş ve yazılar kartın bağlantısına tıklamayı bırakır; ad etiketi ve düğmeler kendi işini yapar.
  afis: { width: AFIS_ENI, height: BOY - 2, backgroundColor: MOBILE_PALETTE.raised, pointerEvents: 'none' },
  govde: { flex: 1, minWidth: 0, paddingLeft: 24, paddingRight: 16, alignItems: 'flex-start', gap: 4, pointerEvents: 'box-none' },
  hap: { maxWidth: '100%', borderRadius: 20, backgroundColor: MOBILE_PALETTE.raised, paddingHorizontal: 13, paddingVertical: 5, marginBottom: 4 },
  hapMetni: { color: MOBILE_PALETTE.muted, fontSize: 14, fontWeight: '700', letterSpacing: 0.4 },
  filmAdi: { color: MOBILE_PALETTE.text, fontSize: 20, fontWeight: '700', lineHeight: 26, pointerEvents: 'none' },
  kod: { color: MOBILE_PALETTE.text, fontSize: 23, fontWeight: '800', letterSpacing: 0.3, pointerEvents: 'none' },
  altMetin: { color: MOBILE_PALETTE.muted, fontSize: 16, lineHeight: 22, pointerEvents: 'none' },
  sag: { paddingRight: 24, paddingLeft: 8, minWidth: 80, alignItems: 'center', pointerEvents: 'box-none' },
  sayac: { alignItems: 'center', maxWidth: 120, pointerEvents: 'none' },
  gunSayisi: { color: '#10b981', fontSize: 28, fontWeight: '800', lineHeight: 32 },
  gunAdi: { color: MOBILE_PALETTE.muted, fontSize: 13, fontWeight: '700', letterSpacing: 0.8 },
  saat: { color: '#10b981', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  menu: { position: 'absolute', left: AFIS_ENI - 41, top: 8 },
  menuDugmesi: { width: 33, height: 33, borderRadius: 17, backgroundColor: 'rgba(8,18,28,0.88)' },
});
