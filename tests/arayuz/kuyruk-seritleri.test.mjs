// ==========================================================================
// ARAYUZ — v1.0.4 P2: izleme ve gizleme kuyrugu, once KaymakTV sonra Trakt
// ==========================================================================
// Bugunku kusur: Trakt adimi dusen is arkasindaki islerin KaymakTV yazimini da durduruyordu ve 5 sn'de bir
// sonsuz deneniyordu. Senaryolar TESHIS.md C4 (1-5) ve paket olcutleri a-f. Dunya: kuyruk-dunyasi.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';
import { AT, BASKASI, SAHIP, agYok, belge, bolumler, dunya, dur, film, trakt } from './kuyruk-dunyasi.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('KUYRUK SERITLERI (v1.0.4 P2)', { kokOneki: 'kuyruk-seritleri-' });
const SAAT = 3600000;
const KIMLIK = path.join(root, 'services/library/kuyrukKimligi.ts');
const q2Kapali = { [KIMLIK]: fs.readFileSync(KIMLIK, 'utf8').replace('KAYMAK_BELGESIYLE_YAZ = true', 'KAYMAK_BELGESIYLE_YAZ = false') };
assert.ok(q2Kapali[KIMLIK].includes('= false'));
const DORT = [film(1), film(2), film(3), bolumler(4, 1, [1, 2])];
const kur = async (hazirla = () => {}, kaynaklar) => {
  const d = dunya(root, kaynaklar); hazirla(d);
  const s = d.surec(); await s.ac(); await s.ekle(...DORT); await s.dene();
  return { d, s };
};

T.H('C4/1 · Trakt yazmasi 429, kimlik saglam: yalniz Q1 ile dort is de KaymakTV\'de');
{
  const { d } = await kur((x) => { x.trakt = trakt(429, { 'retry-after': '60' }); }, q2Kapali);
  T.ok('Q2 kapaliyken istek Trakt erisimiyle gidiyor', d.istekler[0].govde.traktAccessToken === 'trakt-erisimi');
  T.ok('Dort is de KaymakTV\'de, Trakt\'a hicbiri yazilmadi', d.kaymakta.size === 4 && d.traktta.size === 0, `${d.kaymakta.size}`);
}

T.H('C4/2 · Trakt\'in her ucu 423: Q1+Q2 ile dordu de; yalniz Q1 ile hicbiri (karsi kanit)');
{
  const kilitli = (x) => { x.trakt = trakt(423); x.traktKimlik = 423; };
  const { d, s } = await kur(kilitli);
  T.ok('Q1+Q2: dort is de KaymakTV\'de', d.kaymakta.size === 4, `${d.kaymakta.size}`);
  T.ok('KaymakTV istekleri belgeyle, Trakt istekleri erisimle', d.istekler.filter((i) => i.url.includes('worker')).every((i) => i.govde.traktAccessToken === d.kaymakOturum && i.govde.beklenenSahip === SAHIP)
    && d.traktIstekleri().length === 1);
  T.ok('f · Ekranda bekleyen/hata yok, Trakt adimi ayri sayiliyor', s.durum.pendingCount === 0 && !s.durum.hasError && !s.durum.pendingShowIds.length && !s.durum.failedIds.length && s.durum.traktBekleyen === 4 && s.durum.traktKilitli);
  const q1 = await kur(kilitli, q2Kapali);
  T.ok('KARSI KANIT · yalniz Q1: hicbiri KaymakTV\'de degil', q1.d.kaymakta.size === 0 && q1.s.durum.pendingCount === 4);
}

T.H('C4/3 · Surum artinca belge 401: Trakt erisimiyle tekrar denenmez');
{
  const { d, s } = await kur((x) => { x.gecerliSv = 2; });
  await s.gecir(10 * 60000);
  const kimlikler = new Set(d.istekler.filter((i) => i.url.includes('worker')).map((i) => i.govde.traktAccessToken));
  T.ok('Hicbir istek erisimle gitmedi, hicbir sey yazilmadi', kimlikler.size === 1 && kimlikler.has(d.kaymakOturum) && d.kaymakta.size === 0);
  T.ok('Isler diskte ve ekranda bekliyor', d.isler().length === 4 && s.durum.pendingCount === 4 && s.durum.hasError);
}

