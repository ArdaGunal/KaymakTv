import { nativeColor } from '../../constants/mobilePalette';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign } from '../icons';
import EditProfileModal from '../modals/EditProfileModal';
import SettingsRow from './SettingsRow';
import { SettingsSectionDivider } from './SettingsSection';
import { useAuth } from '../../context/AuthContext';
import { useMyProfile } from '../../hooks/useMyProfile';

/**
 * `account.tsx`'in "Kullanıcı Adı" satırı + düzenleme modalı — Madde 227'de
 * eklendiğinde `account.tsx`'i 497→529 satıra çıkarmıştı (AI_RULES §1),
 * kullanıcı onayıyla ayrı bir bileşene taşındı. Tamamen kendi kendine
 * yeterli (`useAuth`/`useMyProfile`'ı kendi çağırıyor) — `account.tsx`
 * tarafında tek satırlık bir `<ProfileUsernameSection />` yeterli, prop
 * geçirmeye gerek yok. v1.0.4 UI: kendi bölümü yok, «Hesap» bölümünün ilk
 * satırıdır (altındaki ayraçla birlikte).
 *
 * ==========================================================================
 * 🔴 "HAKKIMDA" BURADAN TAŞINDI (2026-09-15) — artık "Profili Düzenle"de
 * ==========================================================================
 * §C15 kapsamında bio satırı kısa bir süre burada durdu ve Trakt'lı
 * kullanıcıya da açıldı. Kullanıcı cihazda deneyip şunu söyledi:
 * *"ayarlar yerine profili düzenle seçeneğinde olması daha mantıklı."*
 * → Satır `screens/EditProfileMobile.tsx`'e taşındı; profil bilgisi profil
 * ekranında düzenleniyor.
 *
 * ➡️ Geriye YALNIZCA kullanıcı adı kaldı. M492 (2026-10-12): K2 kalktı — Trakt'lı
 * hesap da bizim isim sistemimizi kullanır ve adını değiştirebilir (kullanıcı:
 * «trakt a bağlı olmadan bizim sistemdeki ismi kullansınlar»). Sağlayıcı kapısı yok.
 *
 * 📌 Not: §C12'den (M331) sonra `verifyTraktCaller` var olan satırın
 * `username`'ine DOKUNMUYOR, yani eski *"bir sonraki girişte sessizce eski
 * hâline döner"* gerekçesi teknik olarak geçerliliğini yitirdi. Adı Trakt'lı
 * hesaba açmak yine de ayrı bir ÜRÜN kararı — bilinçli olarak yapılmadı.
 */
export default function ProfileUsernameSection() {
  const { t } = useTranslation(['settings']);
  const { isGuest, accessToken } = useAuth();
  const { profile, okunamadi, yenidenDene, setProfile } = useMyProfile();
  const [editModalVisible, setEditModalVisible] = useState(false);

  // Satır profil gelmeden de çizilir; yoksa gelince altındaki her şey bir satır
  // aşağı kayar (kullanıcı bulgusu, 2026-12-22). Ad gelene kadar boş durur; okunamazsa
  // bunu söyler ve dokununca yeniden dener.
  if (isGuest || !accessToken) return null;

  return (
    <>
      <SettingsRow
        icon={<AtSign size={20} color={nativeColor('steel', "#60a5fa")} />}
        label={t('settings:usernameRowLabel', 'Kullanıcı Adı')}
        value={okunamadi ? t('settings:okunamadi') : profile?.username}
        showChevron={!okunamadi}
        onPress={okunamadi ? yenidenDene : profile ? () => setEditModalVisible(true) : undefined}
      />
      <SettingsSectionDivider />

      {profile && (
        <EditProfileModal
          visible={editModalVisible}
          onClose={() => setEditModalVisible(false)}
          currentUsername={profile.username}
          usernameUpdatedAt={profile.usernameUpdatedAt}
          onSaved={(username) =>
            setProfile((prev) => (prev ? { ...prev, username, usernameUpdatedAt: new Date().toISOString() } : prev))
          }
        />
      )}
    </>
  );
}
