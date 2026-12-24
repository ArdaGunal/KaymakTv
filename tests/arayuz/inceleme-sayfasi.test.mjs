// v1.0.4 · «Tümünü gör» sayfası: sayfa sayfa okuma, sıralama, kendi incelemem, bağlantıyla gelinen inceleme.
// Sayfa, kancalar ve okuma servisleri GERÇEK; yalnız veritabanı, kimlik, katalog ve puan yazımı sahte.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { beklet, ekranOrtami } from './ekran-ortami.mjs';

const React = createRequire(import.meta.url)('react');
const h = React.createElement;
const BEN = '00000000-0000-4000-8000-0000000000aa';
const no = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** n büyüdükçe eskir; beğeni verilmezse 0. */
const satir = (n, ek = {}) => ({ id: no(n), user_id: no(5000 + n), tur: 'inceleme', media_type: 'show', show_id: 1, tmdb_id: 2, episode_number: null,
  activity_at: new Date(Date.UTC(2026, 11, 1) - n * 1000).toISOString().replace('Z', '+00:00'), note: `m${n}.`, like_count: 0, comment_count: 0, ...ek });

/** PostgREST `or` metni: `a.lt."x",and(b.eq.1,c.lt.y)` */
function orSuzgeci(metin) {
  const bol = (m) => { const p = []; let d = 0; let t = false; let b = ''; for (const c of m) {
    if (c === '"') t = !t; if (!t && c === '(') d++; if (!t && c === ')') d--;
    if (c === ',' && !d && !t) { p.push(b); b = ''; } else b += c; } return [...p, b]; };
  const kosul = (m) => {
    if (m.startsWith('and(')) { const k = bol(m.slice(4, -1)).map(kosul); return (s) => k.every((f) => f(s)); }
    const [, a, i, d] = /^(\w+)\.(lt|eq)\.(.+)$/.exec(m);
    assert.ok(!/[:+]/.test(d) || /^".*"$/.test(d), 'tarih tırnaksız gönderilmez');
    const x = d.replace(/^"|"$/g, '');
    return (s) => (typeof s[a] === 'number' ? (i === 'lt' ? s[a] < +x : s[a] === +x) : i === 'lt' ? String(s[a]) < x : String(s[a]) === x);
  };
  const k = bol(metin).map(kosul); return (s) => k.some((f) => f(s));
}

