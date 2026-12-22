import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { nativeColor } from '../../../constants/mobilePalette';
import { Lock, Rss, Tv, WifiOff } from '../../../components/icons';

interface ProfilBosNotuProps {
  baslik?: string;
  metin: string;
  /** Boş durumun konusu: aktiviteler ya da izledikleri. */
  konu?: 'aktivite' | 'izleme';
  /** Verilirse bu bir HATA'dır: bağlantı simgesi ve «Tekrar Dene». */
  onTekrar?: () => void;
  /** Verilirse bölüm misafire kapalıdır: kilit simgesi ve «Giriş Yap». */
  onGiris?: () => void;
}

/** Başkasının profilindeki boş ve hata durumları: «veri yok» ile «yüklenemedi» ayrı görünür. */
export default function ProfilBosNotu({ baslik, metin, konu = 'aktivite', onTekrar, onGiris }: ProfilBosNotuProps) {
  const { t } = useTranslation('common');
  const dugme = onGiris ?? onTekrar;
  const Simge = onGiris ? Lock : onTekrar ? WifiOff : konu === 'izleme' ? Tv : Rss;
  return (
    <View style={styles.kap}>
      <Simge size={36} color={nativeColor('border', '#334155')} />
      {baslik ? <Text style={styles.baslik}>{baslik}</Text> : null}
      <Text style={styles.metin}>{metin}</Text>
      {dugme ? (
        <TouchableOpacity style={styles.dugme} onPress={dugme} activeOpacity={0.8} accessibilityRole="button">
          <Text style={styles.dugmeMetni}>{t(onGiris ? 'common:login' : 'common:retry')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  kap: { alignItems: 'center', paddingTop: 40, paddingHorizontal: 40, gap: 8 },
  baslik: { color: nativeColor('text', '#e2e8f0'), fontSize: 15, fontWeight: '700', marginTop: 6 },
  metin: { color: nativeColor('mutedDeep', '#64748b'), fontSize: 13, textAlign: 'center', lineHeight: 18 },
  // Akış/Profil ekranlarındaki hata düğmesiyle AYNI görsel dil.
  dugme: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 100,
    backgroundColor: nativeColor('surface', '#172033'),
    borderWidth: 1,
    borderColor: nativeColor('border', '#22304A'),
  },
  dugmeMetni: { color: nativeColor('steel', '#38bdf8'), fontSize: 13, fontWeight: '700' },
});
