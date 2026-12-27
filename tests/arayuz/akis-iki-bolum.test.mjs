import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { ARK, ARK2, BEN, at, balonOrtami, balonVar, ham, id, root, sayfaVerisi } from './akis-balon-ortam.mjs';

// AKIS-IKI-BOLUM (v1.0.4, K-91): art arda iki bölüm yalnız gösterimde tek kart. Numaralar iş emrinin kabul ölçütleri.
const load = tsLoader(root);
const { ikiBolumBirlestir } = load('features/feed/utils/ikiBolumBirlestir.ts');
const { resolveRawActivityIds } = load('features/feed/utils/resolveRawActivityIds.ts');
const duz = (x) => JSON.parse(JSON.stringify(x));
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

/** Tekil sistem bölüm kartı (istemci biçimi). `dk`: 10:00'dan dakika. */
function bolum(n, kod, { yazar = ARK, dk = 0, dizi = 301, ...alan } = {}) {
  return {
    id: id(n), kartTuru: 'sistem', activityType: 'watched_episode', mediaType: 'show', showId: dizi, tmdbId: 9000 + dizi,
    showTitle: 'Black Clover', showPosterUrl: null, episodeNumber: kod, activityAt: at(dk), tekrar: false,
    user: { id: yazar, username: 'k', traktSlug: '', displayName: null, avatarUrl: null },
    likeCount: 0, commentCount: 0, note: null, ...alan,
  };
}
const ozet = (liste) => Array.from(liste, (k) => k.kartTuru === 'maraton'
  ? `M:${k.id.slice(-3)}[${k.originalActivityIds.map((x) => x.slice(-3)).join(',')}]` : k.id.slice(-3));

test('1 · E01+E02 tek kart ×2, ters sırada da; yer, kimlik ve zaman yeni olanın', () => {
  const e1 = bolum(1, 'S01E01', { dk: 0 }), e2 = bolum(2, 'S01E02', { dk: 40 });
  const girdi = [e2, e1];
  const [kart, ...kalan] = ikiBolumBirlestir(girdi);
  assert.equal(kalan.length, 0);
  assert.deepEqual(duz(kart), {
    id: e2.id, kartTuru: 'maraton', user: e2.user, showId: 301, mediaType: 'show', tmdbId: 9301, showTitle: 'Black Clover',
    showPosterUrl: null, episodeCount: 2, firstEpisode: 'S01E01', lastEpisode: 'S01E02', episodeRange: 'S01E01 – S01E02',
    activityAt: e2.activityAt, tekrar: false, tekrarSayisi: 0, originalActivityIds: [e1.id, e2.id],
  });
  // Ters: önce E02 izlendi, sonra E01. Kart yine yeni olanın (E01) yerinde, aralık numaradan.
  const t1 = bolum(3, 'S01E02', { dk: 0 }), t2 = bolum(4, 'S01E01', { dk: 30 });
  const [ters] = ikiBolumBirlestir([t2, t1]);
  assert.equal(ters.id, t2.id);
  assert.equal(ters.episodeRange, 'S01E01 – S01E02');
  assert.deepEqual(Array.from(ters.originalActivityIds), [t1.id, t2.id]);
  // Liste sırası damgaya uymasa da kart yeni olanın yerinde ve kimliğinde.
  const [sirasiz] = ikiBolumBirlestir([bolum(5, 'S01E01', { dk: 0 }), bolum(6, 'S01E02', { dk: 30 })]);
  assert.deepEqual([sirasiz.id, sirasiz.activityAt], [id(6), at(30)]);
  // Girdi değişmedi.
  assert.deepEqual(ozet(girdi), ['002', '001']);
  assert.equal(girdi[0].kartTuru, 'sistem');
});

