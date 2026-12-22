import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, Switch, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';

interface SettingsSwitchRowProps {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  isLoading?: boolean;
  /** Değer sunucudan okunamadı: anahtar yerine «—» (varsayılan, gerçek ayar gibi gösterilmez). */
  okunamadi?: boolean;
}

export default function SettingsSwitchRow({
  icon,
  label,
  hint,
  value,
  onValueChange,
  disabled = false,
  isLoading = false,
  okunamadi = false,
}: SettingsSwitchRowProps) {
  const { t } = useTranslation('settings');
  const anahtarGizli = isLoading || okunamadi;
  return (
    <View style={[styles.row, disabled && styles.rowDisabled]}>
      <View style={styles.iconSlot}>{icon}</View>

      <View style={styles.textWrap}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {hint ? (
          <Text style={styles.hint}>
            {hint}
          </Text>
        ) : null}
      </View>

      {/* Yüklenirken anahtar görünmez ama yerini tutar: dar gösterge metni
          başka yerden böler, anahtar gelince satır boyu değişirdi. */}
      <View>
        <Switch
          style={anahtarGizli && styles.gizli}
          importantForAccessibility={anahtarGizli ? 'no-hide-descendants' : 'auto'}
          value={value}
          onValueChange={onValueChange}
          disabled={disabled || anahtarGizli}
          trackColor={{ false: nativeColor('border', '#263044'), true: nativeColor('primary', '#3b82f6') }}
          thumbColor={nativeColor('text', "#ffffff")}
        />
        {isLoading && (
          <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={nativeColor('steel', "#5c8cf5")} />
        )}
        {!isLoading && okunamadi && (
          <View style={[StyleSheet.absoluteFill, styles.bilinmiyor]}>
            <Text style={styles.bilinmiyorMetin} accessibilityLabel={t('settings:okunamadi')}>—</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 14,
  },
  gizli: {
    opacity: 0,
  },
  bilinmiyor: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bilinmiyorMetin: {
    color: nativeColor('muted', '#8c90a0'),
    fontSize: 16,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  iconSlot: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
  },
  label: {
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  hint: {
    color: nativeColor('muted', '#8c90a0'),
    fontSize: 12.5,
    lineHeight: 17,
  },
});