T.H('C4/4 · Belge baska hesabinsa ya da yoksa kullanilmaz');
for (const [ad, deger] of [['baska hesabin', belge(BASKASI)], ['yok', null], ['bozuk', 'kaymak_session_v1.bozuk']]) {
  const { d } = await kur((x) => { x.kaymakOturum = deger; });
  T.ok(`Belge ${ad}: istek erisimle gider, isler yazilir`, d.kaymakta.size === 4
    && d.istekler.filter((i) => i.url.includes('worker')).every((i) => i.govde.traktAccessToken === 'trakt-erisimi'));
}

T.H('C4/5 · Hesap silinmis (belge 401, yenileme oturumu kapatir): bugunku davranis');
{
  const { d, s } = await kur((x) => { x.gecerliSv = 9; x.yenileme = async (p) => { p.kusak.oturumKusaginiIlerlet(); throw new Error('kasa_yok'); }; });
  const n = d.istekler.length;
  await s.gecir(SAAT);
  T.ok('Tek istek, tek yenileme; oturum kapaninca kuyruk durur, isler diskte', n === 1 && d.istekler.length === n && d.yenilenen === 1 && !s.durum.ready && d.isler().length === 4);
}

T.H('a · 423: Trakt adimi 1 → 6 → 24 saatte bir; yeniden acilista sifirlanmaz; yeni giriste hemen');
{
  const { d, s } = await kur((x) => { x.trakt = trakt(423); });
  const t0 = d.simdi;
  const saatler = () => d.traktIstekleri().map((i) => Math.round((i.an - t0) / SAAT));
  await s.gecir(56 * SAAT, 5 * 60000);
  T.ok('56 saatte denemeler tam 0, 1, 7, 31, 55. saatte', saatler().join() === '0,1,7,31,55', saatler().join());
  T.ok('Kayitta yalniz sure var, token yok', d.kayit().traktKilidi.kilit === 5 && !JSON.stringify(d.kayit()).includes('erisim'));
  const oncesi = d.traktIstekleri().length;
  const yeni = d.surec(); await yeni.ac(); await yeni.gecir(22 * SAAT, 30 * 60000);
  T.ok('Uygulama yeniden acildi: 22 saat boyunca Trakt\'a istek yok', d.traktIstekleri().length === oncesi);
  await yeni.dene(true); await yeni.kuyruk.retryWatchedOutbox(); await dur();
  T.ok('Ag donusu ve «Tekrar dene» kilidi asmaz', d.traktIstekleri().length === oncesi);
  yeni.kuyruk.stopWatchedOutbox(); await yeni.dene(); await yeni.ac('sessizce-yenilenen-erisim');
  T.ok('Sessiz erisim yenilemesi yeni giris sayilmaz', d.traktIstekleri().length === oncesi);
  d.trakt = null; yeni.kusak.oturumKusaginiIlerlet(); await yeni.ac('yeni-giris');
  T.ok('Yeni giriste hemen denenir, kuyruk bosalir, kilit kaydi silinir', d.traktta.size === 4 && d.isler().length === 0 && !d.kayit().traktKilidi && !yeni.durum.traktKilitli);
}

{
  const { d, s } = await kur((x) => { x.trakt = trakt(423); });
  s.kuyruk.stopWatchedOutbox(); d.simdi += 2 * SAAT; await s.dene(); await s.ac();
  await s.gecir(5 * SAAT, 60000);
  T.ok('Kuyruk dururken gelen tetik basamagi basa sarmaz (2. saatte dener, 6 saat bekler)', d.traktIstekleri().length === 2, `${d.traktIstekleri().length}`);
}

