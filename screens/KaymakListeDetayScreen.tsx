import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppBack } from '../hooks/useAppBack';
import { useKaymakListe, useKaymakListeleri, useListeIzlemeSuzgeci } from '../hooks/useKaymakListeleri';
import { useListeIslemi } from '../hooks/useListeIslemi';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { KaymakListeHatasi, listeOgesiniCikar, listeOgesiniTasi, listeyiGuncelle, listeyiSil, listeyiSikayetEt,
  type ListeFormu, type ListeOgeleri, type ListeSikayetNedeni } from '../services/api/kaymakListeler';
import { listeHataMetni } from '../utils/listeHataMetni';
import { confirmAsync, notify } from '../utils/confirmDialog';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { SettingsHeader } from '../components/settings/SettingsHeader';
import ListeFormAlanlari, { listeFormuGecerli } from '../components/lists/ListeFormAlanlari';
import ListeDetayBasligi from '../components/lists/ListeDetayBasligi';
import ListeDugmesi from '../components/lists/ListeDugmesi';
import ListeOgeSatiri from '../components/lists/ListeOgeSatiri';
import { Flag, ListVideo } from '../components/icons';
import { nativeColor, nativeTint } from '../constants/mobilePalette';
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
    <ListeDugmesi etiket={etiket} onPress={islem} kapali={kapali} />
  );

  function ac(item: ListeOgeleri) {
    if (item.trakt_id == null) return;
    const slug = generateMediaSlug(item.trakt_id, undefined, item.baslik);
    router.push({ pathname: item.tip === 'show' ? '/show/[id]' : '/movie/[id]',
      params: { id: slug, ...(item.tmdb_id && { tmdbId: String(item.tmdb_id) }) } });
  }

  return (
    <SafeAreaView style={styles.arka}>
      <SettingsHeader title={t('media:listDetail')} isDesktop={false} onBack={geri} />
      {sorgu.misafir ? <Text style={styles.durum}>{t('common:guestRestrictedMessage')}</Text>
        : bulunamadi ? <Text accessibilityRole="header" style={styles.durum}>{t('media:listeBulunamadi')}</Text>
        : sorgu.yukleniyor && !liste || sorgu.yeniId ? <ActivityIndicator style={styles.yukleniyor} color={nativeColor('steel', '#8CA5B5')} />
        : !liste ? <View style={[styles.durum, styles.satir]}>
          {!!sorgu.hata && <Text style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>}
          {dugme(t('common:retry'), () => void sorgu.yenile(), false)}
        </View>
        : <FlatList data={gorunenOgeler} keyExtractor={item => item.kaymak_id}
          contentContainerStyle={styles.icerik}
          ListHeaderComponent={<View>
            <ListeDetayBasligi liste={liste} benim={benim} mesgul={mesgul}
              ogeSiniri={benim ? raf?.limitler?.liste_basi_oge : undefined}
              izlenmemis={izlenmemis} onIzlenmemis={() => setIzlenmemis(x => !x)}
              onDuzenle={() => {
                temizle();
                setDuzenleme({ id, form: { ad: liste.ad, aciklama: liste.aciklama, gizlilik: liste.gizlilik, sirali: liste.sirali } });
              }}
              onSil={() => void sil()} />
            {benim && form && <View style={styles.panel}>
              <ListeFormAlanlari form={form} degistir={deger => setDuzenleme({ id, form: deger })} />
              <View style={styles.satir}>
                <ListeDugmesi etiket={t('common:save')} tur="vurgu" onPress={kaydet} kapali={mesgul || !listeFormuGecerli(form)} />
                {dugme(t('common:cancel'), () => setDuzenleme(undefined))}
              </View>
            </View>}
            {!benim && benimId && liste.gizlilik === 'herkes' && <View style={styles.satir}>
              <ListeDugmesi etiket={t('media:listeSikayet')} onPress={() => setSikayet(id)} kapali={mesgul}
                ikon={<Flag size={14} color={nativeColor('steel', '#8CA5B5')} />} />
            </View>}
            {!benim && sikayet === id && <View style={[styles.panel, styles.satir]}>
              {(Object.keys(nedenler) as ListeSikayetNedeni[]).map(neden => <React.Fragment key={neden}>
                {dugme(t(nedenler[neden]), () => void calistir(
                  () => listeyiSikayetEt(id, neden), () => {
                    setSikayet(undefined);
                    notify(t('media:listeSikayet'), t('media:listeSikayetAlindi'));
                  }))}
              </React.Fragment>)}
            </View>}
            {!!sorgu.hata && <View style={[styles.satir, styles.uyari]}>
              <Text accessibilityRole="alert" style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>
              {dugme(t('common:retry'), () => void sorgu.yenile())}
            </View>}
            {!!hataMetni && <Text accessibilityRole="alert" style={[styles.metin, styles.uyari]}>{hataMetni}</Text>}
          </View>}
          renderItem={({ item }) => (
            <ListeOgeSatiri oge={item} sirali={liste.sirali} onAc={item.trakt_id == null ? undefined : () => ac(item)}
              eylem={benim ? {
                kapali: mesgul, yukariKapali: item.sira <= 1, asagiKapali: item.sira >= liste.oge_sayisi,
                yukari: () => void calistir(() => listeOgesiniTasi(id, item.kaymak_id, 'yukari'), sorgu.degisiklikUygulandi),
                asagi: () => void calistir(() => listeOgesiniTasi(id, item.kaymak_id, 'asagi'), sorgu.degisiklikUygulandi),
                cikar: () => void calistir(() => listeOgesiniCikar(id, item.kaymak_id), sorgu.degisiklikUygulandi),
              } : undefined} />
          )}
          ListEmptyComponent={<View style={styles.bos}>
            <View style={styles.bosRozet}><ListVideo size={26} color={nativeColor('steel', '#8CA5B5')} /></View>
            <Text style={styles.bosBaslik}>{t(izlenmemis ? 'media:listeIzlenmemisBos' : 'media:emptyListTitle')}</Text>
            {!izlenmemis && benim && <Text style={styles.bosAlt}>{t('media:emptyListText')}</Text>}
          </View>}
          ListFooterComponent={sorgu.detay?.sonraki_imlec != null ? <View style={styles.devam}>{dugme(
            t('media:listeDevam'), () => void sorgu.devam(), sorgu.yukleniyor || mesgul,
          )}</View> : null}
        />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  arka: { flex: 1, backgroundColor: nativeColor('background', '#0C1D2B') },
  icerik: { width: '100%', maxWidth: 820, alignSelf: 'center', padding: 16, gap: 8, flexGrow: 1 },
  yukleniyor: { marginTop: 40 },
  durum: { padding: 16, color: nativeColor('text', '#E6E9E8') },
  metin: { color: nativeColor('text', '#E6E9E8') },
  satir: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  panel: {
    gap: 12, padding: 14, borderRadius: 16, marginBottom: 14,
    backgroundColor: nativeColor('surface', '#15222E'), borderWidth: 1, borderColor: nativeColor('border', '#263B4F'),
  },
  uyari: { marginBottom: 12 },
  bos: {
    alignItems: 'center', gap: 8, paddingVertical: 36, paddingHorizontal: 24, borderRadius: 18,
    borderWidth: 1, borderStyle: 'dashed', borderColor: nativeColor('border', '#263B4F'),
  },
  bosRozet: {
    width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 4,
    backgroundColor: nativeTint('steel', 0.1, 'rgba(140,165,181,0.10)'),
  },
  bosBaslik: { fontSize: 16, fontWeight: '700', color: nativeColor('text', '#E6E9E8') },
  bosAlt: { fontSize: 13, lineHeight: 19, textAlign: 'center', color: nativeColor('muted', '#9AAAB8'), maxWidth: 320 },
  devam: { alignItems: 'center', marginTop: 8 },
});
