import { nativeColor } from '../constants/mobilePalette';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, StatusBar, TouchableOpacity, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAppBack } from '../hooks/useAppBack';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from '../components/icons';
import { useTranslation } from 'react-i18next';
import { gosterilenTakipci } from '../utils/gosterilenTakipci';

import ProfileHeader from '../components/profile/ProfileHeader';
import ProfileHeaderSkeleton from '../components/profile/ProfileHeaderSkeleton';
import ProfilSayfalari from '../components/profile/ProfilSayfalari';
import RafIskeleti from '../components/profile/RafIskeleti';
import { SECTION_PADDING_H } from '../components/profile/profileMetrics';
import AkisKartSatiri from '../features/feed/components/AkisKartSatiri';
import FeedSkeleton from '../features/feed/components/FeedSkeleton';
import ProfilMenusu from '../features/publicProfile/components/ProfilMenusu';
import ProfilOzeti from '../features/publicProfile/components/ProfilOzeti';
import ProfilIzledikleri, { type IzlenenTuru } from '../features/publicProfile/components/ProfilIzledikleri';
import MisafirNotu from '../features/publicProfile/components/MisafirNotu';
import ProfilBosNotu from '../features/publicProfile/components/ProfilBosNotu';
import BlockedProfileLock from '../features/feed/components/BlockedProfileLock';
import PrivateProfileLock from '../features/publicProfile/components/PrivateProfileLock';
import ReportContentModal from '../features/feed/components/ReportContentModal';
import { useMisafirProfil } from '../features/publicProfile/hooks/useMisafirProfil';
import { usePublicProfileIdentity } from '../features/publicProfile/hooks/usePublicProfileIdentity';
import { useAkisSayfasi } from '../features/feed/hooks/useAkisSayfasi';
import { FeedListFooter, FeedRetryBanner } from '../features/feed/components/FeedListStates';
import { useBaskasininIzledikleri } from '../features/publicProfile/hooks/useBaskasininIzledikleri';
import { useFollowState } from '../hooks/useFollowState';
import { useKaymakListeleri } from '../hooks/useKaymakListeleri';
import { useBlockState } from '../features/feed/hooks/useBlockState';
import { useFollowStore } from '../store/followStore';
import { useAuth } from '../context/AuthContext';
import { useKendiProfilineYonlendir } from '../hooks/useKendiProfilineYonlendir';

type ProfilSekmesi = 'summary' | 'activity' | 'watched';