T.H('b · Izni kalkmis hesap: 401 → yenileme → kasa_koptu; dongu yok (sayilir)');
{
  const { d, s } = await kur((x) => { x.trakt = trakt(401); x.yenileme = async (p) => { p.kusak.oturumKusaginiIlerlet(); throw new Error('kasa_koptu'); }; });
  const n = d.istekler.length;
  await s.gecir(48 * SAAT, 60000);
  T.ok('48 saatte Trakt\'a 1 istek, 1 yenileme; oturum kapandiktan sonra sifir istek', d.traktIstekleri().length === 1 && d.yenilenen === 1 && d.istekler.length === n && !s.durum.ready);
  T.ok('KaymakTV yazimlari bitti, Trakt isleri diskte durur', d.kaymakta.size === 4 && d.isler().length === 4);
}
{
  // Yenileme hep basarili ama Trakt yeni erisimi de reddediyor: dongunun en kotu hali.
  let kacinci = 0;
  const { d, s } = await kur((x) => { x.trakt = trakt(401); x.yenileme = async (p) => { p.kuyruk.stopWatchedOutbox(); await p.ac('erisim-' + ++kacinci); }; });
  await s.gecir(48 * SAAT, 60000);
  T.ok('Yenilenen erisim de reddedilirse 48 saatte 5 deneme (0, 0, 1, 7, 31. saat) ve 5 yenileme', d.traktIstekleri().length === 5 && d.yenilenen === 5, `${d.traktIstekleri().length}/${d.yenilenen}`);
}

T.H('c · Ag hatasi ve 5xx: aralik buyur, tavani var; ag gelince hemen');
{
  const { d, s } = await kur((x) => { x.worker = agYok; });
  const ilk = d.istekler.length;
  await s.gecir(30 * 60000, 5000);
  const farklar = d.istekler.slice(0).map((i, k, l) => k ? (i.an - l[k - 1].an) / 1000 : 0).slice(1);
  T.ok('Araliklar 5, 30, 60, 120, 300, 300… sn', ilk === 1 && farklar.slice(0, 6).join() === '5,30,60,120,300,300', farklar.join());
  d.worker = null; await s.dene();
  T.ok('Ag geldigi bilinmeden bekleme surer', d.kaymakta.size === 0);
  await s.dene(true);
  T.ok('Ag donusunde hemen denenir ve biter', d.kaymakta.size === 4 && d.isler().length === 0 && !s.durum.hasError);
}
{
  const d = dunya(root); d.worker = agYok; const s = d.surec(); await s.ac(); await s.ekle(film(1));
  s.kuyruk.resumeWatchedOutbox(); s.kuyruk.resumeWatchedOutbox(); await s.dene();
  d.simdi += 5000; await s.dene();
  T.ok('Ayni ucusa ust uste binen tetikler tek hata sayilir', d.istekler.length === 2);
}
{
  const { d, s } = await kur((x) => { x.trakt = trakt(502); });
  await s.gecir(30 * 60000, 5000);
  const n = d.traktIstekleri().length;
  T.ok('Trakt 502: 30 dakikada 10 deneme (eskiden 360)', n === 10, `${n}`);
  T.ok('Bu sirada KaymakTV yeniden yazilmaz', d.say('/library/watched') === 4 && d.say('/library/sync') === 1);
}

