import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { TextInput, TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { spoilerDenetle, spoilerSar, type SpoilerSecimi } from '../utils/spoiler';

export function useSpoilerEditor(metin: string, degistir: (metin: string) => void, disRef?: Ref<TextInput>) {
  const { t } = useTranslation('feed');
  const girdi = useRef<TextInput | null>(null);
  const secim = useRef<SpoilerSecimi | null>(null);
  const [uygulanacak, uygula] = useState<{ metin: string; secim: SpoilerSecimi } | null>(null);
  const [degismedi, setDegismedi] = useState(false);
  const uyari = useMemo(() => spoilerDenetle(metin), [metin]);
  const uzunluk = metin.trim().length;

  const ref = useCallback((nesne: TextInput | null) => {
    girdi.current = nesne;
    if (!nesne) secim.current = null;
    if (typeof disRef === 'function') return disRef(nesne);
    if (disRef) disRef.current = nesne;
  }, [disRef]);

  useEffect(() => {
    if (uygulanacak?.metin !== metin) return;
    const kare = requestAnimationFrame(() => uygula(null));
    return () => cancelAnimationFrame(kare);
  }, [metin, uygulanacak]);

  const onSelectionChange: NonNullable<TextInputProps['onSelectionChange']> = ({ nativeEvent }) => {
    const yeniSecim = nativeEvent.selection;
    if (secim.current?.start === yeniSecim.start && secim.current.end === yeniSecim.end) return;
    secim.current = yeniSecim;
    setDegismedi(false);
    if (uygulanacak && (yeniSecim.start !== uygulanacak.secim.start || yeniSecim.end !== uygulanacak.secim.end)) {
      uygula(null);
    }
  };

  const onChangeText = (deger: string) => {
    setDegismedi(false);
    uygula(null);
    degistir(deger);
  };

  const spoilerEkle = () => {
    const son = { start: metin.length, end: metin.length };
    const sonuc = spoilerSar(metin, secim.current ?? son, t('inlineSpoilerPlaceholder'));
    if (sonuc.metin === metin) {
      secim.current = sonuc.secim;
      girdi.current?.focus();
      setDegismedi(true);
      return;
    }
    girdi.current?.focus();
    setDegismedi(false);
    secim.current = sonuc.secim;
    uygula(sonuc);
    degistir(sonuc.metin);
  };

  return {
    girdiProps: { ref, onSelectionChange, onChangeText, selection: uygulanacak?.metin === metin ? uygulanacak.secim : undefined },
    spoilerEkle, uyari, degismedi, uzunluk,
  };
}
