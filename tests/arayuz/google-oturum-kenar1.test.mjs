// v1.0.4 · Ç7 Kenar 1: eşzamanlı yenileme ve yarıda kopan ağ — altı satır, sahte ağla. Hiçbirinde kuyruk
// eksilmez, en çok bir çıkış olur.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { uuidA, uuidB, belge, firsat, bekle, sekme, googleDiski, ortakKilitler, isler, IZLEME } from './google-oturum-yardimci.mjs';

const React = createRequire(import.meta.url)('react');
const YENILE = '/account/oturum-yenile';
const birIs = JSON.stringify({ version: 1, jobs: [{ id: 'is-1' }] });
const yeniBelge = (sayac) => () => ({ data: { success: true, yenilendi: true, kaymakOturum: belge(uuidA, 0, 30, `y${++sayac.n}`), bitis: Date.now() + 30 * 864e5 } });
const istekSayisi = (s, yol) => s.istekler.filter((i) => i.yol === yol).length;

/** AuthContext + «diğer cihazlardan çık» kancası aynı sekmede. */
async function oturumluSekme(s) {
  const i18n = s.load('locales/index.ts').default;
  await bekle(() => i18n.isInitialized, 'i18n');
  const { AuthProvider, useAuth } = s.load('context/AuthContext.tsx');
  const { useDigerCihazlardanCik } = s.load('hooks/useDigerCihazlardanCik.ts');
  const tut = {};
  function Tuketici() { tut.auth = useAuth(); tut.dcc = useDigerCihazlardanCik(); return null; }
  s.render(() => React.createElement(AuthProvider, null, React.createElement(Tuketici)));
  return tut;
}

test('Kenar 1 · satır 1: aynı sekmede iki tetik → tek istek; iki sekme ortak kilitle → tek istek, öbürü diskten alır', async (t) => {
  const s = sekme(t);
  googleDiski(s.storage, belge(uuidA, 8));
  const sayac = { n: 0 };
  s.worker[YENILE] = yeniBelge(sayac);
  const y = s.load('services/auth/oturumYenile.ts');
  const sonuc = await Promise.all([y.oturumuGerekirseYenile(), y.oturumuGerekirseYenile()]);
  assert.equal(istekSayisi(s, YENILE), 1);
  assert.deepEqual([...sonuc], ['yenilendi', 'yenilendi']);

  const kilitler = ortakKilitler();
  const s1 = sekme(t, { navigator: { locks: kilitler } });
  const s2 = sekme(t, { depo: s1.storage, navigator: { locks: kilitler } });
  googleDiski(s1.storage, belge(uuidA, 8));
  const ortak = { n: 0 };
  s1.worker[YENILE] = yeniBelge(ortak);
  s2.worker[YENILE] = yeniBelge(ortak);
  const iki = await Promise.all([s1, s2].map((x) => x.load('services/auth/oturumYenile.ts').oturumuGerekirseYenile()));
  assert.equal(istekSayisi(s1, YENILE) + istekSayisi(s2, YENILE), 1, 'kilit: tek istek');
  assert.deepEqual([...iki].sort(), ['diskten', 'yenilendi']);
  assert.ok(kilitler.istekler.every((ad) => ad === 'kaymak-oturum-belge'));
});

test('Kenar 1 · satır 1 (kilitsiz tarayıcı): iki sekme iki istek atar, biri yazar, öbürü atılır; çıkış yok', async (t) => {
  const s1 = sekme(t);
  const s2 = sekme(t, { depo: s1.storage });
  googleDiski(s1.storage, belge(uuidA, 8));
  s1.storage.setItem(IZLEME + uuidA, birIs);
  const ortak = { n: 0 };
  s1.worker[YENILE] = yeniBelge(ortak);
  s2.worker[YENILE] = yeniBelge(ortak);
  const iki = await Promise.all([s1, s2].map((x) => x.load('services/auth/oturumYenile.ts').oturumuGerekirseYenile()));
  assert.ok(istekSayisi(s1, YENILE) + istekSayisi(s2, YENILE) <= 2);
  assert.ok(iki.includes('yenilendi'));
  assert.match(s1.storage.getItem('traktAccessToken'), /imzay[12]$/);
  assert.equal(s1.storage.getItem(IZLEME + uuidA), birIs);
});

