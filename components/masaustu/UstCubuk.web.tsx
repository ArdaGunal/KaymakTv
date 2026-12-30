import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, usePathname, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Bell, Compass, Film, Tv, Users } from '../icons';
import Avatar from '../Avatar';
import { useAuth } from '../../context/AuthContext';
import { useDetailLayout } from '../../hooks/useDetailLayout';
import { useMyTraktProfile } from '../../hooks/useMyTraktProfile';
import { rozetMetni, useProfilRozeti } from '../../hooks/useProfilRozeti';
import { dilKodu } from '../../locales/diller';
import { useFollowStore } from '../../store/followStore';
import { sekmelerArkadaMi, sekmelerdeMi, sekmeSeciliMi, sekmeYolu, ustCubukGorunurMu } from '../../utils/sekmeYolu';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import MasaustuStili, { isaret } from './MasaustuStili';
import UstArama from './UstArama';
import { KAYDIRMA_ENI, SAYFA_GENISLIGI, SAYFA_KENARI, TON, UST_CUBUK } from './olculer';

const SEKMELER = [
  { ad: 'shows', Simge: Tv, yol: '/shows' },
  { ad: 'movies', Simge: Film, yol: '/movies' },
  { ad: 'feed', Simge: Users, yol: '/feed' },
  { ad: 'explore', Simge: Compass, yol: '/explore' },
] as const;

/** Masaüstü webin (≥1024) sabit üst çubuğu. Kök yerleşimde durur, detay sayfalarında da görünür. */
export default function UstCubuk() {
  const { isDesktopWeb } = useDetailLayout();
  const segments = useSegments();
  const gezinti = useRootNavigationState();
  const dil = dilKodu(useTranslation().i18n.language);
  // Sayfanın dili bildirilmezse tarayıcı büyük harfi İngilizce kurala göre yazar («DIZILER»).
  useEffect(() => { document.documentElement.lang = dil; }, [dil]);
  return isDesktopWeb && ustCubukGorunurMu(segments) ? <Cubuk listeyeDon={!sekmelerdeMi(segments) && sekmelerArkadaMi(gezinti)} /> : null;
}

function Cubuk({ listeyeDon }: { listeyeDon: boolean }) {
  const { t } = useTranslation(['navigation', 'common']);
  const router = useRouter();
  const etkin = sekmeYolu(usePathname());
  const { accessToken, isGuest } = useAuth();
  const uye = !!accessToken && !isGuest;
  // Oturumsuz ziyaretçiye (paylaşılan bağlantı) sekme gösterilmez: hepsi karşılamaya götürürdü.
  const icerde = uye || isGuest;

  return (
    <View style={styles.cubuk} role="banner" {...isaret({ ktMasaustu: '' })}>
      <MasaustuStili />
      <View style={styles.ic}>
        <Link href={icerde ? '/shows' : '/'} dismissTo={listeyeDon} asChild>
          <Pressable role="link" aria-label="KaymakTV" style={styles.logoKabi}><Text style={styles.logo}>KaymakTV</Text></Pressable>
        </Link>
        {icerde && (
          <View style={styles.menu} role="navigation" aria-label={t('anaMenu')}>
            {SEKMELER.map(({ ad, Simge, yol }) => {
              const secili = sekmeSeciliMi(etkin, yol);
              return (
                // Listeden girilen detayda `dismissTo`: açık duran listeye dönülür, ikinci kopyası açılmaz.
                // Sekmeler arasında düz geçiş: sekme gezgini bu eylemi tanımıyor, tıklama boşa giderdi.
                // Doğrudan bağlantıyla açılan sayfada da düz: `dismissTo` sayfanın yerine geçer, «geri» siteden çıkarırdı.
                <Link key={ad} href={yol} dismissTo={listeyeDon} asChild>
                  <Pressable style={styles.sekme} role="link" aria-current={secili ? 'page' : undefined} aria-label={t(ad)} {...isaret({ ktMenu: '' })}>
                    <Simge size={20} color="currentColor" strokeWidth={2} />
                    <Text style={styles.ad}>{t(ad)}</Text>
                  </Pressable>
                </Link>
              );
            })}
          </View>
        )}
        {icerde && <UstArama kesfette={etkin === '/explore'} onAra={() => (listeyeDon ? router.dismissTo('/explore') : router.navigate('/explore'))} />}
        {uye ? <UyeKosesi listeyeDon={listeyeDon} profilde={sekmeSeciliMi(etkin, '/profile')} /> : (
          <View style={[styles.sag, !icerde && styles.sagaYasla]}>
            <Link href="/(public)/settings" push asChild>
              <Pressable role="link" style={styles.giris} {...isaret({ ktGiris: '' })}><Text style={styles.girisMetni}>{t('common:login')}</Text></Pressable>
            </Link>
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Zil ve profil resmi. Bekleyen takip isteği sayısı diske yazılmaz; sayfa yenilenince rozet kaybolmasın
 * diye açılışta okunur (`WEB-ROZET-YENILEME`). Profil de aynı anda aynı bilgiyi ister, istek ortaktır.
 */
function UyeKosesi({ listeyeDon, profilde }: { listeyeDon: boolean; profilde: boolean }) {
  const { t } = useTranslation(['navigation', 'common']);
  const { accessToken } = useAuth();
  const { profile } = useMyTraktProfile();
  const rozet = rozetMetni(useProfilRozeti());
  const takipOku = useFollowStore((s) => s.fetchFollowGraph);
  useEffect(() => { void takipOku(true); }, [accessToken, takipOku]);

  return (
    <View style={styles.sag}>
      <Link href="/notifications" push asChild>
        <Pressable role="link" style={styles.zil} aria-label={rozet === undefined ? t('common:notifications') : t('bildirimRozeti', { sayi: rozet })} {...isaret({ ktMenu: '' })}>
          <Bell size={23} color="currentColor" strokeWidth={2} />
          {rozet !== undefined && <View style={styles.rozet}><Text style={styles.rozetMetni}>{rozet}</Text></View>}
        </Pressable>
      </Link>
      <Link href="/profile" dismissTo={listeyeDon} asChild>
        <Pressable role="link" aria-label={t('profile')} aria-current={profilde ? 'page' : undefined} style={StyleSheet.flatten([styles.profil, profilde && styles.profilSecili])} {...isaret({ ktProfil: '' })}>
          <Avatar url={profile?.images?.avatar?.full} ad={profile?.username} size={38} />
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  cubuk: {
    height: UST_CUBUK,
    paddingRight: KAYDIRMA_ENI,
    backgroundColor: TON.cubuk,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    // Detay sayfasının sabit arka plan görseli çubuğun altında kalsın.
    zIndex: 20,
  },
  ic: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    width: '100%',
    maxWidth: SAYFA_GENISLIGI,
    alignSelf: 'center',
    paddingHorizontal: SAYFA_KENARI,
  },
  logoKabi: { marginRight: 14 },
  logo: { color: TON.parlak, fontSize: 25, fontWeight: '800', letterSpacing: -0.2 },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sekme: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  ad: { color: 'inherit', fontSize: 17, fontWeight: '600' },
  sag: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sagaYasla: { marginLeft: 'auto' },
  zil: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  rozet: {
    position: 'absolute',
    top: 2,
    right: 1,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ef4444',
  },
  rozetMetni: { color: '#ffffff', fontSize: 11.5, fontWeight: '700' },
  profil: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  profilSecili: { borderColor: TON.cizgi },
  giris: { height: 42, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: MOBILE_PALETTE.primary },
  girisMetni: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});
