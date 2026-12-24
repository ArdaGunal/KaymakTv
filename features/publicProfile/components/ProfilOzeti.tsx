import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import HorizontalShowList from '../../../components/HorizontalShowList';
import { Clock } from '../../../components/icons';
import ListeSeridi from '../../../components/profile/ListeSeridi';
import RafIskeleti from '../../../components/profile/RafIskeleti';
import { SECTION_PADDING_H } from '../../../components/profile/profileMetrics';
import { TekrarDeneDugmesi } from '../../../components/settings/OkunamadiNotu';
import { nativeColor } from '../../../constants/mobilePalette';
import type { useKaymakListeleri } from '../../../hooks/useKaymakListeleri';
import type { BaskasininIzledikleri } from '../hooks/useBaskasininIzledikleri';
import OrtakYapimKarti from './OrtakYapimKarti';
import MisafirNotu from './MisafirNotu';
import ProfilBosNotu from './ProfilBosNotu';

interface ProfilOzetiProps {
  izledikleri: BaskasininIzledikleri;
  listeRafi: ReturnType<typeof useKaymakListeleri>;
  onOrtaklar: () => void;
  /** Misafir yalnız listeleri görür; altında giriş notu durur. */
  misafir?: boolean;
}

/** «Özet» sekmesi: ortak yapımlar → son izledikleri → listeleri. */
export default function ProfilOzeti({ izledikleri, listeRafi, onOrtaklar, misafir = false }: ProfilOzetiProps) {
  const { t } = useTranslation('media');
  const { ortaklar, sonIzlenenler, yukleniyor, hata, kapali, yenile } = izledikleri;
  const listeler = listeRafi.veri?.listeler ?? [];
  const listeHatasi = !!listeRafi.hata && listeler.length === 0;
  const renk = nativeColor('steel', '#60a5fa');

  // Diziler ve filmler ayrı gelir: ikisi de bitmeden çizilseydi raf gözünün önünde yeniden sıralanırdı.
  if (yukleniyor || (listeRafi.yukleniyor && !listeRafi.veri)) return <><RafIskeleti /><RafIskeleti /></>;

  if (sonIzlenenler.length === 0 && listeler.length === 0 && !listeHatasi) {
    if (misafir) return <MisafirNotu konu="misafirIzledikleri" />;
    return hata
      ? <ProfilBosNotu metin={t('izledikleriOkunamadi')} onTekrar={yenile} />
      : <ProfilBosNotu konu="izleme" metin={t(kapali ? 'izledikleriKapali' : 'izledikleriBos')} />;
  }

  return (
    <>
      {ortaklar.length > 0 && <OrtakYapimKarti yapimlar={ortaklar} onPress={onOrtaklar} />}
      <HorizontalShowList
        title={t('sonIzledikleri')}
        titleIcon={<Clock size={14} color={renk} />}
        titleTint={renk}
        data={sonIzlenenler}
        ilerlemeGoster={false}
      />
      {(listeler.length > 0 || listeHatasi) && (
        <ListeSeridi
          baslik={t('listeRafBaslik')}
          listeler={listeler}
          sayi={listeler.length > 1 ? listeler.length : undefined}
          bos={<View style={styles.listeHata}><TekrarDeneDugmesi onPress={listeRafi.yenile} /></View>}
        />
      )}
      {misafir && <MisafirNotu konu="misafirIzledikleri" />}
      {/* İzledikleri (ya da türlerden biri) okunamadı: eksik raf «yok» sanılmasın. */}
      {!misafir && hata && <ProfilBosNotu metin={t('izledikleriOkunamadi')} onTekrar={yenile} />}
    </>
  );
}

const styles = StyleSheet.create({
  listeHata: { paddingHorizontal: SECTION_PADDING_H, alignItems: 'flex-start' },
});
