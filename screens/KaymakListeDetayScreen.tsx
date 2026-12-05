import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppBack } from '../hooks/useAppBack';
import { useKaymakListe, useKaymakListeleri, useListeIzlemeSuzgeci } from '../hooks/useKaymakListeleri';
import { useListeIslemi } from '../hooks/useListeIslemi';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { KaymakListeHatasi, listeOgesiniCikar, listeOgesiniTasi, listeyiGuncelle, listeyiSil, listeyiSikayetEt,
  type ListeFormu, type ListeSikayetNedeni } from '../services/api/kaymakListeler';
import { listeHataMetni } from '../utils/listeHataMetni';
import { confirmAsync, notify } from '../utils/confirmDialog';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { SettingsHeader } from '../components/settings/SettingsHeader';
import ListeFormAlanlari, { listeFormuGecerli } from '../components/lists/ListeFormAlanlari';
import ListeMetni from '../components/lists/ListeMetni';
import MediaPoster from '../components/MediaPoster';
import { nativeColor } from '../constants/mobilePalette';
import { generateMediaSlug } from '../utils/slugHelper';

const nedenler = {
  spam: 'media:listeSikayetNedeni_spam', harassment: 'media:listeSikayetNedeni_harassment',
  hate_speech: 'media:listeSikayetNedeni_hate_speech', spoiler: 'media:listeSikayetNedeni_spoiler',
  illegal: 'media:listeSikayetNedeni_illegal', other: 'media:listeSikayetNedeni_other',
} satisfies Record<ListeSikayetNedeni, string>;

