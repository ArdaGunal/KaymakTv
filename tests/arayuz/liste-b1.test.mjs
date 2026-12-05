import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import axios from 'axios';
import { tsLoader } from '../ts-test-loader.mjs';
import { domKur } from '../spoiler-dom.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const id = n => 'ab123456-ab12-4abc-ab12-' + String(n).padStart(12, '0');
const kaymakId = (tip, n) => tip + '_' + n.toString(16).padStart(32, '0');
const liste = (n, alanlar) => ({
  id: id(n), sahip_id: id(9), ad: 'قائمة ' + n, aciklama: 'وصف', gizlilik: 'herkes',
  sirali: true, kaynak: 'kaymak', oge_sayisi: 2, onizleme: [kaymakId('movie', 1)],
  olusturuldu: '2026-12-05T00:00:00Z', guncellendi: '2026-12-05T00:00:00Z', ...alanlar,
});
const raf = listeler => ({ listeler, sayi: listeler.length,
  limitler: { plan: 'free', en_cok_liste: 3, liste_basi_oge: 200, izleme_listesi: 1000 } });
const listeOgesi = (tip, n, traktId, baslik, sira) => ({
  kaymak_id: kaymakId(tip, n), trakt_id: traktId, tip, baslik, sira,
  yil: null, tmdb_id: null, trakt_rank: null, eklendi_at: '2026-12-05T00:00:00Z',
});
const beklet = () => {
  let coz;
  const promise = new Promise(r => { coz = r; });
  return { promise, coz };
};
const hataCevabi = (code, alanlar = {}) => ({ success: false, code, ...alanlar });
const kaynak = f => fs.readFileSync(path.join(root, f), 'utf8');

async function ortam(t, yanit, { web = false, mutasyon = {} } = {}) {
  const dom = web ? domKur(t, { tarayici: true }) : null;
  const React = require('react');
  const i18n = require('i18next').createInstance();
  const ceviri = require('react-i18next');
  await i18n.init({ lng: 'en', ns: ['media', 'common'], resources: { en: {
    media: JSON.parse(kaynak('locales/en/media.json')), common: JSON.parse(kaynak('locales/en/common.json')),
  } }, interpolation: { escapeValue: false } });
  const disk = new Map();
  const localStorage = {
    getItem: k => disk.get(k) ?? null,
    setItem: (k, v) => disk.set(k, String(v)),
    removeItem: k => disk.delete(k),
  };
  const onceki = globalThis.window;
  if (dom) globalThis.window.localStorage = localStorage;
  else {
    globalThis.window = { localStorage };
    t.after(() => { globalThis.window = onceki; });
  }
  const istekler = [];
  const http = axios.create({
    adapter: async config => {
      const yol = new URL(config.url).pathname;
      const body = JSON.parse(config.data);
      istekler.push({ yol, body });
      const data = await yanit(yol, body);
      const status = data.success === false ? (data.status ?? 409) : 200;
      const cevap = { status, statusText: String(status), data: { success: true, ...data }, headers: {}, config };
      if (status >= 400) throw new axios.AxiosError('HTTP ' + status, 'ERR_BAD_REQUEST', config, undefined, cevap);
      return cevap;
    },
  });
  const native = dom?.nativeWeb ?? { Platform: { OS: 'web' } };
  const router = { push() {}, replace() {} };
  const load = tsLoader(root, {
    axios: { default: http }, react: { ...React, default: React }, 'react-i18next': ceviri, 'react-native': native,
    'expo-secure-store': {}, zustand: require('zustand'),
    '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage/lib/commonjs/AsyncStorage.js'),
    'expo-router': { useRouter: () => router, useLocalSearchParams: () => ({ id: id(1) }) },
    'react-native-safe-area-context': { SafeAreaView: native.View },
    '../context/AuthContext': { useAuth: () => ({ isGuest: false, accessToken: "A", authProvider: "trakt", isLoading: false }) },
    '../context/LibraryContext': { useLibraryActions: () => ({ refreshLibrary: async () => {} }),
      useLibrarySelector: f => f({
      watchedShows: [88, 89].map(trakt => ({ show: { ids: { trakt } } })),
      showProgressMap: { 88: { aired: 8, completed: 8 }, 89: { aired: 8, completed: 1 } },
      watchedMovies: [{ movie: { ids: { trakt: 99 } } }],
    }) },
    '../features/feed/hooks/useMyUserId': { useMyUserId: () => id(9) },
    '../hooks/useAppBack': { useAppBack: () => () => {} },
    '../components/settings/SettingsHeader': { SettingsHeader: () => null },
    '../components/MediaPoster': { default: () => null },
    '../MediaPoster': { default: () => null },
    '../icons': new Proxy({}, { get: () => () => null }),
    '../components/icons': new Proxy({}, { get: () => () => null }),
    '../utils/confirmDialog': { confirmAsync: async () => true },
  }, { localStorage }, Object.fromEntries(Object.entries(mutasyon).map(([f, fn]) => [path.join(root, f), fn(kaynak(f))])));
  const epoch = load('services/auth/sessionEpoch.ts');
  function gir(kim) {
    epoch.oturumKusaginiIlerlet();
    localStorage.setItem('traktAccessToken', kim);
  }
  gir('A');
  const goster = (F, props) => dom.goster(React.createElement(ceviri.I18nextProvider, { i18n }, React.createElement(F, props)));
  return { api: load('services/api/kaymakListeler.ts'), load, disk, gir, goster, dom, istekler, i18n };
}

