import React from 'react';
import { StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import SekmeSecici, { type SekmeSecenegi } from './SekmeSecici';

export type SearchTabType = 'show' | 'movie';

/** Trakt araması sayfa başına en fazla 10 sonuç döndürür (services/api/search.ts
 *  limit vermiyor → Trakt varsayılanı 10): 10 gelirse daha fazlası olabilir. */
const ARAMA_SAYFA_SINIRI = 10;
export function sonucSayisiMetni(n: number): string {
  return n >= ARAMA_SAYFA_SINIRI ? `${ARAMA_SAYFA_SINIRI}+` : String(n);
}

/** Aramada sekme başına sonuç sayısı: «Diziler (3)». Verilmeyen sekmede sayı yok. */
export type SearchTabCounts = Partial<Record<SearchTabType, number>>;

export function searchTabOptions(t: TFunction, sayilar?: SearchTabCounts): SekmeSecenegi<SearchTabType>[] {
  const etiket = (key: SearchTabType, ad: string) => {
    const n = sayilar?.[key];
    return n === undefined ? ad : `${ad} (${sonucSayisiMetni(n)})`;
  };
  return [
    { key: 'show', label: etiket('show', t('navigation:shows')) },
    { key: 'movie', label: etiket('movie', t('navigation:movies')) },
  ];
}

interface SearchTabsProps {
  activeTab: SearchTabType;
  onTabChange: (tab: SearchTabType) => void;
  style?: StyleProp<ViewStyle>;
  sayilar?: SearchTabCounts;
}

// Keşfet ve gönderi medya seçicisindeki «Diziler · Filmler» ayrımı; görünüm
// ortak `SekmeSecici`'den (alt çizgi, v1.0.4 UI).
export default function SearchTabs({ activeTab, onTabChange, style, sayilar }: SearchTabsProps) {
  const { t } = useTranslation('navigation');
  return (
    <SekmeSecici<SearchTabType>
      style={[styles.bosluk, style]}
      secenekler={searchTabOptions(t, sayilar)}
      secili={activeTab}
      onSec={onTabChange}
    />
  );
}

const styles = StyleSheet.create({
  bosluk: {
    marginBottom: 12,
  },
});