test('Kenar 1 · satır 2: yanıt kayboldu → eski belgeyle sürer; 1 saat dolmadan yeniden istek yok, son 3 günde her seferinde', async (t) => {
  const s = sekme(t);
  const eski = belge(uuidA, 8);
  googleDiski(s.storage, eski);
  s.worker[YENILE] = () => { throw new Error('Network Error'); };
  const y = s.load('services/auth/oturumYenile.ts');
  assert.equal(await y.oturumuGerekirseYenile(), 'ertelendi');
  assert.equal(await y.oturumuGerekirseYenile(), 'ertelendi');
  assert.equal(istekSayisi(s, YENILE), 1, '1 saat dolmadan istek yok');
  assert.equal(s.storage.getItem('traktAccessToken'), eski);
  s.worker[YENILE] = yeniBelge({ n: 0 });
  assert.equal(await y.oturumuGerekirseYenile(Date.now() + 61 * 60 * 1000), 'yenilendi', '1 saat sonra yeniden');
  // Son 3 gün: erteleme beklenmez. Uygulama yazmadan öldü → sonraki açılışta yeniden (süreç durumu sıfır).
  const sonGun = belge(uuidA, 28);
  s.storage.setItem('traktAccessToken', sonGun);
  y.yenilemeDurumunuSifirla();
  s.worker[YENILE] = () => ({ status: 503, data: {} });
  assert.equal(await y.oturumuGerekirseYenile(), 'ertelendi');
  const once = istekSayisi(s, YENILE);
  await y.oturumuGerekirseYenile();
  assert.equal(istekSayisi(s, YENILE), once + 1, 'son 3 günde erteleme yok');
  assert.equal(s.storage.getItem('traktAccessToken'), sonGun);
});

test('Kenar 1 · satır 3: geç yanıt — çıkış, başka hesap ya da yeni belge araya girdiyse yazılmaz', async (t) => {
  for (const araya of ['cikis', 'baska-hesap', 'yeni-belge', 'kusak']) {
    const s = sekme(t);
    const eski = belge(uuidA, 8);
    googleDiski(s.storage, eski);
    const yanit = Promise.withResolvers();
    const geldi = Promise.withResolvers();
    s.worker[YENILE] = () => { geldi.resolve(); return yanit.promise; };
    const y = s.load('services/auth/oturumYenile.ts');
    const sonuc = y.oturumuGerekirseYenile();
    await geldi.promise;
    // `kusak`: oturum değişti ama disk henüz aynı (yazım sırası) — yalnız kuşak denetimi yakalar.
    const diskte = { cikis: null, 'baska-hesap': belge(uuidB), 'yeni-belge': belge(uuidA, 0, 30, 'baska-sekme'), kusak: eski }[araya];
    if (araya !== 'yeni-belge') s.m.epoch.oturumKusaginiIlerlet();
    if (diskte) s.storage.setItem('traktAccessToken', diskte); else s.storage.removeItem('traktAccessToken');
    yanit.resolve(yeniBelge({ n: 0 })());
    assert.equal(await sonuc, 'atildi', araya);
    assert.equal(s.storage.getItem('traktAccessToken'), diskte, araya);
  }
});

