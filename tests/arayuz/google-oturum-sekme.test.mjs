// v1.0.4 · eski web sekmesi B (a)–(d) + Ç7 kabul 1 (yaşa göre sessiz yenileme) ve 6 (geçici hata, iki sekme).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import { uuidA, belge, firsat, bekle, sekme, googleDiski, isler, IZLEME } from './google-oturum-yardimci.mjs';

const React = createRequire(import.meta.url)('react');
const YENILE = '/account/oturum-yenile';
const birIs = JSON.stringify({ version: 1, jobs: [{ id: 'is-1' }] });
const istekSayisi = (s, yol) => s.istekler.filter((i) => i.yol === yol).length;

/** Sekme + AuthContext; Supabase belge ucu `belgeYaniti(token)` ile yanıtlar, istekler `supabase`'e yazılır. */
async function acikSekme(t, belgeYaniti, disk, secenek) {
  const s = sekme(t, secenek);
  if (disk) {
    googleDiski(s.storage, disk);
    s.storage.setItem(IZLEME + uuidA, birIs);
  }
  s.supabase = [];
  s.ag.fetch = async (url, init) => {
    const token = JSON.parse(init.body).traktAccessToken;
    s.supabase.push(token);
    const [durum, veri] = belgeYaniti(token);
    return Response.json(veri, { status: durum });
  };
  const i18n = s.load('locales/index.ts').default;
  await bekle(() => i18n.isInitialized, 'i18n');
  const { AuthProvider } = s.load('context/AuthContext.tsx');
  s.render(() => React.createElement(AuthProvider, null, null));
  s.kimlik = s.load('features/feed/services/supabaseKimlik.ts');
  return s;
}
const jwt = (token) => [200, { success: true, token: 'JWT-' + token.slice(-4), expiresAt: Date.now() / 1000 + 900 }];
const ret = [401, { success: false, code: 'invalid_token' }];

