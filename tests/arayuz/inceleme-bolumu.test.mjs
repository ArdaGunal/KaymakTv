// v1.0.4 · Mobil inceleme bölümü: kart, puan, yanıt, misafir ve yazma kuralları.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { beklet, ekranOrtami } from './ekran-ortami.mjs';

const kart = (id, ek = {}) => ({
  id, activityType: 'reviewed', activityAt: '2026-12-01T00:00:00Z', note: 'metin-' + id, noteSpoiler: false, rating: null,
  likeCount: 0, commentCount: 0, isLikedByMe: false, user: { id: 'u' + id, username: 'kadi' + id, displayName: 'Ad ' + id }, ...ek,
});
const benim = kart('ben', { user: { id: 'ben', username: 'arda', displayName: null }, rating: 4 });
const yapim = { ad: 'Dark', tur: 'dizi' };

function bolum(t, { misafir = false } = {}) {
  const odak = []; const yenilemeler = [];
  const o = ekranOrtami(t, {
    gercek: ['IncelemeKarti', 'IncelemeGiris'],
    sahte: {
      'expo-router': { useRouter: () => ({ push: (y) => gidilen.push(y) }), useFocusEffect: (f) => { odak[0] = f; } },
      '../../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'A', isGuest: misafir, myUsername: 'arda' }) },
      '../../hooks/useMediaReviews': { incelemeHataMetni: () => 'hata' },
      '../../utils/confirmDialog': { notify() {} },
      '../../features/feed/hooks/useQuickBlock': { useQuickBlock: () => ({ blockUserQuick: async () => {} }) },
      '../../utils/formatRelativeTime': { formatRelativeTime: () => 'zaman' },
      '../SpoilerMetin': { default: ({ metin }) => metin },
    },
  });
  const gidilen = [];
  const Bolum = o.load('components/reviews/MediaCommentsSection.tsx').default;
  const durum = (diger = [], ben = null, ek = {}) => ({
    myReview: ben, otherReviews: diger, reviews: ben ? [ben, ...diger] : diger, isLoading: false, hasError: false, isSubmitting: false,
    canSubmit: !misafir, isTmdbIdPending: false, puanGizli: false, puanIzniniOku() {}, submitReview: async () => ({ ok: true }),
    removeReview: async () => ({ ok: true }), toggleReviewLike: async () => {}, refresh: async (s) => { yenilemeler.push(s); }, ...ek,
  });
  const ciz = (reviewsState, ek = {}) => o.goster(Bolum, { writeActionVariant: 'input', yapim, reviewsState, ...ek });
  return { ...o, durum, ciz, gidilen, yenilemeler, don: () => o.is(() => odak[0]()) };
}

test('misafire «kimse yazmadı» denmez, giriş yolu verilir', async (t) => {
  const e = bolum(t, { misafir: true });
  await e.ciz(e.durum());
  assert.match(e.metin(), /incelemeGirisNotu/);
  assert.doesNotMatch(e.metin(), /incelemeIlk|reviewsEmpty/);
  await e.bas('incelemeGirisNotu');
  assert.deepEqual(e.gidilen, ['/(public)/settings']);
});

test('kendi kartım sayfanın üstündeki canlı puanı gösterir, başkasında paylaşılan puan çıkar', async (t) => {
  const e = bolum(t);
  const liste = [kart('1', { rating: 7 }), kart('2')];
  await e.ciz(e.durum(liste, benim), { puan: { deger: 9, ver() {}, kaldir() {} } });
  assert.match(e.metin(), /4\.5\/5/, 'Eski puan (2/5) değil, canlı puan');
  assert.doesNotMatch(e.metin(), /2\/5/);
  assert.match(e.metin(), /3\.5\/5/);
  assert.equal(e.metin().match(/\/5/g).length, 2, 'Puanı olmayanda hiçbir şey yazmaz');
  assert.match(e.metin(), /Ad 1/); assert.doesNotMatch(e.metin(), /kadi1/);
  assert.doesNotMatch(e.metin(), /incelemeSorDizi/, 'İncelemem varken yazma satırı yok');
  await e.ciz(e.durum(liste, benim), { puan: { deger: null, ver() {}, kaldir() {} } });
  assert.equal(e.metin().match(/\/5/g).length, 1, 'Puanı kaldırınca kartımdan da kalkar');
});

test('ilk üç inceleme görünür, gerisi düğmeyle açılır; bağlantıyla gelinen dördüncü ise liste açıktır', async (t) => {
  const e = bolum(t);
  const liste = ['1', '2', '3', '4', '5'].map((n) => kart(n));
  await e.ciz(e.durum(liste));
  assert.doesNotMatch(e.metin(), /metin-4/);
  await e.bas('incelemeTumu');
  assert.match(e.metin(), /metin-5/);
  const f = bolum(t);
  await f.ciz(f.durum(liste), { focusReviewId: '4' });
  assert.match(f.metin(), /metin-4/);
});

test('liste okunurken ve okunamayınca yazma satırı çıkmaz', async (t) => {
  const e = bolum(t);
  await e.ciz(e.durum([], null, { isLoading: true }));
  assert.doesNotMatch(e.metin(), /incelemeSorDizi/);
  await e.ciz(e.durum([], null, { hasError: true }));
  assert.doesNotMatch(e.metin(), /incelemeSorDizi/); assert.match(e.metin(), /reviewsError/);
  await e.ciz(e.durum());
  assert.match(e.metin(), /incelemeSorDizi/); assert.match(e.metin(), /incelemeIlk/);
});

