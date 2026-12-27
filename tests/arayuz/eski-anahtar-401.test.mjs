// K-92 · Eski Trakt anahtarı 401 alınca: TEK yenileme, istek başına en çok BİR tekrar, döngü yok.
// Gerçek modüller (bkz. `eski-anahtar-dunyasi.mjs`); her ölçüt giden İSTEK SAYISIYLA sınanır.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beklet, belge, dunya, dur, SAHIP } from './eski-anahtar-dunyasi.mjs';

const T0 = 'T0-eski-anahtar', T1 = 'T1-taze-anahtar', T2 = 'T2-taze-anahtar';
const SYNC = '/library/sync', KAYIT = '/notifications/register', YENILE = '/auth/trakt/token';
const DK = 60_000, SAAT = 60 * DK;
const ac = async (t, ayar) => { const d = dunya(t); d.oturum(); ayar?.(d); await d.uygulama(); return d; };

test('A · açılışta kütüphane ve bildirim aynı anda 401: tek yenileme, ikisi de yeni anahtarla tamam', async (t) => {
  const d = await ac(t);
  const sonuc = await d.senkron();
  await dur();
  assert.equal(sonuc, true);
  assert.equal(d.yenileme(), 1);
  assert.deepEqual([d.say(SYNC, T0), d.say(SYNC, T1), d.say(SYNC)], [1, 1, 2]);
  assert.deepEqual([d.say(KAYIT, T0), d.say(KAYIT, T1), d.say(KAYIT)], [1, 1, 2]);
  assert.deepEqual(d.bildirilen(), []);
  assert.deepEqual([d.disk(), d.auth().accessToken], [T1, T1]);
  assert.ok(!d.istekler.some((i) => i.govde?.zorla));
});

for (const [ad, gec] of [['bildirimin', KAYIT], ['kütüphanenin', SYNC]]) {
  test(`A · ${ad} 401'i yenileme bittikten sonra gelir: diskteki anahtar kullanılır, ikinci yenileme yok`, async (t) => {
    const d = dunya(t); d.oturum();
    const k = beklet(d, gec);
    await d.uygulama();
    const senkron = d.senkron();
    await dur();
    assert.deepEqual([d.yenileme(), d.disk()], [1, T1]);
    k.ac();
    assert.equal(await senkron, true);
    await dur();
    assert.equal(d.yenileme(), 1);
    assert.deepEqual([d.say(SYNC, T0), d.say(SYNC, T1)], [1, 1]);
    assert.deepEqual([d.say(KAYIT, T0), d.say(KAYIT, T1)], [1, 1]);
    assert.deepEqual(d.bildirilen(), []);
  });
}

test('A · Trakt istemcisi yenilerken gelen 401 aynı uçuşa katılır', async (t) => {
  const d = dunya(t); d.oturum();
  const yenileme = beklet(d, YENILE, null);
  const istemci = await d.trakt.getTraktClient();
  const trakt = istemci.get('/users/settings');
  await dur();
  assert.equal(d.yenileme(), 1);
  await d.uygulama();
  const senkron = d.senkron();
  await dur();
  assert.deepEqual([d.say(SYNC, T0), d.say(KAYIT, T0), d.yenileme()], [1, 1, 1]);
  yenileme.ac();
  assert.deepEqual([(await trakt).status, await senkron], [200, true]);
  await dur();
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT), d.say('/users/settings')], [1, 2, 2, 2]);
  assert.deepEqual(d.bildirilen(), []);
});

test('A · Trakt istemcisinin 401\'i yenileme bittikten sonra gelir: ikinci yenileme yok', async (t) => {
  const d = await ac(t);
  const k = beklet(d, '/users/settings');
  const trakt = (await d.trakt.getTraktClient()).get('/users/settings');
  assert.equal(await d.senkron(), true);
  k.ac();
  assert.equal((await trakt).status, 200);
  assert.deepEqual([d.yenileme(), d.say('/users/settings', T0), d.say('/users/settings', T1)], [1, 1, 1]);
});