test('Worker hata kodları ve kota ayrıntıları tipli kalır', async t => {
  const codes = ['liste_limit', 'oge_limit', 'izleme_limit', 'liste_bulunamadi', 'yetki_yok', 'iceal_degisti',
    'iceal_kararsiz', 'iceal_eski', 'liste_cok_buyuk', 'trakt_hata', 'trakt_ag', 'trakt_yetki', 'trakt_gerekli',
    'trakt_hesap_uyusmuyor', 'trakt_limit', 'katalog_gecici', 'gecersiz_istek', 'cok_istek', '55000',
    'sunucu_hatasi', 'liste_ad_bos', 'liste_ad_uzun', 'liste_aciklama_uzun', 'liste_gizlilik_gecersiz',
    'liste_degisim_gecersiz', 'yapim_gecersiz', 'liste_sirali_degil', 'oge_bulunamadi', 'hedef_yok',
    'kendi_icerigin', 'katalogda_yok'];
  let code;
  const { api } = await ortam(t, () => hataCevabi(code, code === 'izleme_limit' ? { toplam: 1001, sinir: 1000 } : {}));
  for (code of codes) {
    await assert.rejects(api.listelerimiOku(), e => e instanceof api.KaymakListeHatasi && e.code === code
      && (code !== 'izleme_limit' || (e.ayrinti.toplam === 1001 && e.ayrinti.sinir === 1000)));
  }
});

async function gecListeYaniti(t, mutasyon) {
  const basladi = beklet(), yanit = beklet();
  const { api, load, gir, disk } = await ortam(t, (_yol, b) => {
    if (b.traktAccessToken === 'B') return raf([liste(2, { ad: 'B' })]);
    basladi.coz();
    return yanit.promise;
  }, { mutasyon });
  const store = load('store/kaymakListeStore.ts');
  const bekleyen = store.listeSorgula('mine', api.listelerimiOku);
  await basladi.promise;
  gir('B');
  assert.equal(store.useKaymakListeStore.getState().kayitlar.mine, undefined);
  await store.listeSorgula('mine', api.listelerimiOku);
  yanit.coz(raf([liste(1, { ad: 'A' })]));
  await bekleyen;
  assert.equal(store.useKaymakListeStore.getState().kayitlar.mine.veri.listeler[0].ad, 'B', 'B rafı A yanıtıyla değişti');
  assert.deepEqual([...disk.keys()], ['traktAccessToken']);
}

