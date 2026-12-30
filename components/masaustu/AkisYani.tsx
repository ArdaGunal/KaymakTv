import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { UserSearch } from '../icons';
import UserSearchSheet from '../../features/feed/components/UserSearchSheet';
import { useLibrarySelector } from '../../context/LibraryContext';
import { useTrackingShows } from '../../hooks/useTrackingShows';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { generateMediaSlug } from '../../utils/slugHelper';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import Afis from './Afis';
import { isaret } from './MasaustuStili';
import { TON } from './olculer';

const SATIR = 5;
const iki = (n: number) => String(n).padStart(2, '0');

/** Akışın sağı: kişi arama ve sıradaki bölümler. Eldeki kütüphaneden okur, istek atmaz. */
export default function AkisYani() {
  const { t, i18n } = useTranslation(['feed', 'media']);
  const [araniyor, setAraniyor] = useState(false);
  const izlenenler = useTrackingShows().categories.upNext.filter((k) => k.readyToWatch && !k.bitti).slice(0, SATIR);
  const watchedShows = useLibrarySelector((s) => s.watchedShows);
  const ad = (id: number, yedek: string) => {
    const kayit = (watchedShows || []).find((o: any) => o?.show?.ids?.trakt === id);
    return kayit ? gorunenBaslik(kayit.show, i18n.language) : yedek;
  };

  return (
    <View style={styles.yan}>
      <Pressable role="button" style={styles.ara} onPress={() => setAraniyor(true)} {...isaret({ ktSatir: '' })}>
        <UserSearch size={20} color={TON.ikincil} />
        <Text style={styles.araMetni}>{t('searchOpen')}</Text>
      </Pressable>
      {izlenenler.length > 0 && (
        <View style={styles.kutu}>
          <View style={styles.ust}>
            <Text style={styles.baslik} role="heading" aria-level={2}>{t('media:upNext')}</Text>
            <Link href="/shows" asChild>
              <Pressable role="link"><Text {...isaret({ ktBaglanti: '' })} style={styles.tumu}>{t('media:grupTumu')}</Text></Pressable>
            </Link>
          </View>
          {izlenenler.map((k) => (
            <Link key={k.id} href={`/show/${generateMediaSlug(k.id, k.slug, k.showName)}?tmdbId=${k.tmdbId || ''}` as any} push asChild>
              <Pressable role="link" style={styles.satir} {...isaret({ ktSatir: '' })}>
                <View style={styles.afis}><Afis tur="show" tmdbId={k.tmdbId} ad={k.showName} /></View>
                <View style={styles.yazi}>
                  <Text style={styles.ad} numberOfLines={1}>{ad(k.id, k.showName)}</Text>
                  <Text style={styles.bolum} numberOfLines={1}>{`S${iki(k.season)} | E${iki(k.episode)}`}</Text>
                </View>
              </Pressable>
            </Link>
          ))}
        </View>
      )}
      <UserSearchSheet visible={araniyor} onClose={() => setAraniyor(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  yan: { width: 330, flexShrink: 0, gap: 18, ...({ position: 'sticky', top: 20 } as object) },
  ara: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: TON.kart,
  },
  araMetni: { color: TON.ikincil, fontSize: 16, fontWeight: '600' },
  kutu: { borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', backgroundColor: TON.kart, paddingVertical: 14, overflow: 'hidden' },
  ust: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 8 },
  baslik: { color: TON.parlak, fontSize: 18, fontWeight: '700' },
  tumu: { color: TON.sakin, fontSize: 14.5, fontWeight: '600' },
  satir: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 8 },
  afis: { width: 44, height: 66, borderRadius: 6, overflow: 'hidden', backgroundColor: MOBILE_PALETTE.raised },
  yazi: { flex: 1, minWidth: 0, gap: 3 },
  ad: { color: TON.parlak, fontSize: 16, fontWeight: '600' },
  bolum: { color: TON.sakin, fontSize: 15, fontWeight: '600' },
});
