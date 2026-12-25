// v1.0.4 · Ç7 · veri kaybı korumaları: süre doldu (kabul 2), Kenar 2 (beklenenSahip + 412, iki sekme, başka hesap).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tamYanit } from './kutuphane-yaniti.mjs';
import {
  uuidA, uuidB, belge, firsat, bekle, izlemeTaslagi, sekme, googleDiski, isler, IZLEME, GIZLEME,
} from './google-oturum-yardimci.mjs';

test('Ç7 kabul 2 · süre doldu: 3 izleme + 1 gizleme diskte kalır, uyarı çıkar; aynı hesapla girince dördü bir kez gider', async (t) => {
  const s = sekme(t);
  const { m, storage, worker, istekler } = s;
  const A1 = belge(uuidA, 1);
  googleDiski(storage, A1);
  const auth = s.authProvider();
  await bekle(() => auth && storage.getItem('traktAccessToken') === A1, 'açılış');
  let cevrimdisi = true;
  const yolda = Promise.withResolvers();
  const giden = [];
  const kuyruk = (govde) => {
    if (cevrimdisi) return yolda.promise;
    giden.push(govde);
    return { data: { success: true, yazilan: 1 } };
  };
  worker['/library/watched'] = kuyruk;
  worker['/library/hidden'] = kuyruk;
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.izleme.startWatchedOutbox(A1);
  await m.gizleme.startHiddenOutbox(A1);
  for (const id of [11, 12, 13]) await m.izleme.queueWatched(izlemeTaslagi(id));
  await m.gizleme.queueHidden({ mediaId: 21, mediaType: 'show', hidden: true });
  // Herhangi bir Worker isteği «süre doldu» der.
  worker['/bildirim/kutu'] = () => ({ status: 401, data: { success: false, code: 'invalid_token', neden: 'sure_doldu' } });
  await s.axios.get('https://worker.invalid/bildirim/kutu', { headers: { Authorization: `Bearer ${A1}` } }).catch(() => {});
  await bekle(() => storage.getItem('traktAccessToken') === null && s.uyarilar.length === 1, 'süre doldu çıkışı');
  yolda.resolve({ status: 503, data: {} });
  assert.equal(isler(storage, IZLEME, uuidA).length, 3);
  assert.equal(isler(storage, GIZLEME, uuidA).length, 1);
  assert.match(s.uyarilar[0], /süresi doldu/i);
  assert.match(s.uyarilar[0], /bekleyen işaretlerin gönderilecek/);
  assert.equal(storage.getItem('kaymakMyUsername'), null, 'yerel ad silinir');
  // Aynı hesap yeniden girer.
  cevrimdisi = false;
  // Sunucu gizlemeyi tam listede gösterir (motor 200'e değil listeye güvenir).
  worker['/library/sync'] = () => ({ data: tamYanit({ gizliDiziler: [21] }) });
  const A2 = belge(uuidA, 0, 30, '2');
  await auth.saveGoogleSession(A2);
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.izleme.startWatchedOutbox(A2);
  await m.gizleme.startHiddenOutbox(A2);
  await m.izleme.flushWatchedOutbox();
  await bekle(() => isler(storage, IZLEME, uuidA).length === 0 && isler(storage, GIZLEME, uuidA).length === 0, 'gönderim');
  const kimlikler = giden.map((g) => g.trakt.movieId ?? `dizi:${g.trakt.showId}`);
  assert.deepEqual(kimlikler.sort(), [11, 12, 13, 'dizi:21'], 'dördü de bir kez');
  assert.ok(giden.every((g) => g.traktAccessToken === A2 && g.beklenenSahip === uuidA));
  assert.ok(istekler.every((i) => i.yol !== '/auth/google'), 'giriş ekranından başka istek yok');
});

test('Kenar 2 · dört uç beklenenSahip taşır (sahip = işin sahibi, hiçbir zaman null)', async (t) => {
  const s = sekme(t);
  const { m, storage, worker, istekler } = s;
  const A1 = belge(uuidA, 1);
  googleDiski(storage, A1);
  worker['/library/watched'] = () => ({ data: { success: true, yazilan: 1 } });
  worker['/library/hidden'] = () => ({ data: { success: true } });
  worker['/list/import'] = (g) => ({ data: g.adim === 'basla' ? { success: true, listeler: [] } : { success: true } });
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.izleme.startWatchedOutbox(A1);
  await m.gizleme.startHiddenOutbox(A1);
  await m.izleme.queueWatched(izlemeTaslagi(11));
  await m.gizleme.queueHidden({ mediaId: 21, mediaType: 'show', hidden: true });
  const liste = s.load('services/api/kaymakListeler.ts');
  storage.setItem('traktAccessToken', A1);
  await m.izleme.flushWatchedOutbox();
  await liste.listeAktariminiBaslat(uuidA);
  await liste.traktListesiniAktar(5, uuidA).catch(() => {});
  await bekle(() => ['/library/watched', '/library/hidden', '/library/sync', '/list/import'].every((y) => istekler.some((i) => i.yol === y)), 'dört uç');
  const uclar = istekler.filter((i) => ['/library/watched', '/library/hidden', '/library/sync', '/list/import'].includes(i.yol));
  assert.ok(uclar.every((i) => i.govde.beklenenSahip === uuidA), JSON.stringify(uclar.map((i) => [i.yol, i.govde.beklenenSahip])));
});

