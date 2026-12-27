import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tsLoader } from '../ts-test-loader.mjs';
import { ARK, ARK2, BEN, at, balonOrtami, balonVar, ham, id, maraton, root, sayfaVerisi } from './akis-balon-ortam.mjs';

// AKIS-IKI-BOLUM sağlamlık ve etkileşim ekleri (iş emri madde 8–12).
const load = tsLoader(root);
const { ikiBolumBirlestir } = load('features/feed/utils/ikiBolumBirlestir.ts');
const { resolveRawActivityIds } = load('features/feed/utils/resolveRawActivityIds.ts');
const duz = (x) => JSON.parse(JSON.stringify(x));
const SAAT = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 26, 10, 0, 0);

function bolum(n, kod, { yazar = ARK, ms = 0, dizi = 301, ...alan } = {}) {
  return {
    id: id(n), kartTuru: 'sistem', activityType: 'watched_episode', mediaType: 'show', showId: dizi, tmdbId: 9000 + dizi,
    showTitle: 'Dizi', showPosterUrl: null, episodeNumber: kod, activityAt: new Date(T0 + ms).toISOString(), tekrar: false,
    user: { id: yazar, username: 'k', traktSlug: '', displayName: null, avatarUrl: null },
    likeCount: 0, commentCount: 0, isLikedByMe: false, note: null, ...alan,
  };
}
const hamlar = (liste) => Array.from(liste).flatMap((k) => Array.from(resolveRawActivityIds(k)));

/** Sabit tohumlu üreteç (mulberry32): her koşuda aynı listeler. */
function uretec(tohum) {
  let a = tohum >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rastgeleListe(r, sira) {
  const sec = (dizi) => dizi[Math.floor(r() * dizi.length)];
  const uzunluk = 1 + Math.floor(r() * 25);
  const kartlar = [];
  for (let k = 0; k < uzunluk; k++) {
    const n = sira * 1000 + k * 10 + 1;
    // 30 dk adımlı saatler: eşit damgalar sık; aralık 16 sa (6 sa sınırının iki yanı).
    const ms = Math.floor(r() * 33) * 30 * 60 * 1000;
    const tur = r();
    const ortak = { yazar: sec([ARK, ARK2, BEN]), ms, dizi: sec([301, 302, undefined]), tekrar: r() < 0.2 };
    const kod = `S0${1 + Math.floor(r() * 2)}E0${1 + Math.floor(r() * 4)}`;
    let kart;
    if (tur < 0.55) kart = bolum(n, kod, ortak);
    else if (tur < 0.65) kart = bolum(n, kod, { ...ortak, kartTuru: 'gonderi', note: 'not' });
    else if (tur < 0.72) kart = bolum(n, kod, { ...ortak, activityType: 'rated', rating: 7 });
    else if (tur < 0.78) kart = bolum(n, undefined, { ...ortak, activityType: 'watched_movie', mediaType: 'movie' });
    else if (tur < 0.84) kart = bolum(n, kod, { ...ortak, likeCount: 1 });
    else {
      const adet = 2 + Math.floor(r() * 3);
      kart = { ...bolum(n, kod, ortak), kartTuru: 'maraton', episodeCount: adet, tekrarSayisi: 0,
        originalActivityIds: Array.from({ length: adet }, (_, i) => id(n + 1 + i)) };
    }
    if (ortak.dizi === undefined) { delete kart.showId; delete kart.tmdbId; }
    kartlar.push(kart);
  }
  // Akış yeniden eskiye; eşit damgalarda girdi sırası korunur.
  return kartlar.sort((a, b) => Date.parse(b.activityAt) - Date.parse(a.activityAt));
}

test('8 · 600 sabit tohumlu rastgele liste: her kayıt tam bir kez, sıra, ikinci uygulama, belirlilik', () => {
  const r = uretec(20261227);
  let birlesen = 0;
  for (let sira = 0; sira < 600; sira++) {
    const girdi = rastgeleListe(r, sira);
    const kopya = duz(girdi);
    const cikti = ikiBolumBirlestir(girdi);
    const ad = `liste ${sira}`;
    // Her ham kimlik tam bir kez.
    const g = hamlar(girdi), c = hamlar(cikti);
    assert.equal(new Set(c).size, c.length, ad + ': çift kimlik');
    assert.deepEqual(c.slice().sort(), g.slice().sort(), ad + ': kayıp kimlik');
    // Birleşmeyen kartlar aynı nesne ve aynı göreli sırada.
    const kalan = Array.from(cikti).filter((k) => girdi.includes(k));
    assert.deepEqual(kalan.map((k) => k.id), girdi.filter((k) => kalan.includes(k)).map((k) => k.id), ad + ': sıra');
    // Her yeni kart kurala uyan bir çift.
    for (const k of Array.from(cikti).filter((x) => !girdi.includes(x))) {
      birlesen++;
      const [eski, yeni] = Array.from(k.originalActivityIds, (x) => girdi.find((y) => y.id === x));
      assert.ok(eski && yeni && eski.kartTuru === 'sistem' && yeni.kartTuru === 'sistem', ad);
      assert.equal(eski.user.id, yeni.user.id, ad);
      assert.ok(Date.parse(yeni.activityAt) - Date.parse(eski.activityAt) <= 6 * SAAT, ad);
      assert.ok(Date.parse(yeni.activityAt) >= Date.parse(eski.activityAt), ad + ': yer yeni olanın');
      assert.equal(k.id, yeni.id, ad);
    }
    // İkinci uygulama değiştirmez; aynı girdi (kopyası) aynı çıktıyı verir; girdi bozulmadı.
    assert.equal(ikiBolumBirlestir(cikti), cikti, ad + ': ikinci uygulama');
    assert.deepEqual(duz(ikiBolumBirlestir(duz(kopya))), duz(cikti), ad + ': belirlilik');
    assert.deepEqual(duz(girdi), kopya, ad + ': girdi değişti');
  }
  assert.ok(birlesen > 100, `yeterince birleşme sınandı (${birlesen})`);
});

test('9 · sunucuyla uyum: birleşik E01+E02 üstüne sunucu ×3 maraton gönderince tek kart, balon yok; 2\'lik sunucu kartına dokunulmaz', async () => {
  const sistem = (n, kod, dk) => ham(n, { dk, kart_turu: 'sistem', tur: 'izleme_bolum', media_type: 'show', show_id: 301, episode_number: kod, note: undefined });
  let siradaki = [sistem(2, 'S01E02', 30), sistem(1, 'S01E01', 0)];
  const o = balonOrtami({ rpc: () => ({ data: sayfaVerisi(siradaki), error: null }) });
  o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} });
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  o.akisBakisEkrani({ sekme: 'takip', misafir: false, sahip: BEN });
  o.akisUstteBildir('takip', true);
  assert.equal(ikiBolumBirlestir(o.akisListesiniOku('takip').kartlar).length, 1, 'ekranda birleşik ×2');
  siradaki = [maraton(10, [1, 2, 3], { dk: 60 })];
  assert.equal(await o.akisSessizBak('takip'), 'sessiz-tazele');
  assert.equal(balonVar(o), false);
  const ekran = Array.from(ikiBolumBirlestir(o.akisListesiniOku('takip').kartlar));
  assert.deepEqual(ekran.map((k) => [k.kartTuru, k.episodeCount]), [['maraton', 3]]);

  const iki = { ...bolum(20, 'S01E02', { ms: 30 * 60e3 }), kartTuru: 'maraton', episodeCount: 2, tekrarSayisi: 0, originalActivityIds: [id(21), id(22)] };
  const girdi = [bolum(23, 'S01E03', { ms: 60 * 60e3 }), iki];
  assert.equal(ikiBolumBirlestir(girdi), girdi, 'sunucunun 2\'lik kartı ve yanındaki E03 olduğu gibi');
});

