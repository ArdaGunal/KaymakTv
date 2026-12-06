import React, { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useListeUyelikSecici } from '../hooks/useListeUyelikSecici';
import { onOturumKusagiDegisti, oturumKusagi } from '../services/auth/sessionEpoch';
import { listeHataMetni } from '../utils/listeHataMetni';
import { nativeColor, nativeTint } from '../constants/mobilePalette';
import { Check, Lock, Plus } from './icons';
import ListeDugmesi, { TEHLIKE } from './lists/ListeDugmesi';
import ListeKapak from './lists/ListeKapak';
import ListeMetni from './lists/ListeMetni';
import ListeSeciciPenceresi from './lists/ListeSeciciPenceresi';
import ListeFormAlanlari, { BOS_LISTE_FORMU, listeFormuGecerli } from './lists/ListeFormAlanlari';

type Props = { visible: boolean; onClose: () => void; mediaId: number; mediaType: 'show' | 'movie' };
const DOLMAYA = 0.8;
const CELIK = nativeColor('steel', '#8CA5B5');
const METIN = nativeColor('text', '#E6E9E8');
const IKINCIL = nativeColor('muted', '#9AAAB8');
const CERCEVE = nativeColor('border', '#263B4F');

export default function AddToListModal({ visible, ...props }: Props) {
  const kusak = useSyncExternalStore(onOturumKusagiDegisti, oturumKusagi);
  return visible ? <ListeSecici key={kusak + ':' + props.mediaType + ':' + props.mediaId} {...props} /> : null;
}