test('A yanıtı B rafına yazılmaz', t => gecListeYaniti(t));
test('Kuşak denetimi mutasyonu raf izolasyonu sınamasını bozar', t => assert.rejects(gecListeYaniti(t, {
  'services/auth/sessionEpoch.ts': s => s.replace('baslangic === kusak', 'true'),
}), { code: 'ERR_ASSERTION', message: /B rafı A yanıtıyla değişti/ }));

// Satır eylemleri yalnız ikonlu düğmedir: adı aria-label'da (M721).
const dugmeAdi = n => n.textContent || n.getAttribute('aria-label');
const dugme = (dom, etiket) => dom.dugumler().find(n => n.getAttribute('role') === 'button' && dugmeAdi(n) === etiket);
const kutu = (dom, ad) => dom.dugumler().find(n => n.getAttribute('role') === 'checkbox' && n.textContent.includes(ad));
const kapali = n => n?.getAttribute('aria-disabled') === 'true' || n?.hasAttribute('disabled');

test('RNW AddToListModal üyelik okunamadığında kaydetmeyi kapatır', async t => {
  const { dom, goster, load, istekler, i18n } = await ortam(t, yol =>
    yol === '/list/mine' ? raf([liste(1)]) : hataCevabi('sunucu_hatasi'), { web: true });
  await goster(load('components/AddToListModal.tsx').default, {
    visible: true, onClose: () => assert.fail('Modal kapanmamalı'), mediaId: 12, mediaType: 'movie',
  });
  const kaydet = dugme(dom, i18n.t('common:save'));
  assert.ok(kaydet && kapali(kaydet));
  await dom.tikla(kaydet);
  assert.equal(istekler.filter(r => r.yol === '/list/membership').length, 0);
});

test('Üyelik okuması sayı ve hatalı katalog kimliklerini reddeder', async t => {
  let kaymak_id;
  const { api } = await ortam(t, () => ({ kaymak_id, listeler: [] }));
  for (kaymak_id of [1, 'movie_1', kaymakId('episode', 1), 'movie_' + 'A'.repeat(32)]) {
    await assert.rejects(api.uyelikleriOku({ trakt: { movieId: 12 } }), { code: 'sunucu_hatasi' });
  }
});

async function atomikKaydet(t, mutasyon, hata = true, kanonikId = kaymakId('movie', 1)) {
  let kapandi = 0;
  const { dom, goster, load, istekler, i18n } = await ortam(t, (yol) => {
    if (yol === '/list/mine') return raf([liste(1), liste(2)]);
    if (yol === '/list/memberships') return { kaymak_id: kanonikId, listeler: kanonikId ? [id(1)] : [] };
    if (yol === '/list/membership') return hata ? hataCevabi('oge_limit', { listId: id(2) })
      : { kaymak_id: kaymakId('movie', 1), eklenen: kanonikId ? [id(2)] : [id(1), id(2)],
        cikarilan: [], listeler: [id(1), id(2)] };
    assert.fail(yol);
  }, { web: true, mutasyon });
  await goster(load('components/AddToListModal.tsx').default, {
    visible: true, onClose: () => { kapandi++; }, mediaId: 12, mediaType: 'movie',
  });
  assert.equal(kutu(dom, liste(1).ad)?.getAttribute('aria-checked'), String(kanonikId !== null));
  if (kanonikId === null) await dom.tikla(kutu(dom, liste(1).ad));
  await dom.tikla(kutu(dom, liste(2).ad));
  assert.equal(kutu(dom, liste(2).ad)?.getAttribute('aria-checked'), 'true');
  const kaydet = dugme(dom, i18n.t('common:save'));
  assert.ok(kaydet && !kapali(kaydet), 'Geçerli üyelik okuması Kaydet düğmesini açmalı');
  await dom.tikla(kaydet);
  assert.deepEqual(istekler.find(r => r.yol === '/list/memberships').body,
    { trakt: { movieId: 12 }, traktAccessToken: 'A' });
  assert.deepEqual(istekler.filter(r => r.yol === '/list/membership').map(r => r.body), [
    { ...(kanonikId ? { kaymakId: kanonikId } : { trakt: { movieId: 12 } }),
      listIds: [id(1), id(2)], traktAccessToken: 'A' },
  ], 'Üyelik kümesi tek istekle yazılmalı');
  assert.equal(kapandi, hata ? 0 : 1);
  if (hata) assert.ok(dom.document.body.textContent.includes(i18n.t('media:listeOgeKotaHatasi')));
}

