import React from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import SekmeSecici, { type SekmeSecenegi } from '../SekmeSecici';

export type ProfileTabKey = 'summary' | 'activity';

interface ProfileTabsProps {
  activeTab: ProfileTabKey;
  onChange: (tab: ProfileTabKey) => void;
}

export function useProfilSekmeleri(): SekmeSecenegi<ProfileTabKey>[] {
  const { t } = useTranslation('media');
  return [
    { key: 'summary', label: t('profileSummaryTab', 'Özet') },
    { key: 'activity', label: t('profileActivityTab', 'Aktiviteler') },
  ];
}

// Masaüstü profilinin seçicisi; telefonda `ProfilSayfalari` kendi çizer. Görünüm ortak `SekmeSecici`'den.
export default function ProfileTabs({ activeTab, onChange }: ProfileTabsProps) {
  return (
    <SekmeSecici<ProfileTabKey>
      style={styles.bosluk}
      secenekler={useProfilSekmeleri()}
      secili={activeTab}
      onSec={onChange}
    />
  );
}

const styles = StyleSheet.create({
  bosluk: {
    marginBottom: 14,
  },
});
