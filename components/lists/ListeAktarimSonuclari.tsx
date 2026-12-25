import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import ListeMetni from './ListeMetni';
import type { AktarimKaydi, AktarimSatiri } from '../../services/lists/listeAktarimi';
import { KaymakListeHatasi } from '../../services/api/kaymakListeler';
import { listeHataMetni } from '../../utils/listeHataMetni';
import { nativeColor } from '../../constants/mobilePalette';

/** Kopyalanmayan öğeler yalnız varsa yazılır (K-58/6: sayısı gösterilir); sıfırlar yazılmaz. */
const ATLANANLAR = [
  ['sezon', 'media:listeAktarSezon'], ['bolum', 'media:listeAktarBolum'],
  ['kisi', 'media:listeAktarKisi'], ['diger', 'media:listeAktarDiger'],
] as const;

export default function ListeAktarimSonuclari({ kayit, kalan = '' }: { kayit: AktarimKaydi; kalan?: string }) {
  const { t } = useTranslation(['media', 'common']);
  if (!kayit.satirlar.length) return kayit.durum === 'bitti' ? <Text style={styles.durum}>{t('media:listeAktarBos')}</Text> : null;

  const durumMetni = ({ durum, sonuc, kod, sinir }: AktarimSatiri) => {
    if (durum !== 'bitti') return listeHataMetni(t, new KaymakListeHatasi(kod ?? 'bilinmeyen', { sinir }), kalan);
    if (!sonuc || sonuc.zaten) return t('media:listeAktarOnceki');
    return sonuc.tur === 'liste' ? t('media:listeAktarAlindi', { sayi: sonuc.ogeSayisi })
      : t('media:listeAktarFavori', { sayi: sonuc.favoriEklenen });
  };

  return (
    <View style={styles.kart}>
      {kayit.satirlar.map((satir, i) => {
        const { liste, durum, sonuc } = satir;
        const atlanan = sonuc?.atlanan;
        const parcalar = atlanan ? ATLANANLAR.filter(([a]) => atlanan[a] > 0).map(([a, ad]) => t(ad, { sayi: atlanan[a] })) : [];
        return (
          <View key={liste.traktListId} style={[styles.satir, i > 0 && styles.ayrac]}>
            <ListeMetni numberOfLines={2} style={styles.ad}>{liste.ad}</ListeMetni>
            <Text style={[styles.durum, durum !== 'bitti' && styles.hata]}>{durumMetni(satir)}</Text>
            {parcalar.length > 0 && (
              <Text style={styles.durum}>{t('media:listeAktarAtlanan', { ogeler: parcalar.join(', ') })}</Text>
            )}
            {!!sonuc?.eslesmeyen && (
              <Text style={styles.durum}>{t('media:listeAktarEslesmeyen', { sayi: sonuc.eslesmeyen })}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  kart: {
    backgroundColor: nativeColor('surface', '#15222E'),
    borderColor: nativeColor('border', '#263B4F'),
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  satir: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
  ayrac: { borderTopWidth: 1, borderTopColor: nativeColor('raised', '#1D2C3A') },
  ad: { color: nativeColor('text', '#f1f5f9'), fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  durum: { color: nativeColor('muted', '#8c90a0'), fontSize: 12.5, lineHeight: 17 },
  hata: { color: '#fca5a5' },
});