test('RNW çoklu üyeliği bir defada yazar ve hata kısmi başarı sayılmaz', t => atomikKaydet(t));
test('RNW üyelik başarılıysa modal kapanır', t => atomikKaydet(t, {}, false));
test('Katalog eşleşmesi yoksa atomik yazım Trakt konumunu kullanır', t => atomikKaydet(t, {}, false, null));
test('RNW boş rafla üyelik yazımı hesap rafını geçersiz kılar', async t => {
  const { api, dom, goster, load, i18n } = await ortam(t, (yol) => {
    if (yol === '/list/mine') return raf([]);
    if (yol === '/list/user') return raf([liste(1)]);
    if (yol === '/list/memberships') return { kaymak_id: kaymakId('movie', 1), listeler: [] };
    // Başka cihazın okuma sonrasında eklediği üyelik, tam küme yazımında çıkarılır.
    return { kaymak_id: kaymakId('movie', 1), eklenen: [], cikarilan: [id(1)], listeler: [] };
  }, { web: true });
  const store = load('store/kaymakListeStore.ts');
  const rafAnahtari = 'user:' + id(9);
  await store.listeSorgula(rafAnahtari, () => api.kullaniciListeleriniOku(id(9)));
  await goster(load('components/AddToListModal.tsx').default, { visible: true, onClose() {}, mediaId: 12, mediaType: 'movie' });
  await dom.tikla(dugme(dom, i18n.t('common:save')));
  assert.equal(store.useKaymakListeStore.getState().kayitlar[rafAnahtari].bayat, true);
});

test('RNW boş seçim ve katalog eşleşmesi yoksa Kaydet yazmadan kapatır', async t => {
  let kapandi = 0;
  const { dom, goster, load, istekler, i18n } = await ortam(t, yol => yol === '/list/mine' ? raf([liste(1)])
    : yol === '/list/memberships' ? { kaymak_id: null, listeler: [] } : hataCevabi('katalogda_yok'), { web: true });
  await goster(load('components/AddToListModal.tsx').default, {
    visible: true, onClose: () => { kapandi++; }, mediaId: 12, mediaType: 'movie',
  });
  await dom.tikla(dugme(dom, i18n.t('common:save')));
  assert.deepEqual([kapandi, istekler.filter(r => r.yol === '/list/membership').length], [1, 0]);
});

test('Çoklu yazım mutasyonu atomiklik sınamasını bozar', t => assert.rejects(atomikKaydet(t, {
  'components/AddToListModal.tsx': s => s.replace('() => uyelikleriYaz(yapim, secili)',
    '() => Promise.all(secili.map(id => uyelikleriYaz(yapim, [id])))'),
}), { code: 'ERR_ASSERTION', message: /Üyelik kümesi tek istekle yazılmalı/ }));

