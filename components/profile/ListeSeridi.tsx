import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../constants/mobilePalette';
import type { ListeOzeti } from '../../services/api/kaymakListeler';
import { List as ListIcon } from '../icons';
import ListCard, { LISTE_KARTI_GENISLIGI } from './ListCard';
import SectionHeader from './SectionHeader';
import { SECTION_PADDING_H, SECTION_SPACING, seritKayar } from './profileMetrics';

interface ListeSeridiProps {
  baslik: string;
  listeler: readonly ListeOzeti[];
  sayi?: number;
  onTumu?: () => void;
  /** Liste yokken başlığın altında çizilen (yükleniyor, hata, boş kart). */
  bos?: React.ReactElement | null;
}

/** Profildeki liste rafı: kendi profilim ve başkasının profili aynı şeridi çizer. */
export default function ListeSeridi({ baslik, listeler, sayi, onTumu, bos = null }: ListeSeridiProps) {
  const { t } = useTranslation('media');
  const renk = nativeColor('steel', '#60a5fa');
  return (
    <View style={styles.bolum}>
      <SectionHeader
        title={baslik}
        icon={<ListIcon size={14} color={renk} />}
        iconTint={renk}
        count={sayi}
        seeAllLabel={t('seeAll', 'Tümü')}
        onSeeAll={onTumu}
      />
      {listeler.length > 0 ? (
        <ScrollView
          horizontal
          nestedScrollEnabled={seritKayar(listeler.length, LISTE_KARTI_GENISLIGI)}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.icerik}
        >
          {listeler.map((liste) => <ListCard key={String(liste.id)} data={liste} />)}
        </ScrollView>
      ) : bos}
    </View>
  );
}

const styles = StyleSheet.create({
  bolum: { marginBottom: SECTION_SPACING },
  icerik: { paddingHorizontal: SECTION_PADDING_H, paddingBottom: 4 },
});
