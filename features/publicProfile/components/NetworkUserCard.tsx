import { nativeColor } from '../../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import Avatar from '../../../components/Avatar';
import { Lock, Check, Clock, UserPlus } from '../../../components/icons';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { useFollowState } from '../../../hooks/useFollowState';
import type { NetworkUser } from '../../../hooks/useNetworkList';
import { profilAdSatirlari } from '../../../utils/profilAdi';

interface NetworkUserCardProps {
  /** Bu satır benim: takip düğmesi çizilmez. */
  benim?: boolean;
  user: NetworkUser;
}

/**
 * Takipçi/takip edilen listesindeki tek satır — **BİZİM** graftan
 * (Faz T · T3.3, M337).
 *
 * ⛔ ESKİDEN `UserProfileCard`'ı (Trakt profil kartı) sarıyordu ve
 * `user.ids?.slug` ile adresleniyordu. Google-only kullanıcının slug'ı YOK;
 * o kart onu hiç gösteremezdi.
 *
 * 🪪 Adres artık `username` ("EVRENSEL KAYMAK KİMLİĞİ"), takip düğmesi ise
 * `userId` ile çalışıyor — ikisi AYRI: biri kullanıcıya görünen adres, öbürü
 * iç kimlik.
 */
export default function NetworkUserCard({ user, benim = false }: NetworkUserCardProps) {
  const { t } = useTranslation('feed');
  const router = useRouter();

  // `skipFetch=true`: grafı listeyi çeken ekran zaten bir kez yükledi; her
  // kart için tekrar tetiklemek aynı isteği N kez kuyruğa alırdı.
  const { connectionState, isLoadingConnection, isFollowPending, toggleFollow } = useFollowState(
    user.userId,
    true,
  );
  const ad = profilAdSatirlari(user.displayName, user.username);


  const dugmeIcerigi = () => {
    if (isFollowPending || isLoadingConnection) {
      return <ActivityIndicator size="small" color={nativeColor('muted', "#94a3b8")} />;
    }
    if (connectionState === 'following') {
      return (
        <>
          <Check size={14} color={nativeColor('muted', "#94a3b8")} />
          <Text style={styles.dugmeMetniPasif}>{t('following', 'Takiptesin')}</Text>
        </>
      );
    }
    if (connectionState === 'pending') {
      return (
        <>
          <Clock size={14} color={nativeColor('muted', "#94a3b8")} />
          <Text style={styles.dugmeMetniPasif}>{t('requested', 'İstek gönderildi')}</Text>
        </>
      );
    }
    return (
      <>
        <UserPlus size={14} color="#fff" />
        <Text style={styles.dugmeMetni}>
          {/* 🔒 Gizli hesapta düğme "İstek Gönder" demeli — basınca doğrudan
              takip KURULMUYOR, sunucu bir istek satırı açıyor. "Takip Et"
              yazmak arayüzün yalan söylemesi olurdu. */}
          {user.isPrivate ? t('sendRequest', 'İstek Gönder') : t('follow', 'Takip Et')}
        </Text>
      </>
    );
  };

  const takipEdiliyor = connectionState !== 'none';

  return (
    <View style={styles.satir}>
      <TouchableOpacity
        style={styles.kimlik}
        activeOpacity={0.7}
        onPress={() => router.push(`/user/${user.username}`)}
      >
        <Avatar url={user.avatarUrl} ad={user.username} size={42} />
        <View style={styles.adAlani}>
          <View style={styles.adSatiri}>
            <Text style={styles.ad} numberOfLines={1}>{ad.baslik}</Text>
            {user.isPrivate && <Lock size={13} color={nativeColor('muted', "#94a3b8")} />}
          </View>
          {/* §C24 — ad benzersiz değil; farklıysa @username altında (utils/profilAdi.ts). */}
          {!!ad.altSatir && (
            <Text style={styles.kullaniciAdi} numberOfLines={1}>{ad.altSatir}</Text>
          )}
        </View>
      </TouchableOpacity>

      {/* Kimse kendini takip edemez (sunucu da reddeder): kendi satırımda düğme yok. */}
      {benim ? null : <TouchableOpacity
        style={[styles.dugme, takipEdiliyor && styles.dugmePasif]}
        onPress={toggleFollow}
        disabled={isFollowPending || isLoadingConnection}
        activeOpacity={0.8}
      >
        {dugmeIcerigi()}
      </TouchableOpacity>}
    </View>
  );
}

const styles = StyleSheet.create({
  satir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  kimlik: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  adAlani: {
    flex: 1,
  },
  adSatiri: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kullaniciAdi: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 12,
    marginTop: 1,
  },
  ad: {
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  dugme: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 118,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: nativeColor('primary', '#3b82f6'),
  },
  dugmePasif: {
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  dugmeMetni: {
    // Profildeki «Takip Et» ile aynı: koyu mavi zeminde beyaz.
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  dugmeMetniPasif: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 13,
    fontWeight: '600',
  },
});