test('RNW sıralı liste detayı hareket sınırlarını ve A9 izleme eşlemesini uygular', async t => {
  const ov = { id: id(9), username: 'sahip', display_name: null, avatar_url: null };
  const ogeler = [
    listeOgesi('show', 1, 88, 'Tamamlandı', 1),
    listeOgesi('show', 2, null, 'Eşlemesiz', 2),
    listeOgesi('show', 3, 89, 'Başlandı', 3),
    listeOgesi('movie', 4, 99, 'İzlenen film', 4),
  ];
  const { dom, goster, load, istekler, i18n } = await ortam(t, yol => {
    if (yol === '/list/detail') return { liste: liste(1, { sahip: ov, oge_sayisi: ogeler.length }), ogeler, sonraki_imlec: null };
    if (yol === '/list/mine') return raf([liste(1)]);
    if (yol === '/list/item/move') return { degisti: true, sira: 2 };
    assert.fail(yol);
  }, { web: true });
  await goster(load('screens/KaymakListeDetayScreen.tsx').default);
  const hareket = anahtar => dom.dugumler().filter(n => n.getAttribute('role') === 'button'
    && dugmeAdi(n) === i18n.t('media:' + anahtar));
  assert.deepEqual(hareket('listeYukari').map(kapali), [true, false, false, false]);
  assert.deepEqual(hareket('listeAsagi').map(kapali), [false, false, false, true]);
  assert.ok(dom.dugumler().some(n => n.getAttribute('dir') === 'auto' && n.textContent === liste(1).ad));
  await dom.tikla(hareket('listeAsagi')[0]);
  assert.deepEqual(istekler.find(r => r.yol === '/list/item/move').body, {
    listId: id(1), kaymakId: kaymakId('show', 1), yon: 'asagi', traktAccessToken: 'A',
  });
  await dom.tikla(kutu(dom, i18n.t('media:listeIzlenmemis')));
  assert.ok(!dom.document.body.textContent.includes('Tamamlandı'));
  assert.ok(!dom.document.body.textContent.includes('İzlenen film'));
  assert.ok(dom.document.body.textContent.includes('Eşlemesiz'));
  assert.ok(dom.document.body.textContent.includes('Başlandı'));
});

test('RNW taşıma yalnız ilgili listeyi yeniler ve yüklenmiş ikinci sayfayı korur', async t => {
  const yenileme = beklet();
  let tasindi = false;
  const sahip = { id: id(9), username: 'sahip', display_name: null, avatar_url: null };
  const ilk = listeOgesi('movie', 1, 11, 'Birinci öğe', 1);
  const ikinci = listeOgesi('movie', 2, 12, 'İkinci öğe', 2);
  const { api, dom, goster, load, istekler, i18n } = await ortam(t, async (yol, b) => {
    if (yol === '/list/item/move') { tasindi = true; return { degisti: true, sira: 2 }; }
    if (yol === '/list/mine') return raf([liste(1), liste(2)]);
    if (yol === '/list/user') return { sayi: 1, listeler: [liste(2, { sahip_id: b.userId })] };
    if (yol === '/list/detail' && b.listId === id(2)) {
      return { liste: liste(2, { sahip }), ogeler: [ilk, ikinci], sonraki_imlec: null };
    }
    assert.equal(yol, '/list/detail');
    if (tasindi && b.cursor != null) await yenileme.promise;
    const oge = b.cursor == null ? (tasindi ? ikinci : ilk) : (tasindi ? ilk : ikinci);
    return { liste: liste(1, { sahip }), ogeler: [{ ...oge, sira: b.cursor == null ? 1 : 2 }],
      sonraki_imlec: b.cursor == null ? 1 : null };
  }, { web: true });
  const { listeSorgula, useKaymakListeStore } = load('store/kaymakListeStore.ts');
  const kayitlar = () => useKaymakListeStore.getState().kayitlar;
  const otekiDetay = 'detail:' + id(2);
  const benimRafim = 'user:' + id(9);
  const otekiRaf = 'user:' + id(8);
  await Promise.all([
    listeSorgula(benimRafim, () => api.kullaniciListeleriniOku(id(9))),
    listeSorgula(otekiRaf, () => api.kullaniciListeleriniOku(id(8))),
    listeSorgula(otekiDetay, async () => ({ ...await api.listeyiOku(id(2)), sayfaSayisi: 1 })),
  ]);
  const onceki = kayitlar();
  await goster(load('screens/KaymakListeDetayScreen.tsx').default);
  await dom.tikla(dugme(dom, i18n.t('media:listeDevam')));
  assert.ok(dom.document.body.textContent.includes('İkinci öğe'));
  await dom.tikla(dugme(dom, i18n.t('media:listeAsagi')));
  assert.ok(dom.document.body.textContent.includes('İkinci öğe'), 'Yenileme sırasında ikinci sayfa ekranda kalmalı');
  assert.strictEqual(kayitlar()[otekiDetay], onceki[otekiDetay]);
  assert.strictEqual(kayitlar()[otekiRaf], onceki[otekiRaf]);
  assert.equal(kayitlar()[benimRafim].bayat, true);
  assert.equal(istekler.filter(r => r.yol === '/list/mine').length, 2);
  await dom.React.act(async () => { yenileme.coz(); });
  const detay = kayitlar()['detail:' + id(1)].veri;
  assert.equal(detay.sayfaSayisi, 2);
  assert.deepEqual(Array.from(detay.ogeler, oge => oge.kaymak_id), [ikinci.kaymak_id, ilk.kaymak_id]);
  assert.deepEqual(istekler.filter(r => r.yol === '/list/detail' && r.body.listId === id(1))
    .map(r => r.body.cursor), [undefined, 1, undefined, 1]);
});

