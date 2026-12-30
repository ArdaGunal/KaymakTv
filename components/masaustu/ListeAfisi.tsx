import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ListeOzeti } from '../../services/api/kaymakListeler';
import ListeKapak from '../lists/ListeKapak';
import ListeMetni from '../lists/ListeMetni';
import { KENAR_YUZEYI } from '../tracking/KartKaymasiWeb';
import { isaret } from './MasaustuStili';
import { kartEni, TON, useKartSutunu } from './olculer';

/** Profildeki liste kartı: kapak, altında ad ve «N yapım». */
export default function ListeAfisi({ liste }: { liste: ListeOzeti }) {
  const { t } = useTranslation('media');
  const sutun = useKartSutunu();
  const en = kartEni(useWindowDimensions().width, sutun);
  const adet = t('yapimSayisi', { count: liste.oge_sayisi });
  return (
    <View {...isaret({ ktKart: '' })}>
      <Link href={{ pathname: '/list/[id]', params: { id: liste.id } }} push asChild>
        <Pressable role="link" aria-label={`${liste.ad}, ${adet}`}>
          <View {...KENAR_YUZEYI} style={styles.kapak}>
            <ListeKapak kapaklar={liste.kapaklar ?? []} genislik={en} yukseklik={Math.round(en * 0.66)} gizli={liste.gizlilik !== 'herkes'} gizliEtiketi={t('listeGizli')} />
          </View>
          <ListeMetni style={styles.ad} numberOfLines={1}>{liste.ad}</ListeMetni>
          <Text style={styles.adet} numberOfLines={1}>{adet}</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  kapak: { borderRadius: 12, overflow: 'hidden' },
  ad: { color: TON.parlak, fontSize: 17, fontWeight: '600', lineHeight: 23, marginTop: 10 },
  adet: { color: TON.sakin, fontSize: 15, lineHeight: 21 },
});
