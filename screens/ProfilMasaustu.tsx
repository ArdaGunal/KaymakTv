import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Link, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Settings } from '../components/icons';
import AfisGrubu from '../components/masaustu/AfisGrubu';
import AfisKarti from '../components/masaustu/AfisKarti';
import ListeAfisi from '../components/masaustu/ListeAfisi';
import MasaustuIskelet from '../components/masaustu/MasaustuIskelet';
import MasaustuSayfa from '../components/masaustu/MasaustuSayfa';
import { isaret } from '../components/masaustu/MasaustuStili';
import { TON } from '../components/masaustu/olculer';
import DesktopProfileHeader, { DesktopProfileHeaderSkeleton } from '../components/profile/DesktopProfileHeader';
import ListsEmptyCard from '../components/profile/ListsEmptyCard';
import ProfileActivityTab from '../components/profile/ProfileActivityTab';
import ProfileStats from '../components/profile/ProfileStats';
import { useProfilSekmeleri, type ProfileTabKey } from '../components/profile/ProfileTabs';
import { TekrarDeneDugmesi } from '../components/settings/OkunamadiNotu';
import { useLibrarySelector } from '../context/LibraryContext';
import { useUserActivity } from '../features/feed/hooks/useUserActivity';
import { useKaymakListeleri } from '../hooks/useKaymakListeleri';
import { useMyTraktProfile } from '../hooks/useMyTraktProfile';
import type { ListeOzeti } from '../services/api/kaymakListeler';
import { gorunenBaslik } from '../utils/gorunenBaslik';
import { listeBolumu } from '../utils/listeBolumu';
import { generateMediaSlug } from '../utils/slugHelper';

type Tur = 'show' | 'movie';
/** Rafta en çok bu kadar yapım durur; tamamı «Tümünü göster» sayfasında. */
const RAF = 100;

const raf = (kayitlar: any[] | undefined, tur: Tur, sonIzlenen = false) => {
  const hepsi = (kayitlar || []).filter((k) => k?.[tur]?.ids?.trakt);
  if (sonIzlenen) hepsi.sort((a, b) => new Date(b.last_watched_at).getTime() - new Date(a.last_watched_at).getTime());
  return { sayi: hepsi.length, liste: hepsi.slice(0, RAF).map((k) => ({ id: k[tur].ids.trakt as number, media: k[tur] })) };
};

/** Profil · masaüstü web (≥1024), yalnız oturum açık kullanıcı. Misafir hâli `profile.web.tsx`'te. */
export default function ProfilMasaustu() {
  const { t, i18n } = useTranslation(['media', 'navigation']);
  const router = useRouter();
  const { watchedShows, watchedMovies, favShows, favMovies } = useLibrarySelector((s) => ({
    watchedShows: s.watchedShows,
    watchedMovies: s.watchedMovies,
    favShows: s.favShows,
    favMovies: s.favMovies,
  }));
  const { profile, followersCount, followingCount, isLoading, kaymakNo, tazeleGerekirse } = useMyTraktProfile();
  const [sekme, setSekme] = useState<ProfileTabKey>('summary');
  const aktiviteler = useUserActivity(sekme === 'activity');
  const listeRafi = useKaymakListeleri();
  const listeler = listeRafi.veri?.listeler ?? [];
  const listeBilgisi = listeBolumu(listeler, t('myLists'));

  // Profili Düzenle'den dönünce güncel veri; bayat değilse istek atılmaz (M544).
  useFocusEffect(useCallback(() => { void tazeleGerekirse(); }, [tazeleGerekirse]));

  const raflar = useMemo(() => [
    { ad: 'shows', tur: 'show' as Tur, ...raf(watchedShows, 'show', true) },
    { ad: 'favShows', tur: 'show' as Tur, ...raf(favShows, 'show') },
    { ad: 'movies', tur: 'movie' as Tur, ...raf(watchedMovies, 'movie', true) },
    { ad: 'favMovies', tur: 'movie' as Tur, ...raf(favMovies, 'movie') },
  ], [watchedShows, watchedMovies, favShows, favMovies]);

  const ciz = (tur: Tur) => function YapimCiz({ media }: { media: any }) {
    return (
      <AfisKarti
        tur={tur}
        id={media.ids.trakt}
        tmdbId={media.ids.tmdb}
        ad={gorunenBaslik(media, i18n.language)}
        yil={media.year}
        adres={`/${tur}/${generateMediaSlug(media.ids.trakt, media.ids.slug, media.title)}?tmdbId=${media.ids.tmdb || ''}` as Href}
      />
    );
  };
  const aktivite = sekme === 'activity';

  return (
    <MasaustuSayfa
      baslik={t('navigation:profile')}
      ust={(
        <View style={styles.ust}>
          {isLoading || !profile ? <DesktopProfileHeaderSkeleton />
            : <DesktopProfileHeader profile={profile} followersCount={followersCount} followingCount={followingCount} kaymakNo={kaymakNo} genis />}
          <Link href="/(protected)/account" push asChild>
            <Pressable role="link" aria-label={t('navigation:settings')} style={styles.ayarlar} {...isaret({ ktMenu: '' })}>
              <Settings size={23} color="currentColor" />
            </Pressable>
          </Link>
        </View>
      )}
      sekmeler={useProfilSekmeleri().map(({ key, label }) => ({ anahtar: key, ad: label }))}
      secili={sekme}
      onSec={(s) => setSekme(s as ProfileTabKey)}
      onScroll={aktivite ? aktiviteler.onScroll : undefined}
      altsiz={aktivite}
    >
      {aktivite ? <View style={styles.aktivite}><ProfileActivityTab liste={aktiviteler} /></View> : (
        <>
          <View style={styles.istatistik}><ProfileStats /></View>
          {listeler.length > 0 ? (
            <AfisGrubu anahtar="listeler" baslik={listeBilgisi.baslik} liste={listeler} sayi={listeBilgisi.sayi} tumu={listeBilgisi.hedef as Href}
              ciz={(l: ListeOzeti) => <ListeAfisi liste={l} />} />
          ) : (
            <View style={styles.bosListe}>
              <Text style={styles.baslik} role="heading" aria-level={2}>{listeBilgisi.baslik}</Text>
              {listeRafi.hata ? <TekrarDeneDugmesi onPress={listeRafi.yenile} />
                : listeRafi.yukleniyor ? <MasaustuIskelet />
                  : <View style={styles.bosKart}><ListsEmptyCard onPress={() => router.navigate('/explore')} /></View>}
            </View>
          )}
          {raflar.map((r) => (
            <AfisGrubu key={r.ad} anahtar={r.ad} baslik={t(`navigation:${r.ad}`)} liste={r.liste} sayi={r.sayi} tumu={`/(protected)/library/${r.ad}` as Href} ciz={ciz(r.tur)} />
          ))}
        </>
      )}
    </MasaustuSayfa>
  );
}

const styles = StyleSheet.create({
  ust: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 18, paddingBottom: 22 },
  ayarlar: { width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  aktivite: { width: '100%', maxWidth: 760, alignSelf: 'center', ...({ zoom: 1.12 } as object) },
  // Şeridin kendi en büyük eni: ortalanmak yerine sayfanın sol kenarına oturur.
  istatistik: { maxWidth: 680, marginBottom: 10, ...({ zoom: 1.15 } as object) },
  bosListe: { marginBottom: 40 },
  bosKart: { maxWidth: 560 },
  baslik: { color: TON.parlak, fontSize: 24, fontWeight: '700', marginBottom: 16 },
});
