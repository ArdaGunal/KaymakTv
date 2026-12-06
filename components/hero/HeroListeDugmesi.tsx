import React from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { ListCheck, ListPlus } from '../icons';

export default function HeroListeDugmesi({ listede, ac, style, masaustu = false }: {
  listede: boolean;
  ac: () => void;
  style: StyleProp<ViewStyle>;
  masaustu?: boolean;
}) {
  const { t } = useTranslation('media');
  const Ikon = listede ? ListCheck : ListPlus;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(listede ? 'listedeListeleriDuzenle' : 'addToList')}
      style={[style, listede && styles.etkin]} onPress={ac} activeOpacity={0.75} hitSlop={masaustu ? undefined : 8}>
      <Ikon size={masaustu ? 17 : 16} color={listede ? MOBILE_PALETTE.text : MOBILE_PALETTE.muted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  etkin: { backgroundColor: MOBILE_PALETTE.primary, borderColor: MOBILE_PALETTE.steel },
});
