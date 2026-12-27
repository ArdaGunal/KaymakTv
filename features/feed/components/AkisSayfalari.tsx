import React, { useCallback, useMemo, useRef } from 'react';
import { FlatList, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from '../../../components/icons';
import KaydirmaliSekmeler from '../../../components/KaydirmaliSekmeler';
import { MOBILE_PALETTE } from '../../../constants/mobilePalette';
import { BOS_AKIS_LISTESI, useFeedStore } from '../store/feedStore';
import AkisSayfasi, { type EtkinSayfa } from './AkisSayfasi';
import TakipDavetKarti from './TakipDavetKarti';
import { FeedRetryBanner } from './FeedListStates';
import type { AkisSekmesi } from '../services/akisOku';
import type { FeedItem } from '../types';
import { ikiBolumBirlestir } from '../utils/ikiBolumBirlestir';

// Akış: «Takip Ettiklerim · Topluluk» yan yana iki sayfa (v1.0.4 UI, kullanıcı
// isteği 2026-12-21). Kaydırma kuralları ortak `KaydirmaliSekmeler`'de.
// Veri `useAkisSayfasi` ile YALNIZ seçili sekme için çekilir (canlı bağlantı
// tek); öteki sayfa depodaki (feedStore) kartları gösterir, yeniden istek
// atmaz — dönünce zorla yenilenmez.

export interface AkisVerisi extends EtkinSayfa {
  data: FeedItem[];
  isLoading: boolean;
  kilitli: boolean;
  guncellemeVar: boolean;
  deleteActivity: (kart: FeedItem) => Promise<unknown>;
}

interface AkisSayfalariProps {
  secili: AkisSekmesi;
  onSekmeDegisti: (sekme: AkisSekmesi) => void;
  akis: AkisVerisi;
  isGuest: boolean;
  ustBilesen?: React.ReactElement | null;
}

export default function AkisSayfalari({ secili, onSekmeDegisti, akis, isGuest, ustBilesen }: AkisSayfalariProps) {
  const { t } = useTranslation('feed');
  const listeler = useRef<Partial<Record<AkisSekmesi, FlatList<FeedItem> | null>>>({});
  const digerSekme: AkisSekmesi = secili === 'takip' ? 'kesfet' : 'takip';
  const digerListe = useFeedStore((s) => s.listeler[digerSekme] ?? BOS_AKIS_LISTESI);
  // Seçili sekme `useAkisSayfasi`'nden birleşik gelir; öteki sayfa da aynı gösterimle (AKIS-IKI-BOLUM).
  const digerKartlar = useMemo(() => ikiBolumBirlestir(digerListe.kartlar), [digerListe.kartlar]);

  const { width } = useWindowDimensions();
  const masaustuWeb = Platform.OS === 'web' && width >= 768;

  const basaDonVeYenile = useCallback(() => {
    listeler.current[secili]?.scrollToOffset({ offset: 0, animated: true });
    akis.refresh();
  }, [secili, akis]);

  const toplulugaGec = useCallback(() => onSekmeDegisti('kesfet'), [onSekmeDegisti]);

  const sayfa = (sekme: AkisSekmesi) => {
    const aktif = sekme === secili;
    const kilitli = isGuest && sekme === 'takip';
    const kartlar = aktif ? akis.data : digerKartlar;
    return (
      <AkisSayfasi
        sekme={sekme}
        kartlar={kartlar}
        yukleniyor={aktif ? akis.isLoading : !kilitli && digerListe.kaynak === 'yok'}
        kilitli={aktif ? akis.kilitli : kilitli}
        etkin={aktif ? akis : undefined}
        ustBilesen={
          <>
            {ustBilesen}
            {sekme === 'takip' && !kilitli && !masaustuWeb && kartlar.length > 0 ? <TakipDavetKarti onTopluluk={toplulugaGec} /> : null}
            {aktif && akis.hasError && akis.data.length > 0 ? <FeedRetryBanner onRetry={akis.refresh} /> : null}
          </>
        }
        onDelete={akis.deleteActivity}
        onTopluluk={toplulugaGec}
        listRef={(r) => { listeler.current[sekme] = r; }}
      />
    );
  };

  return (
    <KaydirmaliSekmeler<AkisSekmesi>
      seciciStyle={styles.secici}
      secenekler={[
        { key: 'takip', label: t('tabFollowing') },
        { key: 'kesfet', label: t('tabDiscover') },
      ]}
      secili={secili}
      onSec={onSekmeDegisti}
      renderSayfa={sayfa}
      ustKatman={akis.guncellemeVar ? (
        <TouchableOpacity style={styles.yeniHap} onPress={basaDonVeYenile} activeOpacity={0.85}>
          <ArrowUp size={14} color={MOBILE_PALETTE.background} />
          <Text style={styles.yeniHapMetni}>{t('newUpdates')}</Text>
        </TouchableOpacity>
      ) : null}
    />
  );
}

const styles = StyleSheet.create({
  secici: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  // Listenin ÜSTÜNDE süzülür, yer kaplamaz (eskiden kendi satırını itiyordu).
  yeniHap: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 100,
    backgroundColor: MOBILE_PALETTE.steel,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
    zIndex: 20,
  },
  yeniHapMetni: {
    color: MOBILE_PALETTE.background,
    fontSize: 13,
    fontWeight: '800',
  },
});