T.H('d · Yalniz Trakt adimi bekleyen is geri almayi engellemez; kaldirilan izlemenin Trakt eklemesi duser');
{
  const { d, s } = await kur((x) => { x.trakt = trakt(423); });
  await s.kuyruk.flushWatchedOutbox();
  T.ok('Silme oncesi bosaltma gecti (Trakt\'a yeni istek yok)', d.traktIstekleri().length === 1);
  await s.kuyruk.bekleyenTraktiDusur({ mediaType: 'show', mediaId: 4, season: 1, episode: 2 });
  await s.kuyruk.bekleyenTraktiDusur({ mediaType: 'movie', mediaId: 2 });
  T.ok('Yalniz o film ve o bolum dustu', d.isler().map((j) => j.mediaId).join() === '1,3,4' && d.isler()[2].parts[0].episodes.join() === '1');
  await s.kuyruk.bekleyenTraktiDusur({ mediaType: 'movie', mediaId: 1, watchedAt: '2026-12-01T00:00:00Z' });
  T.ok('Baska andaki izleme silinirse bekleyen ekleme kalir', d.isler().length === 3);
  await s.kuyruk.bekleyenTraktiDusur({ mediaType: 'movie', mediaId: 1, watchedAt: AT.replace('.123', '.000') });
  d.trakt = null; s.kusak.oturumKusaginiIlerlet(); await s.ac('yeni-giris');
  const yazilan = [...d.traktta].join();
  T.ok('Trakt acilinca kaldirilanlar yazilmaz', d.traktta.size === 2 && !/"trakt":[12]\}/.test(yazilan) && !yazilan.includes('"number":2'), yazilan);
}
{
  const d = dunya(root); let ac; d.traktKapisi = new Promise((r) => { ac = r; });
  const s = d.surec(); await s.ac(); await s.ekle(film(1), film(2)); await s.dene();
  let bitti = false; const dusur = s.kuyruk.bekleyenTraktiDusur({ mediaType: 'movie', mediaId: 1 }).then(() => { bitti = true; });
  await dur();
  T.ok('Yoldaki Trakt yazimi bitmeden silme surmez', !bitti);
  ac(); await dusur; await dur();
  T.ok('Yoldaki biter, oteki is sonra yazilir', d.traktta.size === 2 && d.isler().length === 0);
}
{
  // Trakt seridi surerken eklenen is: KaymakTV yazimi dustuyse Trakt'a da gitmez (sira bozulmaz).
  const d = dunya(root); let ac; d.traktKapisi = new Promise((r) => { ac = r; });
  const s = d.surec(); await s.ac(); await s.ekle(film(1)); await s.dene();
  const yolda = d.traktIstekleri().length;
  d.worker = agYok; await s.ekle(film(2)); await s.dene();
  ac(); await dur();
  T.ok('Serit surerken eklenen is KaymakTV\'ye yazilmadan Trakt\'a gitmez', yolda === 1 && d.traktta.size === 1 && d.traktIstekleri().length === 1
    && d.isler().map((j) => j.mediaId).join() === '2' && s.durum.pendingCount === 1, `${d.traktta.size}/${d.traktIstekleri().length}`);
  d.worker = null; await s.dene(true);
  T.ok('KaymakTV acilinca once oraya, sonra Trakt\'a yazilir', d.kaymakta.size === 2 && d.traktta.size === 2 && d.isler().length === 0);
}
{
  const load = tsLoader(root)('services/library/outbox/types.ts');
  const is = (id, watchedAt, ek = {}) => ({ ...film(1, watchedAt), id, owner: SAHIP, trakt: true, okundu: true, parts: [{ kaymakDone: true }], ...ek });
  const liste = [is('eski', '2026-12-01T00:00:00Z'), is('yeni', '2026-12-02T00:00:00Z'), is('sonradan', '2026-12-03T00:00:00Z', { okundu: undefined })];
  T.ok('Son izleme: yalniz en yeni bekleyen duser, kaldirmadan sonra isaretlenene dokunulmaz',
    load.traktEklemesiniDusur(liste, { mediaType: 'movie', mediaId: 1, enYeni: true }).map((j) => j.id).join() === 'eski,sonradan');
  T.ok('Tumu: teyitli iki is duser', load.traktEklemesiniDusur(liste, { mediaType: 'movie', mediaId: 1 }).map((j) => j.id).join() === 'sonradan');
}

T.H('e · Trakt beklerken kutuphane tazelenir; f · Trakt reddi ayri soylenir');
{
  const { d, s } = await kur((x) => { x.trakt = trakt(423); });
  T.ok('Sunucu okumasi yapildi', d.say('/library/sync') === 1);
  await s.ekle(film(9)); await s.dene();
  T.ok('Kilit surerken yeni isaret de KaymakTV\'ye yazilir ve okunur', d.kaymakta.size === 5 && d.say('/library/sync') === 2 && s.durum.pendingCount === 0 && d.traktIstekleri().length === 1);
  const r = await kur((x) => { x.trakt = trakt(403); });
  T.ok('Trakt 403: «KaymakTV\'de kayitli» diye isaretlenir', r.s.durum.failedIds.length === 4 && r.s.durum.failedTrakt && r.d.kaymakta.size === 4);
}
{
  const { d, s } = await kur((x) => { x.okuma = () => ({ success: true, kirpildi: true }); });
  T.ok('Sunucu okumasi dusse de Trakt yazimi bekletilmez; is teyide kadar ekranda', d.traktta.size === 4 && s.durum.pendingCount === 4);
  d.okuma = () => ({ success: true }); await s.gecir(60000);
  T.ok('Okuma gelince is duser, Trakt\'a ikinci kez yazilmaz', d.isler().length === 0 && d.traktIstekleri().length === 4);
}

