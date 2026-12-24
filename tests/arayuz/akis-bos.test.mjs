// v1.0.4 · Akış «Takip Ettiklerim» boş hali: kimseyi takip etmeyene ne yapacağı söylenir, Topluluk'a götürülür.
// Sekmeler, sayfa, boş hal ve takip deposu GERÇEK; yalnız ağ, disk ve kaydırma çerçevesi sahte.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { beklet, ekranOrtami } from './ekran-ortami.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const h = React.createElement;
const DAVET = 'noFollowingTitlenoFollowingTextnoFollowingButton';
const GENEL = 'emptyTitleemptyText';

const KART = 'noFollowingTitlenoFollowingButton';
const KENDIM = [{ id: 'k1' }];
const DISK = 'kaymak-follow-storage-v2'; const KAPATAN = 'akis.takipDaveti.kapatan.v1';

function akis(t, { misafir = false, genislik = 400, graf, disk = new Map(), ben = 'ben' } = {}) {
  const k = { graf, disk };
  const e = ekranOrtami(t, {
    gercek: ['AkisSayfasi', 'FeedListStates', 'BosDurum', 'TakipDavetKarti'],
    sahte: {
      zustand: require('zustand'),
      '@react-native-async-storage/async-storage': { default: { getItem: async (a) => { if (k.diskHata && a === KAPATAN) throw new Error('disk'); return disk.get(a) ?? null; }, setItem: async (a, d) => { disk.set(a, d); }, removeItem: async (a) => { disk.delete(a); } } },
      '../../../context/AuthContext': { useAuth: () => ({ accessToken: misafir ? null : 'T', isGuest: misafir }) },
      '../services/userBlocks': { getMySupabaseUserId: async () => ben },
      '../services/api/kaymakSocial': { fetchKaymakGraph: () => k.graf(), followKaymakUser: async () => 'takip', unfollowKaymakUser: async () => {} },
      '../utils/errorLog': { logError() {} },
      '../store/feedStore': { BOS_AKIS_LISTESI: { kartlar: [], kaynak: 'ag' }, useFeedStore: (f) => f({ listeler: {} }) },
      '../../../components/KaydirmaliSekmeler': { default: ({ secili, renderSayfa }) => h('div', null, renderSayfa(secili)) },
      '../utils/dayLabel': { dayLabelsFor: (l) => l.map(() => null) },
    },
  });
  e.native.useWindowDimensions = () => ({ width: genislik, height: 900 });
  const depo = e.load('store/followStore.ts').useFollowStore;
  const Sayfalar = e.load('features/feed/components/AkisSayfalari.tsx').default;
  const Ekran = ({ ek }) => {
    const [secili, sec] = React.useState('takip');
    k.secili = secili;
    return h(Sayfalar, { secili, onSekmeDegisti: sec, isGuest: misafir, ustBilesen: null, akis: {
      data: [], isLoading: false, kilitli: misafir && secili === 'takip', guncellemeVar: false, deleteActivity: async () => {}, isRefreshing: false, refresh() {},
      isLoadingMore: false, loadMoreFailed: false, hasMore: false, retryLoadMore() {}, hasError: false, ...ek } });
  };
  return { ...e, k, depo, ciz: (ek) => e.goster(Ekran, { ek }), cek: async () => { await e.is(() => depo.getState().fetchFollowGraph(true)); await e.otur(); } };
}
const cevap = (following = [], pendingOut = []) => async () => ({ following: following.map((userId) => ({ userId })), followers: [], pendingOut, pendingInCount: 0 });

test('kimseyi takip etmeyene davet çıkar; düğme Topluluk sekmesini açar', async (t) => {
  const e = akis(t, { graf: cevap() }); await e.cek(); await e.ciz();
  assert.equal(e.metin(), DAVET);
  await e.bas('noFollowingButton');
  assert.equal(e.k.secili, 'kesfet'); assert.equal(e.metin(), 'discoverEmptyTitlediscoverEmptyText');
});

test('birini takip edene «kimseyi takip etmiyorsun» denmez; takip edince davet hemen kalkar, bırakınca döner', async (t) => {
  const e = akis(t, { graf: cevap(['a']) }); await e.cek(); await e.ciz();
  assert.equal(e.metin(), GENEL);
  await e.is(() => e.depo.getState().setOptimisticState('a', 'none')); assert.equal(e.metin(), DAVET);
  await e.is(() => e.depo.getState().setOptimisticState('b', 'following')); assert.equal(e.metin(), GENEL);
});

test('onay bekleyen istek takip sayılmaz', async (t) => {
  const e = akis(t, { graf: cevap([], ['gizli']) }); await e.cek(); await e.ciz();
  assert.equal(e.metin(), DAVET);
});