// Başkasının profili (v1.0.4 UI): Özet · Aktiviteler · İzlenenler. Sayfa düzeni
// ve kaydırma kendi profilimle AYNI bileşenden (`ProfilSayfalari`); bu dosya
// yalnız veriyi sekmelere dağıtır. Aktiviteler salt okunur: başkasının kaydı
// buradan silinemez (`onDelete` verilmez).
//
// app/(protected)/user/[slug].tsx (native) VE [slug].web.tsx'in dar ekran
// (mobil genişlikte web tarayıcı) dalı BURAYI kullanıyor — screens/ProfileMobile.tsx
// ile aynı desen (bkz. app/(protected)/(tabs)/profile.web.tsx'in `!isDesktop`
// dalı). `useLocalSearchParams` route dosyası olmayan bir bileşenden
// çağrılsa da sorunsuz çalışır — expo-router context'i ağaçta her yerden erişilir.
export default function PublicProfileMobile() {
  const { slug: rawSlug } = useLocalSearchParams();
  const slug = (Array.isArray(rawSlug) ? rawSlug[0] : rawSlug) ?? null;
  const router = useRouter();
  const handleBack = useAppBack();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation(['feed', 'media', 'common']);
  /** Kullanıcının seçtiği sekme; `null` = henüz dokunmadı, varsayılan geçerli. */
  const [secim, setSecim] = useState<ProfilSekmesi | null>(null);
  const [aktiviteIstendi, setAktiviteIstendi] = useState(false);
  const [yenileniyor, setYenileniyor] = useState(false);
  // T4 · `043` — açıklama raporu. Yalnızca BİZİM açıklamamız, başkasının profilinde.
  const [bioRaporAcik, setBioRaporAcik] = useState(false);

  // 🪪 KİMLİK BİZDEN, ZENGİNLEŞTİRME TRAKT'TAN — gerekçe `usePublicProfileIdentity`
  // başlığında (M338). 🔴 `useFollowState`'e `kaymakProfil.userId` DIŞINDA
  // hiçbir şey verilmez: iki parametre de `string | null`, TİP SİSTEMİ yanlış
  // kimliği YAKALAMAZ (M337).
  const {
    kaymakProfil,
    profile,
    followersCount: olculenTakipci,
    takipIliskisi,
    followingCount,
    traktSlug,
    gizliKilitli,
    isLoading: isProfileLoading,
    error,
    yenile: kimligiYenile,
  } = usePublicProfileIdentity(slug);
  // M522: kendi profilime (ör. /u/<benim no>) gelirsem kendi Profil sekmeme.
  useKendiProfilineYonlendir(kaymakProfil?.kendisi);
  const { connectionState, isLoadingConnection, isFollowPending, toggleFollow } = useFollowState(
    kaymakProfil?.profile.userId ?? null,
  );
  const followersCount = gosterilenTakipci(olculenTakipci, takipIliskisi, connectionState, isLoadingConnection);
  // 🪪 Aktivite, listeler ve engelleme `users.id` ile (M339 · `BACKLOG` §F6) —
  // Google-only kullanıcıda da çalışır. ⚠️ İzledikleri hâlâ TRAKT'tan: yalnızca
  // GERÇEK `traktSlug` ile okunur, Google-only'de yerini kısa bir not alır.
  const hedefUserId = kaymakProfil?.profile.userId ?? null;
  const beniTakipEdiyor = useFollowStore((s) => !!hedefUserId && !!s.takipciler[hedefUserId]);

  // Engelleme (bkz. docs/design/FEED_SOCIAL_PLAN.md §4) — KaymakTV'ye özel.
  // `isBlockedEitherWay` true ise sekmeler yerine kilit ekranı gösterilir.
  const { accessToken, isGuest } = useAuth();
  const { misafir, girisIste } = useMisafirProfil();
  const { isBlockedEitherWay, okundu: engelOkundu } = useBlockState(hedefUserId);
  // Kendi profilimde düğme YOK — `kendisi` sunucudan geliyor (eskiden iki slug
  // karşılaştırılıyordu; Google-only'de ikisi de yoktu, düğme hiç çıkmıyordu).
  const canShowBlockButton = !!accessToken && !isGuest && !!kaymakProfil && !kaymakProfil.kendisi;
  // 🔒 §C29 (M409): gizli + takipçi değilse, engel varsa ya da engel bilgisi HENÜZ okunmadıysa
  // izleme, liste ve aktivite için HİÇ istek atılmaz (Trakt'ın açık API'si bizim gizliliği bilmiyor).
  const kilitli = gizliKilitli || isBlockedEitherWay || !engelOkundu;
  const izledikleri = useBaskasininIzledikleri(kilitli ? null : traktSlug);
  const listeRafi = useKaymakListeleri(hedefUserId, !kilitli);

  // Açılış sekmesi: gösterecek özet varsa Özet. Trakt'ı bağlı olmayan kişide özet
  // yalnız listelerden oluşur; onu bekleyip karar veririz ki sekme sonradan zıplamasın.
  const icerikBekleniyor = !engelOkundu || (!traktSlug && !listeRafi.veri && listeRafi.yukleniyor);
  const ozetBos = !traktSlug && !listeRafi.hata && !listeRafi.veri?.listeler?.length;
  const secili: ProfilSekmesi = secim ?? (ozetBos ? 'activity' : 'summary');

  const aktiviteAcik = (aktiviteIstendi || secili === 'activity') && !icerikBekleniyor;
  const aktiviteler = useAkisSayfasi(aktiviteAcik && !kilitli && hedefUserId ? { yazar: hedefUserId } : null);
  const { data: activityData, isLoading: isActivityLoading, hasError: isActivityError, refresh: refreshActivity } = aktiviteler;
  // Parmak kaydırmaya başlayınca aktiviteler istenir: sayfa oturduğunda hazır olsun.
  const aktiviteIste = useCallback((suruyor: boolean) => { if (suruyor) setAktiviteIstendi(true); }, []);
  const sekmeSec = useCallback((sekme: ProfilSekmesi) => {
    if (sekme === 'activity') setAktiviteIstendi(true);
    setSecim(sekme);
  }, []);

  const { yenile: izledikleriniYenile } = izledikleri;
  const { yenile: listeleriYenile } = listeRafi;
  const yenile = useCallback(async () => {
    setYenileniyor(true);
    try {
      await Promise.all([kimligiYenile(), izledikleriniYenile(), listeleriYenile(), refreshActivity()]);
    } finally {
      setYenileniyor(false);
    }
  }, [kimligiYenile, izledikleriniYenile, listeleriYenile, refreshActivity]);

  const tumunuAc = (tur: IzlenenTuru) => {
    if (profile) router.push({ pathname: `/user/${profile.username}/library`, params: { type: tur } });
  };

  // Başlık iki dalda kullanılıyor: normal listenin `ListHeaderComponent`'i ve
  // gizli hesap kilidinin üstü (§C29, M409).
  const profilBasligi = profile ? (
    <ProfileHeader
      profile={profile}
      kaymakNo={kaymakProfil?.profile.kaymakNo}
      followersCount={followersCount}
      followingCount={followingCount}
      isOwnProfile={false}
      connectionState={connectionState}
      isFollowPending={isFollowPending}
      isLoadingConnection={isLoadingConnection}
      beniTakipEdiyor={beniTakipEdiyor}
      onPressAction={girisIste(toggleFollow, 'misafirTakip')}
      onPressFollowers={girisIste(() => {
        router.push({ pathname: `/user/${profile.username}/network`, params: { type: 'followers' } });
      }, 'misafirAg')}
      onPressFollowing={girisIste(() => {
        router.push({ pathname: `/user/${profile.username}/network`, params: { type: 'following' } });
      }, 'misafirAg')}
    />
  ) : null;

  const aktiviteBos = isActivityLoading || !aktiviteAcik ? (
    <View style={styles.kart}><FeedSkeleton /></View>
  ) : isActivityError ? (
    // «Henüz aktivite yok» ile «yüklenemedi» ayrı durumlar (AI_RULES § Sessiz başarısızlık YASAKTIR).
    <ProfilBosNotu
      baslik={t('feed:publicProfileActivityErrorTitle', 'Aktiviteler Yüklenemedi')}
      metin={t('feed:publicProfileActivityErrorText', 'Bağlantını kontrol edip tekrar dene.')}
      onTekrar={refreshActivity}
    />
  ) : misafir ? (
    <MisafirNotu konu="misafirAktivite" />
  ) : (
    <ProfilBosNotu
      baslik={t('feed:publicProfileEmptyTitle', 'Henüz aktivite yok')}
      metin={t('feed:publicProfileEmptyText', 'Bu kullanıcı henüz bir şey izlemedi veya puanlamadı.')}
    />
  );

  return (
    <LinearGradient colors={[nativeColor('surface', '#0F172A'), nativeColor('background', '#0B1120')]} style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={[styles.header, { paddingTop: insets.top || 20 }]}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.iconBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ChevronLeft color="#fff" size={26} />
        </TouchableOpacity>
        {/* 1.0.1 (2026-11-15): üst çubukta `@kullanıcı_adı` yazmıyor — hemen altındaki ad bloğunda
            zaten var. Sağda «⋮»: Profili bildir + Engelle / Engeli kaldır (Adım 4c bildirme burada). */}
        {canShowBlockButton && hedefUserId ? (
          <ProfilMenusu targetUserId={hedefUserId} onReport={() => setBioRaporAcik(true)} />
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {/* `kendisi`: Profil sekmesine yönlenirken bir an «Takip Et» görünmesin. */}
      {isProfileLoading || kaymakProfil?.kendisi ? (
        <ProfileHeaderSkeleton />
      ) : error === 'giris_gerekli' ? (
        <MisafirNotu konu="misafirProfil" />
      ) : error || !profile ? (
        <View style={styles.errorState}>
          {error === 'not_found'
            ? <Text style={styles.errorText}>{t('feed:publicProfileNotFound', 'Bu kullanıcı bulunamadı.')}</Text>
            : <ProfilBosNotu metin={t('feed:publicProfileLoadError', 'Profil yüklenemedi. Lütfen tekrar deneyin.')} onTekrar={kimligiYenile} />}
        </View>
      ) : isBlockedEitherWay ? (
        <BlockedProfileLock />
      ) : gizliKilitli ? (
        // 🔒 §C29 (M409): kilit YALNIZ sekmelerin yerine — başlık (fotoğraf,
        // @ad, takipçi sayıları, istek düğmesi) görünür kalır. Kullanıcı:
        // *"kullanıcı adı, takipçi sayısı ve profil fotosu gösterilsin."*
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
          {profilBasligi}
          <PrivateProfileLock />
        </ScrollView>
      ) : icerikBekleniyor ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.bekleme}>
          {profilBasligi}
          <RafIskeleti />
        </ScrollView>
      ) : (
        <ProfilSayfalari<ProfilSekmesi>
          sekmeler={[
            { key: 'summary', label: t('media:profileSummaryTab', 'Özet') },
            { key: 'activity', label: t('media:profileActivityTab', 'Aktiviteler') },
            { key: 'watched', label: t('media:profileWatchedTab') },
          ]}
          secili={secili}
          onSec={sekmeSec}
          ust={profilBasligi!}
          sayfalar={{
            summary: { icerik: <ProfilOzeti misafir={misafir} izledikleri={izledikleri} listeRafi={listeRafi} onOrtaklar={() => tumunuAc('ortak')} /> },
            activity: {
              onScroll: aktiviteler.onScroll,
              liste: {
                data: activityData,
                anahtar: (kart) => kart.id,
                ciz: (kart) => <View style={styles.kart}><AkisKartSatiri kart={kart} /></View>,
                bos: aktiviteBos,
                alt: (
                  <>
                    {isActivityError && activityData.length > 0 && <FeedRetryBanner profil onRetry={refreshActivity} />}
                    <FeedListFooter isLoadingMore={aktiviteler.isLoadingMore} loadMoreFailed={aktiviteler.loadMoreFailed}
                      hasMore={aktiviteler.hasMore} hasData={activityData.length > 0} onRetryLoadMore={aktiviteler.retryLoadMore} />
                  </>
                ),
              },
            },
            watched: { icerik: misafir ? <MisafirNotu konu="misafirIzledikleri" /> : <ProfilIzledikleri izledikleri={izledikleri} onTumu={tumunuAc} /> },
          }}
          onKaydirma={aktiviteIste}
          altBosluk={insets.bottom + 40}
          yenileniyor={yenileniyor}
          onYenile={yenile}
        />
      )}
      {hedefUserId && (
        <ReportContentModal
          visible={bioRaporAcik}
          targetType="user_bio"
          targetId={hedefUserId}
          onClose={() => setBioRaporAcik(false)}
        />
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  iconBtn: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  headerSpacer: {
    width: 40,
  },
  kart: {
    paddingHorizontal: SECTION_PADDING_H,
  },
  bekleme: {
    paddingTop: 6,
  },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  errorText: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 14,
    textAlign: 'center',
  },
});