const aktarimOzeti = (traktListId, durum = 'hazirlanacak') => ({ traktListId, durum, ad: 'Trakt ' + traktListId, tur: 'liste' });
test('RNW silme ve içe alma eski Trakt bağlantılarının yeniden çözülmesini sağlar', async t => {
  let silindi = false, aktarildi = false;
  const sahip = { id: id(9), username: 'sahip', display_name: null, avatar_url: null };
  const kayit = { liste: liste(1, { sahip, kaynak: 'trakt', trakt_list_id: 301 }), ogeler: [], sonraki_imlec: null };
  const { api, dom, goster, load, i18n } = await ortam(t, (yol, b) => {
    if (yol === '/list/mine') return raf(silindi ? [] : [kayit.liste]);
    if (yol === '/list/detail') return silindi ? hataCevabi('liste_bulunamadi', { status: 404 }) : kayit;
    if (yol === '/list/trakt') return b.traktListId === 301 && !silindi ? { id: id(1) }
      : b.traktListId === 302 && aktarildi ? { id: id(2) } : hataCevabi('liste_bulunamadi', { status: 404 });
    if (yol === '/list/delete') { silindi = true; return { id: id(1), silindi }; }
    if (b.adim === 'basla') return { listeler: [aktarimOzeti(302)] };
    aktarildi = true;
    return { tur: 'liste', bitti: true, traktListId: 302, listId: id(2), ogeSayisi: 0 };
  }, { web: true });
  const { listeSorgula, useKaymakListeStore } = load('store/kaymakListeStore.ts');
  const coz = n => listeSorgula('trakt:' + n, () => api.eskiListeyiCoz(n));
  await Promise.all([coz(301), coz(302)]);
  await goster(load('screens/KaymakListeDetayScreen.tsx').default);
  await dom.tikla(dugme(dom, i18n.t('common:delete')));
  const { useListeAktarimi } = load('hooks/useListeAktarimi.ts');
  let baslat;
  function Aktarim() { baslat = useListeAktarimi().baslat; return null; }
  await goster(Aktarim);
  await dom.React.act(async () => { await baslat(); });
  await Promise.all([coz(301), coz(302)]);
  const kayitlar = useKaymakListeStore.getState().kayitlar;
  assert.deepEqual([silindi, kayitlar['trakt:301'].veri, kayitlar['trakt:301'].hata?.code,
    kayitlar['trakt:302'].veri?.id], [true, undefined, 'liste_bulunamadi', id(2)]);
});