test('10 · kural bilerek dar: sezon geçişi ve atlanan bölüm birleşmez', () => {
  for (const [a, b] of [['S01E10', 'S02E01'], ['S01E01', 'S01E03']]) {
    const girdi = [bolum(2, b, { ms: SAAT }), bolum(1, a)];
    assert.equal(ikiBolumBirlestir(girdi), girdi, `${a}+${b}`);
  }
});

test('11 · beğenisi, yorumu, isLikedByMe\'si ya da notu olan kart çifte girmez (her biri ayrı)', () => {
  const durumlar = { begeni: { likeCount: 1 }, yorum: { commentCount: 2 }, begendim: { isLikedByMe: true }, not: { note: 'iyi' } };
  for (const [ad, alan] of Object.entries(durumlar)) {
    for (const yeniMi of [true, false]) {
      const girdi = [bolum(2, 'S01E02', { ms: SAAT, ...(yeniMi ? alan : {}) }), bolum(1, 'S01E01', yeniMi ? {} : alan)];
      assert.equal(ikiBolumBirlestir(girdi), girdi, `${ad} (${yeniMi ? 'yeni' : 'eski'} kartta)`);
    }
  }
  // Boşluktan ibaret not etkileşim sayılmaz.
  assert.equal(ikiBolumBirlestir([bolum(2, 'S01E02', { ms: SAAT, note: '  ' }), bolum(1, 'S01E01')]).length, 1);
});

test('12 · zaman: 6 sa tam birleşir, 6 sa + 1 ms birleşmez; günler sonraki 2. bölüm birleşmez ve arkadaşınsa balon', async () => {
  assert.equal(ikiBolumBirlestir([bolum(2, 'S01E02', { ms: 6 * SAAT }), bolum(1, 'S01E01')]).length, 1, 'tam 6 sa');
  const asan = [bolum(2, 'S01E02', { ms: 6 * SAAT + 1 }), bolum(1, 'S01E01')];
  assert.equal(ikiBolumBirlestir(asan), asan, '6 sa + 1 ms');
  const gunler = [bolum(2, 'S01E02', { ms: 3 * 24 * SAAT }), bolum(1, 'S01E01')];
  assert.equal(ikiBolumBirlestir(gunler), gunler, '3 gün sonra');

  const sistem = (n, kod, dk) => ham(n, { dk, kart_turu: 'sistem', tur: 'izleme_bolum', media_type: 'show', show_id: 301, episode_number: kod, note: undefined });
  let siradaki = [sistem(1, 'S01E01', 0)];
  const o = balonOrtami({ rpc: () => ({ data: sayfaVerisi(siradaki), error: null }) });
  o.akisBakisZamanlayicisiniKur({ zamanla: () => 0, iptal: () => {} });
  await o.akisIstegi('takip', () => o.akisSayfasiniOku('takip', false));
  o.akisBakisEkrani({ sekme: 'takip', misafir: false, sahip: BEN });
  o.akisUstteBildir('takip', false);
  siradaki = [sistem(2, 'S01E02', 3 * 24 * 60), sistem(1, 'S01E01', 0)];
  assert.equal(await o.akisSessizBak('takip'), 'balon', 'arkadaşın günler sonraki 2. bölümü yeni kart');
  assert.equal(balonVar(o), true);
  assert.equal(at(0) < at(3 * 24 * 60), true);
});