test('Kenar 2 (3) · 412: iş diskte kalır, «başarısız» olmaz, kuyruk durur; aynı hesap dönünce bir kez gider', async (t) => {
  const s = sekme(t);
  const { m, storage, worker } = s;
  const A1 = belge(uuidA, 1);
  googleDiski(storage, A1);
  let sahipUyusmuyor = true;
  const giden = [];
  worker['/library/watched'] = (g) => {
    if (sahipUyusmuyor) return { status: 412, data: { success: false, code: 'sahip_uyusmuyor' } };
    giden.push(g);
    return { data: { success: true, yazilan: 1 } };
  };
  let uyusmadi = 0;
  m.olay.onSahipUyusmadi(() => { uyusmadi++; });
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.izleme.startWatchedOutbox(A1);
  await m.izleme.queueWatched(izlemeTaslagi(11));
  m.izleme.resumeWatchedOutbox(); // kanca bunu ön plana dönüşte / 30 sn'de bir çağırır
  await bekle(() => uyusmadi > 0, '412 işlendi');
  const { useWatchedOutboxStore } = s.load('store/watchedOutboxStore.ts');
  assert.equal(isler(storage, IZLEME, uuidA).length, 1, 'iş diskte');
  assert.ok(!(useWatchedOutboxStore.getState().basarisiz?.length), 'başarısız sayılmaz');
  const once = s.istekler.length;
  m.izleme.resumeWatchedOutbox();
  for (let i = 0; i < 20; i++) await firsat();
  assert.equal(s.istekler.filter((i) => i.yol === '/library/watched').length, s.istekler.slice(0, once).filter((i) => i.yol === '/library/watched').length, 'kuyruk durdu');
  sahipUyusmuyor = false;
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.izleme.startWatchedOutbox(A1);
  await m.izleme.flushWatchedOutbox();
  await bekle(() => isler(storage, IZLEME, uuidA).length === 0, 'gönderim');
  assert.equal(giden.length, 1);
});

test('Kenar 2 · kimlik önbelleği A, belge B → kuyruk başlamaz, A\'nın işi B belgesiyle gitmez', async (t) => {
  const s = sekme(t);
  const { m, storage, istekler } = s;
  storage.setItem(IZLEME + uuidA, JSON.stringify({ version: 1, jobs: [] }));
  let uyusmadi = 0;
  m.olay.onSahipUyusmadi(() => { uyusmadi++; });
  await m.kimlik.setMySupabaseUserId(uuidA);
  await assert.rejects(m.izleme.startWatchedOutbox(belge(uuidB)), /hesabına ait değil/);
  await m.kimlik.setMySupabaseUserId(uuidA); // ilk ret önbelleği attı; bayat önbellek yeniden kurulur
  await assert.rejects(m.gizleme.startHiddenOutbox(belge(uuidB)), /hesabına ait değil/);
  assert.equal(uyusmadi, 2);
  assert.equal(istekler.filter((i) => i.yol.startsWith('/library/')).length, 0);
});

test('Kenar 2 (4) · iki sekme: B girince A sekmesi B\'ye geçer; A\'nın işi A anahtarında kalır, B belgesiyle gitmez', async (t) => {
  const s1 = sekme(t);
  const A1 = belge(uuidA, 1);
  googleDiski(s1.storage, A1);
  const auth1 = s1.authProvider();
  await bekle(() => auth1, 'sekme 1');
  for (let i = 0; i < 5; i++) await firsat();
  const yolda = Promise.withResolvers();
  s1.worker['/library/watched'] = () => yolda.promise;
  await s1.m.kimlik.setMySupabaseUserId(uuidA);
  await s1.m.izleme.startWatchedOutbox(A1);
  await s1.m.izleme.queueWatched(izlemeTaslagi(11));
  const kusak1 = s1.m.epoch.oturumKusagi();
  // Sekme 2 aynı depoda B ile girer.
  const s2 = sekme(t, { depo: s1.storage });
  const auth2 = s2.authProvider();
  await bekle(() => auth2, 'sekme 2');
  const B1 = belge(uuidB);
  await auth2.saveGoogleSession(B1);
  assert.equal(s1.storage.getItem('traktAccessToken'), B1);
  // Sekme 1 depo olayını alır (ya da öne gelir) → diskle uyumlanır.
  s1.m.olay.diskOturumunuDenetle();
  await bekle(() => s1.m.epoch.oturumKusagi() > kusak1, 'sekme 1 geçti');
  yolda.resolve({ status: 503, data: {} });
  await s1.m.kimlik.setMySupabaseUserId(uuidB);
  await s1.m.izleme.startWatchedOutbox(B1);
  for (let i = 0; i < 10; i++) await firsat();
  assert.equal(isler(s1.storage, IZLEME, uuidA).length, 1, 'A işi A anahtarında');
  const bIle = [...s1.istekler, ...s2.istekler].filter((i) => i.yol === '/library/watched' && i.govde.traktAccessToken === B1);
  assert.equal(bIle.length, 0, 'A işi B belgesiyle gitmez');
});