test('A · dört okuma aynı anda: tek yenileme, her istek en çok iki kez', async (t) => {
  const d = dunya(t); d.oturum();
  const [kutuphane, takvim, yayin, tek] = await Promise.all([
    d.lib.syncLibrary(), d.lib.fetchTakvim(), d.lib.fetchDiziYayinBilgileri([7]), d.lib.fetchShowProgress(42)]);
  assert.equal(kutuphane.success, true);
  assert.equal(takvim.diziler.length, 1);
  assert.deepEqual([yayin[0].traktId, tek.aired], [7, 3]);
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say('/library/takvim'), d.say('/library/yayin-durumu')], [1, 4, 2, 2]);
});

test('A · parçalı yayın durumu: ikinci parça yeni anahtarla gider, tamamlanan parça tekrarlanmaz', async (t) => {
  const d = dunya(t); d.oturum();
  const satirlar = await d.lib.fetchDiziYayinBilgileri(Array.from({ length: 200 }, (_, i) => i + 1));
  assert.equal(satirlar.length, 200);
  const giden = d.istekler.filter((i) => i.yol === '/library/yayin-durumu').map((i) => [i.anahtar, i.govde.traktIds.length]);
  assert.deepEqual(giden, [[T0, 120], [T1, 120], [T1, 80]]);
  assert.equal(d.yenileme(), 1);
});

test('A · kasa reddedilen anahtarı geri verirse bir kez zorlanır (iki istek için de tek sefer)', async (t) => {
  const d = await ac(t, (x) => { x.kasa.erisim = T0; });
  assert.equal(await d.senkron(), true);
  await dur();
  assert.deepEqual(d.istekler.filter((i) => i.yol === YENILE).map((i) => !!i.govde.zorla), [false, true]);
  assert.deepEqual([d.disk(), d.say(SYNC), d.say(KAYIT, T2)], [T2, 2, 1]);
});

test('A · kasa zorlanınca da aynı anahtarı verirse istek boşuna tekrarlanmaz, sonraki turda kurtarılır', async (t) => {
  const d = dunya(t); d.oturum();
  d.araya = (i) => (i.yol === YENILE ? { data: { success: true, erisim: T0, kaymakOturum: belge(1) } } : undefined);
  await assert.rejects(d.lib.syncLibrary(), { message: /401/ });
  assert.deepEqual([d.say(SYNC), d.yenileme()], [1, 2]);
  d.araya = null; d.simdi += DK;
  assert.equal((await d.lib.syncLibrary()).success, true);
});

test('B · sunucu her anahtara 401 veriyor: bir yenileme, istek başına iki gidiş, sonra yenileme yok', async (t) => {
  const d = await ac(t, (x) => { x.hepRed = true; });
  assert.equal(await d.senkron(), false);
  await dur();
  assert.equal(d.yenileme(), 1);
  assert.deepEqual([d.say(SYNC, T0), d.say(SYNC, T1), d.say(KAYIT, T0), d.say(KAYIT, T1)], [1, 1, 1, 1]);
  assert.deepEqual(d.bildirilen().sort(), ['library.kaymakKutuphaneSenkronu', 'pushTokens.register']);
  // Uygulama öne geliyor, ekran yenileniyor: her tur birer istek, yenileme yok.
  for (let i = 1; i <= 5; i++) {
    d.simdi += 5 * DK; d.one();
    assert.equal(await d.senkron(), false);
    await dur();
    assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT)], [1, 2 + i, 2 + i]);
  }
  assert.equal(d.auth().accessToken, T1);
  assert.equal(d.sureDoldu, undefined);
});

test('B · olay → AuthContext → kanca zinciri tek başına da döngü kurmaz', async (t) => {
  const d = await ac(t, (x) => { x.hepRed = true; });
  await dur(); await dur();
  assert.deepEqual([d.yenileme(), d.say(KAYIT, T0), d.say(KAYIT, T1), d.say(KAYIT)], [1, 1, 1, 2]);
  assert.equal(d.bildirilen().filter((x) => x === 'pushTokens.register').length, 1);
});

