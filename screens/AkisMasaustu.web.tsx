import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ArrowUp, RefreshCw } from '../components/icons';
import SectionErrorBoundary from '../components/SectionErrorBoundary';
import AkisYani from '../components/masaustu/AkisYani';
import DevamIsareti from '../components/masaustu/DevamIsareti';
import MasaustuSayfa from '../components/masaustu/MasaustuSayfa';
import YukariCik from '../components/masaustu/YukariCik';
import { isaret } from '../components/masaustu/MasaustuStili';
import { TON } from '../components/masaustu/olculer';
import { MOBILE_PALETTE } from '../constants/mobilePalette';
import { useAuth } from '../context/AuthContext';
import AkisKartSatiri from '../features/feed/components/AkisKartSatiri';
import ComposePostBar from '../features/feed/components/ComposePostBar';
import ComposePostModal from '../features/feed/components/ComposePostModal';
import DaySeparator from '../features/feed/components/DaySeparator';
import { FeedListEmpty, FeedListFooter, FeedRetryBanner } from '../features/feed/components/FeedListStates';
import FeedSkeleton from '../features/feed/components/FeedSkeleton';
import { useAkisSayfasi } from '../features/feed/hooks/useAkisSayfasi';
import type { AkisSekmesi } from '../features/feed/services/akisOku';
import { dayLabelsFor } from '../features/feed/utils/dayLabel';
import { useSekmeYeri } from '../hooks/useSekmeYeri';

const UST_ESIGI = 8;

/** Akış · masaüstü web (≥1024): solda akış, sağda kişi arama ve sıradaki bölümler. Veri telefonla aynı kancadan. */
export default function AkisMasaustu() {
  const { t, i18n } = useTranslation(['feed', 'navigation']);
  const { accessToken, isGuest } = useAuth();
  const uye = !!accessToken && !isGuest;
  const [secim, setSecim] = useState<AkisSekmesi | null>(null);
  const sekme = secim ?? (isGuest ? 'kesfet' : 'takip');
  const akis = useAkisSayfasi(sekme, true, useIsFocused());
  const { data, refresh, isRefreshing, onUstteDegisti } = akis;
  const [yaziyor, setYaziyor] = useState(false);
  const yer = useSekmeYeri(sekme);

  const gunler = useMemo(() => dayLabelsFor(data, i18n.language, (k) => t(`feed:${k}`)), [data, i18n.language, t]);
  const topluluk = useCallback(() => setSecim('kesfet'), []);
  const yenile = () => { yer.basaDon(); void refresh(); };

  return (
    <>
      <MasaustuSayfa
        baslik={t('navigation:feed')}
        sekmeler={[{ anahtar: 'takip', ad: t('tabFollowing') }, { anahtar: 'kesfet', ad: t('tabDiscover') }]}
        secili={sekme}
        onSec={(s) => setSecim(s as AkisSekmesi)}
        sag={(
          <Pressable role="button" aria-label={t('navigation:yenile')} disabled={isRefreshing} onPress={yenile} style={[styles.yenile, isRefreshing && styles.soluk]} {...isaret({ ktMenu: '' })}>
            <RefreshCw size={20} color="currentColor" />
          </Pressable>
        )}
        kaydirmaRef={yer.ref}
        onScroll={(e) => { yer.onScroll(e); onUstteDegisti(e.nativeEvent.contentOffset.y <= UST_ESIGI); }}
        ustKatman={(
          <>
            {akis.guncellemeVar && (
              <Pressable role="button" style={styles.yeni} onPress={yenile}>
                <ArrowUp size={17} color={MOBILE_PALETTE.background} />
                <Text style={styles.yeniMetni}>{t('newUpdates')}</Text>
              </Pressable>
            )}
            {yer.asagida && <YukariCik onPress={yer.basaDon} />}
          </>
        )}
        altsiz
      >
        <View style={styles.iki}>
          <View style={styles.akis}>
            {uye && <ComposePostBar onPress={() => setYaziyor(true)} />}
            {akis.hasError && data.length > 0 && <FeedRetryBanner onRetry={refresh} />}
            {akis.isLoading ? <FeedSkeleton />
              : data.length === 0 ? <FeedListEmpty sekme={sekme} kilitli={akis.kilitli} showError={akis.hasError} onRetry={refresh} onTopluluk={topluluk} />
                : (
                  <>
                    {/* Y20: her kart kendi hata sınırında; bozuk kart sessizce atlanır, hata kaydedilir. */}
                    {data.map((kart, i) => (
                      <SectionErrorBoundary key={kart.id} label={'feed-card:' + kart.id} silent>
                        {gunler[i] ? <DaySeparator label={gunler[i]!} /> : null}
                        <AkisKartSatiri kart={kart} onDelete={akis.deleteActivity} />
                      </SectionErrorBoundary>
                    ))}
                    {!!akis.loadMore && akis.hasMore && <DevamIsareti key={`${sekme}:${data.length}`} onYaklas={akis.loadMore} />}
                    <FeedListFooter isLoadingMore={akis.isLoadingMore} loadMoreFailed={akis.loadMoreFailed} hasMore={akis.hasMore} hasData onRetryLoadMore={akis.retryLoadMore} />
                  </>
                )}
          </View>
          {uye && <AkisYani />}
        </View>
      </MasaustuSayfa>
      <ComposePostModal visible={yaziyor} onClose={() => setYaziyor(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  iki: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 36 },
  // Akış kartları telefonla ortak; masaüstünde yazıları okunur olsun diye bütün sütun büyütülür.
  akis: { flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: 900, ...({ zoom: 1.12 } as object) },
  yenile: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  soluk: { opacity: 0.4 },
  yeni: {
    position: 'absolute',
    top: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 100,
    backgroundColor: MOBILE_PALETTE.steel,
    ...({ boxShadow: '0 4px 14px rgba(0,0,0,0.35)' } as object),
  },
  yeniMetni: { color: MOBILE_PALETTE.background, fontSize: 15, fontWeight: '800' },
});