test('B (a) · diskte yeni anahtar: eski sekme tek 401\'den sonra düzelir, yenileme isteği 0', async (t) => {
  const A0 = belge(uuidA, 2, 30, 'eski');
  const A1 = belge(uuidA, 0, 30, 'yeni');
  const s = await acikSekme(t, (tok) => (tok === A1 ? jwt(tok) : ret), A0);
  await bekle(async () => (await s.kimlik.supabaseErisimTokeni(), s.supabase.length > 0), 'açılış belgesi');
  // Öbür sekme belgeyi yeniledi; bu sekmenin belleği eski.
  s.storage.setItem('traktAccessToken', A1);
  await bekle(async () => (await s.kimlik.supabaseErisimTokeni()) === 'JWT-' + A1.slice(-4), 'düzeldi');
  assert.equal(s.supabase.filter((x) => x === A0).length, 1, 'eski belgeyle tek 401');
  assert.equal(istekSayisi(s, YENILE), 0, 'yenileme isteği yok');
  assert.equal(s.uyarilar.length, 0);
  // Worker'dan eski belgeyle 401: çıkış yok, disk okunur.
  s.worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token' } });
  await s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A0}` } }).catch(() => {});
  for (let i = 0; i < 20; i++) await firsat();
  assert.equal(s.storage.getItem('traktAccessToken'), A1);
});

test('B (b) · anahtar ölü: en çok bir yenileme, sonra açık uyarı ve istekler durur', async (t) => {
  const A0 = belge(uuidA, 2);
  const s = await acikSekme(t, () => ret, A0);
  s.worker[YENILE] = () => ({ status: 401, data: { success: false, code: 'invalid_token', neden: 'sure_doldu' } });
  await bekle(async () => (await s.kimlik.supabaseErisimTokeni(), s.supabase.length > 0), 'ilk istek');
  await bekle(() => s.storage.getItem('traktAccessToken') === null, 'süre doldu çıkışı');
  for (let i = 0; i < 5; i++) await s.kimlik.supabaseErisimTokeni();
  assert.equal(istekSayisi(s, YENILE), 1, 'tek yenileme');
  assert.equal(s.supabase.length, 1, 'belge isteği döngüsü durdu');
  assert.ok(s.uyarilar.some((u) => /süresi doldu/i.test(u)), 'açık uyarı');
  assert.equal(isler(s.storage, IZLEME, uuidA).length, 1, 'işaretler kalır');
});

test('B (c) · 429 / 5xx / çevrimdışı: uyarı yok, çıkış yok; sekme öne gelince bir hak daha', async (t) => {
  for (const hata of [429, 502, 'ag']) {
    const A0 = belge(uuidA, 2);
    const s = await acikSekme(t, () => ret, A0);
    s.worker[YENILE] = () => { if (hata === 'ag') throw new Error('Network Error'); return { status: hata, data: {} }; };
    await bekle(async () => (await s.kimlik.supabaseErisimTokeni(), istekSayisi(s, YENILE) === 1), 'yenileme denendi');
    for (let i = 0; i < 20; i++) await firsat();
    for (let i = 0; i < 3; i++) await s.kimlik.supabaseErisimTokeni();
    assert.equal(s.storage.getItem('traktAccessToken'), A0, `${hata}: çıkış yok`);
    assert.equal(s.uyarilar.length, 0, `${hata}: uyarı yok`);
    assert.equal(s.supabase.length, 1, `${hata}: döngü durdu`);
    s.load('services/auth/eskiSekme.ts').eskiSekmeOneGeldi();
    await bekle(() => istekSayisi(s, YENILE) === 2, `${hata}: öne gelince yeniden`);
  }
});

test('B (d) · telefon: kurtarıcı kurulmaz, öne gelme bir şey yapmaz; misafir ve Trakt oturumu yenilenmez', async (t) => {
  const olay = [];
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const eski = tsLoader(root, {
    'react-native': { Platform: { OS: 'android' } },
    '../../utils/secureStorage': { getItemAsync: async () => 'x' },
    '../../features/feed/services/supabaseKimlik': { onSupabaseKimlikReddi: () => { olay.push('abone'); return () => {}; }, supabaseKimliginiDurdur: () => olay.push('durdur') },
    '../api/traktClient': { isKaymakSessionToken: () => true, refreshAccessToken: async () => olay.push('trakt') },
    './oturumYenile': { belgeyiZorlaYenile: async () => olay.push('yenile') },
    './oturumDenetimi': { diskOturumunuDenetle: () => olay.push('disk') },
    './sessionEpoch': { oturumDiskIsi: (f) => f() },
  })('services/auth/eskiSekme.ts');
  eski.eskiSekmeKurtariciniKur();
  eski.eskiSekmeOneGeldi();
  assert.deepEqual(olay, []);
  for (const [ad, kur] of [
    ['misafir', (st) => { st.setItem('traktGuestMode', 'true'); }],
    ['trakt', (st) => { st.setItem('traktAccessToken', belge(uuidA, 9)); st.setItem('traktAuthProvider', 'trakt'); }],
  ]) {
    const s = sekme(t);
    kur(s.storage);
    assert.equal(await s.load('services/auth/oturumYenile.ts').oturumuGerekirseYenile(), 'kapsam_disi', ad);
    assert.equal(istekSayisi(s, YENILE), 0, ad);
  }
});

test('Ç7 kabul 1 · 8 günlük belge → tek istek, yeni belge; kuyruk, önbellek, kuşak sıfırlanmaz. 6 günlük → istek yok', async (t) => {
  for (const [gun, beklenen] of [[8, 1], [6, 0]]) {
    const s = sekme(t);
    const eskiBelge = belge(uuidA, gun);
    googleDiski(s.storage, eskiBelge);
    s.storage.setItem(IZLEME + uuidA, birIs);
    s.storage.setItem('kaymak-onbellek-deneme', 'kalir');
    const yeni = belge(uuidA, 0, 30, 'tazelendi');
    s.worker[YENILE] = () => ({ data: { success: true, yenilendi: true, kaymakOturum: yeni, bitis: Date.now() + 30 * 864e5 } });
    const i18n = s.load('locales/index.ts').default;
    await bekle(() => i18n.isInitialized, 'i18n');
    const { AuthProvider } = s.load('context/AuthContext.tsx');
    s.render(() => React.createElement(AuthProvider, null, null));
    for (let i = 0; i < 30; i++) await firsat();
    const kusak = s.m.epoch.oturumKusagi();
    if (beklenen) await bekle(() => s.storage.getItem('traktAccessToken') === yeni, 'yenilendi');
    for (let i = 0; i < 10; i++) await firsat();
    assert.equal(istekSayisi(s, YENILE), beklenen, `${gun} gün`);
    assert.equal(s.storage.getItem('traktAccessToken'), beklenen ? yeni : eskiBelge);
    assert.equal(s.m.epoch.oturumKusagi(), kusak, 'kuşak ilerlemez');
    assert.equal(s.storage.getItem(IZLEME + uuidA), birIs);
    assert.equal(s.storage.getItem('kaymak-onbellek-deneme'), 'kalir');
    assert.equal(s.storage.getItem('traktAuthProvider'), 'google');
  }
});

test('Ç7 kabul 6 · çevrimdışı/429/502: çıkış yok; iki sekme: biri yenileyince öbürü kuşağını bozmadan yeni belgeye geçer', async (t) => {
  for (const hata of ['ag', 429, 502]) {
    const s = sekme(t);
    const A = belge(uuidA, 8);
    googleDiski(s.storage, A);
    s.worker[YENILE] = () => { if (hata === 'ag') throw new Error('Network Error'); return { status: hata, data: {} }; };
    assert.equal(await s.load('services/auth/oturumYenile.ts').oturumuGerekirseYenile(), 'ertelendi');
    assert.equal(s.storage.getItem('traktAccessToken'), A);
    assert.equal(s.uyarilar.length, 0);
  }
  const A = belge(uuidA, 3);
  const s1 = await acikSekme(t, jwt, A);
  const s2 = await acikSekme(t, jwt, null, { depo: s1.storage });
  for (let i = 0; i < 30; i++) await firsat();
  const kusak2 = s2.m.epoch.oturumKusagi();
  const yeni = belge(uuidA, 0, 30, 'tazelendi');
  s1.worker[YENILE] = () => ({ data: { success: true, yenilendi: true, kaymakOturum: yeni } });
  assert.equal(await s1.load('services/auth/oturumYenile.ts').oturumuGerekirseYenile(Date.now() + 5 * 864e5), 'yenilendi');
  s2.m.olay.diskOturumunuDenetle();
  await bekle(async () => (await s2.kimlik.supabaseErisimTokeni()) === 'JWT-' + yeni.slice(-4), 'sekme 2 yeni belgede');
  assert.equal(s2.m.epoch.oturumKusagi(), kusak2, 'sekme 2 kuşağı aynı (ekran sıfırlanmaz)');
  assert.equal(s1.uyarilar.length + s2.uyarilar.length, 0);
});

test('B1 · Worker isteği eski belgeyle 401 alırsa sekme diskteki belgeye geçer (Supabase belgesi yeni belgeyle istenir)', async (t) => {
  const A0 = belge(uuidA, 2, 30, 'eski');
  const A1 = belge(uuidA, 0, 30, 'yeni');
  const s = await acikSekme(t, jwt, A0);
  for (let i = 0; i < 20; i++) await firsat();
  s.storage.setItem('traktAccessToken', A1);
  s.worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token' } });
  await s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A0}` } }).catch(() => {});
  await bekle(async () => (await s.kimlik.supabaseErisimTokeni()) === 'JWT-' + A1.slice(-4), 'yeni belgeye geçti');
  assert.deepEqual([...s.supabase], [A1]);
});

