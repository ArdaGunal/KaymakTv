import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { yerelEtiket } from '../../locales/diller';

interface SettingsSectionProps {
  title?: string;
  footerText?: string;
  /** Verilirse `footerText` yerine çizilir (ör. `OkunamadiNotu`). */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function SettingsSection({ title, footerText, footer, children }: SettingsSectionProps) {
  const { i18n } = useTranslation();
  return (
    <View style={styles.section}>
      {title && <Text style={styles.sectionTitle}>{title.toLocaleUpperCase(yerelEtiket(i18n.language))}</Text>}
      <View style={styles.sectionCard}>{children}</View>
      {footer || (footerText && <Text style={styles.footerText}>{footerText}</Text>)}
    </View>
  );
}

export function SettingsSectionDivider() {
  return <View style={styles.rowDivider} />;
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: nativeColor('muted', '#8c90a0'),
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  sectionCard: {
    backgroundColor: nativeColor('surface', '#15222E'),
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: nativeColor('border', '#263B4F'),
  },
  rowDivider: {
    height: 1,
    backgroundColor: nativeColor('raised', '#1D2C3A'),
    marginLeft: 54,
  },
  footerText: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 12,
    lineHeight: 16,
    marginTop: 6,
    paddingHorizontal: 4,
  },
});