test('B · anahtarı başkası yenileyip o da reddedilirse yine en çok bir yenileme', async (t) => {
  const d = await ac(t, (x) => { x.hepRed = true; });
  await dur();
  // Trakt istemcisi T1 ile 401 alıp zorla yeniler: olay kancayı yeniden çalıştırır.
  await assert.rejects((await d.trakt.getTraktClient()).get('/users/settings'));
  await dur();
  const istemcininki = d.yenileme();
  assert.equal(d.disk(), T2);
  assert.equal(d.say(KAYIT, T2), 1);
  d.one(); await d.senkron(); await dur();
  assert.equal(d.yenileme(), istemcininki);
});

test('B · engel bir saat sonra kalkar: bir yenileme daha, yine reddedilirse yeniden kurulur', async (t) => {
  const d = dunya(t); d.oturum(); d.hepRed = true;
  await assert.rejects(d.lib.syncLibrary());
  d.simdi += SAAT - DK;
  await assert.rejects(d.lib.syncLibrary());
  assert.equal(d.yenileme(), 1);
  d.simdi += 2 * DK;
  await assert.rejects(d.lib.syncLibrary());
  const sonra = d.yenileme();
  assert.ok(sonra > 1);
  await assert.rejects(d.lib.syncLibrary());
  assert.equal(d.yenileme(), sonra);
});

test('B · anahtar bir kez kabul görünce engel kalkar: gerçek süre dolumu hemen kurtarılır', async (t) => {
  const d = dunya(t); d.oturum();
  await d.lib.syncLibrary();
  assert.equal(d.yenileme(), 1);
  d.simdi += 5 * DK; d.kabul.clear();
  assert.equal((await d.lib.syncLibrary()).success, true);
  assert.deepEqual([d.disk(), d.yenileme(), d.say(SYNC, T1), d.say(SYNC, T2)], [T2, 3, 2, 1]);
});

test('B · bildirim yoldayken anahtarı Trakt istemcisi yeniler: yeni anahtarla tek kayıt', async (t) => {
  const d = dunya(t); d.oturum();
  const k = beklet(d, KAYIT);
  await d.uygulama();
  await dur();
  assert.equal((await (await d.trakt.getTraktClient()).get('/users/settings')).status, 200);
  await dur();
  assert.equal(d.say(KAYIT, T1), 1);
  k.ac(); await dur();
  assert.deepEqual([d.yenileme(), d.say(KAYIT, T0), d.say(KAYIT, T1)], [1, 1, 1]);
  assert.deepEqual(d.bildirilen(), []);
});

test('B · eski kaydın 401\'i, yeni anahtarlı kayıt YOLDAYKEN gelir: ikinci kayıt atılmaz', async (t) => {
  const d = dunya(t); d.oturum();
  const eski = beklet(d, KAYIT), yeni = beklet(d, KAYIT, T1);
  const ilk = d.push.registerPushToken(T0, d.metadata);
  await dur();
  await d.trakt.refreshAccessToken(T0);
  const ikinci = d.push.registerPushToken(T1, d.metadata);
  await dur();
  assert.equal(d.say(KAYIT, T1), 1);
  eski.ac(); await dur();
  yeni.ac();
  assert.deepEqual(await Promise.all([ilk, ikinci]), [true, true]);
  assert.deepEqual([d.yenileme(), d.say(KAYIT)], [1, 2]);
});

test('B · kabulü bildirim kaydı görse de engel kalkar', async (t) => {
  const d = dunya(t); d.oturum();
  assert.equal(await d.push.registerPushToken(T0, d.metadata), true);
  d.simdi += 5 * DK; d.kabul.clear();
  assert.equal((await d.lib.syncLibrary()).success, true);
  assert.equal(d.disk(), T2);
});

test('B · kanca yokken kayıt kendi içinde bir kez tekrarlar; sonraki çağrı yeni istek atmaz', async (t) => {
  const d = dunya(t); d.oturum();
  assert.equal(await d.push.registerPushToken(T0, d.metadata), true);
  assert.equal(await d.push.registerPushToken(T1, d.metadata), true);
  assert.deepEqual([d.yenileme(), d.say(KAYIT, T0), d.say(KAYIT, T1)], [1, 1, 1]);
});

