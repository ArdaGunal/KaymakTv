// v1.0.4 · Mobil inceleme bölümü: kart, puan, yanıt, misafir ve yazma kuralları.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { beklet, ekranOrtami } from './ekran-ortami.mjs';

const React = createRequire(import.meta.url)('react');
const kart = (id, ek = {}) => ({
  id, activityType: 'reviewed', activityAt: '2026-12-01T00:00:00Z', note: 'metin-' + id, noteSpoiler: false, rating: null,
  likeCount: 0, commentCount: 0, isLikedByMe: false, user: { id: 'u' + id, username: 'kadi' + id, displayName: 'Ad ' + id }, ...ek,
});
const benim = kart('ben', { user: { id: 'ben', username: 'arda', displayName: null }, rating: 4 });
const yapim = { ad: 'Dark', tur: 'dizi' };

function bolum(t, { misafir = false, gizli = false } = {}) {
  const odak = []; const yenilemeler = [];
  const o = ekranOrtami(t, {
    gercek: ['IncelemeKarti', 'IncelemeGiris'],
    sahte: {
      'expo-router': { useRouter: () => ({ push: (y) => gidilen.push(y) }), useFocusEffect: (f) => { odak[0] = f; } },
      '../../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'A', isGuest: misafir, myUsername: 'arda' }) },
      '../../hooks/useMediaReviews': { incelemeHataMetni: () => 'hata' },
      '../../hooks/usePuanGizli': { usePuanGizli: (etkin) => etkin && gizli },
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
    canSubmit: !misafir, isTmdbIdPending: false, kendiOkunamadi: false, submitReview: async () => ({ ok: true }),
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

const adres = { tur: 'show', id: '1-dark', tmdbId: '2' };
test('en çok üç kart görünür (benimki dahil); «Tümünü gör» ayrı sayfayı açar, dönünce liste tazelenir', async (t) => {
  const e = bolum(t);
  const liste = ['1', '2', '3', '4', '5'].map((n) => kart(n));
  await e.ciz(e.durum(liste), { tumuAdres: adres });
  assert.match(e.metin(), /metin-3/); assert.doesNotMatch(e.metin(), /metin-4/);
  await e.ciz(e.durum(liste, benim), { tumuAdres: adres });
  assert.match(e.metin(), /metin-ben.*metin-1.*metin-2/); assert.doesNotMatch(e.metin(), /metin-3/);
  await e.bas('incelemeTumu');
  assert.deepEqual(JSON.parse(JSON.stringify(e.gidilen)), [{ pathname: '/reviews/[tur]/[id]', params: adres }]);
  assert.doesNotMatch(e.metin(), /metin-3/, 'liste yerinde uzamaz');
  await e.don(); assert.deepEqual(e.yenilemeler, [true]);
  await e.ciz(e.durum(liste.slice(0, 2), benim), { tumuAdres: adres });
  assert.doesNotMatch(e.metin(), /incelemeTumu/, 'hepsi görünüyorsa düğme yok');
});

test('bağlantıyla gelinen inceleme burada görünüyorsa kalınır; gerideyse tüm liste onunla BİR kez açılır', async (t) => {
  const liste = Array.from({ length: 20 }, (_, i) => kart(String(i + 1)));
  const giden = async (diger, ben, odak) => { const e = bolum(t); const p = { focusReviewId: odak, tumuAdres: adres };
    await e.ciz(e.durum(diger, ben, { isLoading: true }), p); assert.deepEqual(e.gidilen, [], 'okunmadan gidilmez');
    await e.ciz(e.durum(diger, ben), p); await e.ciz(e.durum(diger, ben), p); return e.gidilen.map((g) => g.params.yorum); };
  assert.deepEqual(await giden(liste, null, '2'), []);
  assert.deepEqual(await giden(liste, benim, 'ben'), []);
  assert.deepEqual(await giden(liste, null, '7'), ['7']);
  assert.deepEqual(await giden(liste, null, 'eski'), ['eski'], 'ilk 20 içinde değil');
  assert.deepEqual(await giden(liste.slice(0, 5), null, 'silinmis'), [], 'liste tam, inceleme yok');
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

test('inceleme isteği yalnız metni ve spoiler bilgisini taşır', async (t) => {
  const e = bolum(t); const giden = [];
  await e.ciz(e.durum([], null, { submitReview: async (...a) => { giden.push(a); return { ok: true }; } }), { puan: { deger: 7, ver() {}, kaldir() {} } });
  await e.is(() => e.son.WriteReviewSheet.onSubmit('güzel', true));
  assert.deepEqual(giden, [['güzel', true]]);
  assert.equal(e.son.WriteReviewSheet.yapimAdi, 'Dark');
});

test('puan paylaşımı kapalıysa kendi kartımda «yalnız sen görüyorsun» yazar; açıkken ve puansızken yazmaz', async (t) => {
  const puan = (deger) => ({ puan: { deger, ver() {}, kaldir() {} } });
  const e = bolum(t, { gizli: true });
  await e.ciz(e.durum([kart('1', { rating: 7 })], benim), puan(9));
  assert.equal(e.metin().match(/incelemePuanYalnizSen/g)?.length, 1, 'yalnız kendi kartımda');
  await e.ciz(e.durum([], benim), puan(null));
  assert.doesNotMatch(e.metin(), /incelemePuanYalnizSen/);
  const f = bolum(t); await f.ciz(f.durum([], benim), puan(9));
  assert.doesNotMatch(f.metin(), /incelemePuanYalnizSen/);
});

test('kendi incelemem okunamadıysa yazma satırı çıkmaz, «yok» denmez; tekrar denenir', async (t) => {
  const e = bolum(t);
  await e.ciz(e.durum([], null, { kendiOkunamadi: true, canSubmit: false }));
  assert.match(e.metin(), /incelemenOkunamadi/); assert.doesNotMatch(e.metin(), /incelemeSorDizi|incelemeIlk/);
  await e.bas('retry'); assert.deepEqual(e.yenilemeler, [undefined]);
  await e.ciz(e.durum([kart('1')], null, { kendiOkunamadi: true, canSubmit: false }));
  assert.match(e.metin(), /metin-1/, 'başkalarının incelemeleri okunur');
  await e.ciz(e.durum([], benim, { canSubmit: false }));
  assert.doesNotMatch(e.metin(), /edit/, 'okunana dek düzenleme de kapalı');
});

// ── Veri kancası: servisler GERÇEK, yalnız veritabanı, kimlik ve yazma ucu sahte ──
const BEN = '00000000-0000-4000-8000-0000000000aa'; const BASKA = '00000000-0000-4000-8000-0000000000bb';
const no = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const satir = (n, yazar = BASKA, ek = {}) => ({ id: no(n), user_id: yazar, tur: 'inceleme', media_type: 'show', show_id: 1, tmdb_id: 2,
  episode_number: null, activity_at: new Date(Date.UTC(2026, 11, 1) - n * 1000).toISOString(), note: 'metin-' + n, ...ek });

function kanca(t, { satirlar = [satir(1)], yapim: ek = {} } = {}) {
  const giden = []; const son = {}; const props = { mediaId: 1, mediaType: 'show', mediaTitle: 'Dark', tmdbId: 2, ...ek };
  // `liste`, `kendi`, `kart`: o okumadan önce beklenecek söz (düşürmek için reddedilir).
  const k = { satirlar, kimlik: async () => BEN, liste: null, kendi: null, kart: null, yaz: async () => ({ data: { success: true, activity: { id: no(99) }, noteSpoiler: false } }), sil: null };
  const from = () => {
    const kosul = []; let sinir = Infinity; let benimki = false;
    const q = {
      select: () => q, order: () => q, limit: (n) => { sinir = n; return q; },
      eq: (a, d) => { if (a === 'user_id') benimki = true; kosul.push((s) => s[a] === d); return q; },
      is: (a, d) => { kosul.push((s) => s[a] === d); return q; }, in: (a, d) => { kosul.push((s) => d.includes(s[a])); return q; },
      or: (m) => { const p = m.split(',').map((x) => x.split('.eq.')); kosul.push((s) => p.some(([a, d]) => String(s[a]) === d)); return q; },
      then: (coz, dus) => (async () => {
        // Sunucu isteği aldığı andaki kayıtları okur; yanıt geç gelebilir.
        const data = k.satirlar.filter((s) => kosul.every((f) => f(s))).slice(0, sinir);
        await (benimki ? k.kendi : k.liste);
        return { data, error: null };
      })().then(coz, dus),
    };
    return q;
  };
  const rpc = async (_, { p_ids }) => {
    const data = p_ids.map((id) => k.satirlar.find((s) => s.id === id)).filter(Boolean).map((s) => ({
      ...s, kart_id: s.id, kart_turu: 'gonderi', sirala_at: s.activity_at, begendim: false, tekrar: false, like_count: 0, comment_count: 0,
      yazar: { id: s.user_id, username: s.user_id === BEN ? 'arda' : 'baska', display_name: null, avatar_url: null } }));
    await k.kart; return { data, error: null };
  };
  const o = ekranOrtami(t, {
    sahte: {
      '../context/AuthContext': { useAuth: () => ({ accessToken: 'A', isGuest: false }) },
      '../services/kuralOnayiKapisi': { hataAskiMetni: () => null },
      '../../../services/kuralOnayiKapisi': { kuralOnayiSagla: async () => true, KuralOnayiReddi: class extends Error {} },
      '../../../utils/secureStorage': { getItemAsync: async () => 'T' }, '../../../utils/errorLog': { logError() {} },
      '../../../utils/metrics': { recordApiLatency() {}, recordMutationResult() {} },
      '../store/feedDiskCache': { akisDiskiniTemizle: async () => {} },
      '../store/feedStore': { useFeedStore: { getState: () => ({ gecersizKil() {} }) } },
      './supabaseClient': { supabase: { from, rpc }, akisUyeBelgesiniDogrula: async () => {} },
      './userBlocks': { getMySupabaseUserId: () => k.kimlik() }, '../features/feed/services/userBlocks': { getMySupabaseUserId: () => k.kimlik() },
      './begeniKuyrugu': { begeniOkumaSurumu: () => 0, begeniOkumasiniUygula() {} },
      '../features/feed/hooks/useAkisBegenisi': { useAkisBegenisi: () => ({ begeniler: new Map(), degistir() {} }) },
      '../features/feed/services/akisYazimHatasi': { akisYazimHataAnahtari: () => null },
      '../features/feed/services/feedPrivacy': { getFeedPrivacySettings: async () => ({ publishRatings: true }) },
      axios: { default: { post: async (yol, govde) => {
        giden.push({ yol: yol.split('/').at(-1), govde });
        if (!/delete$/.test(yol)) return k.yaz(govde);
        const { bekle, hata } = k.sil ?? {}; await bekle; if (hata) throw hata;
        k.satirlar = k.satirlar.filter((s) => !govde.activityIds.includes(s.id));
        return { data: { success: true, deletedCount: 1 } };
      } } },
    },
  });
  const { useMediaReviews } = o.load('hooks/useMediaReviews.ts');
  const Ekran = (p) => { Object.assign(son, useMediaReviews(p)); return null; };
  const ac = async (p = {}) => { await o.goster(Ekran, Object.assign(props, p)); await o.otur(); };
  return { ...o, son, giden, k, ac, idler: () => Array.from(son.reviews, (x) => Number(x.id.slice(-4))) };
}
process.env.EXPO_PUBLIC_KAYMAK_WORKER_URL = 'https://ornek.test';
const agYok = () => { const b = beklet(); b.soz.catch(() => {}); b.dus(new Error('ağ')); return b.soz; };

test('puan hiç gönderilmez', async (t) => {
  const k = kanca(t); await k.ac();
  await k.is(() => k.son.submitReview('iyi', false, 7));
  assert.equal(k.giden[0].yol, 'review'); assert.equal('rating' in k.giden[0].govde, false);
});

test('kendi incelemem 21. sıradaysa da gelir, düzenlemeye açılır ve bir kez görünür', async (t) => {
  const baskalari = Array.from({ length: 25 }, (_, i) => satir(i + 1));
  const k = kanca(t, { satirlar: [...baskalari, satir(40, BEN)] }); await k.ac();
  assert.equal(k.son.myReview?.note, 'metin-40'); assert.equal(k.son.canSubmit, true);
  assert.equal(k.son.otherReviews.length, 20); assert.equal(k.son.reviews.length, 21);
  const f = kanca(t, { satirlar: [satir(1), satir(2, BEN), satir(3)] }); await f.ac();
  assert.deepEqual(f.idler(), [2, 1, 3], 'ilk 20 içindeyse iki kez görünmez, sayaç şaşmaz');
  assert.deepEqual(f.son.otherReviews.length, 2);
});

test('kendi incelemem sunucunun eşlediği anahtarla bulunur: başka Trakt numarası ve eski bölüm biçimi', async (t) => {
  const k = kanca(t, { satirlar: [satir(5, BEN, { show_id: 777 })] }); await k.ac();
  assert.equal(k.son.myReview?.note, 'metin-5');
  const b = kanca(t, { satirlar: [satir(6, BEN, { episode_number: 'S1E2' }), satir(7, BEN, { episode_number: 'S01E03' })], yapim: { episodeNumber: 'S01E02' } });
  await b.ac(); assert.equal(b.son.myReview?.note, 'metin-6');
});

test('kimlik yoksa ya da kendi okumam düşerse yazma açılmaz; liste durur, tekrar deneyince açılır', async (t) => {
  for (const boz of [(k) => { k.kimlik = async () => null; }, (k) => { k.kimlik = agYok; }, (k) => { k.kendi = agYok(); }]) {
    const k = kanca(t, { satirlar: [satir(1)] }); boz(k.k); await k.ac();
    assert.equal(k.son.canSubmit, false); assert.equal(k.son.kendiOkunamadi, true); assert.equal(k.son.hasError, false);
    assert.deepEqual(k.idler(), [1]);
    k.k.kimlik = async () => BEN; k.k.kendi = null;
    await k.is(() => k.son.refresh()); assert.equal(k.son.canSubmit, true); assert.equal(k.son.kendiOkunamadi, false);
  }
});

test('TMDB numarası sonradan gelince kendi incelemem de okunur, o ana dek yazma kapalı', async (t) => {
  const k = kanca(t, { satirlar: [satir(40, BEN, { show_id: 777 })], yapim: { tmdbId: undefined } }); await k.ac();
  assert.equal(k.son.canSubmit, false); assert.equal(k.son.kendiOkunamadi, false, 'hata değil, bekliyor');
  await k.ac({ tmdbId: 2 });
  assert.equal(k.son.canSubmit, true); assert.equal(k.son.myReview?.note, 'metin-40');
});

test('yazımdan sonra kendi incelemem okunamazsa pencere boş açılamaz', async (t) => {
  const k = kanca(t); await k.ac(); assert.equal(k.son.canSubmit, true);
  k.k.kendi = agYok(); await k.is(() => k.son.submitReview('iyi', false));
  assert.equal(k.son.canSubmit, false);
  // Yanıt gelmedi ama sunucu yazdı: hata gösterilir, kayıt yeniden okunur.
  const z = kanca(t); await z.ac();
  z.k.yaz = async () => { z.k.satirlar = [...z.k.satirlar, satir(50, BEN)]; throw new Error('timeout'); };
  await z.is(async () => { assert.equal((await z.son.submitReview('iyi', false)).ok, false); }); await z.otur();
  assert.equal(z.son.myReview?.note, 'metin-50');
});

test('silme: önce başlayan okuma kartı da önbelleği de geri getirmez', async (t) => {
  const k = kanca(t, { satirlar: [satir(1), satir(2, BEN)] }); await k.ac();
  const liste = beklet(); const silme = beklet(); let sonuc;
  k.k.kart = liste.soz; await k.is(() => { void k.son.refresh(true); }); await k.otur(); // eski okuma yolda
  k.k.sil = { bekle: silme.soz };
  await k.is(() => { sonuc = k.son.removeReview(); }); await k.otur();
  assert.deepEqual(k.idler(), [1], 'kart hemen kalkar');
  silme.coz(); await k.is(() => sonuc); assert.equal((await sonuc).ok, true);
  liste.coz(); await k.otur();
  assert.deepEqual(k.idler(), [1], 'eski okuma kartı geri getirmedi');
  k.k.kart = null;
  const oku = k.load('features/feed/services/akisBaglamOku.ts').fetchMediaReviews;
  assert.deepEqual(Array.from(await oku(1, 'show'), (x) => x.note), ['metin-1'], 'önbellekte de yok');
});

test('silme sürerken başlayıp erken biten okuma da kartı geri getirmez; silme düşerse kart döner', async (t) => {
  const k = kanca(t, { satirlar: [satir(1), satir(2, BEN)] }); await k.ac();
  const silme = beklet(); let sonuc; k.k.sil = { bekle: silme.soz };
  await k.is(() => { sonuc = k.son.removeReview(); }); await k.is(() => k.son.refresh(true));
  assert.deepEqual(k.idler(), [1]);
  silme.coz(); await k.is(() => sonuc); assert.deepEqual(k.idler(), [1]); assert.equal(k.son.myReview, null);
  const h = kanca(t, { satirlar: [satir(1), satir(2, BEN)] }); await h.ac(); h.k.sil = { hata: new Error('ağ') };
  await h.is(async () => { assert.equal((await h.son.removeReview()).ok, false); });
  assert.deepEqual(h.idler(), [2, 1]);
});

test('liste okunmadan yazılamaz; sessiz tazelemede liste yerinde kalır', async (t) => {
  const k = kanca(t); const b = beklet(); k.k.liste = b.soz;
  await k.ac();
  assert.equal(k.son.canSubmit, false);
  b.coz(); await k.otur();
  assert.equal(k.son.canSubmit, true);
  const c = beklet(); k.k.liste = c.soz;
  await k.is(() => { void k.son.refresh(true); });
  assert.equal(k.son.isLoading, false, 'Bekleme simgesi listeyi kaldırmaz');
  assert.equal(k.son.reviews.length, 1);
  c.dus(new Error('ağ')); await k.otur();
  assert.equal(k.son.hasError, false); assert.equal(k.son.reviews.length, 1);
  k.k.liste = agYok();
  await k.is(() => k.son.refresh()); await k.otur();
  assert.equal(k.son.hasError, true, 'Elle denemede hata söylenir');
});

test('inceleme ayrıntısı: kendi incelememde kütüphanemdeki puan ve gizlilik notu; başkasında gelen puan', async (t) => {
  for (const [benimki, kartEk, yazan, not] of [
    [true, { showId: 33, mediaType: 'show', rating: 4 }, 9, true], [true, { showId: 33, mediaType: 'show', episodeNumber: 'S01E02', rating: 6 }, 6, true],
    [true, { showId: 34, mediaType: 'show', rating: 4 }, 4, true], [false, { showId: 33, mediaType: 'show', rating: 4 }, 4, false],
  ]) {
    const o = ekranOrtami(t, { sahte: {
      'expo-router': { useNavigation: () => ({ addListener: () => () => {} }), useFocusEffect: (f) => { React.useEffect(f, [f]); } },
      '../../hooks/useActivityActions': { useActivityActions: () => ({ isOwnActivity: benimki, menuProps: {} }) },
      '../../hooks/useFeedComments': { useFeedComments: () => ({ comments: [], likedCommentIds: new Set() }) },
      '../../hooks/useActivityCommentTarget': { useActivityCommentTarget: () => ({}) }, '../../../../hooks/useAppBack': { useAppBack: () => () => {} },
      '../../../../utils/confirmDialog': {}, '../../../notifications/services/notificationRoutes': { normalizeNotificationId: (x) => x },
      '../../../../context/LibraryContext': { useLibrarySelector: (f) => f({ userRatingsShows: [{ rating: 9, show: { ids: { trakt: 33 } } }] }) },
      '../../../context/LibraryContext': { useLibrarySelector: (f) => f({ userRatingsShows: [{ rating: 9, show: { ids: { trakt: 33 } } }] }) },
      '../../../../context/AuthContext': {}, '../context/AuthContext': { useAuth: () => ({ accessToken: 'A', isGuest: false }) },
      '../features/feed/services/feedPrivacy': { getFeedPrivacySettings: async () => ({ publishRatings: false }) },
    } });
    const rn = o.load('features/feed/components/detail/PublishedActivityDetail.tsx');
    o.native.Platform.OS = 'android'; t.after(() => { o.native.Platform.OS = 'web'; });
    await o.goster(rn.default, { activity: kart('1', kartEk), patchLocal() {}, onCardIdChanged() {} }); await o.otur();
    assert.deepEqual([o.son.ActivityDetailHero.activity.rating, !!o.son.ActivityDetailHero.puanGizli], [yazan, not], JSON.stringify(kartEk));
  }
});

test('klavye açıkken «Paylaş»a ilk dokunuş yutulmaz: yazma penceresini saran kaydırma alanları dokunuşu geçirir', () => {
  const kaynak = (y) => fs.readFileSync(new URL(`../../${y}`, import.meta.url), 'utf8').match(/<ScrollView\s[\s\S]*?>\s*\n/g) ?? [];
  for (const y of ['components/detail/DetayKaydirma.tsx', 'app/show/[id].tsx', 'app/movie/[id].tsx', 'app/episode/[id].tsx']) {
    const ana = kaynak(y).filter((k) => /ref=\{(yorumOdagi\.)?scrollRef\}/.test(k));
    assert.equal(ana.length, 1, y);
    assert.match(ana[0], /keyboardShouldPersistTaps="handled"/, y);
  }
});
