import { StyleSheet } from 'react-native';
import { MOBILE_PALETTE, nativeColor, nativeTint } from '../../constants/mobilePalette';

export const styles = StyleSheet.create({
  // C4 · akıştan gelinen incelemenin vurgusu (3,5 sn sonra söner).
  focusWrap: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    marginHorizontal: -8,
    paddingHorizontal: 8,
  },
  focusOn: {
    borderColor: nativeColor('primary', '#3b82f6'),
    backgroundColor: nativeTint('primary', 0.10, 'rgba(59,130,246,0.10)'),
  },
  // Mobil kartta çerçeve kartın dışına oturur, kart genişliği değişmez.
  focusKart: { borderRadius: 17, borderWidth: 1, borderColor: 'transparent', padding: 3, margin: -4 },
  focusKartOn: { borderColor: MOBILE_PALETTE.steel, backgroundColor: MOBILE_PALETTE.steelTint },
  kartlar: { gap: 10, marginTop: 10 },
  tumuBtn: {
    minHeight: 46,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    borderRadius: 14,
  },
  tumuYazi: { color: MOBILE_PALETTE.steel, fontSize: 14, fontWeight: '700' },
  section: {
    marginBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  count: {
    color: nativeColor('mutedDeep', '#64748b'),
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: nativeColor('surface', '#172033'),
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  writeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: MOBILE_PALETTE.surface,
    borderWidth: 1,
    borderColor: MOBILE_PALETTE.border,
    borderRadius: 10,
    paddingVertical: 12,
    marginBottom: 4,
  },
  writeBtnDisabled: {
    backgroundColor: nativeColor('surface', '#111827'),
    borderColor: 'rgba(255,255,255,0.06)',
  },
  writeBtnText: {
    color: MOBILE_PALETTE.steel,
    fontSize: 13,
    fontWeight: '700',
  },
  writeBtnTextDisabled: {
    color: nativeColor('mutedDeep', '#475569'),
  },
  pendingNote: {
    color: nativeColor('mutedDeep', '#475569'),
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 6,
    textAlign: 'center',
  },
  loader: {
    marginVertical: 20,
  },
  emptyText: {
    color: nativeColor('mutedDeep', '#475569'),
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 14,
  },
  errorBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  errorText: {
    color: nativeColor('muted', '#94a3b8'),
    fontSize: 13,
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: nativeColor('surface', '#172033'),
    borderRadius: 8,
  },
  retryText: {
    color: '#e5e5e5',
    fontSize: 12,
    fontWeight: '700',
  },
});