test('yanıt sayfasına gider, dönünce liste sessizce tazelenir', async (t) => {
  const e = bolum(t);
  await e.ciz(e.durum([kart('1', { commentCount: 3 }), kart('2')]));
  await e.don();
  assert.deepEqual(e.yenilemeler, [], 'Sayfa ilk açılışta ikinci kez okunmaz');
  await e.bas('incelemeYanitCok'); await e.bas('incelemeYanitla');
  assert.deepEqual(e.gidilen, ['/activity/1', '/activity/2?yorum=1'], 'Yanıt varsa okumaya, yoksa yazmaya açılır');
  await e.don(); await e.don();
  assert.deepEqual(e.yenilemeler, [true]);
});

test('inceleme sayfanın puanıyla gönderilir', async (t) => {
  const e = bolum(t); const giden = [];
  await e.ciz(e.durum([], null, { submitReview: async (...a) => { giden.push(a); return { ok: true }; } }), { puan: { deger: 7, ver() {}, kaldir() {} } });
  await e.is(() => e.son.WriteReviewSheet.onSubmit('güzel', true));
  assert.deepEqual(giden, [['güzel', true, 7]]);
  assert.equal(e.son.WriteReviewSheet.yapimAdi, 'Dark');
});

// ── Veri kancası ──────────────────────────────────────────────────────────
function kanca(t, { ayar = async () => ({ publishRatings: true }) } = {}) {
  const giden = []; const kontrol = { oku: async () => [kart('1')] }; const son = {};
  const o = ekranOrtami(t, {
    sahte: {
      '../context/AuthContext': { useAuth: () => ({ accessToken: 'A', isGuest: false }) },
      '../services/kuralOnayiKapisi': { hataAskiMetni: () => null },
      '../services/auth/sessionEpoch': { oturumKusagi: () => 0, onOturumKusagiDegisti: () => () => {} },
      '../features/feed/services/feedApi': { fetchMediaReviews: () => kontrol.oku() },
      '../features/feed/services/userBlocks': { getMySupabaseUserId: async () => 'ben' },
      '../features/feed/hooks/useAkisBegenisi': { useAkisBegenisi: () => ({ begeniler: new Map(), degistir() {} }) },
      '../features/feed/services/akisYazimHatasi': { akisYazimHataAnahtari: () => null },
      '../features/feed/services/feedReviews': { publishReview: async (g) => { giden.push(g); return { ok: true }; }, deleteReview: async () => ({ ok: true }) },
      '../features/feed/services/feedPrivacy': { getFeedPrivacySettings: ayar },
    },
  });
  const { useMediaReviews } = o.load('hooks/useMediaReviews.ts');
  const Ekran = () => { Object.assign(son, useMediaReviews({ mediaId: 1, mediaType: 'show', mediaTitle: 'Dark', tmdbId: 2 })); return null; };
  return { ...o, son, giden, kontrol, ac: async () => { await o.goster(Ekran, {}); await o.otur(); } };
}

test('puan yalnız paylaşım açıkken gider; gizliyse ya da ayar okunamazsa gitmez', async (t) => {
  for (const [ayar, beklenen] of [
    [async () => ({ publishRatings: true }), 7], [async () => ({ publishRatings: false }), undefined], [async () => { throw new Error('ağ'); }, undefined],
  ]) {
    const k = kanca(t, { ayar }); await k.ac();
    await k.is(() => k.son.submitReview('iyi', false, 7));
    assert.equal(k.giden[0].rating, beklenen);
  }
  const k = kanca(t); await k.ac();
  await k.is(() => k.son.submitReview('iyi', false, null));
  assert.equal(k.giden[0].rating, undefined);
});

test('liste okunmadan yazılamaz; sessiz tazelemede liste yerinde kalır', async (t) => {
  const k = kanca(t); const b = beklet(); k.kontrol.oku = () => b.soz;
  await k.ac();
  assert.equal(k.son.canSubmit, false);
  b.coz([kart('1')]); await k.otur();
  assert.equal(k.son.canSubmit, true);
  const c = beklet(); k.kontrol.oku = () => c.soz;
  await k.is(() => { void k.son.refresh(true); });
  assert.equal(k.son.isLoading, false, 'Bekleme simgesi listeyi kaldırmaz');
  assert.equal(k.son.reviews.length, 1);
  c.dus(new Error('ağ')); await k.otur();
  assert.equal(k.son.hasError, false); assert.equal(k.son.reviews.length, 1);
  k.kontrol.oku = async () => { throw new Error('ağ'); };
  await k.is(() => k.son.refresh()); await k.otur();
  assert.equal(k.son.hasError, true, 'Elle denemede hata söylenir');
});

test('klavye açıkken «Paylaş»a ilk dokunuş yutulmaz: yazma penceresini saran kaydırma alanları dokunuşu geçirir', () => {
  const kaynak = (y) => fs.readFileSync(new URL(`../../${y}`, import.meta.url), 'utf8').match(/<ScrollView\s[\s\S]*?>\s*\n/g) ?? [];
  for (const y of ['components/detail/DetayKaydirma.tsx', 'app/show/[id].tsx', 'app/movie/[id].tsx', 'app/episode/[id].tsx']) {
    const ana = kaynak(y).filter((k) => /ref=\{(yorumOdagi\.)?scrollRef\}/.test(k));
    assert.equal(ana.length, 1, y);
    assert.match(ana[0], /keyboardShouldPersistTaps="handled"/, y);
  }
});