function sayfa(t, { satirlar, params = {}, misafir = false } = {}) {
  const k = { satirlar, gizli: new Set(), listeSayisi: 0, bekle: null, kartBekle: null, okunan: [], begenilen: [], puanlar: [] };
  const from = () => {
    const kosul = []; const sira = []; let sinir = Infinity; let benimki = false;
    const q = {
      select: () => q, order: (a) => { sira.push(a); return q; }, limit: (n) => { sinir = n; return q; },
      eq: (a, d) => { if (a === 'user_id') benimki = true; kosul.push((s) => s[a] === d); return q; },
      is: (a, d) => { kosul.push((s) => s[a] === d); return q; }, in: (a, d) => { kosul.push((s) => d.includes(s[a])); return q; },
      or: (m) => { kosul.push(orSuzgeci(m)); return q; },
      then: (coz, dus) => (async () => {
        if (!benimki) k.listeSayisi++;
        const data = k.satirlar.filter((s) => kosul.every((f) => f(s)))
          .sort((x, y) => { for (const a of sira) if (x[a] !== y[a]) return x[a] < y[a] ? 1 : -1; return 0; }).slice(0, sinir);
        if (!benimki) await k.bekle;
        return { data, error: null };
      })().then(coz, dus),
    };
    return q;
  };
  // Kartlar bilerek ters sırada döner: ekran sırayı satır sorgusundan almalı.
  const rpc = async (_, { p_ids }) => {
    k.okunan.push(p_ids.length); await k.kartBekle;
    return { error: null, data: [...p_ids].reverse().filter((id) => !k.gizli.has(id)).map((id) => k.satirlar.find((s) => s.id === id)).filter(Boolean).map((s) => ({
      ...s, kart_id: s.id, kart_turu: 'gonderi', sirala_at: s.activity_at, begendim: false, tekrar: false,
      yazar: { id: s.user_id, username: 'kisi' + Number(s.id.slice(-4)), display_name: null, avatar_url: null } })) };
  };
  const odak = [];
  const o = ekranOrtami(t, {
    gercek: ['IncelemeKarti', 'IncelemeGiris', 'IncelemeSirala', 'MediaCommentsSection'],
    params: { tur: 'show', id: '1-dark', tmdbId: '2', ...params },
    sahte: {
      '../../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'A', isGuest: misafir }) },
      '../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'A', isGuest: misafir }) },
      '../context/LibraryContext': { useLibrarySelector: (f) => f({
        userRatingsShows: [{ show: { ids: { trakt: 1 } }, rating: 9 }], userRatingsMovies: [], userRatingsEpisodes: [{ episode: { ids: { trakt: 77 } }, rating: 3 }] }) },
      './usePuanYaz': { usePuanYaz: () => async (hedef, puan) => { k.puanlar.push([hedef, puan]); return true; } },
      '../services/traktApi': { getShowSummary: async () => ({ title: 'Dark', ids: { tmdb: 2 } }), getMovieSummary: async () => ({ title: 'Heat', ids: { tmdb: 2 } }),
        getEpisodeDetail: async () => ({ title: 'Sırlar', ids: { trakt: 77 } }) },
      '../services/library/mediaMeta': { resolveMediaMeta: () => ({ title: '' }) },
      './useTmdbBasliklari': { useTmdbBasliklari: (x) => x },
      '../../hooks/useAppBack': { useAppBack: () => () => k.okunan.push('geri') },
      '../../hooks/usePuanGizli': { usePuanGizli: () => false },
      '../../utils/confirmDialog': { notify() {} },
      '../../features/feed/hooks/useQuickBlock': { useQuickBlock: () => ({ blockUserQuick: async () => {} }) },
      '../../utils/formatRelativeTime': { formatRelativeTime: () => 'zaman' },
      '../modals/OrtaPencere': { default: ({ visible, children }) => (visible ? h('div', null, children) : null) },
      '../SpoilerMetin': { default: ({ metin }) => metin },
      '../services/kuralOnayiKapisi': { hataAskiMetni: () => null },
      '../../../services/kuralOnayiKapisi': { kuralOnayiSagla: async () => true, KuralOnayiReddi: class extends Error {} },
      '../../../utils/secureStorage': { getItemAsync: async () => 'T' }, '../../../utils/errorLog': { logError() {} },
      '../../../utils/metrics': { recordApiLatency() {}, recordMutationResult() {} },
      '../store/feedDiskCache': { akisDiskiniTemizle: async () => {} },
      '../store/feedStore': { useFeedStore: { getState: () => ({ gecersizKil() {} }) } },
      './supabaseClient': { supabase: { from, rpc }, akisUyeBelgesiniDogrula: async () => {} },
      './userBlocks': { getMySupabaseUserId: async () => BEN }, '../features/feed/services/userBlocks': { getMySupabaseUserId: async () => BEN },
      './begeniKuyrugu': { begeniOkumaSurumu: () => 0, begeniOkumasiniUygula() {} },
      '../features/feed/hooks/useAkisBegenisi': { useAkisBegenisi: () => ({ begeniler: new Map(), degistir: async (_, id) => { k.begenilen.push(id); } }) },
      '../features/feed/services/akisYazimHatasi': { akisYazimHataAnahtari: () => null },
      axios: { default: { post: async () => { throw new Error('yazım beklenmiyor'); } } },
    },
  });
  o.router.useFocusEffect = (f) => { odak.push(f); };
  let liste;
  o.native.FlatList = (p) => { liste = p; return h('div', null, p.ListHeaderComponent, p.data.length ? p.data.map((item) => h('div', { key: item.id }, p.renderItem({ item }))) : p.ListEmptyComponent, p.ListFooterComponent); };
  const Sayfa = o.load('components/reviews/IncelemeSayfasi.tsx').default;
  const sonu = async () => { await o.is(() => liste.onEndReached()); await o.otur(); };
  return { ...o, k, sonu, liste: () => liste, ac: async () => { await o.goster(Sayfa, {}); await o.otur(); },
    sirala: async (ad) => { await o.is(() => o.dom.dugumler().find((n) => n.getAttribute?.('aria-label') === 'incelemeSirala').dispatch('click')); await o.bas(ad); await o.otur(); },
    don: async () => { await o.is(() => odak.at(-1)()); await o.is(() => odak.at(-2)()); await o.otur(); },
    sira: () => [...o.metin().matchAll(/m(\d+)\./g)].map((m) => +m[1]) };
}
const dizi = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('aşağı indikçe eskiler gelir, hiçbiri atlanmaz ve tekrarlanmaz; bitince istek durur', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 45).map((n) => satir(n, { activity_at: satir(Math.ceil(n / 7)).activity_at })) });
  await e.ac(); assert.equal(e.sira().length, 20);
  await e.sonu(); assert.equal(e.sira().length, 40);
  await e.sonu(); assert.deepEqual(e.sira().slice().sort((a, b) => a - b), dizi(1, 45), 'aynı saniyedekiler de eksiksiz');
  const n = e.k.listeSayisi; await e.sonu(); assert.equal(e.k.listeSayisi, n);
  assert.match(e.metin(), /Dark/);
});

