import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import BosDurum from '../BosDurum';
import { Calendar, Film, Tv } from '../icons';
import { useLibrarySelector } from '../../context/LibraryContext';
import { useAktarimGorunumu } from '../../hooks/useAktarimGorunumu';
import { useKalanSure } from '../../hooks/useKalanSure';
import { useAktarimStore } from '../../store/aktarimStore';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';

interface BosKutuphaneProps {
  tur: 'dizi' | 'film';
  sekme: 'izleme' | 'yaklasan';
}

/**
 * Diziler ve Filmler'in boş hali (v1.0.4 UI, 2026-12-22): ne yapılacağını söyler.
 *
 * İki ayrı durum karışmaz: hiç takip yoksa Keşfet'e götüren düğme çıkar; takip varsa yalnız neden boş olduğu
 * yazılır (dizi bitmiş, arada ya da tarihi açıklanmamış; film henüz çıkmamış olabilir), düğme çıkmaz.
 * Bırakılan yapım takip sayılmaz: izleme listesinde de görünmez.
 * Trakt aktarımı sürerken, yarım kaldıysa ya da Trakt izin vermediği için durduysa «takip etmiyorsun» DENMEZ (§C33).
 */
export default function BosKutuphane({ tur, sekme }: BosKutuphaneProps) {
  const { t } = useTranslation(['media', 'settings', 'common']);
  const router = useRouter();
  const aktarim = useAktarimGorunumu();
  const ertelendi = useAktarimStore((s) => s.faz === 'ertelendi');
  const kalan = useKalanSure(useAktarimStore((s) => s.bekleme));
  const takipVar = useLibrarySelector((s) => {
    if (tur === 'film') {
      const birakilanFilm = new Set(s.hiddenMovieIds);
      return s.watchlistMovies.some((o: any) => !birakilanFilm.has(o?.movie?.ids?.trakt));
    }
    const birakilan = new Set(s.hiddenShowIds);
    return [...s.watchedShows, ...s.watchlistShows].some((o: any) => !birakilan.has(o?.show?.ids?.trakt));
  });

  if (aktarim.aktarimSuruyor || ertelendi || aktarim.bosNedeni) {
    const metin = aktarim.bosNedeni
      || (kalan ? t(ertelendi ? 'common:sinirDene' : 'common:sinirBekleme', { sure: kalan })
        : aktarim.aktarimSuruyor ? aktarim.bosMetni : t('settings:importAutoDeferred'));
    return (
      <View style={styles.kap}>
        <Text style={styles.metin}>{metin}</Text>
      </View>
    );
  }

  const dizi = tur === 'dizi';
  const yaklasan = sekme === 'yaklasan';
  const [baslik, metin] = takipVar
    ? dizi
      ? yaklasan ? [t('bosYaklasanDizi'), t('bosYaklasanDiziMetin')] : [t('bosIzlenecekDizi'), t('bosIzlenecekDiziMetin')]
      : yaklasan ? [t('bosYaklasanFilm'), t('bosYaklasanFilmMetin')] : [t('bosIzlenecekFilm'), t('bosIzlenecekFilmMetin')]
    : dizi
      ? [t('bosDizi'), t(yaklasan ? 'bosDiziYaklasanMetin' : 'bosDiziMetin')]
      : [t('bosFilm'), t(yaklasan ? 'bosFilmYaklasanMetin' : 'bosFilmMetin')];
  const Simge = yaklasan ? Calendar : dizi ? Tv : Film;

  return (
    <BosDurum
      Simge={Simge}
      baslik={baslik}
      metin={metin}
      dugme={takipVar ? undefined : {
        ad: t(dizi ? 'bosDiziBul' : 'bosFilmBul'),
        onPress: () => router.navigate({ pathname: '/(protected)/(tabs)/explore', params: { tur: dizi ? 'show' : 'movie' } }),
      }}
    />
  );
}

const styles = StyleSheet.create({
  kap: { alignItems: 'center', paddingTop: 88, paddingHorizontal: 40, gap: 8 },
  metin: { color: MOBILE_PALETTE.muted, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
});
