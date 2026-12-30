import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Search, X } from '../icons';
import { useUstAramaStore } from '../../store/ustAramaStore';
import { isaret } from './MasaustuStili';
import { TON } from './olculer';

/** Üst çubuğun arama kutusu. Keşfet açıkken yazdıkça, başka sayfada Enter ile arar. Ctrl+K odaklar. */
export default function UstArama({ kesfette, onAra }: { kesfette: boolean; onAra: () => void }) {
  const { t } = useTranslation('navigation');
  const metin = useUstAramaStore((s) => s.metin);
  const yaz = useUstAramaStore((s) => s.yaz);
  const kutu = useRef<TextInput>(null);

  useEffect(() => {
    const bas = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      kutu.current?.focus();
    };
    window.addEventListener('keydown', bas);
    return () => window.removeEventListener('keydown', bas);
  }, []);

  return (
    <View style={styles.kap} {...({ role: 'search' } as object)} {...isaret({ ktArama: '' })}>
      <Search size={19} color={TON.sakin} />
      <TextInput
        ref={kutu}
        style={styles.kutu}
        value={metin}
        onChangeText={yaz}
        onSubmitEditing={() => { if (metin.trim()) onAra(); }}
        onKeyPress={(e) => { if (e.nativeEvent.key === 'Escape') kutu.current?.blur(); }}
        placeholder={t('ustArama')}
        placeholderTextColor={TON.sakin}
        aria-label={t('ustArama')}
        autoCapitalize="none"
        autoCorrect={false}
        enterKeyHint="search"
      />
      {/* Başka sayfada yazmak yetmez, Enter Keşfet'i açar. */}
      {!!metin && !kesfette && <Text style={styles.kisayol} aria-hidden>Enter</Text>}
      {metin ? (
        <Pressable role="button" aria-label={t('clearFilters')} hitSlop={8} onPress={() => { yaz(''); kutu.current?.focus(); }}>
          <X size={18} color={TON.sakin} />
        </Pressable>
      ) : <Text style={styles.kisayol} aria-hidden>Ctrl K</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 150,
    maxWidth: 330,
    height: 44,
    marginLeft: 'auto',
    paddingHorizontal: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: TON.kart,
  },
  kutu: { flex: 1, minWidth: 0, height: '100%', color: TON.parlak, fontSize: 16, ...({ outlineStyle: 'none' } as object) },
  kisayol: {
    color: TON.sakin,
    fontSize: 12,
    fontWeight: '600',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});