test('1 · birleşmeyenler: aynı dizi döner', () => {
  const e1 = bolum(1, 'S01E01');
  const durumlar = {
    'E01+E03': [bolum(2, 'S01E03', { dk: 30 }), e1],
    'S1+S2': [bolum(2, 'S02E02', { dk: 30 }), e1],
    'S1E09+S2E01': [bolum(2, 'S02E01', { dk: 30 }), bolum(3, 'S01E09')],
    'farklı kişi': [bolum(2, 'S01E02', { dk: 30, yazar: ARK2 }), e1],
    'farklı dizi': [bolum(2, 'S01E02', { dk: 30, dizi: 302 }), e1],
    'dizi kimliği yok': [bolum(2, 'S01E02', { dk: 30, showId: undefined, tmdbId: undefined }), bolum(1, 'S01E01', { showId: undefined, tmdbId: undefined })],
    '6 sa 1 dk ara': [bolum(2, 'S01E02', { dk: 361 }), e1],
    film: [bolum(2, 'S01E02', { dk: 30, activityType: 'watched_movie', mediaType: 'movie' }), e1],
    'mediaType film': [bolum(2, 'S01E02', { dk: 30, mediaType: 'movie' }), e1],
    puan: [bolum(2, 'S01E02', { dk: 30, activityType: 'rated', rating: 8 }), e1],
    'notlu izleme (gönderi)': [bolum(2, 'S01E02', { dk: 30, kartTuru: 'gonderi', note: 'harika' }), e1],
    'notsuz gönderi kartı': [bolum(2, 'S01E02', { dk: 30, kartTuru: 'gonderi' }), e1],
    'aynı bölümün tekrarı': [bolum(2, 'S01E01', { dk: 30, tekrar: true }), e1],
    'çözülemeyen kod': [bolum(2, 'E2', { dk: 30 }), e1],
    'bozuk zaman': [bolum(2, 'S01E02', { activityAt: 'dun' }), e1],
  };
  for (const [ad, girdi] of Object.entries(durumlar)) assert.equal(ikiBolumBirlestir(girdi), girdi, ad);
  // Tam 6 sa birleşir (sınır dahil).
  assert.equal(ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 360 }), e1]).length, 1, 'tam 6 sa');
});

test('2 · araya başka kart girince birleşir, sıra korunur; üç ardışık → bir çift + bir tekil; kayıp/çift yok', () => {
  const g = bolum(50, 'S03E07', { yazar: ARK2, dk: 20 });
  const sonuc = ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 40 }), g, bolum(51, 'S01E05', { yazar: BEN, dk: 10 }), bolum(1, 'S01E01', { dk: 0 })]);
  assert.deepEqual(ozet(sonuc), ['M:002[001,002]', '050', '051']);

  const uc = [bolum(3, 'S01E03', { dk: 60 }), bolum(2, 'S01E02', { dk: 30 }), bolum(1, 'S01E01', { dk: 0 })];
  assert.deepEqual(ozet(ikiBolumBirlestir(uc)), ['M:003[002,003]', '001']);
  // En yakın zamanlı eş: E02'nin iki eşi var (E01 5 sa önce, E03 10 dk önce) → E03 seçilir, E01 tekil kalır.
  const yakin = [bolum(2, 'S01E02', { dk: 300 }), bolum(3, 'S01E03', { dk: 290 }), bolum(1, 'S01E01', { dk: 0 })];
  assert.deepEqual(ozet(ikiBolumBirlestir(yakin)), ['M:002[003,002]', '001']);
  // Sıralı listede ilk eş zaten en yakındır; damga sırası bozuksa da en yakın seçilir (E01 ilk görünse de 200 dk uzakta).
  const sirasiz = [bolum(2, 'S01E02', { dk: 300 }), bolum(1, 'S01E01', { dk: 100 }), bolum(3, 'S01E03', { dk: 290 })];
  assert.deepEqual(ozet(ikiBolumBirlestir(sirasiz)), ['M:002[003,002]', '001']);
  // Her kayıt bir kez: ham kimlikler toplamı korunur.
  for (const girdi of [uc, yakin]) {
    const hepsi = Array.from(ikiBolumBirlestir(girdi)).flatMap((k) => Array.from(resolveRawActivityIds(k)));
    assert.deepEqual(hepsi.slice().sort(), girdi.map((k) => k.id).sort());
  }
  // Tekrar: ikisi de tekrarsa kart tekrar; biri tekrarsa tekrarSayisi 1, kart tekrar değil.
  const ikiTekrar = ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 30, tekrar: true }), bolum(1, 'S01E01', { tekrar: true })])[0];
  assert.deepEqual([ikiTekrar.tekrar, ikiTekrar.tekrarSayisi], [true, 2]);
  const birTekrar = ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 30, tekrar: true }), bolum(1, 'S01E01')])[0];
  assert.deepEqual([birTekrar.tekrar, birTekrar.tekrarSayisi], [false, 1]);
});