T.H('Gizleme kuyrugu: belge, artan aralik, ag donusu');
{
  const d = dunya(root); d.traktKimlik = 423; d.worker = trakt(503);
  const s = d.surec(); const dene = async (n) => { s.gizli.resumeHiddenOutbox(n); await dur(); };
  await s.gizli.startHiddenOutbox('trakt-erisimi'); await s.gizli.queueHidden({ mediaType: 'show', mediaId: 7, hidden: true }); await dur();
  const ilk = d.istekler.length;
  for (let i = 0; i < 5; i++) { d.simdi += 5000; await dene(); }
  T.ok('503\'te 25 sn boyunca yeni istek yok (eskiden 5 sn\'de bir)', ilk === 1 && d.istekler.length === 1, `${d.istekler.length}`);
  d.simdi += 6000; d.worker = agYok; await dene();
  T.ok('Sure dolunca bir deneme', d.istekler.length === 2);
  d.worker = null; d.okuma = () => ({ success: true, gizliDiziler: [7], gizliFilmler: [] }); await dene('agGeldi');
  T.ok('Ag donusunde hemen; Trakt kilitliyken belgeyle yazildi', d.kaymakta.size === 1 && s.gizliDurum.pendingCount === 0 && d.istekler.at(-1).govde.traktAccessToken === d.kaymakOturum);
}

T.H('Bekleme saati (saf) ve baglanti');
{
  const S = tsLoader(root)('services/library/kuyrukSeridi.ts');
  const b = S.sonrakiBekleme(null, trakt(429, { 'retry-after': '120' })(), 0);
  T.ok('429 Retry-After uygulanir, en az 30 sn', b.sonra === 120000 && S.sonrakiBekleme(null, trakt(429, { 'retry-after': '1' })(), 0).sonra === 30000);
  T.ok('Diskteki bozuk kilit yok sayilir; saat geri alinmissa bekleme araligi asmaz', S.beklemeyiOku({ sonra: 'x', kilit: 1 }, 0) === null && S.beklemeyiOku(null, 0) === null
    && S.beklemeyiOku({ sonra: 1e15, kilit: 1 }, 0).sonra === SAAT);
  const don = S.agDonusu();
  T.ok('Ag donusu yalniz kopmadan sonra', !don(true) && !don(true) && !don(false) && don(true) && !don(true));
  for (const ad of ['useWatchedOutbox', 'useHiddenOutbox']) T.ok(`${ad} ag donusunu bildirir`, /const agGeldi = dondu\(bagli\);\s*if \(bagli\) retry\(agGeldi\);/.test(fs.readFileSync(path.join(root, `hooks/${ad}.ts`), 'utf8')));
  const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  T.ok('Silme yollari bekleyen Trakt eklemesini Trakt silmesinden ONCE dusurur',
    /await bekleyenTraktiDusur\([^)]*season, episode \}\);\s*await removeEpisodeFromHistoryTrakt/.test(oku('services/library/mutations/progressUndo.ts'))
    && /await bekleyenTraktiDusur\([^)]*season \}\);\s*await removeSeasonFromHistoryTrakt/.test(oku('services/library/mutations/progressUndo.ts'))
    && /await bekleyenTraktiDusur\([^)]*\}\);\s*await removeFromHistoryTrakt/.test(oku('services/library/mutations/collections.ts'))
    && (oku('services/library/mutations/sonIzleme.ts').match(/bekleyenTraktiDusur\(\{[^}]*enYeni: true/g) ?? []).length === 2
    && /await unwatchByEvent\(olayId\);[\s\S]{0,120}bekleyenTraktiDusur\(/.test(oku('features/feed/hooks/useActivityActions.tsx')));
}
{
  const O = tsLoader(root, { '../utils/confirmDialog': {}, '../services/auth/cikisTemizligi': {}, 'react-i18next': {}, react: {} })('hooks/useBekleyenIsOnayi.ts');
  const t = (k, { n }) => `${k}=${n}`;
  T.ok('f · Cikis uyarisi: KaymakTV\'de kayitli is icin «kaybolacak» denmez', O.bekleyenIsMetni(t, { kaymak: 0, trakt: 3 }, 'cikisBekleyenMetin') === 'settings:traktBekleyenMetin=3'
    && O.bekleyenIsMetni(t, { kaymak: 0, trakt: 0 }, 'cikisBekleyenMetin') === null && O.bekleyenIsMetni(t, { kaymak: 2, trakt: 0 }, 'cikisBekleyenMetin') === 'settings:cikisBekleyenMetin=2');
}
T.bitir();
