import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppBack } from '../hooks/useAppBack';
import { useKaymakListe, useKaymakListeleri, useListeIzlemeSuzgeci } from '../hooks/useKaymakListeleri';
import { useListeIslemi } from '../hooks/useListeIslemi';
import { useListeOgeIslemleri } from '../hooks/useListeOgeIslemleri';
import { useMyUserId } from '../features/feed/hooks/useMyUserId';
import { KaymakListeHatasi, listeOgesiniTasi, listeyiGuncelle, listeyiSil, listeyiSikayetEt,
  type ListeFormu, type ListeOgeleri } from '../services/api/kaymakListeler';
import { listeHataMetni } from '../utils/listeHataMetni';
import { confirmAsync, notify } from '../utils/confirmDialog';
import { oturumKorumasiniAl } from '../services/auth/sessionEpoch';
import { SettingsHeader } from '../components/settings/SettingsHeader';
import AltCekmece from '../components/lists/AltCekmece';
import KaydirilabilirSatir from '../components/lists/KaydirilabilirSatir';
import ListeFormAlanlari, { listeFormuGecerli } from '../components/lists/ListeFormAlanlari';
import ListeDetayBasligi from '../components/lists/ListeDetayBasligi';
import ListeDugmesi from '../components/lists/ListeDugmesi';
import ListeMenusu from '../components/lists/ListeMenusu';
import ListeOgeSatiri from '../components/lists/ListeOgeSatiri';
import { Check, ListVideo, MoreVertical } from '../components/icons';
import { nativeColor, nativeTint } from '../constants/mobilePalette';
import { generateMediaSlug } from '../utils/slugHelper';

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
  useKaymakListeleri(undefined, benim);
  const [form, setForm] = useState<ListeFormu>();
  const [menu, setMenu] = useState(false);
  const [izlenmemis, setIzlenmemis] = useState(false);
  const ogeIslem = useListeOgeIslemleri(id, sorgu.detay?.ogeler ?? [], calistir, mesgul, sorgu.degisiklikUygulandi);
  const gorunenOgeler = useListeIzlemeSuzgeci(ogeIslem.gorunen, izlenmemis);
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
    if (!Object.keys(degisim).length) { setForm(undefined); return; }
    void calistir(() => listeyiGuncelle(id, degisim), () => { sorgu.degisiklikUygulandi(); setForm(undefined); });
  }

  function ac(item: ListeOgeleri) {
    if (item.trakt_id == null) return;
    const slug = generateMediaSlug(item.trakt_id, undefined, item.baslik);
    router.push({ pathname: item.tip === 'show' ? '/show/[id]' : '/movie/[id]',
      params: { id: slug, ...(item.tmdb_id && { tmdbId: String(item.tmdb_id) }) } });
  }
  const tasi = (item: ListeOgeleri, yon: 'yukari' | 'asagi') =>
    void calistir(() => listeOgesiniTasi(id, item.kaymak_id, yon), sorgu.degisiklikUygulandi);

  const menuDugmesi = liste && (benim || benimId) ? (
    <Pressable accessibilityRole="button" accessibilityLabel={t('media:listeMenu')} onPress={() => setMenu(true)}
      hitSlop={8} style={({ pressed }) => [styles.menuDugmesi, pressed && { opacity: 0.6 }]}>
      <MoreVertical size={20} color={nativeColor('text', '#E6E9E8')} />
    </Pressable>
  ) : null;
  const secimSayisi = ogeIslem.secili.size;

  return (
    <SafeAreaView style={styles.arka}>
      <SettingsHeader title="" isDesktop={false} onBack={geri} rightSlot={<View style={styles.sag}>{menuDugmesi}</View>} />
      {sorgu.misafir ? <Text style={styles.durum}>{t('common:guestRestrictedMessage')}</Text>
        : bulunamadi ? <Text accessibilityRole="header" style={styles.durum}>{t('media:listeBulunamadi')}</Text>
        : sorgu.yukleniyor && !liste || sorgu.yeniId ? <ActivityIndicator style={styles.yukleniyor} color={nativeColor('steel', '#8CA5B5')} />
        : !liste ? <View style={[styles.durum, styles.satir]}>
          {!!sorgu.hata && <Text style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>}
          <ListeDugmesi etiket={t('common:retry')} onPress={() => void sorgu.yenile()} />
        </View>
        : <FlatList data={gorunenOgeler} keyExtractor={item => item.kaymak_id}
          contentContainerStyle={styles.icerik} onScrollBeginDrag={ogeIslem.kapat}
          extraData={[ogeIslem.acikSatir, ogeIslem.duzenleme, ogeIslem.secili, mesgul, benim]}
          ListHeaderComponent={<View>
            <ListeDetayBasligi liste={liste} />
            {!!sorgu.hata && <View style={[styles.satir, styles.uyari]}>
              <Text accessibilityRole="alert" style={styles.metin}>{listeHataMetni(t, sorgu.hata)}</Text>
              <ListeDugmesi etiket={t('common:retry')} onPress={() => void sorgu.yenile()} kapali={mesgul} />
            </View>}
            {!!hataMetni && <Text accessibilityRole="alert" style={[styles.hata, styles.uyari]}>{hataMetni}</Text>}
            <View style={styles.serit}>
              {ogeIslem.duzenleme ? <>
                <Text style={styles.seritBaslik}>{secimSayisi ? t('media:listeSecildi', { count: secimSayisi }) : t('media:listeSecimIpucu')}</Text>
                <View style={styles.satir}>
                  {secimSayisi > 0 && <ListeDugmesi etiket={t('media:listeSecilenleriCikar')} tur="tehlike" kapali={mesgul}
                    onPress={() => void ogeIslem.cikar([...ogeIslem.secili])} />}
                  <ListeDugmesi etiket={t('media:listeBitti')} tur="vurgu" onPress={ogeIslem.duzenlemeyiKapat} />
                </View>
              </> : <>
                <Text style={styles.seritBaslik}>{t('media:listeYapimlar')}</Text>
                <Pressable accessibilityRole="checkbox" aria-checked={izlenmemis} accessibilityState={{ checked: izlenmemis }}
                  onPress={() => setIzlenmemis(x => !x)} style={[styles.hap, izlenmemis && styles.hapAcik]}>
                  {izlenmemis && <Check size={12} color={nativeColor('text', '#E6E9E8')} />}
                  <Text style={[styles.hapMetin, izlenmemis && styles.hapMetinAcik]}>{t('media:listeIzlenmemis')}</Text>
                </Pressable>
              </>}
            </View>
          </View>}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          renderItem={({ item }) => (
            <KaydirilabilirSatir etkin={benim && !ogeIslem.duzenleme} acik={ogeIslem.acikSatir === item.kaymak_id}
              degistir={acik => ogeIslem.satiriDegistir(item.kaymak_id, acik)}
              silEtiketi={t('media:listeOgeCikar')} sil={() => void ogeIslem.cikar([item.kaymak_id])}>
              <ListeOgeSatiri oge={item} sirali={liste.sirali}
                onAc={item.trakt_id == null ? undefined : () => { ogeIslem.kapat(); ac(item); }}
                duzenleme={benim && ogeIslem.duzenleme ? {
                  secili: ogeIslem.secili.has(item.kaymak_id), sec: () => ogeIslem.secimiDegistir(item.kaymak_id), kapali: mesgul,
                  yukari: () => tasi(item, 'yukari'), asagi: () => tasi(item, 'asagi'),
                  yukariKapali: item.sira <= 1, asagiKapali: item.sira >= liste.oge_sayisi,
                } : undefined} />
            </KaydirilabilirSatir>
          )}
          ListEmptyComponent={<View style={styles.bos}>
            <View style={styles.bosRozet}><ListVideo size={26} color={nativeColor('steel', '#8CA5B5')} /></View>
            <Text style={styles.bosBaslik}>{t(izlenmemis ? 'media:listeIzlenmemisBos' : 'media:emptyListTitle')}</Text>
            {!izlenmemis && benim && <Text style={styles.bosAlt}>{t('media:emptyListText')}</Text>}
          </View>}
          ListFooterComponent={sorgu.detay?.sonraki_imlec != null ? <View style={styles.devam}>
            <ListeDugmesi etiket={t('media:listeDevam')} onPress={() => void sorgu.devam()} kapali={sorgu.yukleniyor || mesgul} />
          </View> : null}
        />}
      {liste && <ListeMenusu gorunur={menu} kapat={() => setMenu(false)} benim={benim} gizlilik={liste.gizlilik}
        sirali={liste.sirali} bosListe={!liste.oge_sayisi} sikayetEdilebilir={!benim && !!benimId && liste.gizlilik === 'herkes'}
        duzenle={() => { temizle(); setForm({ ad: liste.ad, aciklama: liste.aciklama, gizlilik: liste.gizlilik, sirali: liste.sirali }); }}
        icerikDuzenle={ogeIslem.duzenlemeyiAc}
        gizlilikDegistir={() => void calistir(() => listeyiGuncelle(id, { gizlilik: liste.gizlilik === 'herkes' ? 'gizli' : 'herkes' }),
          sorgu.degisiklikUygulandi)}
        sil={() => void sil()}
        sikayet={neden => void calistir(() => listeyiSikayetEt(id, neden),
          () => notify(t('media:listeSikayet'), t('media:listeSikayetAlindi')))} />}
      {benim && <AltCekmece gorunur={!!form} kapat={() => setForm(undefined)} baslik={t('media:listeDuzenle')}
        alt={form && <ListeDugmesi etiket={t('common:save')} tur="vurgu" style={styles.tamGenislik}
          onPress={kaydet} kapali={mesgul || !listeFormuGecerli(form)} />}>
        {form && <ListeFormAlanlari form={form} degistir={setForm} />}
        {!!hataMetni && form && <Text accessibilityRole="alert" style={[styles.hata, { marginTop: 10 }]}>{hataMetni}</Text>}
      </AltCekmece>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  arka: { flex: 1, backgroundColor: nativeColor('background', '#0C1D2B') },
  sag: { marginLeft: 'auto' },
  menuDugmesi: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: nativeColor('surface', '#15222E'), ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  icerik: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: 32, flexGrow: 1 },
  yukleniyor: { marginTop: 40 },
  durum: { padding: 16, color: nativeColor('text', '#E6E9E8') },
  metin: { color: nativeColor('text', '#E6E9E8') },
  hata: { color: '#E07A73' },
  satir: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  uyari: { marginBottom: 12 },
  serit: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 40,
    paddingVertical: 8, marginBottom: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: nativeColor('border', '#263B4F'),
  },
  seritBaslik: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: nativeColor('muted', '#9AAAB8'), letterSpacing: 0.2 },
  hap: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, height: 30, borderRadius: 15,
    borderWidth: 1, borderColor: nativeColor('border', '#263B4F'), ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  hapAcik: { backgroundColor: nativeColor('primary', '#0F4A80'), borderColor: nativeTint('steel', 0.4, 'rgba(140,165,181,0.4)') },
  hapMetin: { fontSize: 12, fontWeight: '600', color: nativeColor('body', '#C7D0D4') },
  hapMetinAcik: { color: nativeColor('text', '#E6E9E8') },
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
  devam: { alignItems: 'center', marginTop: 12 },
  tamGenislik: { alignSelf: 'stretch', minHeight: 48, borderRadius: 14 },
});