test('Kenar 1 · satır 4: başka cihaz «diğer cihazlardan çık» dedi → nedensiz 401 → bugünkü tam çıkış (K-36)', async (t) => {
  const s = sekme(t);
  const A1 = belge(uuidA, 1);
  googleDiski(s.storage, A1);
  s.storage.setItem(IZLEME + uuidA, birIs);
  await oturumluSekme(s);
  await bekle(() => s.istekler.length >= 0, 'açılış');
  s.worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token' } });
  await s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A1}` } }).catch(() => {});
  await bekle(() => s.storage.getItem('traktAccessToken') === null, 'çıkış');
  await bekle(() => s.storage.getItem(IZLEME + uuidA) === null, 'tam temizlik');
  assert.equal(s.uyarilar.length, 0, 'süre doldu uyarısı yok');
});

test('Kenar 1 · satır 5: bu cihaz «diğer cihazlardan çık» derken yenileme yolda → kilit sıraya sokar, nedensiz 401 çıkış yaptırmaz', async (t) => {
  const s = sekme(t);
  const A0 = belge(uuidA, 8);
  googleDiski(s.storage, A0);
  s.storage.setItem(IZLEME + uuidA, birIs);
  const tut = await oturumluSekme(s);
  const yenileYaniti = Promise.withResolvers();
  const yenilemeGeldi = Promise.withResolvers();
  s.worker[YENILE] = () => { yenilemeGeldi.resolve(); return yenileYaniti.promise; };
  const A_dcc = belge(uuidA, 0, 30, 'dcc');
  s.worker['/account/diger-cihazlardan-cik'] = () => ({ data: { success: true, kaymakOturum: A_dcc, erisim: null, traktli: false } });
  s.worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token' } });
  const y = s.load('services/auth/oturumYenile.ts');
  const yenileme = y.oturumuGerekirseYenile();
  await yenilemeGeldi.promise;
  // Eski belgeyle yoldaki istek 401 alır: kilit beklenir.
  const bayat = s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A0}` } }).catch(() => {});
  for (let i = 0; i < 10; i++) await firsat(); // 401 kilidi bekliyor; disk henüz eski belge
  assert.equal(s.storage.getItem('traktAccessToken'), A0, 'kilit beklenirken çıkış yok');
  const dcc = tut.dcc.calistir();
  for (let i = 0; i < 10; i++) await firsat();
  assert.equal(istekSayisi(s, '/account/diger-cihazlardan-cik'), 0, '«diğer cihazlardan çık» kilidi bekler');
  yenileYaniti.resolve(yeniBelge({ n: 0 })());
  await yenileme;
  await bayat;
  await dcc;
  await bekle(() => s.storage.getItem('traktAccessToken') === A_dcc, 'yeni belge');
  assert.equal(istekSayisi(s, '/account/diger-cihazlardan-cik'), 1);
  assert.equal(s.storage.getItem(IZLEME + uuidA), birIs, 'kuyruk eksilmez');
  assert.equal(s.storage.getItem('kaymakBelgeDegisimi'), null, 'iz yeni belgeyle silinir');
});

test('Kenar 1 · satır 6: bu cihaz dedi, sürüm arttı ama yanıt kayboldu → iz kalır; sonraki 401 süre doldu yolu (işaretler kalır)', async (t) => {
  const s = sekme(t);
  const A1 = belge(uuidA, 1);
  googleDiski(s.storage, A1);
  s.storage.setItem(IZLEME + uuidA, birIs);
  const tut = await oturumluSekme(s);
  s.worker['/account/diger-cihazlardan-cik'] = () => { throw new Error('Network Error'); };
  await tut.dcc.calistir();
  assert.equal(s.storage.getItem('kaymakBelgeDegisimi'), '1', 'ağ kopunca iz kalır');
  s.worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token' } });
  await s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A1}` } }).catch(() => {});
  await bekle(() => s.storage.getItem('traktAccessToken') === null, 'çıkış');
  assert.equal(s.storage.getItem(IZLEME + uuidA), birIs, 'işaretler kalır');
  assert.equal(s.storage.getItem('kaymakBelgeDegisimi'), null, 'iz çıkışta silinir');
  assert.ok(s.uyarilar.some((u) => /süresi doldu/i.test(u)));
  // Sunucu yanıt verdiyse (sürüm artmadı) iz kalmaz: sonraki 401 bugünkü tam çıkış.
  const s2 = sekme(t);
  googleDiski(s2.storage, A1);
  const tut2 = await oturumluSekme(s2);
  s2.worker['/account/diger-cihazlardan-cik'] = () => ({ status: 500, data: { success: false } });
  await tut2.dcc.calistir();
  assert.equal(s2.storage.getItem('kaymakBelgeDegisimi'), null);
});
