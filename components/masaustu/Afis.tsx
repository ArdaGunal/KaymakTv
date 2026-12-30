import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Film, Tv } from '../icons';
import MediaPoster from '../MediaPoster';
import { useEkranaYaklas } from '../../hooks/useEkranaYaklas';
import { dilKodu } from '../../locales/diller';
import { diziYatayGorseli, eldekiYatayGorsel } from '../../services/yatayGorsel';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';

/** Bu oturumda gösterilmiş görseller: kart grup değiştirip yeniden kurulunca bir an boş kalmasın. */
const gosterilen = new Set<string>();

interface Props {
  tur: 'show' | 'movie';
  tmdbId?: number;
  ad: string;
  /** Dizinin yatay (16:9) görseli; yalnız Aktif İzlenenler kartında. */
  yatay?: boolean;
}

/**
 * Masaüstü kartının görseli. Ancak kart ekrana yaklaşınca istenir: uzun listede görünmeyen
 * yüzlerce görsel sunucunun kotasını harcamasın. Görseli olmayan (ya da inmeyen) yapımda simge durur;
 * yapımın adı her kartta zaten yazılıdır.
 */
export default function Afis({ tur, tmdbId, ad, yatay = false }: Props) {
  const anahtar = `${yatay ? 'yatay' : tur}:${tmdbId}`;
  const ref = useRef<View>(null);
  const [yakin, setYakin] = useState(() => gosterilen.has(anahtar));
  useEkranaYaklas(ref, 200, () => { gosterilen.add(anahtar); setYakin(true); }, !yakin);

  const Simge = tur === 'show' ? Tv : Film;
  const yedek = <View style={styles.yedek}><Simge size={34} color={MOBILE_PALETTE.mutedDeep} strokeWidth={1.5} /></View>;
  const ortak = { type: tur, title: ad, style: styles.kap, yedek };
  return (
    <View ref={ref} style={styles.kap}>
      {!tmdbId ? yedek : !yakin ? null : yatay ? <YatayGorsel tmdbId={tmdbId} {...ortak} /> : <MediaPoster tmdbId={tmdbId} {...ortak} />}
    </View>
  );
}

function YatayGorsel({ tmdbId, ...ortak }: { tmdbId: number } & Omit<React.ComponentProps<typeof MediaPoster>, 'tmdbId'>) {
  const dil = dilKodu(useTranslation().i18n.language);
  const [gorsel, setGorsel] = useState(() => eldekiYatayGorsel(tmdbId, dil));
  useEffect(() => {
    let acik = true;
    void diziYatayGorseli(tmdbId, dil).then((url) => { if (acik) setGorsel(url); });
    return () => { acik = false; };
  }, [tmdbId, dil]);
  return gorsel === undefined ? null : <MediaPoster tmdbId={tmdbId} catalogPoster={gorsel} {...ortak} />;
}

const styles = StyleSheet.create({
  kap: { width: '100%', height: '100%' },
  yedek: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
