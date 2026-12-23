import SpoilerDugmesi, { SpoilerUyarisi } from '../../../../components/SpoilerDugmesi';
import { useSpoilerEditor } from '../../../../hooks/useSpoilerEditor';
import { nativeColor } from '../../../../constants/mobilePalette';
import React, { forwardRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Send, EyeOff } from '../../../../components/icons';

export const COMMENT_MAX_LENGTH = 500;

interface Props {
  value: string;
  onChange: (v: string) => void;
  spoiler: boolean;
  onToggleSpoiler: () => void;
  onSend: () => void;
  isSubmitting: boolean;
  error: string | null;
  autoFocus?: boolean;
  bottomInset: number;
  /** İnceleme altında kutu «yorum» değil «yanıt» der. */
  yanit?: boolean;
}

/**
 * C2 · Detay sayfasının altına sabit yorum kutusu (taslak A). Eski alttan açılan
 * yorum penceresinin (FeedCommentSheet) yerini aldı: aynı 500 karakter sınırı,
 * aynı spoiler işareti — anahtar yerine göz ikonu.
 */
const CommentComposer = forwardRef<TextInput, Props>(function CommentComposer(
  { value, onChange, spoiler, onToggleSpoiler, onSend, isSubmitting, error, autoFocus, bottomInset, yanit },
  ref
) {
  const { t } = useTranslation('feed');
  const { girdiProps, spoilerEkle, uyari, degismedi, uzunluk } = useSpoilerEditor(value, onChange, ref);
  const asim = uzunluk > COMMENT_MAX_LENGTH;
  const gonderilebilir = uzunluk > 0 && !asim && !isSubmitting;
  const sayacGorunur = uzunluk > COMMENT_MAX_LENGTH - 100;
  const tumYorumEtiketi = yanit ? t('hideWholeReply') : t('hideWholeComment');

  return (
    <View style={[styles.wrap, { paddingBottom: 10 + bottomInset }]}>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.row}>
        <TextInput
          {...girdiProps}
          style={styles.input}
          value={value}
          placeholder={yanit ? t('detailReplyPlaceholder') : t('detailCommentPlaceholder', 'Yorumunu yaz…')}
          placeholderTextColor={nativeColor('mutedDeep', "#64748b")}
          multiline
          autoFocus={autoFocus}
          maxLength={COMMENT_MAX_LENGTH + 50}
          editable={!isSubmitting}
        />
        <SpoilerDugmesi onPress={spoilerEkle} disabled={isSubmitting} />
        <TouchableOpacity
          style={[styles.send, !gonderilebilir && styles.sendOff]}
          onPress={onSend}
          disabled={!gonderilebilir}
          accessibilityRole="button"
          accessibilityLabel={t('detailSend', 'Gönder')}
        >
          {isSubmitting ? <ActivityIndicator size="small" color="#fff" /> : <Send size={16} color="#fff" />}
        </TouchableOpacity>
      </View>
      <SpoilerUyarisi gorunur={uyari} degismedi={degismedi} />
      <View style={styles.footer}>
        <TouchableOpacity onPress={onToggleSpoiler} style={styles.spoilerBtn} hitSlop={6}
          accessibilityRole="switch" accessibilityState={{ checked: spoiler }} accessibilityLabel={tumYorumEtiketi}>
          <EyeOff size={17} color={spoiler ? '#fbbf24' : nativeColor('mutedDeep', '#64748b')} />
          <Text style={[styles.footerText, spoiler && styles.spoilerOn]}>{tumYorumEtiketi}</Text>
        </TouchableOpacity>
        {sayacGorunur && <Text style={[styles.footerText, asim && styles.over]}>{uzunluk}/{COMMENT_MAX_LENGTH}</Text>}
      </View>
    </View>
  );
});

export default CommentComposer;

const styles = StyleSheet.create({
  wrap: {
    borderTopWidth: 1,
    borderTopColor: nativeColor('border', '#22304A'),
    backgroundColor: nativeColor('background', '#0e1628'),
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    backgroundColor: nativeColor('surface', '#172033'),
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    color: nativeColor('text', '#f1f5f9'),
    fontSize: 14,
  },
  spoilerBtn: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 6 },
  spoilerOn: { color: '#fbbf24' },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: nativeColor('primary', '#3b82f6'), alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 6 },
  footerText: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 11 },
  over: { color: '#f87171' },
  error: { color: '#f87171', fontSize: 12, marginBottom: 6, paddingHorizontal: 6 },
});
