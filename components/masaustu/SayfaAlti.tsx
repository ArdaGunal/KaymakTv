import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { INSTAGRAM_URL, TIKTOK_URL } from '../public/download/baglantilar';
import { ILETISIM_EPOSTA } from '../../utils/constants';
import { isaret } from './MasaustuStili';
import { KAYDIRMA_ENI, TON } from './olculer';

/** Masaüstü sayfalarının altı. Sonu gelmeyen listelerde (Keşfet, Akış) konmaz. */
export default function SayfaAlti() {
  const { t } = useTranslation(['common', 'navigation']);
  const baglantilar: [string, string, boolean?][] = [
    [t('navigation:uygulamayiIndir'), '/download'],
    [t('welcomePrivacy'), '/gizlilik'],
    [t('welcomeTerms'), '/kullanim-kosullari'],
    [t('welcomeRules'), '/topluluk-kurallari'],
    [t('navigation:destek'), `mailto:${ILETISIM_EPOSTA}`],
    ['Instagram', INSTAGRAM_URL, true],
    ['TikTok', TIKTOK_URL, true],
  ];
  return (
    <View role="contentinfo" style={styles.alt}>
      <Text style={styles.marka}>KaymakTV</Text>
      {baglantilar.map(([ad, adres, yeniSekme]) => (
        <Link key={adres} href={adres as Href} push={adres.startsWith('/')} target={yeniSekme ? '_blank' : undefined} rel={yeniSekme ? 'noopener noreferrer' : undefined} asChild>
          <Pressable role="link"><Text {...isaret({ ktBaglanti: '' })} style={styles.baglanti}>{ad}</Text></Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  alt: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 28,
    rowGap: 10,
    marginTop: 'auto',
    paddingVertical: 30,
    // Zemin sayfanın iki kenarına kadar uzanır.
    ...({
      boxShadow: `0 0 0 100vmax ${TON.cubuk}`,
      clipPath: `inset(-1px calc(-100vmax - ${KAYDIRMA_ENI}px) 0 -100vmax)`,
    } as object),
    backgroundColor: TON.cubuk,
  },
  marka: { color: TON.ikincil, fontSize: 15.5, fontWeight: '700', marginRight: 'auto' },
  baglanti: { color: TON.sakin, fontSize: 15 },
});
