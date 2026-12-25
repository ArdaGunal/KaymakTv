import { useEffect, useState } from 'react';
import { Platform, Linking } from 'react-native';
import * as Application from 'expo-application';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppSettingsStore } from '../store/appSettingsStore';
import { guncellemeAdresi } from '../features/versionGate/services/dagitim';
import { kuruluYapiNumarasi } from '../features/versionGate/services/surumKarari';
import { bantGosterilsinMi } from '../features/versionGate/services/bantKarari';

const SNOOZE_KEY = 'soft_update_snoozed_until';
const SNOOZE_DURATION_MS = 5 * 60 * 60 * 1000; // 5 saat

/**
 * Güncelleme bandı; veri `VersionGate`'in doldurduğu `appSettingsStore`'dan (ek istek yok), karar saf
 * `bantGosterilsinMi`'de. Zorunlu bant (K-71/3) ertelenemez; isteğe bağlı bant 5 saat ertelenir.
 */
export function useSoftUpdate() {
  const { settings } = useAppSettingsStore();
  const [gosterilenAyar, setGosterilenAyar] = useState<typeof settings>(null);
  const kurulu = kuruluYapiNumarasi(Application.nativeBuildVersion);
  const karar = Platform.OS === 'web' ? 'yok' : bantGosterilsinMi(kurulu, settings);
  const mandatory = karar === 'zorunlu';

  useEffect(() => {
    setGosterilenAyar(null);
    if (karar !== 'istege_bagli') return;
    let gecerli = true;

    async function ertelemeyiOku() {
      try {
        const bitis = await AsyncStorage.getItem(SNOOZE_KEY);
        if (bitis && Date.now() < parseInt(bitis, 10)) return;
      } catch (error) {
        console.warn('[useSoftUpdate] Erteleme okunamadı:', error);
      }
      if (gecerli) setGosterilenAyar(settings);
    }

    void ertelemeyiOku();
    return () => { gecerli = false; };
  }, [karar, settings]);

  const onSnooze = async () => {
    const guncel = useAppSettingsStore.getState().settings;
    if (karar !== 'istege_bagli' || bantGosterilsinMi(kurulu, guncel) !== 'istege_bagli') return;
    setGosterilenAyar(null);
    try {
      await AsyncStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DURATION_MS));
    } catch (error) {
      console.warn('[useSoftUpdate] Ertelenemedi:', error);
    }
  };

  const onUpdate = () => {
    Linking.openURL(guncellemeAdresi(settings)).catch((err) => console.error('URL açılamadı:', err));
  };

  return {
    showBanner: mandatory || (karar === 'istege_bagli' && gosterilenAyar === settings),
    mandatory,
    onSnooze,
    onUpdate,
  };
}
