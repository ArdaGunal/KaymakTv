import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Calendar, Film, Tv } from '../icons';
import { useLibrarySelector } from '../../context/LibraryContext';
import { useAktarimGorunumu } from '../../hooks/useAktarimGorunumu';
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
 * Trakt aktarımı sürerken ya da yarım kaldıysa «takip etmiyorsun» DENMEZ (§C33).
 */
export default function BosKutuphane({ tur, sekme }: BosKutuphaneProps) {
  const { t } = useTranslation(['media', 'settings']);
  const router = useRouter();
  const aktarim = useAktarimGorunumu();
  const ertelendi = useAktarimStore((s) => s.faz === 'ertelendi');
  const takipVar = useLibrarySelector((s) => {
    if (tur === 'film') {
      const birakilanFilm = new Set(s.hiddenMovieIds);
      return s.watchlistMovies.some((o: any) => !birakilanFilm.has(o?.movie?.ids?.trakt));
    }
    const birakilan = new Set(s.hiddenShowIds);
    return [...s.watchedShows, ...s.watchlistShows].some((o: any) => !birakilan.has(o?.show?.ids?.trakt));
  });

  if (aktarim.aktarimSuruyor || ertelendi) {
    return (
      <View style={styles.kap}>
        <Text style={styles.metin}>{aktarim.aktarimSuruyor ? aktarim.bosMetni : t('settings:importAutoDeferred')}</Text>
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
    <View style={styles.kap}>
      <Simge size={36} color={MOBILE_PALETTE.steel} strokeWidth={1.6} />
      <Text style={styles.baslik}>{baslik}</Text>
      <Text style={styles.metin}>{metin}</Text>
      {!takipVar && (
        <TouchableOpacity
          style={styles.dugme}
          activeOpacity={0.8}
          accessibilityRole="button"
          onPress={() => router.navigate({ pathname: '/(protected)/(tabs)/explore', params: { tur: dizi ? 'show' : 'movie' } })}
        >
          <Text style={styles.dugmeMetni}>{t(dizi ? 'bosDiziBul' : 'bosFilmBul')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { alignItems: 'center', paddingTop: 88, paddingHorizontal: 40, gap: 8 },
  baslik: { color: MOBILE_PALETTE.text, fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  metin: { color: MOBILE_PALETTE.muted, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  dugme: {
    marginTop: 14,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: MOBILE_PALETTE.primary,
  },
  dugmeMetni: { color: MOBILE_PALETTE.text, fontSize: 15, fontWeight: '700' },
});
