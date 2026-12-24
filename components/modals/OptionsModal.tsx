import { nativeColor } from '../../constants/mobilePalette';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { PauseCircle, PlayCircle, Play, PenLine, ListPlus, ListCheck, Share2, CheckCheck, Trash2 } from '../icons';
import { useTranslation } from 'react-i18next';
import { gorunenBaslik } from '../../utils/gorunenBaslik';
import { useAppBack } from '../../hooks/useAppBack';
import { useAuth } from '../../context/AuthContext';
import { usePaylasim } from '../../hooks/usePaylasim';
import { confirmAsync, notify } from '../../utils/confirmDialog';
import { yapimMenusu, type MediaFollowStatus } from '../../utils/followStatus';
import OrtaPencere from './OrtaPencere';

interface OptionsModalProps {
  visible: boolean;
  onClose: () => void;
  type: 'show' | 'movie';
  data: any;
  /** Hangi satırların anlamlı olduğunu `yapimMenusu` buna göre seçer. */
  durum: MediaFollowStatus;
  /** Trakt'a giden asenkron bir istektir (bkz. toggleHiddenFromProgress) —
   * `handleHideProgress` bunu BEKLER ve reddedilirse kullanıcıya görünür bir
   * hata gösterir (aksi halde ağ hatası/401 gibi durumlarda buton "hiçbir şey
   * yapmıyormuş" gibi hissettirir, bkz. Madde 99). */
  onHideFromProgress?: () => void | Promise<void>;
  onDeleteFromHistory?: () => void;
  onRewatch?: () => void;
  /** Yapımın fragmanı yoksa verilmez; satır çizilmez. */
  onFragman?: () => void;
  /** İnceleme şu an yazılamıyorsa (ör. yapım bilgisi yükleniyor) verilmez. */
  inceleme?: { ac: () => void; duzenle: boolean };
  liste: { ac: () => void; listede: boolean };
}