test('İçe alma 3 denemede bırakır; yeniden girdiğinde sürer ve sonuçlar RNW’de görünür', async t => {
  let yeniden = false;
  const { load, goster, dom, i18n, istekler } = await ortam(t, (_yol, b) => {
    if (b.adim === 'basla') return { listeler: [aktarimOzeti(1), aktarimOzeti(2, yeniden ? 'tamamlanmis' : 'hazirlanacak'),
      aktarimOzeti(3, 'kararsiz'), aktarimOzeti(4), aktarimOzeti(5)] };
    if (b.traktListId === 1) return hataCevabi('iceal_degisti');
    if (b.traktListId === 4) return hataCevabi('liste_cok_buyuk', { sinir: 5000 });
    if (b.traktListId === 5 && !yeniden) return hataCevabi('cok_istek');
    return { tur: 'liste', bitti: true, traktListId: b.traktListId, listId: id(b.traktListId), ogeSayisi: 12,
      eslesen: 12, eslesmeyen: 0,
      atlanan: { sezon: 1, bolum: 2, kisi: 3, diger: 0 } };
  }, { web: true });
  const motor = load('services/lists/listeAktarimi.ts');
  await motor.listeAktariminiYurut(id(9), () => {});
  assert.equal((await motor.listeAktarimKaydiniOku(id(9))).durum, 'suruyor');
  assert.equal(istekler.filter(r => r.body.traktListId === 1).length, 3);
  yeniden = true;
  await motor.listeAktariminiYurut(id(9), () => {});
  const kayit = await motor.listeAktarimKaydiniOku(id(9));
  assert.equal(kayit.durum, 'bitti');
  assert.equal(istekler.filter(r => r.body.traktListId === 2).length, 1);
  assert.equal(kayit.satirlar.find(s => s.liste.traktListId === 2).sonuc.ogeSayisi, 12);
  await goster(load('components/lists/ListeAktarimSonuclari.tsx').default, { kayit });
  for (const key of ['listeAktarKararsiz', 'listeAktarCokBuyuk']) {
    assert.ok(dom.document.body.textContent.includes(i18n.t('media:' + key, { sinir: 5000 })));
  }
});

test('İçe alma hesap değişince sonraki adıma geçmez ve B günlüğünü yazmaz', async t => {
  const basladi = beklet(), yanit = beklet();
  const { load, gir, istekler } = await ortam(t, (_yol, b) => {
    if (b.adim === 'basla') return { listeler: [aktarimOzeti(1), aktarimOzeti(2)] };
    basladi.coz();
    return yanit.promise;
  });
  const motor = load('services/lists/listeAktarimi.ts');
  const bitis = motor.listeAktariminiYurut(id(9), () => {}).catch(e => e);
  await basladi.promise;
  gir('B');
  yanit.coz({ bitti: true });
  assert.equal((await bitis).code, 'ERR_CANCELED');
  assert.equal(istekler.filter(r => r.body.adim === 'liste').length, 1);
  assert.equal(await motor.listeAktarimKaydiniOku(id(10)), null);
  assert.equal((await motor.listeAktarimKaydiniOku(id(9))).satirlar.length, 0);
});

test('Statik: Trakt liste uçları yok, liste adı ve açıklaması RTL bileşeninde', () => {
  const dosyalar = ['services', 'hooks', 'components', 'app', 'screens'].flatMap(klasor =>
    fs.readdirSync(path.join(root, klasor), { recursive: true })
      .filter(f => /\.[jt]sx?$/.test(f)).map(f => path.join(klasor, f)));
  for (const f of dosyalar) {
    const src = kaynak(f);
    assert.doesNotMatch(src, /\/users\/me\/lists\b/, f);
    const kalan = src.replace(/<ListeMetni\b[^>]*>[\s\S]*?<\/ListeMetni>/g, '');
    assert.doesNotMatch(kalan, />\s*\{\s*(?:liste|data|item)\??\.(?:ad|aciklama)\s*\}/, f);
  }
});
