import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useKaymakListeleri, useKaymakUyelikleri } from '../hooks/useKaymakListeleri';
import { useListeIslemi } from '../hooks/useListeIslemi';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { listeOlustur, uyelikleriYaz, type ListeUyelikleri } from '../services/api/kaymakListeler';
import { traktKonumu } from '../services/api/traktKonumu';
import { listeKapsaminiGecersizKil } from '../store/kaymakListeStore';
import { listeHataMetni } from '../utils/listeHataMetni';
import { nativeColor } from '../constants/mobilePalette';
import ListeMetni from './lists/ListeMetni';
import ListeFormAlanlari, { BOS_LISTE_FORMU, listeFormuGecerli } from './lists/ListeFormAlanlari';

type Props = { visible: boolean; onClose: () => void; mediaId: number; mediaType: 'show' | 'movie' };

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
  const kotaDolu = limit && raf.veri!.sayi >= limit.en_cok_liste;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.arka}>
        <View style={styles.panel}>
          <Text style={styles.baslik}>{t('media:addToList')}</Text>
          {raf.misafir ? <Text style={styles.metin}>{t('common:guestRestrictedMessage')}</Text> : <>
            {limit && <Text style={styles.metin}>{t('media:listeKota', { toplam: raf.veri!.sayi, sinir: limit.en_cok_liste })}</Text>}
            {raf.yukleniyor && <ActivityIndicator />}
            {!!raf.hata && <Pressable onPress={raf.yenile}><Text style={styles.metin}>{t('common:retry')}</Text></Pressable>}
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.liste}>
              {raf.veri?.listeler.map(liste => {
                const isaretli = secili.includes(liste.id);
                const dolu = !!limit && liste.oge_sayisi >= limit.liste_basi_oge;
                return (
                  <Pressable key={liste.id} style={styles.satir} accessibilityRole="checkbox" aria-checked={isaretli}
                    disabled={!uyelik || mesgul || (!isaretli && dolu && !uyelik.listeler.includes(liste.id))}
                    onPress={() => seciliyiDegistir(isaretli ? secili.filter(id => id !== liste.id) : [...secili, liste.id])}>
                    <View style={styles.secim}>
                      <Text aria-hidden style={styles.metin}>{isaretli ? "☑" : "☐"}</Text>
                      <ListeMetni style={styles.listeAdi} numberOfLines={2}>{liste.ad}</ListeMetni>
                    </View>
                    {limit && <Text style={styles.metin}>{t('media:listeOgeKota', { toplam: liste.oge_sayisi, sinir: limit.liste_basi_oge })}</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
            {uyelikSorgusu.yukleniyor && <ActivityIndicator />}
            {!!uyelikSorgusu.hata && <Pressable onPress={uyelikSorgusu.yenile}>
              <Text style={styles.metin}>{listeHataMetni(t, uyelikSorgusu.hata)} · {t('common:retry')}</Text>
            </Pressable>}
            {!uyelik && !uyelikSorgusu.yukleniyor && !uyelikSorgusu.hata && <Text style={styles.metin}>{t('media:listeUyelikHazirDegil')}</Text>}
            {!!hata && <Text accessibilityRole="alert" style={styles.metin}>{listeHataMetni(t, hata)}</Text>}
            {form ? <>
              <ListeFormAlanlari form={form} degistir={setForm} sadeceAd />
              <Pressable style={styles.dugme} disabled={mesgul || !listeFormuGecerli(form)}
                onPress={() => void calistir(() => listeOlustur(form), ({ liste }) => {
                  seciliyiDegistir([...secili, liste.id]);
                  setForm(null);
                  listeKapsaminiGecersizKil(liste.sahip_id, []);
                })}><Text style={styles.metin}>{t('media:createNewList')}</Text></Pressable>
              <Pressable style={styles.dugme} disabled={mesgul} onPress={() => setForm(null)}>
                <Text style={styles.metin}>{t('common:cancel')}</Text>
              </Pressable>
            </> : <Pressable style={styles.dugme} disabled={!!kotaDolu || mesgul || !raf.veri || !uyelik}
              onPress={() => setForm(BOS_LISTE_FORMU)}><Text style={styles.metin}>{t('media:createNewList')}</Text></Pressable>}
            <Pressable style={styles.dugme} accessibilityRole="button" disabled={!uyelik || mesgul || !!form || !raf.veri}
              onPress={() => {
                if (!uyelik || !raf.veri) return;
                if (uyelik.kaymak_id == null && secili.length === 0) {
                  onClose();
                  return;
                }
                const yapim = uyelik.kaymak_id == null ? { trakt: traktKonumu(mediaId, mediaType) } : { kaymakId: uyelik.kaymak_id };
                void calistir(() => uyelikleriYaz(yapim, secili), ({ eklenen, cikarilan }) => {
                  const etkilenen = [...eklenen, ...cikarilan];
                  if (etkilenen.length) listeKapsaminiGecersizKil(benimId ?? undefined, etkilenen);
                  onClose();
                });
              }}>
              <Text style={styles.metin}>{t('common:save')}</Text>
            </Pressable>
          </>}
          <Pressable style={styles.dugme} onPress={onClose}><Text style={styles.metin}>{t('common:close')}</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  arka: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)', padding: 16 },
  panel: { width: '100%', maxWidth: 480, maxHeight: '90%', padding: 16, gap: 10, borderRadius: 16, backgroundColor: nativeColor('surface', '#172033') },
  baslik: { color: nativeColor('text', '#fff'), fontSize: 20, fontWeight: '700' },
  metin: { color: nativeColor('text', '#fff') },
  liste: { maxHeight: 290 },
  secim: { flexDirection: "row", alignItems: "center", gap: 8 },
  listeAdi: { color: nativeColor("text", "#fff"), flex: 1, minWidth: 0 },
  satir: { paddingVertical: 10, gap: 6 },
  dugme: { padding: 9 },
});