for (const [kod, durum] of [['kasa_yok', 404], ['kasa_koptu', 410], ['invalid_token', 401]]) {
  for (const gec of [false, true]) {
    test(`B · oturum gerçekten bitmiş (${kod}${gec ? ', bildirim 401\'i geç' : ''}): çıkış bir kez, tekrar istek yok`, async (t) => {
      const d = dunya(t); d.oturum();
      d.araya = (i) => (i.yol === YENILE ? { durum, data: { success: false, code: kod } } : undefined);
      const k = gec ? beklet(d, KAYIT) : null;
      let bitti = 0;
      d.trakt.onSessionExpired(() => { bitti++; });
      await d.uygulama();
      assert.equal(await d.senkron(), false);
      await dur();
      k?.ac(); await dur(); await dur();
      assert.deepEqual([bitti, d.sureDoldu, d.yenileme(), d.say(SYNC), d.say(KAYIT)], [1, 1, 1, 1, 1]);
      assert.deepEqual(d.bildirilen(), ['traktClient.oturumBitti']);
      assert.deepEqual([d.disk(), d.auth().accessToken], [null, null]);
    });
  }
}

test('C · Google oturum belgesi: yenileme çağrılmaz, istek tekrarlanmaz', async (t) => {
  const d = dunya(t); d.oturum(belge('g'), 'google');
  // Kimlik belgeyle çözülür; oturumu kapatmayan bir 401 (kod başka).
  d.araya = (i) => ([SYNC, KAYIT].includes(i.yol) ? { durum: 401, data: { code: 'baska' } } : undefined);
  await d.uygulama();
  assert.equal(await d.senkron(), false);
  await dur();
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT)], [0, 1, 1]);
  assert.deepEqual(d.bildirilen().sort(), ['library.kaymakKutuphaneSenkronu', 'pushTokens.register']);
});

test('C · sağlayıcı «google» yazıyorsa anahtar belge biçiminde olmasa da yenileme çağrılmaz', async (t) => {
  const d = dunya(t); d.oturum(T0, 'google');
  await assert.rejects(d.lib.syncLibrary(), { message: /401/ });
  assert.equal(await d.push.registerPushToken(T0, d.metadata), false);
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT)], [0, 1, 1]);
  assert.ok(!d.cikti.some((x) => x.includes('Google-only oturum')), 'refreshAccessToken hiç çağrılmaz');
});

test('C · Kaymak belgesi, sağlayıcı kaydı okunamasa da yenilemeye ve çıkışa girmez', async (t) => {
  const g = belge('g');
  const d = dunya(t); d.oturum(g, 'google'); d.guvenli.delete('traktAuthProvider');
  await assert.rejects(d.lib.syncLibrary(), { message: /401/ });
  assert.equal(await d.push.registerPushToken(g, d.metadata), false);
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT), d.disk()], [0, 1, 1, g]);
});

test('C · misafir (anahtar yok): yenileme ve tekrar yok', async (t) => {
  const d = dunya(t); d.guvenli.set('traktGuestMode', 'true');
  await d.uygulama();
  await assert.rejects(d.lib.syncLibrary(), { message: /401/ });
  assert.equal(await d.lib.fetchTakvim(), null);
  await dur();
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say('/library/takvim'), d.say(KAYIT), d.auth().isGuest], [0, 1, 1, 0, true]);
});

