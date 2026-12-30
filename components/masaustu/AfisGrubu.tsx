import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { kartIsareti } from '../tracking/KartKaymasiWeb';
import AfisIzgarasi from './AfisIzgarasi';
import { isaret } from './MasaustuStili';
import { SayiKutusu } from './MasaustuSayfa';
import { TON, useKartSutunu } from './olculer';

interface Props<T> {
  anahtar: string;
  baslik: string;
  liste: readonly T[];
  ciz: (oge: T) => React.ReactElement;
  /** 16:9 kartlar. */
  yatay?: boolean;
  /** Kapalıyken yana kaymak yerine alt alta şu kadar sıra durur. */
  satir?: number;
  /** «Tümünü göster» yerinde açmak yerine bu sayfaya gider (Profil rafları). */
  tumu?: Href;
  /** Başlıktaki sayı; verilmezse listenin uzunluğu. */
  sayi?: number;
}

/** «Aktif İzlenenler 14 · Tümünü göster»: sığmayan grup yana kayar ya da ilk sıraları durur; istenirse aynı sayfada tamamı açılır. */
export default function AfisGrubu<T extends { id: number | string }>({ anahtar, baslik, liste, ciz, yatay, satir, tumu, sayi = liste.length }: Props<T>) {
  const { t } = useTranslation('media');
  const [acik, setAcik] = useState(false);
  const sigmayan = liste.length > useKartSutunu(yatay) * (satir ?? 1);
  if (liste.length === 0) return null;
  return (
    <View style={styles.grup}>
      <View style={styles.ust} {...kartIsareti(`#${anahtar}`)}>
        <Text style={styles.baslik} role="heading" aria-level={2}>{baslik}</Text>
        <SayiKutusu sayi={sayi} />
        {tumu ? (
          <Link href={tumu} push asChild>
            <Pressable role="link" style={styles.tumu}><Text {...isaret({ ktBaglanti: '' })} style={styles.tumuMetni}>{t('grupTumu')}</Text></Pressable>
          </Link>
        ) : sigmayan && (
          <Pressable role="button" aria-expanded={acik} style={styles.tumu} onPress={() => setAcik((a) => !a)}>
            <Text {...isaret({ ktBaglanti: '' })} style={styles.tumuMetni}>{t(acik ? 'grupDaralt' : 'grupTumu')}</Text>
          </Pressable>
        )}
      </View>
      <AfisIzgarasi liste={liste} ciz={ciz} yatay={yatay} kayan={!acik && !satir} satir={acik ? undefined : satir} />
    </View>
  );
}

const styles = StyleSheet.create({
  grup: { marginBottom: 40 },
  ust: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  baslik: { color: TON.parlak, fontSize: 24, fontWeight: '700' },
  tumu: { marginLeft: 'auto', paddingVertical: 6 },
  tumuMetni: { color: TON.ikincil, fontSize: 16, fontWeight: '600' },
});
