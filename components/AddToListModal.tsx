import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useKaymakListeleri, useKaymakUyelikleri } from '../hooks/useKaymakListeleri';
import { useListeIslemi } from '../hooks/useListeIslemi';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { listeOlustur, uyelikleriYaz, type ListeUyelikleri } from '../services/api/kaymakListeler';
import { traktKonumu } from '../services/api/traktKonumu';
import { listeKapsaminiGecersizKil } from '../store/kaymakListeStore';
import { listeHataMetni } from '../utils/listeHataMetni';
import { nativeColor, nativeTint } from '../constants/mobilePalette';
import { Check, Lock, Plus } from './icons';
import AltCekmece from './lists/AltCekmece';
import ListeDugmesi from './lists/ListeDugmesi';
import ListeKapak from './lists/ListeKapak';
import ListeMetni from './lists/ListeMetni';
import ListeFormAlanlari, { BOS_LISTE_FORMU, listeFormuGecerli } from './lists/ListeFormAlanlari';

type Props = { visible: boolean; onClose: () => void; mediaId: number; mediaType: 'show' | 'movie' };
const DOLMAYA = 0.8;

/**
 * «Listeye Ekle» çekmecesi (mobil alttan, web ortada). Satırın tamamı tiki değiştirir; seçim tek istekte yazılır
 * (`uyelikleriYaz`); üyelikler okunamazsa ya da seçim değişmediyse Kaydet kapalı; etiket değişikliğe göre Ekle / Listeden çıkar / Kaydet. Kota yalnız dolmaya yakınken görünür.
 */