export default function OptionsModal({
  visible,
  onClose,
  type,
  data,
  durum,
  onHideFromProgress,
  onDeleteFromHistory,
  onRewatch,
  onFragman,
  inceleme,
  liste,
}: OptionsModalProps) {
  const { t, i18n } = useTranslation(['media', 'common']);
  const satirlar = yapimMenusu(type, durum);
  const isHidden = durum.isDropped;
  const paylasHedefi = usePaylasim();
  const { isGuest } = useAuth();
  const handleBack = useAppBack();

  const handleShare = async () => {
    const baslik = gorunenBaslik(data, i18n.language);
    const metin = t(type === 'show' ? 'shareShowMsg' : 'shareMovieMsg');
    const sonuc = await paylasHedefi({ tur: type, id: data?.ids?.trakt }, `${baslik} ${metin}`);
    if (sonuc !== 'basarisiz') onClose();
  };

  const handleHideProgress = async () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      onClose();
      return;
    }
    if (!onHideFromProgress) return;
    // ONAY DİYALOĞU YOK (bilinçli, kullanıcı kararı): "İzlemeyi Bırak"a basan
    // kullanıcı ne yaptığını zaten biliyor; üstelik eylem YIKICI DEĞİL —
    // izleme geçmişi/puanlar korunur, yapım Kütüphane > "Gizlenenler /
    // Bırakılanlar" filtresinden her an geri getirilebilir ve yeni bir bölüm
    // izlenince otomatik geri döner (bkz. mutations/progress.ts:
    // unhideShowIfNeeded). Takip panosundaki 3-nokta menüsü (TrackingCardMenu)
    // da zaten onay sormuyordu — bu satır o davranışla eşitlendi.
    onClose();
    // ESKİ DAVRANIŞ: `onHideFromProgress()` (Trakt'a giden asenkron bir
    // istek) ne await edilip ne yakalanıyordu — reddedilirse tamamen SESSİZ
    // bir "unhandled promise rejection" oluşuyordu. Kullanıcı butona basıyor,
    // ağ hatası/401 gibi bir sebeple istek başarısız oluyor, YERELDEKİ iyimser
    // güncelleme kendi içinde rollback yapıyor (bkz. toggleHiddenFromProgress)
    // ama ekranda HİÇBİR ŞEY göstermiyordu — "İzlemeyi Bırak" butonu
    // "çalışmıyor gibi" hissettiriyordu, tek iz cihazın hata günlüğünde kalıyordu.
    try {
      await onHideFromProgress();
    } catch (error) {
      console.error('İzlemeyi Bırak hatası:', error);
      notify(t('common:error'), t('common:actionFailedMessage'));
    }
  };

  const handleDeleteHistory = async () => {
    if (isGuest) {
      notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
      onClose();
      return;
    }
    if (!onDeleteFromHistory) return;
    const confirmed = await confirmAsync(
      t('areYouSure'),
      t('historyDeleteConfirm'),
      t('yesDelete'),
      t('common:cancel')
    );
    if (!confirmed) return;
    onDeleteFromHistory();
    onClose();
    // Diziler: tüm izleme geçmişi/ilerlemesi silindiği için gösterilecek
    // bir şey kalmaz, geri dönmek mantıklı. Filmler: tek film söz konusu,
    // sayfada kalıp "İzledim" butonunun eski haline dönmesi görülebilsin.
    if (type === 'show') {
      handleBack();
    }
  };

  return (
    <OrtaPencere visible={visible} onClose={onClose}>

      {/* İzleme Listesi artık burada DEĞİL — tek, görünür yerden (MediaHero
          rozet satırındaki Bookmark butonu) yönetiliyor. Aynı eylemi iki
          yerde göstermek karışıklık yaratırdı (bkz. docs/HISTORY.md). */}

      {satirlar.fragman && onFragman && (
        <TouchableOpacity style={styles.optionRow} onPress={() => { onClose(); onFragman(); }}>
          <Play color="#fff" size={24} />
          <Text style={styles.optionText}>{t('fragmaniIzle')}</Text>
        </TouchableOpacity>
      )}

      {/* "İzlemeyi Bırak" — YALNIZ DİZİ (1.0.1, kullanıcı kararı 2026-11-16: filmde «izlemeyi
          bırakmak» diye bir durum yok). Filmde bırak/devam et takip düğmesinde kalır
          (MediaHero `resolveFollowAction`). Takip
          panosundaki 3-nokta menüsüyle (`TrackingCardMenu`) BİREBİR AYNI
          eylem/mekanizma/ikon — yalnızca buradan iki yöne de (bırak/devam
          et) çalışabilir, panodaki menü tek yönlüdür (bkz. o dosyadaki not).
          `PauseCircle` uygulama genelinde bu eylemin TEK ikonudur;
          "devam et" yönünde onun doğal karşıtı `PlayCircle` kullanılır. */}
      {satirlar.birak && onHideFromProgress && (
        <TouchableOpacity style={styles.optionRow} onPress={handleHideProgress}>
          {isHidden ? <PlayCircle color={nativeColor('steel', "#38bdf8")} size={24} /> : <PauseCircle color="#fff" size={24} />}
          <Text style={[styles.optionText, isHidden && { color: nativeColor('steel', '#38bdf8') }]}>
            {isHidden ? t('unhideProgress') : t('hideProgress')}
          </Text>
        </TouchableOpacity>
      )}

      {satirlar.yenidenIzle && onRewatch && (
        <TouchableOpacity style={styles.optionRow} onPress={() => {
          if (isGuest) {
            notify(t('common:error'), t('common:guestRestrictedMessage', 'Bu işlemi gerçekleştirmek için giriş yapmalısınız.'));
            onClose();
            return;
          }
          onRewatch();
          onClose();
        }}>
          <CheckCheck color="#10b981" size={24} />
          <Text style={[styles.optionText, {color: '#10b981'}]}>{t('rewatch')}</Text>
        </TouchableOpacity>
      )}

      {satirlar.inceleme && inceleme && (
        <TouchableOpacity style={styles.optionRow} onPress={() => { onClose(); inceleme.ac(); }}>
          <PenLine color="#fff" size={24} />
          <Text style={styles.optionText}>{inceleme.duzenle ? t('editReview') : t('writeReview')}</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.optionRow} onPress={() => { onClose(); liste.ac(); }}>
        {liste.listede ? <ListCheck color="#fff" size={24} /> : <ListPlus color="#fff" size={24} />}
        <Text style={styles.optionText}>{liste.listede ? t('listedeListeleriDuzenle') : t('addToList')}</Text>
      </TouchableOpacity>

      <TouchableOpacity style={[styles.optionRow, !satirlar.gecmisiSil && styles.sonSatir]} onPress={handleShare}>
        <Share2 color="#fff" size={24} />
        <Text style={styles.optionText}>{t('share')}</Text>
      </TouchableOpacity>

      {satirlar.gecmisiSil && onDeleteFromHistory && (
        <TouchableOpacity style={[styles.optionRow, styles.destructiveRow]} onPress={handleDeleteHistory}>
          <Trash2 color="#ef4444" size={24} />
          <View style={styles.destructiveTextWrap}>
            <Text style={styles.destructiveText}>{t('removeHistory')}</Text>
            <Text style={styles.destructiveSubtext}>{t('removeHistorySub')}</Text>
          </View>
        </TouchableOpacity>
      )}

    </OrtaPencere>
  );
}

const styles = StyleSheet.create({
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: nativeColor('border', '#2A364F'),
  },
  optionText: {
    flex: 1,
    color: nativeColor('text', '#ffffff'),
    fontSize: 16,
    marginLeft: 16,
    fontWeight: '500',
  },
  // Altında satır kalmayınca ayraç da kalmaz.
  sonSatir: { borderBottomWidth: 0 },
  destructiveRow: {
    borderBottomWidth: 0,
    marginTop: 8,
  },
  // Başlık + alt satır aynı sarmalayıcı View'da hizalanır — eskiden alt metin
  // kendi marginLeft'ine sahip olmadığından ikonun altına kayıyor, başlıkla
  // hizasız görünüyordu.
  destructiveTextWrap: {
    flex: 1,
    marginLeft: 16,
  },
  destructiveText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: 'bold',
  },
  destructiveSubtext: {
    color: '#737373',
    fontSize: 11,
    marginTop: 2,
  },
});