test('yedekleme: afiş, ad ve tmdb kimliği yeni karttan, yoksa eskisinden', () => {
  const ilk = (yeni, eski) => ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 30, ...yeni }), bolum(1, 'S01E01', eski)])[0];
  const alanlar = (k) => [k.showPosterUrl, k.showTitle, k.tmdbId];
  const eskiAlan = { showPosterUrl: 'eski.jpg', showTitle: 'Eski Ad', tmdbId: 111 };
  assert.deepEqual(alanlar(ilk({ showPosterUrl: 'yeni.jpg', showTitle: 'Yeni Ad', tmdbId: 222 }, eskiAlan)), ['yeni.jpg', 'Yeni Ad', 222], 'yeninin değeri gelir');
  assert.deepEqual(alanlar(ilk({ showPosterUrl: null, showTitle: undefined, tmdbId: undefined }, eskiAlan)), ['eski.jpg', 'Eski Ad', 111], 'yoksa eskisinin');
  assert.deepEqual(alanlar(ilk({ showPosterUrl: null, showTitle: undefined, tmdbId: undefined }, { showPosterUrl: null, showTitle: undefined, tmdbId: undefined })), [null, '', undefined], 'ikisinde de yoksa');
});

test('3 · sunucunun maraton kartı aynen geçer, tekil bölümle birleşmez', () => {
  const m = { ...bolum(10, 'S01E03', { dk: 50 }), kartTuru: 'maraton', episodeCount: 3, originalActivityIds: [id(11), id(12), id(13)] };
  const girdi = [m, bolum(1, 'S01E04', { dk: 0 })];
  assert.equal(ikiBolumBirlestir(girdi), girdi);
});

test('4 · silme iki kimliği gönderir; depo ham kalır; sonraki sayfada gelen eş üstteki karta katılır', async () => {
  const [kart] = ikiBolumBirlestir([bolum(2, 'S01E02', { dk: 30 }), bolum(1, 'S01E01')]);
  assert.deepEqual(Array.from(resolveRawActivityIds(kart)), [id(1), id(2)]);
  assert.match(oku('features/feed/hooks/useFeedDelete.ts'), /const rawIds = resolveRawActivityIds\(item\);\s*[\s\S]*deleteActivitiesBulk\(accessToken, rawIds\)/);

  // Depo: ağdan gelen sayfa ham saklanır (iki tekil kart).
  const sistem = (n, kod, dk) => ham(n, { dk, kart_turu: 'sistem', tur: 'izleme_bolum', media_type: 'show', show_id: 301, episode_number: kod, note: undefined });
  const o = balonOrtami({ rpc: () => ({ data: sayfaVerisi([sistem(2, 'S01E02', 30), sistem(1, 'S01E01', 0)]), error: null }) });
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  const depo = o.akisListesiniOku('takip');
  assert.deepEqual(Array.from(depo.kartlar, (k) => k.kartTuru), ['sistem', 'sistem']);
  assert.deepEqual(Array.from(depo.ilkSayfa, (k) => k.id), [id(2), id(1)], 'diske yazılan ilk sayfa ham');

  // Sayfa sınırı: 1. sayfanın sonundaki E02 ile 2. sayfanın başındaki E01 birleşik listede tek kart.
  const sayfa1 = [bolum(9, 'S02E01', { yazar: ARK2, dk: 90 }), bolum(2, 'S01E02', { dk: 30 })];
  const sayfa2 = [bolum(1, 'S01E01', { dk: 0 }), bolum(8, 'S04E04', { yazar: ARK2, dk: -10 })];
  assert.deepEqual(ozet(ikiBolumBirlestir([...sayfa1, ...sayfa2])), ['009', 'M:002[001,002]', '008']);

  // Bağlantı: gösterim birleşik, depo/disk ham (kanca ve öteki sekme).
  const kanca = oku('features/feed/hooks/useAkisSayfasi.ts');
  assert.match(kanca, /useMemo\(\(\) => ikiBolumBirlestir\(durum\.kartlar\), \[durum\.kartlar\]\)/);
  assert.match(kanca, /data: etkin \? gosterilen : \[\]/);
  assert.match(kanca, /akisiDiskeYaz\(sekme, sahip, durum\.ilkSayfa, epoch\)/);
  const sayfalar = oku('features/feed/components/AkisSayfalari.tsx');
  assert.match(sayfalar, /ikiBolumBirlestir\(digerListe\.kartlar\)/);
  assert.match(sayfalar, /const kartlar = aktif \? akis\.data : digerKartlar;/);
});

