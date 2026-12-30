import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import LoginPaywall from '../components/LoginPaywall';
import SekmeBasligi from '../components/SekmeBasligi';
import SyncErrorState from '../components/SyncErrorState';
import BosKutuphane from '../components/library/BosKutuphane';
import AfisIzgarasi from '../components/masaustu/AfisIzgarasi';
import FilmAfisi from '../components/masaustu/FilmAfisi';
import MasaustuIskelet from '../components/masaustu/MasaustuIskelet';
import MasaustuSayfa from '../components/masaustu/MasaustuSayfa';
import YaklasanListesi from '../components/masaustu/YaklasanListesi';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { useAuth } from '../context/AuthContext';
import { useLibraryActions, useLibrarySelector } from '../context/LibraryContext';
import { useAktarimGorunumu } from '../hooks/useAktarimGorunumu';
import { useKaymakYetenekleri } from '../hooks/useKaymakYetenekleri';
import { useKutuphaneHazir } from '../hooks/useKutuphaneHazir';
import { useMoviesDashboardData } from '../hooks/useMoviesDashboardData';
import { useUpcomingTab } from '../hooks/useUpcomingTab';
import { filmHataEkraniMi, filmIskeletiMi } from '../utils/filmIskeleti';
import { groupByDateGroup } from '../utils/groupByDateGroup';

/** Filmler · masaüstü web (≥1024). Veri ve kurallar telefonla aynı kancalardan; yalnız yerleşim farklı. */
export default function FilmlerMasaustu() {
  const { t, i18n } = useTranslation(['media', 'common', 'navigation']);
  const { activeTab, renderedTab, handleTabChange } = useUpcomingTab();
  const { accessToken, isGuest } = useAuth();
  const { kutuphane } = useKaymakYetenekleri();
  const aktarim = useAktarimGorunumu();
  const kutuphaneHazir = useKutuphaneHazir();
  const { refreshLibrary, toggleHiddenFromProgress } = useLibraryActions();
  const s = useLibrarySelector((x) => ({
    watchlistMovies: x.watchlistMovies,
    calendarMovies: x.calendarMovies,
    isMoviesLoading: x.isMoviesLoading,
    hiddenMovieIds: x.hiddenMovieIds,
    hasSyncError: x.hasSyncError,
  }));
  const { watchlistMoviesList, upcomingMovies } = useMoviesDashboardData(s.watchlistMovies, s.calendarMovies, i18n.language, s.hiddenMovieIds);
  const gruplar = useMemo(() => groupByDateGroup(upcomingMovies), [upcomingMovies]);

  const birak = useCallback((id: number) => toggleHiddenFromProgress(id, 'movie', false), [toggleHiddenFromProgress]);
  const ciz = useCallback((film: any) => <FilmAfisi data={film} onToggleDropped={birak} />, [birak]);

  if (isGuest || !kutuphane) {
    return (
      <View style={styles.zemin}>
        <SekmeBasligi ad={t('navigation:movies')} />
        {isGuest
          ? <LoginPaywall saydam message={t('loginToSeeCalendar')} />
          : <LoginPaywall saydam title={t('common:connectTraktTitle')} message={t('common:connectTraktDesc')} buttonLabel={t('common:connectTraktButton')} />}
      </View>
    );
  }

  const yaklasan = renderedTab === 'yaklasan';
  const listeBos = yaklasan ? gruplar.length === 0 : watchlistMoviesList.length === 0;
  const { isMoviesLoading, hasSyncError } = s;
  const iskelet = filmIskeletiMi({ listeBos, isMoviesLoading, kutuphaneHazir, oturumVar: !!accessToken });
  const hata = filmHataEkraniMi({ sekme: yaklasan ? 'yaklasan' : 'izleme', listeBos, isMoviesLoading, hasSyncError, aktarimSuruyor: aktarim.aktarimSuruyor });

  return (
    <MasaustuSayfa
      baslik={t('navigation:movies')}
      sekmeler={[{ anahtar: 'izleme', ad: t('watchlistTab') }, { anahtar: 'yaklasan', ad: t('upcomingTab') }]}
      secili={activeTab}
      onSec={handleTabChange}
      bant
    >
      {iskelet ? <MasaustuIskelet />
        : hata ? <SyncErrorState onRetry={refreshLibrary} />
          : listeBos ? <BosKutuphane tur="film" sekme={yaklasan ? 'yaklasan' : 'izleme'} />
            : yaklasan ? <YaklasanListesi tur="movie" gruplar={gruplar} onToggleDropped={birak} />
              : <AfisIzgarasi liste={watchlistMoviesList} ciz={ciz} />}
    </MasaustuSayfa>
  );
}

const styles = StyleSheet.create({
  zemin: { flex: 1, backgroundColor: MOBILE_PALETTE.background },
});
