import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, usePathname, useRootNavigationState, useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Compass, Film, Tv, User, Users } from '../icons';
import { useDetailLayout } from '../../hooks/useDetailLayout';
import { rozetMetni, useProfilRozeti } from '../../hooks/useProfilRozeti';
import { sekmelerArkadaMi, sekmelerdeMi, sekmeSeciliMi, sekmeYolu, ustCubukGorunurMu } from '../../utils/sekmeYolu';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import MasaustuStili, { isaret } from './MasaustuStili';
import { SAYFA_GENISLIGI, SAYFA_KENARI, UST_CUBUK } from './olculer';

const SEKMELER = [
  { ad: 'shows', Simge: Tv, yol: '/shows' },
  { ad: 'movies', Simge: Film, yol: '/movies' },
  { ad: 'feed', Simge: Users, yol: '/feed' },
  { ad: 'explore', Simge: Compass, yol: '/explore' },
  { ad: 'profile', Simge: User, yol: '/profile' },
] as const;

/** Masaüstü webin (≥1024) sabit üst çubuğu. Kök yerleşimde durur, detay sayfalarında da görünür. */
export default function UstCubuk() {
  const { isDesktopWeb } = useDetailLayout();
  const segments = useSegments();
  const gezinti = useRootNavigationState();
  return isDesktopWeb && ustCubukGorunurMu(segments) ? <Cubuk listeyeDon={!sekmelerdeMi(segments) && sekmelerArkadaMi(gezinti)} /> : null;
}

function Cubuk({ listeyeDon }: { listeyeDon: boolean }) {
  const { t } = useTranslation('navigation');
  const etkin = sekmeYolu(usePathname());
  const rozet = rozetMetni(useProfilRozeti());

  return (
    <View style={styles.cubuk} role="banner" {...isaret({ ktMasaustu: '' })}>
      <MasaustuStili />
      <View style={styles.ic} role="navigation" aria-label={t('anaMenu')}>
        <Text style={styles.logo}>KAYMAK</Text>
        {SEKMELER.map(({ ad, Simge, yol }) => {
          const secili = sekmeSeciliMi(etkin, yol);
          const profil = ad === 'profile';
          return (
            // Listeden girilen detayda `dismissTo`: açık duran listeye dönülür, ikinci kopyası açılmaz.
            // Sekmeler arasında düz geçiş: sekme gezgini bu eylemi tanımıyor, tıklama boşa giderdi.
            // Doğrudan bağlantıyla açılan sayfada da düz: `dismissTo` sayfanın yerine geçer, «geri» siteden çıkarırdı.
            <Link key={ad} href={yol} dismissTo={listeyeDon} asChild>
              <Pressable
                style={StyleSheet.flatten([styles.sekme, profil && styles.profil])}
                role="link"
                aria-current={secili ? 'page' : undefined}
                aria-label={profil && rozet !== undefined ? t('profilRozeti', { sayi: rozet }) : t(ad)}
                {...isaret({ ktMenu: '' })}
              >
                <Simge size={24} color="currentColor" strokeWidth={secili ? 2.2 : 1.9} />
                <Text style={styles.ad}>{t(ad)}</Text>
                {profil && rozet !== undefined && (
                  <View style={styles.rozet}><Text style={styles.rozetMetni}>{rozet}</Text></View>
                )}
                {secili && <View style={[styles.cizgi, profil && styles.cizgiProfil]} />}
              </Pressable>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cubuk: {
    height: UST_CUBUK,
    backgroundColor: MOBILE_PALETTE.background,
    borderBottomWidth: 1,
    borderBottomColor: MOBILE_PALETTE.border,
    // Detay sayfasının sabit arka plan görseli çubuğun altında kalsın.
    zIndex: 20,
  },
  ic: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    width: '100%',
    maxWidth: SAYFA_GENISLIGI,
    alignSelf: 'center',
    paddingHorizontal: SAYFA_KENARI,
  },
  logo: { color: MOBILE_PALETTE.text, fontSize: 24, fontWeight: '700', letterSpacing: 2, alignSelf: 'center', marginRight: 40 },
  sekme: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, position: 'relative' },
  profil: { marginLeft: 'auto', paddingRight: 0 },
  ad: { color: 'inherit', fontSize: 17, fontWeight: '600' },
  cizgi: { position: 'absolute', left: 18, right: 18, bottom: -1, height: 3, borderRadius: 2, backgroundColor: MOBILE_PALETTE.steel },
  cizgiProfil: { right: 0 },
  rozet: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ef4444' },
  rozetMetni: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
});