export default function AddToListModal({ visible, onClose, mediaId, mediaType }: Props) {
  const { t } = useTranslation(['media', 'common']);
  const benimId = useMyUserId();
  const raf = useKaymakListeleri(undefined, visible);
  const uyelikSorgusu = useKaymakUyelikleri(mediaId, mediaType, visible);
  const uyelik = !uyelikSorgusu.hata && !uyelikSorgusu.yukleniyor ? uyelikSorgusu.veri : undefined;
  const { calistir, hata, mesgul, temizle } = useListeIslemi();
  const [secim, setSecim] = useState<{ taban: ListeUyelikleri; ids: string[] }>();
  const secili = uyelik && secim?.taban === uyelik ? secim.ids : uyelik?.listeler ?? [];
  function seciliyiDegistir(ids: string[]) {
    if (uyelik) setSecim({ taban: uyelik, ids });
  }
  const [form, setForm] = useState<typeof BOS_LISTE_FORMU | null>(null);
  useEffect(() => {
    setSecim(undefined);
    setForm(null);
    temizle();
  }, [visible, mediaId, mediaType]);
  const limit = raf.veri?.limitler;
  const sayi = raf.veri?.sayi ?? 0;
  const kotaDolu = !!limit && sayi >= limit.en_cok_liste;
  const kotaGoster = !!limit && sayi >= limit.en_cok_liste * DOLMAYA;
  const eklenecek = uyelik ? secili.some(id => !uyelik.listeler.includes(id)) : false;
  const cikarilacak = uyelik ? uyelik.listeler.some(id => !secili.includes(id)) : false;
  const degisti = eklenecek || cikarilacak;
  // Düğme ne yapacağını söyler: yalnız ekleme «Ekle», yalnız çıkarma «Listeden çıkar», ikisi ya da hiçbiri «Kaydet».
  const kaydetEtiketi = eklenecek && !cikarilacak ? t('media:listeEkleEylem')
    : cikarilacak && !eklenecek ? t('media:listeOgeCikar') : t('common:save');

  function kaydet() {
    if (!uyelik || !raf.veri || !degisti) return;
    const yapim = uyelik.kaymak_id == null ? { trakt: traktKonumu(mediaId, mediaType) } : { kaymakId: uyelik.kaymak_id };
    void calistir(() => uyelikleriYaz(yapim, secili), ({ eklenen, cikarilan }) => {
      const etkilenen = [...eklenen, ...cikarilan];
      if (etkilenen.length) listeKapsaminiGecersizKil(benimId ?? undefined, etkilenen);
      onClose();
    });
  }

  const yeniDugmesi = !raf.misafir && (
    <Pressable accessibilityRole="button" accessibilityLabel={t('media:createNewList')}
      accessibilityState={{ disabled: kotaDolu || mesgul || !raf.veri || !uyelik || !!form }}
      disabled={kotaDolu || mesgul || !raf.veri || !uyelik || !!form} onPress={() => setForm(BOS_LISTE_FORMU)}
      style={({ pressed }) => [styles.arti, (kotaDolu || !raf.veri || !uyelik || !!form) && styles.pasif, pressed && { opacity: 0.6 }]}>
      <Plus size={18} color={nativeColor('text', '#E6E9E8')} />
    </Pressable>
  );

  return (
    <AltCekmece gorunur={visible} kapat={onClose} baslik={t('media:addToList')} sagUst={yeniDugmesi}
      alt={!raf.misafir && <ListeDugmesi etiket={kaydetEtiketi} tur="vurgu" style={styles.kaydet} onPress={kaydet}
        kapali={!uyelik || mesgul || !!form || !raf.veri || !degisti} />}>
      {raf.misafir ? <Text style={styles.bilgi}>{t('common:guestRestrictedMessage')}</Text> : <View style={styles.govde}>
        {kotaGoster && limit && <Text style={[styles.kota, kotaDolu && styles.kotaDolu]}>
          {t('media:listeKota', { toplam: sayi, sinir: limit.en_cok_liste })}{kotaDolu ? ' · ' + t('media:listeKotaDoluKisa') : ''}
        </Text>}
        {form && <View style={styles.yeni}>
          <ListeFormAlanlari form={form} degistir={setForm} kisa />
          <View style={styles.yeniEylem}>
            <ListeDugmesi etiket={t('common:cancel')} onPress={() => setForm(null)} kapali={mesgul} />
            <ListeDugmesi etiket={t('media:listeOlusturKisa')} tur="vurgu" kapali={mesgul || !listeFormuGecerli(form)}
              onPress={() => void calistir(() => listeOlustur(form), ({ liste }) => {
                seciliyiDegistir([...secili, liste.id]);
                setForm(null);
                listeKapsaminiGecersizKil(liste.sahip_id, []);
              })} />
          </View>
        </View>}
        {(raf.yukleniyor || uyelikSorgusu.yukleniyor) && <ActivityIndicator color={nativeColor('steel', '#8CA5B5')} style={styles.yukleniyor} />}
        {!!raf.hata && <Pressable accessibilityRole="button" onPress={raf.yenile}>
          <Text style={styles.hata}>{listeHataMetni(t, raf.hata)} · {t('common:retry')}</Text>
        </Pressable>}
        {!!uyelikSorgusu.hata && <Pressable accessibilityRole="button" onPress={uyelikSorgusu.yenile}>
          <Text style={styles.hata}>{listeHataMetni(t, uyelikSorgusu.hata)} · {t('common:retry')}</Text>
        </Pressable>}
        {!uyelik && !uyelikSorgusu.yukleniyor && !uyelikSorgusu.hata && <Text style={styles.bilgi}>{t('media:listeUyelikHazirDegil')}</Text>}
        {raf.veri && !raf.veri.listeler.length && !form && <Text style={styles.bilgi}>{t('media:listsEmptySub')}</Text>}
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.liste}>
          {raf.veri?.listeler.map(liste => {
            const isaretli = secili.includes(liste.id);
            const dolu = !!limit && liste.oge_sayisi >= limit.liste_basi_oge;
            const ogeKota = !!limit && liste.oge_sayisi >= limit.liste_basi_oge * DOLMAYA;
            const kapali = !uyelik || mesgul || (!isaretli && dolu && !uyelik.listeler.includes(liste.id));
            return (
              <Pressable key={liste.id} accessibilityRole="checkbox" aria-checked={isaretli}
                accessibilityState={{ checked: isaretli, disabled: kapali }} disabled={kapali}
                onPress={() => seciliyiDegistir(isaretli ? secili.filter(id => id !== liste.id) : [...secili, liste.id])}
                style={({ pressed }) => [styles.satir, pressed && styles.basili, kapali && !isaretli && styles.soluk]}>
                <ListeKapak kapaklar={liste.kapaklar ?? []} genislik={48} yukseklik={48} kucuk />
                <View style={styles.metinler}>
                  <ListeMetni style={styles.listeAdi} numberOfLines={1}>{liste.ad}</ListeMetni>
                  <View style={styles.altSatir}>
                    {liste.gizlilik !== 'herkes' && <Lock size={11} color={nativeColor('muted', '#9AAAB8')} />}
                    <Text style={styles.alt} numberOfLines={1}>{ogeKota && limit
                      ? t('media:listeOgeKota', { toplam: liste.oge_sayisi, sinir: limit.liste_basi_oge })
                      : t('media:yapimSayisi', { count: liste.oge_sayisi })}</Text>
                  </View>
                </View>
                <View style={[styles.tik, isaretli && styles.tikSecili]}>
                  {isaretli && <Check size={14} color={nativeColor('text', '#E6E9E8')} />}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        {!!hata && <Text accessibilityRole="alert" style={styles.hata}>{listeHataMetni(t, hata)}</Text>}
      </View>}
    </AltCekmece>
  );
}
const styles = StyleSheet.create({
  govde: { gap: 8 },
  arti: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    backgroundColor: nativeColor('primary', '#0F4A80'), ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  pasif: { opacity: 0.35 },
  kota: { fontSize: 12, color: nativeColor('muted', '#9AAAB8') },
  kotaDolu: { color: '#E0A873' },
  yeni: {
    gap: 12, padding: 12, borderRadius: 14, backgroundColor: nativeColor('raised', '#1D2C3A'),
    borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
  },
  yeniEylem: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  yukleniyor: { paddingVertical: 12 },
  liste: { maxHeight: 360 },
  satir: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderRadius: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  basili: { opacity: 0.65 },
  soluk: { opacity: 0.4 },
  metinler: { flex: 1, minWidth: 0, gap: 3 },
  listeAdi: { color: nativeColor('text', '#E6E9E8'), fontSize: 15, fontWeight: '700' },
  altSatir: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  alt: { color: nativeColor('muted', '#9AAAB8'), fontSize: 12, flexShrink: 1 },
  tik: {
    width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: nativeColor('steel', '#8CA5B5'),
    alignItems: 'center', justifyContent: 'center',
  },
  tikSecili: { backgroundColor: nativeColor('primary', '#0F4A80'), borderColor: nativeTint('steel', 0.6, 'rgba(140,165,181,0.6)') },
  bilgi: { color: nativeColor('muted', '#9AAAB8'), fontSize: 13, paddingVertical: 6 },
  hata: { color: '#E07A73', fontSize: 13 },
  kaydet: { alignSelf: 'stretch', minHeight: 50, borderRadius: 14 },
});