test('Kenar 2 (5) + Ç7 kabul 3 · A\'nın 3 işi varken B girer → uyarı (3); vazgeç → iş kalır; onay → sayaç 0, kuyruk ve kural onayı diskten gider; A girerse uyarı yok', async (t) => {
  const s = sekme(t);
  const { storage, onay } = s;
  const i18n = s.load('locales/index.ts').default;
  await bekle(() => i18n.isInitialized, 'i18n');
  const { useBaskaHesapOnayi } = s.load('hooks/useBekleyenIsOnayi.ts');
  let kanca;
  s.render(() => { kanca = useBaskaHesapOnayi(); return null; });
  const ucIs = JSON.stringify({ version: 1, jobs: [{ id: 1 }, { id: 2 }] });
  storage.setItem(IZLEME + uuidA, ucIs);
  storage.setItem(GIZLEME + uuidA, JSON.stringify({ version: 1, jobs: [{ id: 3 }] }));
  storage.setItem('kaymak:liste-aktar:v1:' + uuidA, '{}');
  storage.setItem('@kaymak_kural_onayi_v1', '1');
  assert.equal(JSON.stringify(await s.m.temizlik.bekleyenIsSayilari(uuidB)), '{"benim":0,"baska":3}');
  assert.equal(JSON.stringify(await s.m.temizlik.bekleyenIsSayilari(uuidA)), '{"benim":3,"baska":0}');
  assert.equal(await kanca(uuidA), true);
  assert.equal(onay.sorulan.length, 0, 'aynı hesap: soru yok');
  onay.cevap = false;
  assert.equal(await kanca(uuidB), false);
  assert.equal(onay.sorulan.length, 1);
  assert.match(onay.sorulan[0], /3/);
  assert.equal(storage.getItem(IZLEME + uuidA), ucIs, 'vazgeçişte iş kalır');
  onay.cevap = true;
  assert.equal(await kanca('yeni'), true, 'yeni hesap da sorulur');
  assert.equal(onay.sorulan.length, 2);
  assert.equal(JSON.stringify(await s.m.temizlik.bekleyenIsSayilari(uuidB)), '{"benim":0,"baska":0}');
  for (const k of [IZLEME + uuidA, GIZLEME + uuidA, 'kaymak:liste-aktar:v1:' + uuidA, '@kaymak_kural_onayi_v1']) assert.equal(storage.getItem(k), null, k);
  assert.equal(await kanca('gecersiz'), true, 'sahibi bilinmeyen: sorulmaz, silinmez');
});

test('Kenar 2 (3) · gizleme kuyruğu da 412\'de durur, iş diskte kalır', async (t) => {
  const s = sekme(t);
  const { m, storage, worker } = s;
  const A1 = belge(uuidA, 1);
  googleDiski(storage, A1);
  worker['/library/hidden'] = () => ({ status: 412, data: { success: false, code: 'sahip_uyusmuyor' } });
  let uyusmadi = 0;
  m.olay.onSahipUyusmadi(() => { uyusmadi++; });
  await m.kimlik.setMySupabaseUserId(uuidA);
  await m.gizleme.startHiddenOutbox(A1);
  await m.gizleme.queueHidden({ mediaId: 21, mediaType: 'show', hidden: true });
  m.gizleme.resumeHiddenOutbox();
  await bekle(() => uyusmadi > 0, '412 işlendi');
  assert.equal(isler(storage, GIZLEME, uuidA).length, 1);
  const sayi = s.istekler.filter((i) => i.yol === '/library/hidden').length;
  m.gizleme.resumeHiddenOutbox();
  for (let i = 0; i < 20; i++) await firsat();
  assert.equal(s.istekler.filter((i) => i.yol === '/library/hidden').length, sayi, 'kuyruk durdu');
});