test('5 · balon: arkadaşın ekrandaki E01\'ine E02 katılınca yok; iki bölüm de yeniyse var', async () => {
  const sistem = (n, kod, dk, yazar = ARK) => ham(n, { yazar, dk, kart_turu: 'sistem', tur: 'izleme_bolum', media_type: 'show', show_id: 301, episode_number: kod, note: undefined });
  const kur = async (ilk) => {
    let siradaki = ilk;
    const o = balonOrtami({ rpc: () => ({ data: sayfaVerisi(siradaki), error: null }) });
    o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} });
    await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
    o.akisBakisEkrani({ sekme: 'takip', misafir: false, sahip: BEN });
    o.akisUstteBildir('takip', false);
    return { o, sayfa: (k) => { siradaki = k; } };
  };
  const a = await kur([sistem(1, 'S01E01', 0), ham(5, { yazar: ARK2, dk: -5 })]);
  a.sayfa([sistem(2, 'S01E02', 30), sistem(1, 'S01E01', 0), ham(5, { yazar: ARK2, dk: -5 })]);
  assert.equal(await a.o.akisSessizBak('takip'), 'dokunma', 'E02 ekrandaki karta katıldı, aşağıdayken dokunma');
  assert.equal(balonVar(a.o), false);

  const b = await kur([ham(5, { yazar: ARK2, dk: -5 })]);
  b.sayfa([sistem(2, 'S01E02', 30), sistem(1, 'S01E01', 0), ham(5, { yazar: ARK2, dk: -5 })]);
  assert.equal(await b.o.akisSessizBak('takip'), 'balon', 'iki bölüm de yeni');
  assert.equal(balonVar(b.o), true);

  // «Değişti» ham karşılaştırmayla: en üstteyken E02 katılınca sessiz tazele.
  const c = await kur([sistem(1, 'S01E01', 0)]);
  c.o.akisUstteBildir('takip', true);
  c.sayfa([sistem(2, 'S01E02', 30), sistem(1, 'S01E01', 0)]);
  assert.equal(await c.o.akisSessizBak('takip'), 'sessiz-tazele');
  assert.equal(at(0) < at(30), true);
});

test("kart: alt satır iki satıra sığar; eskimiş «3'ün altında / < 12h» yorumları kalktı", () => {
  const kart = oku('features/feed/components/MarathonFeedCard.tsx');
  assert.match(kart, /<Text style=\{styles\.subtitle\} numberOfLines=\{2\}>/);
  assert.doesNotMatch(kart, /< 12h/);
  assert.doesNotMatch(oku('features/feed/utils/marathonMessages.ts'), /MARATHON_MIN_COUNT=3|3'ün altında/);
});