test('en beğenilen: bütün incelemeler içinde sıralar, eşitlikte yeni önce; seçilince baştan okunur', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 45).map((n) => satir(n, { like_count: n === 44 ? 90 : n % 3 })) });
  await e.ac(); assert.equal(e.sira()[0], 1);
  await e.sirala('incelemeEnBegenilen');
  assert.deepEqual(e.sira().slice(0, 4), [44, 2, 5, 8], 'yüklenmemiş 44. inceleme de başa gelir');
  await e.sonu(); await e.sonu();
  assert.deepEqual(e.sira().slice().sort((a, b) => a - b), dizi(1, 45));
  await e.sirala('incelemeEnYeni'); assert.deepEqual(e.sira(), dizi(1, 20));
});

test('kendi incelemem iki sıralamada da en üstte, bir kez; canlı puanımla', async (t) => {
  const e = sayfa(t, { satirlar: [...dizi(1, 5).map((n) => satir(n, { like_count: 9 })), satir(30, { user_id: BEN })] });
  await e.ac(); assert.deepEqual(e.sira(), [30, 1, 2, 3, 4, 5]); assert.match(e.metin(), /4\.5\/5/);
  await e.sirala('incelemeEnBegenilen'); assert.deepEqual(e.sira(), [30, 1, 2, 3, 4, 5]);
  assert.match(e.metin(), /incelemeSenin/); assert.doesNotMatch(e.metin(), /incelemeSorDizi/);
});

test('incelemem yoksa yazma satırı; kimse yazmadıysa davet; misafire giriş yolu, okuma ve sıralama yok', async (t) => {
  const e = sayfa(t, { satirlar: [satir(1)] }); await e.ac();
  assert.match(e.metin(), /incelemeSorDizi/); assert.doesNotMatch(e.metin(), /incelemeIlk/);
  const b = sayfa(t, { satirlar: [] }); await b.ac(); assert.match(b.metin(), /incelemeSorDizi.*incelemeIlk/);
  const m = sayfa(t, { satirlar: [satir(1)], misafir: true }); await m.ac();
  assert.match(m.metin(), /incelemeGirisNotu/); assert.doesNotMatch(m.metin(), /incelemeIlk|reviewsError/); assert.equal(m.k.listeSayisi, 0);
  assert.equal(m.dom.dugumler().some((n) => n.getAttribute?.('aria-label') === 'incelemeSirala'), false);
});

