import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from '../icons';
import { MOBILE_PALETTE } from '../../constants/mobilePalette';
import { isaret } from './MasaustuStili';

/** Uzun listede sağ altta duran «yukarı çık» düğmesi. */
export default function YukariCik({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation('navigation');
  return (
    <Pressable role="button" aria-label={t('yukariCik')} {...isaret({ ktOk: '' })} style={styles.dugme} onPress={onPress}>
      <ArrowUp size={24} color={MOBILE_PALETTE.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dugme: {
    position: 'absolute',
    right: 34,
    bottom: 28,
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: MOBILE_PALETTE.raised,
    borderWidth: 1,
    borderColor: '#3A5266',
  },
});