test('takip listesi okunurken bir şey iddia edilmez; okunamazsa genel yazı kalır', async (t) => {
  const b = beklet(); const e = akis(t, { graf: () => b.soz });
  await e.ciz(); assert.equal(e.metin(), GENEL, 'hiç sorulmadıysa davet yok');
  await e.is(() => { void e.depo.getState().fetchFollowGraph(); }); await e.otur();
  assert.equal(e.metin(), '');
  await e.is(() => b.dus(new Error('ağ'))); await e.otur();
  assert.equal(e.metin(), GENEL);
});

test('akış okunamadıysa hata ve «tekrar dene»; misafire giriş yazısı', async (t) => {
  const e = akis(t, { graf: cevap() }); await e.cek(); await e.ciz({ hasError: true });
  assert.equal(e.metin(), 'errorTitleerrorTextretry');
  const m = akis(t, { misafir: true, graf: cevap() }); await m.ciz();
  assert.equal(m.metin(), 'followingLockedTitlefollowingLockedText');
});

test('masaüstü web eskisi gibi kalır', async (t) => {
  const e = akis(t, { genislik: 1200, graf: cevap() }); await e.cek(); await e.ciz();
  assert.equal(e.metin(), GENEL);
});

const x = (e) => e.dom.dugumler().find((n) => n.getAttribute?.('aria-label') === 'close');
const eskiKayit = (dk) => new Map([[DISK, JSON.stringify({ connectionStates: {}, takipciler: {}, fetchedAt: Date.now() - dk * 60_000 })]]);

test('kendi kartları olup kimseyi takip etmeyende ince kart çıkar; Topluluk açar; birini takip edince kalkar', async (t) => {
  const e = akis(t, { graf: cevap() }); await e.cek(); await e.ciz({ data: KENDIM }); await e.otur();
  assert.equal(e.metin(), KART, 'büyük davet ile ikisi birden çıkmaz');
  await e.is(() => e.depo.getState().setOptimisticState('b', 'following')); assert.equal(e.metin(), '');
  await e.is(() => e.depo.getState().setOptimisticState('b', 'none')); assert.equal(e.metin(), KART);
  await e.bas(KART); assert.equal(e.k.secili, 'kesfet'); assert.equal(e.metin(), '', 'Toplulukta kart yok');
});

test('× kartı kapatır, yeniden açılışta da çıkmaz; aynı cihazda başka hesabı etkilemez', async (t) => {
  const disk = new Map();
  const ac = async (ben) => { const e = akis(t, { graf: cevap(), disk, ben }); await e.cek(); await e.ciz({ data: KENDIM }); await e.otur(); return e; };
  const e = await ac('ben'); await e.is(() => x(e).dispatch('click')); await e.otur();
  assert.equal(e.metin(), ''); assert.equal(e.k.secili, 'takip');
  assert.equal((await ac('ben')).metin(), ''); assert.equal((await ac('oteki')).metin(), KART);
});

test('ince kart liste kesin okunmadan çıkmaz: okunurken, internetsizken ve diskteki eski kayıtla', async (t) => {
  const b = beklet(); const e = akis(t, { graf: () => b.soz, disk: eskiKayit(60) }); await e.ciz({ data: KENDIM });
  await e.is(() => { void e.depo.getState().fetchFollowGraph(); }); await e.otur();
  assert.equal(e.depo.getState().isFetched, true, 'eski kayıt yüklendi'); assert.equal(e.metin(), '');
  await e.is(() => b.dus(new Error('ağ'))); await e.otur(); assert.equal(e.metin(), '');
  e.k.graf = cevap(['a']); await e.cek(); assert.equal(e.metin(), '', 'başka cihazda takip etmiş');
  e.k.graf = cevap(); await e.cek(); assert.equal(e.metin(), KART);
});

test('göründükten sonra arka plandaki yenileme ve ağ kesintisi kartı oynatmaz', async (t) => {
  const e = akis(t, { graf: cevap() }); await e.cek(); await e.ciz({ data: KENDIM }); await e.otur();
  const b = beklet(); e.k.graf = () => b.soz; await e.is(() => { void e.depo.getState().fetchFollowGraph(true); }); await e.otur();
  assert.equal(e.metin(), KART);
  await e.is(() => b.dus(new Error('ağ'))); await e.otur(); assert.equal(e.metin(), KART);
});

test('kapatma kaydı okunamazsa kart çıkmaz; misafirde ve masaüstü web\'de yok', async (t) => {
  const e = akis(t, { graf: cevap() }); e.k.diskHata = true; await e.cek(); await e.ciz({ data: KENDIM }); await e.otur(); assert.equal(e.metin(), '');
  const g = akis(t, { graf: cevap(), genislik: 1200 }); await g.cek(); await g.ciz({ data: KENDIM }); await g.otur(); assert.equal(g.metin(), '');
  const m = akis(t, { graf: cevap(), misafir: true }); await m.cek(); await m.ciz({ data: KENDIM }); await m.otur(); assert.equal(m.metin(), '');
});
