import React from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import KaydirmaliSekmeler from '../KaydirmaliSekmeler';
import KutuphaneUstu from './KutuphaneUstu';

// Diziler ve Filmler: başlık + «İzleme Listesi · Yaklaşanlar» + yan yana iki
// sayfa; telefonda sağa/sola kaydırarak geçilir (v1.0.4 UI, kullanıcı isteği
// 2026-12-22). Kaydırma kuralları Akış ve Keşfet'le ortak `KaydirmaliSekmeler`de.
// İki sayfa da hep bağlı kalır: dönünce liste kaldığı yerdedir.

export type KutuphaneSekmesi = 'izleme' | 'yaklasan';

interface KutuphaneSayfalariProps {
  baslik: string;
  secili: string;
  onSec: (sekme: string) => void;
  /** Seçicinin hemen altında, sayfalarla birlikte kaymayan bant (Trakt aktarımı). */
  bant?: React.ReactNode;
  izleme: React.ReactElement;
  yaklasan: React.ReactElement;
  onKaydirma?: (suruyor: boolean) => void;
}

export default function KutuphaneSayfalari({ baslik, secili, onSec, bant, izleme, yaklasan, onKaydirma }: KutuphaneSayfalariProps) {
  const { t } = useTranslation('media');
  return (
    <>
      <KutuphaneUstu baslik={baslik} />
      <KaydirmaliSekmeler<KutuphaneSekmesi>
        seciciStyle={styles.secici}
        secenekler={[
          { key: 'izleme', label: t('watchlistTab') },
          { key: 'yaklasan', label: t('upcomingTab') },
        ]}
        secili={secili === 'yaklasan' ? 'yaklasan' : 'izleme'}
        onSec={onSec}
        seciciAlti={bant}
        onKaydirma={onKaydirma}
        renderSayfa={(sekme) => (sekme === 'yaklasan' ? yaklasan : izleme)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  secici: {
    marginHorizontal: 16,
  },
});