for (const [ad, yanit] of [['ağ yok', { ag: true }], ['429', { durum: 429, data: { code: 'rate_limited' } }], ['503', { durum: 503, data: { code: 'tekrar_dene' } }], ['500', { durum: 500 }]]) {
  test(`C · yenileme geçici düşer (${ad}): çıkış yok, Discord yok; sonraki turda kurtarılır`, async (t) => {
    const d = dunya(t); d.oturum();
    d.araya = (i) => (i.yol === YENILE ? yanit : undefined);
    await d.uygulama();
    assert.equal(await d.senkron(), false);
    await dur();
    assert.deepEqual([d.say(SYNC), d.say(KAYIT), d.bildirilen(), d.auth().accessToken, d.sureDoldu], [1, 1, [], T0, undefined]);
    assert.ok(JSON.parse(d.depo.get('@kaymak_error_log_v1')).length > 0, 'yerel uyarı kalır');
    d.araya = null;
    assert.equal(await d.senkron(), true);
    await dur();
    assert.deepEqual([d.disk(), d.say(KAYIT, T1)], [T1, 1]);
  });
}

test('C · istek yoldayken çıkış: gelen 401 yenileme başlatmaz, tekrar istek gitmez, hata bildirilmez', async (t) => {
  const d = dunya(t); d.oturum();
  const a = beklet(d, SYNC), b = beklet(d, KAYIT);
  await d.uygulama();
  const senkron = d.senkron();
  await dur();
  await d.auth().removeKeys();
  a.ac(); b.ac();
  assert.equal(await senkron, false);
  await dur();
  assert.deepEqual([d.yenileme(), d.say(SYNC), d.say(KAYIT), d.bildirilen(), d.disk()], [0, 1, 1, [], null]);
});

test('C · yenileme yoldayken hesap değişir: eski hesabın isteği yeni anahtarla tekrarlanmaz', async (t) => {
  const d = dunya(t); d.oturum();
  const k = beklet(d, YENILE, null);
  const istek = d.lib.syncLibrary().catch((e) => e.code);
  const takvim = d.lib.fetchTakvim();
  const yayin = d.lib.fetchDiziYayinBilgileri([7]).catch((e) => e.code);
  const kayit = d.push.registerPushToken(T0, d.metadata);
  await dur();
  assert.equal(d.yenileme(), 1);
  d.kusak.oturumKusaginiIlerlet();
  d.oturum('B-hesabi'); d.kabul.add('B-hesabi');
  k.ac();
  assert.deepEqual(await Promise.all([istek, takvim, yayin, kayit]), ['ERR_CANCELED', null, 'ERR_CANCELED', false]);
  await dur();
  assert.equal(d.istekler.filter((i) => i.anahtar === 'B-hesabi').length, 0);
  assert.deepEqual([d.disk(), d.say(SYNC), d.say(KAYIT), d.bildirilen()], ['B-hesabi', 1, 1, []]);
});

test('C · tekrar isteği yoldayken hesap değişir: eski hesabın yanıtı dönmez', async (t) => {
  const d = dunya(t); d.oturum();
  const k = beklet(d, SYNC, T1);
  const istek = d.lib.syncLibrary().catch((e) => e.code);
  await dur();
  assert.equal(d.say(SYNC, T1), 1);
  d.kusak.oturumKusaginiIlerlet();
  k.ac();
  assert.equal(await istek, 'ERR_CANCELED');
});

test('C · bildirimin tekrarı yoldayken çıkış: onun 401\'i hata bildirmez', async (t) => {
  const d = dunya(t); d.oturum(); d.hepRed = true;
  const k = beklet(d, KAYIT, T1);
  await d.uygulama();
  await dur();
  assert.equal(d.say(KAYIT, T1), 1);
  await d.auth().removeKeys();
  k.ac(); await dur();
  assert.deepEqual([d.say(KAYIT), d.yenileme(), d.bildirilen()], [2, 1, []]);
});

test('C · 401 dışındaki hatalar aynen: 409 ve 500 tek istek, 502 bir kez daha, yenileme yok', async (t) => {
  for (const [durum, gidis] of [[409, 1], [500, 1], [502, 2]]) {
    const d = dunya(t); d.oturum(T1);
    d.araya = (i) => (i.yol === SYNC ? { durum } : undefined);
    await assert.rejects(d.lib.syncLibrary(), (e) => e.response.status === durum);
    assert.deepEqual([d.yenileme(), d.say(SYNC)], [0, gidis]);
  }
  const d = dunya(t); d.oturum(T1);
  d.araya = (i) => (i.yol === KAYIT ? { durum: 500 } : undefined);
  assert.equal(await d.push.registerPushToken(T1, d.metadata), false);
  assert.deepEqual([d.yenileme(), d.say(KAYIT), d.bildirilen()], [0, 1, ['pushTokens.register']]);
});