function ListeSecici({ onClose, mediaId, mediaType }: Omit<Props, 'visible'>) {
  const { t } = useTranslation(['media', 'common']);
  const secici = useListeUyelikSecici(mediaId, mediaType);
  const { raf, sorgu, uyelik, hazir, limit, sayi, kotaDolu, mesgul, hata, secili, degisti } = secici;
  const [form, setForm] = useState<typeof BOS_LISTE_FORMU | null>(null);
  const yukleniyor = raf.yukleniyor || sorgu.yukleniyor;
  const kotaGoster = !!limit && sayi >= limit.en_cok_liste * DOLMAYA;

  function formuKapat() {
    Keyboard.dismiss();
    setForm(null);
  }

  return (
    <ListeSeciciPenceresi baslik={t(form ? 'media:createNewList' : 'media:addToList')}
      kapatEtiketi={t('common:close')} kapat={onClose} mesgul={mesgul}
      alt={(!form || !!hata || mesgul) && <View style={styles.altAlan}>
        {(!!hata || mesgul) && <View style={styles.durum}>
          {mesgul && <ActivityIndicator size="small" color={CELIK} />}
          <Text accessibilityRole={hata ? 'alert' : undefined} accessibilityLiveRegion={hata ? 'assertive' : 'polite'}
            style={hata ? styles.hata : styles.bilgi}>
            {hata ? listeHataMetni(t, hata) : t(form ? 'media:listeSeciciOlusturuluyor' : 'media:listeSeciciKaydediliyor')}
          </Text>
        </View>}
        {!form && <ListeDugmesi etiket={t('media:listeSeciciKaydet')} tur="vurgu" style={styles.kaydet}
          kapali={!hazir || !degisti || mesgul} onPress={() => secici.kaydet(onClose)} />}
      </View>}>
      {raf.misafir ? <Text style={styles.bilgi}>{t('common:guestRestrictedMessage')}</Text> : form ? <>
        <ListeFormAlanlari form={form} degistir={setForm} kisa />
        <View style={styles.formEylemleri}>
          <ListeDugmesi etiket={t('common:cancel')} kapali={mesgul} onPress={() => {
            secici.temizle();
            formuKapat();
          }} />
          <ListeDugmesi etiket={t('media:listeOlusturKisa')} tur="vurgu"
            kapali={mesgul || !hazir || kotaDolu || !listeFormuGecerli(form)}
            onPress={() => secici.olustur(form, formuKapat)} />
        </View>
      </> : <>
        <Text style={styles.bilgi}>{t('media:listeSeciciAciklama')}</Text>
        <View style={styles.eylemler}>
          <ListeDugmesi etiket={t('media:createNewList')} style={styles.yeni}
            ikon={<Plus size={18} color={METIN} />} kapali={mesgul || !hazir || kotaDolu}
            onPress={() => { secici.temizle(); setForm(BOS_LISTE_FORMU); }} />
          {kotaGoster && <Text style={styles.bilgi}>
            {t('media:listeKota', { toplam: sayi, sinir: limit?.en_cok_liste })}
            {kotaDolu ? ' · ' + t('media:listeKotaDoluKisa') : ''}
          </Text>}
        </View>
        {yukleniyor && !mesgul && <View style={styles.yukleniyor}>
          <ActivityIndicator size="small" color={CELIK} />
          <Text style={styles.bilgi} accessibilityLiveRegion="polite">{t('common:loading')}</Text>
        </View>}
        {!!raf.hata && <ListeDugmesi etiket={listeHataMetni(t, raf.hata) + ' · ' + t('common:retry')} onPress={raf.yenile} />}
        {!!sorgu.hata && <ListeDugmesi etiket={listeHataMetni(t, sorgu.hata) + ' · ' + t('common:retry')} onPress={sorgu.yenile} />}
        {!uyelik && !sorgu.yukleniyor && !sorgu.hata && <Text style={styles.bilgi}>{t('media:listeUyelikHazirDegil')}</Text>}
        {raf.veri && !raf.veri.listeler.length && <Text style={styles.bilgi}>{t('media:listsEmptySub')}</Text>}
        {!!raf.veri?.listeler.length && <View style={styles.liste}>
          {raf.veri.listeler.map(liste => {
            const isaretli = secili.includes(liste.id);
            const ogeKota = !!limit && liste.oge_sayisi >= limit.liste_basi_oge * DOLMAYA;
            const kapali = secici.satirKapali(liste);
            return (
              <Pressable key={liste.id} accessibilityRole="checkbox" aria-checked={isaretli}
                accessibilityState={{ checked: isaretli, disabled: kapali }} disabled={kapali}
                onPress={() => secici.degistir(liste)}
                style={({ pressed }) => [styles.satir, isaretli && styles.seciliSatir,
                  pressed && styles.basili, kapali && !isaretli && styles.soluk]}>
                <ListeKapak kapaklar={liste.kapaklar ?? []} genislik={40} yukseklik={40} kucuk />
                <View style={styles.metinler}>
                  <ListeMetni style={styles.listeAdi} numberOfLines={1}>{liste.ad}</ListeMetni>
                  <View style={styles.altSatir}>
                    {liste.gizlilik !== 'herkes' && <Lock size={12} color={IKINCIL} />}
                    <Text style={styles.bilgi} numberOfLines={1}>{ogeKota && limit
                      ? t('media:listeOgeKota', { toplam: liste.oge_sayisi, sinir: limit.liste_basi_oge })
                      : t('media:yapimSayisi', { count: liste.oge_sayisi })}</Text>
                  </View>
                </View>
                <View style={[styles.tik, isaretli && styles.tikSecili]}>
                  {isaretli && <Check size={16} color={METIN} />}
                </View>
              </Pressable>
            );
          })}
        </View>}
      </>}
    </ListeSeciciPenceresi>
  );
}

const styles = StyleSheet.create({
  bilgi: { color: IKINCIL, fontSize: 13, flexShrink: 1 },
  hata: { color: TEHLIKE, fontSize: 13, flexShrink: 1 },
  eylemler: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  yeni: { minHeight: 44, borderRadius: 12 },
  formEylemleri: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  yukleniyor: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  liste: { gap: 4 },
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 8, borderRadius: 12,
    borderWidth: 1, borderColor: 'transparent',
  },
  seciliSatir: { backgroundColor: nativeTint('primary', 0.24, 'rgba(15,74,128,0.24)'), borderColor: CERCEVE },
  basili: { opacity: 0.65 },
  soluk: { opacity: 0.55 },
  metinler: { flex: 1, minWidth: 0, gap: 3 },
  listeAdi: { color: METIN, fontSize: 15, fontWeight: '700' },
  altSatir: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tik: {
    width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: CELIK,
    alignItems: 'center', justifyContent: 'center',
  },
  tikSecili: { backgroundColor: nativeColor('primary', '#0F4A80') },
  altAlan: {
    gap: 8, paddingHorizontal: 16, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: CERCEVE,
  },
  durum: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kaydet: { alignSelf: 'stretch', minHeight: 48, borderRadius: 14 },
});