test('B1 · Trakt\'lı sekme: diskte yeni erişim anahtarı varken 401 → kasa yenilemesi yok, diskteki alınır', async (t) => {
  const s = await acikSekme(t, (tok) => (tok === 'trakt-T1' ? jwt(tok) : ret));
  s.storage.setItem('traktAccessToken', 'trakt-T0');
  s.storage.setItem('traktAuthProvider', 'trakt');
  s.storage.setItem('kaymakOturum', belge(uuidA, 1));
  s.storage.setItem('kaymakMyUsername', 'ad');
  s.storage.setItem('kaymakMyAvatarUrl', 'https://img.invalid/a.png');
  const { AuthProvider } = s.load('context/AuthContext.tsx');
  s.render(() => React.createElement(AuthProvider, null, null));
  for (let i = 0; i < 30; i++) await firsat();
  s.storage.setItem('traktAccessToken', 'trakt-T1');
  await bekle(async () => (await s.kimlik.supabaseErisimTokeni()) === 'JWT-' + 'trakt-T1'.slice(-4), 'düzeldi');
  assert.equal(s.istekler.filter((i) => i.yol.startsWith('/auth/trakt')).length, 0, 'kasa yenilemesi yok');
});

test('B2 · aynı belge için ikinci kurtarma yenileme atmaz; durdurulan belge geri çekilme bitse de istenmez', async (t) => {
  const A0 = belge(uuidA, 2);
  const s = await acikSekme(t, () => ret, A0);
  s.worker[YENILE] = () => ({ status: 503, data: {} });
  const eski = s.load('services/auth/eskiSekme.ts');
  assert.equal(await eski.eskiSekmeyiKurtar(A0), 'yenileme');
  assert.equal(await eski.eskiSekmeyiKurtar(A0), 'denendi');
  assert.equal(istekSayisi(s, YENILE), 1);
  s.kimlik.supabaseKimliginiTemizle(); // geri çekilme süresi doldu
  assert.equal(await s.kimlik.supabaseErisimTokeni(), null);
  assert.equal(s.supabase.length, 0, 'durdurulan belgeyle istek yok');
});