test('C · anahtar hiçbir günlüğe yazılmaz', async (t) => {
  const d = await ac(t, (x) => { x.hepRed = true; });
  await d.senkron(); d.simdi += 2 * SAAT; d.one(); await d.senkron(); await dur();
  const hepsi = d.cikti.join('\n') + JSON.stringify(d.discord) + (d.depo.get('@kaymak_error_log_v1') ?? '');
  assert.ok(d.discord.length > 0);
  for (const gizli of [T0, T1, T2, 'kaymak_session_v1']) assert.ok(!hepsi.includes(gizli), gizli.slice(0, 2));
});

// 3. madde: kuyruk, isteğin gönderdiği kimliği bildirmezse diskteki TAZE anahtar «reddedilen» sayılıp öldürülür.
for (const [ad, kimlikli] of [['belgeyle', true], ['erişimle', false]]) {
  for (const [kuyruk, dosya, baslat, ekle, yol] of [
    ['izleme', 'services/library/outbox/runtime.ts', 'startWatchedOutbox', async (k) => { await k.queueWatched({ mediaType: 'movie', mediaId: 5, watchedAt: '2026-12-27T08:00:00.000Z', parts: [{}] }); k.resumeWatchedOutbox(); }, '/library/watched'],
    ['gizleme', 'services/library/hiddenOutbox/runtime.ts', 'startHiddenOutbox', (k) => k.queueHidden({ mediaId: 5, mediaType: 'show', hidden: true }), '/library/hidden'],
  ]) {
    test(`Kuyruk · ${kuyruk} (${ad}): anahtar yenilendikten sonra gelen 401 taze anahtarı zorla yeniletmez`, async (t) => {
      const d = dunya(t); d.oturum();
      if (!kimlikli) d.guvenli.set('kaymakOturum', belge(0, '22222222-2222-4222-8222-222222222222'));
      await d.load('features/feed/services/userBlocks.ts').setMySupabaseUserId(SAHIP);
      const giden = kimlikli ? d.guvenli.get('kaymakOturum') : T0;
      const k = beklet(d, yol, giden);
      const q = d.load(dosya);
      await q[baslat](T0, SAHIP);
      await ekle(q); await dur();
      assert.equal(d.say(yol, giden), 1);
      await d.trakt.refreshAccessToken(T0); // Trakt istemcisi yeniledi; kuyruk henüz yeniden başlamadı.
      assert.equal(d.disk(), T1);
      k.ac(); await dur();
      assert.equal(d.istekler.filter((i) => i.govde?.zorla).length, 0, 'taze anahtar zorla yenilendi');
      assert.deepEqual([d.disk(), d.kasa.erisim], [T1, T1]);
    });
  }
}

test('Kuyruk · reddedilen Kaymak belgesiyse sağlam Trakt anahtarı zorla yenilenmez', async (t) => {
  const d = dunya(t); d.oturum(T1);
  await d.load('features/feed/services/userBlocks.ts').setMySupabaseUserId(SAHIP);
  const q = d.load('services/library/outbox/runtime.ts');
  await q.startWatchedOutbox(T1, SAHIP);
  d.guvenli.set('kaymakOturum', belge(9)); // Öbür sekme belgeyi değiştirdi; kuyruk eskisini taşıyor.
  await q.queueWatched({ mediaType: 'movie', mediaId: 5, watchedAt: '2026-12-27T08:00:00.000Z', parts: [{}] });
  q.resumeWatchedOutbox(); await dur();
  assert.deepEqual([d.say('/library/watched', belge(0)), d.yenileme(), d.disk()], [1, 1, T1]);
  assert.ok(!d.istekler.some((i) => i.govde?.zorla));
});