test('okunamayınca «yok» denmez; devamı okunamayınca eldekiler durur, tekrar denenir', async (t) => {
  const dus = () => { const b = beklet(); b.soz.catch(() => {}); b.dus(new Error('ağ')); return b.soz; };
  const e = sayfa(t, { satirlar: dizi(1, 30).map((n) => satir(n)) }); e.k.bekle = dus(); await e.ac();
  assert.match(e.metin(), /reviewsError/); assert.doesNotMatch(e.metin(), /incelemeIlk/);
  e.k.bekle = null; await e.bas('retry'); await e.otur(); assert.equal(e.sira().length, 20);
  e.k.bekle = dus(); await e.sonu();
  assert.equal(e.sira().length, 20); assert.match(e.metin(), /reviewsError/);
  e.k.bekle = null; const n = e.k.listeSayisi; await e.sonu(); assert.equal(e.k.listeSayisi, n, 'kendiliğinden döngüye girmez');
  await e.bas('retry'); await e.otur(); assert.deepEqual(e.sira(), dizi(1, 30));
});

test('sıralama değişince eski sıralamanın geç gelen sayfası listeye karışmaz', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 45).map((n) => satir(n, { like_count: n })) }); await e.ac();
  const gec = beklet(); e.k.bekle = gec.soz; await e.is(() => e.liste().onEndReached());
  e.k.bekle = null; await e.sirala('incelemeEnBegenilen');
  await e.is(() => gec.coz()); await e.otur();
  assert.deepEqual(e.sira(), dizi(26, 45).reverse());
  await e.sonu(); assert.equal(e.sira().length, 40, 'yeni sıralamanın devamı kilitli kalmaz');
});

test('görünmeyen kartlarla dolu sayfa listeyi bitirmez', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 45).map((n) => satir(n)) });
  dizi(1, 20).forEach((n) => e.k.gizli.add(no(n))); await e.ac();
  assert.deepEqual(e.sira(), dizi(21, 40));
});

test('bağlantıyla gelinen eski inceleme en üstte açılır, bir kez görünür; başka yapımınki alınmaz', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 45).map((n) => satir(n)), params: { yorum: no(33) } }); await e.ac();
  assert.deepEqual(e.sira(), [33, ...dizi(1, 20)]);
  await e.sonu(); assert.equal(e.sira().filter((n) => n === 33).length, 1);
  const b = sayfa(t, { satirlar: [satir(1), satir(9, { show_id: 8 })], params: { yorum: no(9) } }); await b.ac();
  assert.deepEqual(b.sira(), [1]);
});

test('yanıttan dönünce yalnız o kart okunur, yüklenenler yerinde kalır; silinmişse kalkar', async (t) => {
  const e = sayfa(t, { satirlar: dizi(1, 30).map((n) => satir(n)) }); await e.ac(); await e.sonu();
  const n = e.k.listeSayisi; await e.don(); assert.equal(e.k.listeSayisi, n);
  await e.bas('incelemeYanitla'); assert.deepEqual(e.gidilen, [`/activity/${no(30)}?yorum=1`]);
  e.k.satirlar.find((s) => s.id === no(30)).comment_count = 1; await e.don();
  assert.equal(e.sira().length, 30); assert.match(e.metin(), /m30\..*incelemeYanitBir/); assert.equal(e.k.listeSayisi, n);
  await e.bas('incelemeYanitBir'); e.k.gizli.add(no(30)); await e.don(); assert.deepEqual(e.sira(), dizi(1, 29));
});

test('bölümde yalnız o bölümün incelemeleri ve bölümün kendi puanı; puan dizi + sezon + bölümle yazılır', async (t) => {
  const e = sayfa(t, { params: { tur: 'episode', id: '1-dark-s1e2-55' }, satirlar: [satir(1), satir(2, { episode_number: 'S01E02' }),
    satir(3, { episode_number: 'S01E03' }), satir(4, { episode_number: 'S01E02', user_id: BEN })] });
  await e.ac(); assert.deepEqual(e.sira(), [4, 2]); assert.match(e.metin(), /Dark · S01E02/); assert.match(e.metin(), /1\.5\/5/);
  await e.son.WriteReviewSheet.puan.ver(8);
  assert.deepEqual(JSON.parse(JSON.stringify(e.k.puanlar)), [[{ tur: 'episode', id: 77, diziId: 1, sezon: 1, bolum: 2 }, 8]]);
});