export default function KaymakListeDetayScreen() {
  const { id: param } = useLocalSearchParams<{ id: string }>();
  const id = typeof param === 'string' ? param : '';
  const { t } = useTranslation(['media', 'common']);
  const router = useRouter();
  const geri = useAppBack();
  const sorgu = useKaymakListe(id);
  const benimId = useMyUserId();
  const { calistir, hata, mesgul, temizle } = useListeIslemi();
  const liste = sorgu.detay?.liste;
  const benim = !!benimId && benimId === liste?.sahip_id;
  const { veri: raf } = useKaymakListeleri(undefined, benim);
  const [duzenleme, setDuzenleme] = useState<{ id: string; form: ListeFormu }>();
  const [sikayet, setSikayet] = useState<string>();
  const [izlenmemis, setIzlenmemis] = useState(false);
  const gorunenOgeler = useListeIzlemeSuzgeci(sorgu.detay?.ogeler ?? [], izlenmemis);
  const form = duzenleme?.id === id ? duzenleme?.form : undefined;
  const hataMetni = hata ? listeHataMetni(t, hata) : null;
  useEffect(() => {
    if (sorgu.yeniId) router.replace({ pathname: '/list/[id]', params: { id: sorgu.yeniId } });
  }, [router, sorgu.yeniId]);
  const bulunamadi = !sorgu.gecerli || (sorgu.hata instanceof KaymakListeHatasi && sorgu.hata.code === 'liste_bulunamadi');

  async function sil() {
    const guncel = oturumKorumasiniAl();
    const onay = await confirmAsync(t('media:deleteListTitle'), t('media:deleteListMsg'), t('common:delete'), t('common:cancel'));
    if (onay && guncel()) await calistir(() => listeyiSil(id), () => {
      sorgu.silmeUygulandi();
      router.replace('/(protected)/library/lists');
    });
  }

  function kaydet() {
    if (!form || !liste || !listeFormuGecerli(form)) return;
    const degisim: Partial<ListeFormu> = {};
    if (form.ad !== liste.ad) degisim.ad = form.ad;
    if (form.aciklama !== liste.aciklama) degisim.aciklama = form.aciklama;
    if (form.gizlilik !== liste.gizlilik) degisim.gizlilik = form.gizlilik;
    if (form.sirali !== liste.sirali) degisim.sirali = form.sirali;
    if (!Object.keys(degisim).length) { setDuzenleme(undefined); return; }
    void calistir(() => listeyiGuncelle(id, degisim), () => {
      sorgu.degisiklikUygulandi();
      setDuzenleme(undefined);
    });
  }

  const dugme = (etiket: string, islem: () => void, kapali = mesgul) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: kapali }} disabled={kapali}
      style={[styles.dugme, kapali && styles.pasif]} onPress={islem}>
      <Text style={styles.metin}>{etiket}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.arka}>
      <SettingsHeader title={t('media:listDetail')} isDesktop={false} onBack={geri} />
      {sorgu.misafir ? <Text style={styles.durum}>{t('common:guestRestrictedMessage')}</Text>
        : bulunamadi ? <Text accessibilityRole="header" style={styles.durum}>{t('media:listeBulunamadi')}</Text>
        : sorgu.yukleniyor && !liste || sorgu.yeniId ? <ActivityIndicator />
        : !liste ? <View style={styles.durum}>
          {!!sorgu.hata && <Text style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>}
          {dugme(t('common:retry'), () => void sorgu.yenile(), false)}
        </View>
        : <FlatList data={gorunenOgeler} keyExtractor={item => item.kaymak_id}
          contentContainerStyle={styles.icerik}
          ListHeaderComponent={<View style={styles.basliklar}>
            <ListeMetni accessibilityRole="header" style={styles.ad} numberOfLines={3}>{liste.ad}</ListeMetni>
            <Text style={styles.metin}>{liste.sahip.display_name || liste.sahip.username}</Text>
            <Text style={styles.metin}>{t(liste.gizlilik === 'herkes' ? 'media:listeAcik' : 'media:listeGizli')}
              {liste.sirali ? ' · ' + t('media:listeSirali') : ''}</Text>
            {!!liste.aciklama && <ListeMetni style={styles.metin}>{liste.aciklama}</ListeMetni>}
            <Text style={styles.metin}>{raf?.limitler
              ? t('media:listeOgeKota', { toplam: liste.oge_sayisi, sinir: raf.limitler.liste_basi_oge })
              : t('media:itemsCount', { count: liste.oge_sayisi })}</Text>
            <Pressable accessibilityRole="checkbox" aria-checked={izlenmemis}
              style={styles.dugme} onPress={() => setIzlenmemis(x => !x)}>
              <Text style={styles.metin}>{t('media:listeIzlenmemis')}</Text>
            </Pressable>
            {benim && <View style={styles.satir}>
              {dugme(t('media:listeDuzenle'), () => {
                temizle();
                setDuzenleme({ id, form: { ad: liste.ad, aciklama: liste.aciklama, gizlilik: liste.gizlilik, sirali: liste.sirali } });
              })}
              {dugme(t('common:delete'), () => void sil())}
            </View>}
            {benim && form && <>
              <ListeFormAlanlari form={form} degistir={deger => setDuzenleme({ id, form: deger })} />
              <View style={styles.satir}>
                {dugme(t('common:save'), kaydet, mesgul || !listeFormuGecerli(form))}
                {dugme(t('common:cancel'), () => setDuzenleme(undefined))}
              </View>
            </>}
            {!benim && benimId && liste.gizlilik === 'herkes' && dugme(t('media:listeSikayet'), () => setSikayet(id))}
            {!benim && sikayet === id && (Object.keys(nedenler) as ListeSikayetNedeni[]).map(neden => <React.Fragment key={neden}>
              {dugme(t(nedenler[neden]), () => void calistir(
                () => listeyiSikayetEt(id, neden), () => {
                  setSikayet(undefined);
                  notify(t('media:listeSikayet'), t('media:listeSikayetAlindi'));
                }))}
            </React.Fragment>)}
            {!!sorgu.hata && <View style={styles.satir}>
              <Text accessibilityRole="alert" style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>
              {dugme(t('common:retry'), () => void sorgu.yenile())}
            </View>}
            {!!hataMetni && <Text accessibilityRole="alert" style={styles.metin}>{hataMetni}</Text>}
          </View>}
          renderItem={({ item }) => (
            <View style={styles.oge}>
              {liste.sirali && <Text style={styles.metin}>{item.sira}</Text>}
              <MediaPoster tmdbId={item.tmdb_id ?? undefined} type={item.tip} title={item.baslik} style={styles.afis} />
              <View style={styles.ogeGovde}>
                <Pressable disabled={item.trakt_id == null} onPress={() => {
                  if (item.trakt_id == null) return;
                  const slug = generateMediaSlug(item.trakt_id, undefined, item.baslik);
                  router.push({ pathname: item.tip === 'show' ? '/show/[id]' : '/movie/[id]',
                    params: { id: slug, ...(item.tmdb_id && { tmdbId: String(item.tmdb_id) }) } });
                }}>
                  <ListeMetni style={styles.metin} numberOfLines={2}>{item.baslik}</ListeMetni>
                </Pressable>
                {item.yil != null && <Text style={styles.metin}>{item.yil}</Text>}
                {benim && <View style={styles.satir}>
                  {liste.sirali && <>
                    {dugme(t('media:listeYukari'), () => void calistir(() => listeOgesiniTasi(id, item.kaymak_id, 'yukari'), sorgu.degisiklikUygulandi), mesgul || item.sira <= 1)}
                    {dugme(t('media:listeAsagi'), () => void calistir(() => listeOgesiniTasi(id, item.kaymak_id, 'asagi'), sorgu.degisiklikUygulandi),
                      mesgul || item.sira >= liste.oge_sayisi)}
                  </>}
                  {dugme(t('media:listeOgeCikar'), () => void calistir(() => listeOgesiniCikar(id, item.kaymak_id), sorgu.degisiklikUygulandi))}
                </View>}
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.metin}>{t(izlenmemis ? 'media:listeIzlenmemisBos' : 'media:emptyListTitle')}</Text>}
          ListFooterComponent={sorgu.detay?.sonraki_imlec != null ? dugme(
            t('media:listeDevam'), () => void sorgu.devam(), sorgu.yukleniyor || mesgul,
          ) : null}
        />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  arka: { flex: 1, backgroundColor: nativeColor('background', '#0b1220') },
  icerik: { width: '100%', maxWidth: 820, alignSelf: 'center', padding: 16, gap: 8 },
  durum: { padding: 16, color: nativeColor('text', '#fff') },
  basliklar: { gap: 8, marginBottom: 12 },
  ad: { fontSize: 25, fontWeight: '700', color: nativeColor('text', '#fff') },
  metin: { color: nativeColor('text', '#fff') },
  dugme: { backgroundColor: nativeColor('raised', '#26354c'), borderRadius: 8, padding: 8 },
  pasif: { opacity: 0.4 },
  satir: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  oge: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: nativeColor('surface', '#172033'), borderRadius: 8, padding: 8 },
  ogeGovde: { flex: 1, minWidth: 0, gap: 5 },
  afis: { width: 42, height: 63 },
});
