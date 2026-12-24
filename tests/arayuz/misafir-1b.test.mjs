// MISAFIR-1B · B (uygulama): misafir profili ve açık listeler, Trakt adının istemciden kalkması,
// gizli hesap Trakt uyarısı. Ağ yok: Worker yanıtları sözleşmeye göre sahte (docs/isler/MISAFIR-1B.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { tsLoader } from '../ts-test-loader.mjs';
import { beklet, dugme, hataCevabi, id, kaynak, liste, listeOgesi, ortam, raf, root } from './liste-ortam.mjs';

const bekle = () => new Promise((r) => setImmediate(r));
/** vm bağlamındaki nesnenin prototipi farklı: içerik karşılaştırması için düz kopya. */
const duz = (x) => JSON.parse(JSON.stringify(x));
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

// ── I-a · Kimlik yedeği Worker'dan (Trakt adı üzerinden değil) ─────────────────────────────
function kimlikOrtami({ token = 'trakt-token', profil = async () => ({ userId: UUID_A }) } = {}) {
  const disk = new Map();
  const cagri = { profil: [], supabase: [], traktAdi: 0 };
  const sec = { token, profil };
  const sorgu = (tablo) => {
    const kayit = { tablo, select: null, filtre: [] };
    cagri.supabase.push(kayit);
    const zincir = {
      select: (s) => { kayit.select = s; return zincir; },
      eq: (a, b) => { kayit.filtre.push([a, b]); return zincir; },
      order: () => zincir,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (coz) => coz({ data: [], error: null }),
    };
    return zincir;
  };
  const load = tsLoader(root, {
    axios: { default: { post: async () => { throw new Error('ag yok'); } } },
    '@react-native-async-storage/async-storage': { default: {
      getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => { disk.set(k, v); }, removeItem: async (k) => { disk.delete(k); },
    } },
    './supabaseClient': { supabase: { from: sorgu }, akisUyeBelgesiniDogrula: async () => {} },
    '../../../utils/secureStorage': { getItemAsync: async (k) => (k === 'traktAccessToken' ? sec.token : null) },
    '../../../services/api/traktClient': { isKaymakSessionToken: (t) => typeof t === 'string' && t.startsWith('kaymak_session_v1.') },
    // Eski kod bu modülü kullanıyordu: test eski kodla da yüklensin (kırmızı görülsün diye).
    '../../../services/api/myIdentity': { getMyTraktSlug: async () => { cagri.traktAdi++; return 'eski-slug'; } },
    './profile': { getMyProfile: async (t) => { cagri.profil.push(t); return sec.profil(t); } },
  }, { console: { ...console, warn() {} } });
  const epoch = load('services/auth/sessionEpoch.ts');
  const ub = load('features/feed/services/userBlocks.ts');
  return { ub, epoch, disk, cagri, sec };
}

test('I-a: Trakt oturumunda kimlik /account/profile/get ile çözülür; users.trakt_slug sorgusu yok', async () => {
  const o = kimlikOrtami();
  assert.equal(await o.ub.getMySupabaseUserId(), UUID_A);
  assert.deepEqual(o.cagri.profil, ['trakt-token']);
  assert.equal(o.cagri.traktAdi, 0);
  assert.equal(o.cagri.supabase.filter((s) => s.tablo === 'users').length, 0);
  await bekle();
  assert.equal(o.disk.get('myIdentity.supabaseUserId'), UUID_A);
});

test('I-a: Trakt oturumunda okuma hatası «kimse yok» olmaz: hata çağırana gider, önbelleğe yazılmaz', async () => {
  const o = kimlikOrtami({ profil: async () => { throw new Error('502'); } });
  await assert.rejects(o.ub.getMySupabaseUserId());
  // Engel kümesi sessizce boşalmaz: kümeyi isteyen de hata alır.
  await assert.rejects(o.ub.getBlockedUserIds(true));
  o.sec.profil = async () => ({ userId: UUID_B });
  assert.equal(await o.ub.getMySupabaseUserId(), UUID_B, 'bir sonraki çağrı yeniden dener');
});

test('I-a: Google oturumu bugünkü gibi: okunamazsa null, önbelleğe yazılmaz', async () => {
  const o = kimlikOrtami({ token: 'kaymak_session_v1.x', profil: async () => { throw new Error('ag'); } });
  assert.equal(await o.ub.getMySupabaseUserId(), null);
  await assert.rejects(o.ub.getBlockedUserIds(true), 'kimlik yokken engel kümesi boş dönmez');
  o.sec.profil = async () => ({ userId: UUID_A });
  assert.equal(await o.ub.getMySupabaseUserId(), UUID_A);
});

test('I-a: geçersiz userId yazılmaz; misafirde ağa çıkılmaz; yolda oturum değişirse sonuç düşer', async () => {
  const o = kimlikOrtami({ profil: async () => ({ userId: undefined }) });
  assert.equal(await o.ub.getMySupabaseUserId(), null);
  await bekle();
  assert.equal(o.disk.has('myIdentity.supabaseUserId'), false);

  const m = kimlikOrtami({ token: null });
  assert.equal(await m.ub.getMySupabaseUserId(), null);
  assert.equal(m.cagri.profil.length + m.cagri.supabase.length + m.cagri.traktAdi, 0);

  const y = beklet();
  const k = kimlikOrtami({ profil: () => y.promise });
  const sonuc = k.ub.getMySupabaseUserId();
  await bekle();
  k.epoch.oturumKusaginiIlerlet();
  y.coz({ userId: UUID_A });
  assert.equal(await sonuc, null);
  await bekle();
  assert.equal(k.disk.has('myIdentity.supabaseUserId'), false);
});

test('I-a: engellenenler listesi trakt_slug istemez, traktSlug alanı taşımaz', async () => {
  const o = kimlikOrtami();
  await o.ub.getMyBlockedUsers();
  const secim = o.cagri.supabase.find((s) => s.tablo === 'user_blocks' && /blocked:users/.test(s.select ?? ''));
  assert.ok(secim, 'engellenenler sorgusu çalıştı');
  assert.doesNotMatch(secim.select, /trakt_slug/);
  assert.doesNotMatch(kaynak('features/feed/services/userBlocks.ts'), /traktSlug: row\.blocked/);
  assert.doesNotMatch(kaynak('features/feed/services/feedSocial.ts'), /traktSlug/);
});

// ── I-c · Misafir profil isteği ────────────────────────────────────────────────────────────
function sosyalOrtami() {
  const disk = new Map();
  const istekler = [];
  const sec = { okumaHatasi: false, yanit: async () => ({ success: true }) };
  const load = tsLoader(root, {
    axios: { default: { post: async (url, govde) => { istekler.push({ yol: new URL(url).pathname, govde }); return { data: await sec.yanit(govde) }; } } },
    '../../utils/secureStorage': { getItemAsync: async (k) => { if (sec.okumaHatasi) throw new Error('anahtarlik'); return disk.get(k) ?? null; } },
  }, { console: { ...console, warn() {} } });
  return { api: load('services/api/kaymakSocial.ts'), epoch: load('services/auth/sessionEpoch.ts'), disk, istekler, sec };
}

test('I-c: misafir kipi + belge yok → {username, misafir:true}, belge alanı hiç yok', async () => {
  const o = sosyalOrtami();
  o.disk.set('traktGuestMode', 'true');
  await o.api.fetchKaymakProfile('ayse');
  assert.deepEqual(duz(o.istekler), [{ yol: '/social/profile', govde: { username: 'ayse', misafir: true } }]);
  assert.equal('traktAccessToken' in o.istekler[0].govde, false);
});

test('I-c: üye isteği birebir aynı; misafir işareti yalnız misafir kipinde', async () => {
  const o = sosyalOrtami();
  o.disk.set('traktAccessToken', 'A');
  await o.api.fetchKaymakProfile('ayse');
  assert.deepEqual(duz(o.istekler.pop().govde), { username: 'ayse', traktAccessToken: 'A' });
  o.disk.set('traktGuestMode', 'true');
  await o.api.fetchKaymakProfile('ayse');
  assert.deepEqual(duz(o.istekler.pop().govde), { username: 'ayse', traktAccessToken: 'A' }, 'belge varsa üye yolu');
  o.disk.clear();
  const sayi = o.istekler.length;
  await assert.rejects(o.api.fetchKaymakProfile('ayse'), (e) => e.tur === 'oturum_yok');
  assert.equal(o.istekler.length, sayi, 'kip kapalı + belge yok: belgesiz üye isteği atılmaz');
});

test('I-c: üyenin belgesi okunamazsa misafir isteği ATILMAZ', async () => {
  const o = sosyalOrtami();
  o.disk.set('traktGuestMode', 'true');
  o.sec.okumaHatasi = true;
  await assert.rejects(o.api.fetchKaymakProfile('ayse'), (e) => e.tur === 'genel');
  assert.equal(o.istekler.length, 0);
});

test('I-c: misafire yalnız profil ucu açılır; öteki sosyal uçlar işaret taşımaz', async () => {
  const o = sosyalOrtami();
  o.disk.set('traktGuestMode', 'true');
  o.sec.yanit = async () => ({ success: true, results: [], followers: [], following: [] });
  await o.api.searchKaymakUsers('ay');
  await o.api.fetchKaymakGraph(UUID_A);
  await o.api.followKaymakUser(UUID_A);
  assert.ok(o.istekler.every((r) => !('misafir' in r.govde)), JSON.stringify(o.istekler));
});

/** baskasinin-profili.test.mjs'deki küçük React'in aynısı (useState/useRef/useMemo/useCallback/useEffect). */
function sahteReact() {
  const hucre = []; let i = 0; let etkiler = [];
  const degisti = (a, b) => !a || !b || a.length !== b.length || a.some((x, k) => !Object.is(x, b[k]));
  const react = {
    useState: (ilk) => {
      const k = i++; if (!(k in hucre)) hucre[k] = typeof ilk === 'function' ? ilk() : ilk;
      return [hucre[k], (v) => { hucre[k] = typeof v === 'function' ? v(hucre[k]) : v; }];
    },
    useRef: (v) => { const k = i++; hucre[k] ??= { current: v }; return hucre[k]; },
    useMemo: (f, d) => { const k = i++; if (degisti(hucre[k]?.d, d)) hucre[k] = { d, v: f() }; return hucre[k].v; },
    useCallback: (f, d) => react.useMemo(() => f, d),
    useEffect: (f, d) => { const k = i++; if (degisti(hucre[k]?.d, d)) etkiler.push(() => { hucre[k]?.temizle?.(); hucre[k] = { d, temizle: f() }; }); },
  };
  return { react, ciz: (kanca) => { i = 0; const s = kanca(); const e = etkiler; etkiler = []; e.forEach((f) => f()); return s; } };
}

/**
 * `odakta: true` iken sahte odak react-navigation gibi davranır: geri çağırım değişince eskisini
 * temizler, yenisini çalıştırır. `sosyal` verilirse gerçek `kaymakSocial` yüklenir.
 */
function kimlikKancasi({ odakta = false, sosyal = null } = {}) {
  const { react, ciz } = sahteReact();
  const d = { odak: null, odakta, temizle: null, okuma: 0, misafir: false, uygulanan: [],
    yanit: async (ad) => ({ profile: { userId: ad, username: ad }, iliski: 'takip', kendisi: false }) };
  class KaymakAramaHatasi extends Error { constructor(tur, neden) { super(tur); this.tur = tur; this.neden = neden; } }
  const load = tsLoader(root, {
    react,
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
    'expo-router': { useFocusEffect: (f) => {
      if (d.odakta && f !== d.odak) { d.temizle?.(); d.odak = f; d.temizle = f(); } else d.odak = f;
    } },
    ...(sosyal ? sosyal : { '../../../services/api/kaymakSocial': { fetchKaymakProfile: (ad) => { d.okuma++; return d.yanit(ad); }, KaymakAramaHatasi } }),
    './usePublicProfile': {},
    '../../../context/AuthContext': { useAuth: () => ({ isGuest: d.misafir }) },
    '../../../store/followStore': { takipMutasyonNesli: () => 0, useFollowStore: { getState: () => ({
      applyProfileConnection: async (...a) => { d.uygulanan.push(a); },
    }) } },
  }, { console: { ...console, warn() {} } });
  const epoch = load('services/auth/sessionEpoch.ts');
  const modul = load('features/publicProfile/hooks/usePublicProfileIdentity.ts');
  const al = (ad) => ciz(() => modul.usePublicProfileIdentity(ad));
  return { d, epoch, al };
}

test('I-c: misafirde takip deposuna yazılmaz; üyede yazılır', async () => {
  const k = kimlikKancasi();
  k.d.misafir = true;
  k.d.yanit = async (ad) => ({ profile: { userId: ad, username: ad, isPrivate: false }, followersCount: 1, followingCount: 2, iliski: 'yok', kendisi: false });
  k.al('ayse'); let kapat = k.d.odak(); await bekle(); kapat();
  assert.equal(k.al('ayse').profile?.username, 'ayse');
  assert.equal(k.al('ayse').traktSlug, null);
  assert.equal(k.d.uygulanan.length, 0);
  k.d.misafir = false;
  k.al('can'); kapat = k.d.odak(); await bekle(); kapat();
  assert.equal(k.d.uygulanan.length, 1);
});

test('I-e: profil — yoldaki yanıt yeni oturuma yazılmaz; dönüşte öncekinin profili sessizce kalmaz', async () => {
  const k = kimlikKancasi();
  // Misafir ayse'yi görür.
  k.d.misafir = true;
  k.d.yanit = async (ad) => ({ profile: { userId: ad, username: ad, bio: null, isPrivate: true }, iliski: 'yok', kendisi: false });
  k.al('ayse'); let kapat = k.d.odak(); await bekle();
  assert.equal(k.al('ayse').profile?.username, 'ayse');
  // Üye girişi: kuşak ilerler → misafirin gördüğü profil hemen kalkar.
  k.epoch.oturumKusaginiIlerlet();
  assert.equal(k.al('ayse').profile, null);
  kapat();
  // Üyenin okuması yoldayken ikinci kez oturum değişir (başka üye): o yanıt yazılmaz.
  k.d.misafir = false;
  const y = beklet();
  k.d.yanit = () => y.promise;
  k.al('ayse'); kapat = k.d.odak();
  assert.equal(k.al('ayse').profile, null, 'yeni oturum, önceki profil sessiz tazelemede bile kalmaz');
  assert.equal(k.al('ayse').isLoading, true);
  k.epoch.oturumKusaginiIlerlet();
  y.coz({ profile: { userId: 'ayse', username: 'ayse', bio: 'gizli bio' }, iliski: 'takip', kendisi: false });
  await bekle();
  assert.equal(k.al('ayse').profile, null, 'eski oturumun yanıtı yazılmadı');
  assert.equal(k.d.uygulanan.length, 0, 'eski oturumun ilişkisi takip deposuna da yazılmadı');
  kapat();
  // Başka üye → misafir: yeni okuma, sessiz değil.
  k.d.misafir = true;
  k.d.yanit = async (ad) => ({ profile: { userId: ad, username: ad, bio: null }, iliski: 'yok', kendisi: false });
  k.epoch.oturumKusaginiIlerlet();
  k.al('ayse'); kapat = k.d.odak();
  assert.equal(k.al('ayse').isLoading, true);
  await bekle(); kapat();
  assert.equal(k.al('ayse').profile?.about, null);
  assert.equal(k.al('ayse').takipIliskisi, 'yok');
});

test('I-e: odaktayken oturum değişirse (ör. benKimliginiDogrula) profil yeni kuşakla kendiliğinden bir kez okunur', async () => {
  const k = kimlikKancasi({ odakta: true });
  k.al('ayse'); await bekle();
  assert.equal(k.d.okuma, 1);
  assert.equal(k.al('ayse').profile?.username, 'ayse');
  // Yoldaki bir tazeleme varken kuşak artar; oturum AÇIK, username ve isGuest aynı.
  const y = beklet();
  k.d.yanit = () => y.promise;
  void k.al('ayse').yenile();
  assert.equal(k.d.okuma, 2);
  k.epoch.oturumKusaginiIlerlet();
  k.d.yanit = async (ad) => ({ profile: { userId: ad, username: ad, bio: 'yeni' }, iliski: 'yok', kendisi: false });
  assert.equal(k.al('ayse').profile, null, 'önceki kuşağın profili hemen kalkar (yeniden çizim)');
  await bekle();
  assert.equal(k.d.okuma, 3, 'yeni kuşakla kendiliğinden bir kez okundu');
  assert.equal(k.al('ayse').profile?.about, 'yeni');
  assert.equal(k.al('ayse').isLoading, false);
  y.coz({ profile: { userId: 'ayse', username: 'ayse', bio: 'eski' }, iliski: 'takip', kendisi: false });
  await bekle();
  assert.equal(k.al('ayse').profile?.about, 'yeni', 'eski kuşağın geç yanıtı yazılmaz');
  await bekle(); k.al('ayse');
  assert.equal(k.d.okuma, 3, 'tek yeniden okuma, döngü yok');
});

test('I-e: çıkışta yoldaki üye okuması yazılmaz; yeni okuma eski belgeyle gitmez; hata ekranı yok; sonraki giriş yeni belgeyle okur', async () => {
  const disk = new Map([['traktAccessToken', 'A']]);
  const istekler = [];
  let cevap = async (govde) => ({ success: true, profile: { userId: 'u-ayse', username: 'ayse', bio: 'takipciye' }, iliski: 'takip', kendisi: false, govde });
  const k = kimlikKancasi({ odakta: true, sosyal: {
    axios: { default: { post: async (url, govde) => { istekler.push(govde); return { data: await cevap(govde) }; } } },
    '../../utils/secureStorage': { getItemAsync: async (a) => disk.get(a) ?? null },
  } });
  const yolda = beklet();
  cevap = async () => { await yolda.promise; return { success: true, profile: { userId: 'u-ayse', username: 'ayse', bio: 'takipciye' }, iliski: 'takip', kendisi: false }; };
  k.al('ayse'); await bekle();
  assert.deepEqual(duz(istekler), [{ username: 'ayse', traktAccessToken: 'A' }]);
  // removeKeys sırası: kuşak ÖNCE artar, belge aynı tik içinde sıraya giren disk işiyle sonra silinir.
  k.epoch.oturumKusaginiIlerlet();
  const silindi = k.epoch.oturumDiskIsi(async () => { await bekle(); disk.delete('traktAccessToken'); });
  k.al('ayse');                                // yeniden çizim: odak etkisi yeni kuşakla kurulur
  yolda.coz();
  await silindi; await bekle(); await bekle(); k.al('ayse');
  assert.deepEqual(duz(istekler), [{ username: 'ayse', traktAccessToken: 'A' }], 'çıkıştan sonra eski belgeyle ya da belgesiz istek yok');
  assert.equal(k.al('ayse').profile, null, 'yoldaki üye yanıtı ekrana yazılmadı');
  assert.equal(k.d.uygulanan.length, 0, 'takip deposuna da yazılmadı');
  assert.equal(k.al('ayse').error, null, 'sahte hata ekranı yok');
  // Ekran odaktayken başka üye girer (saveTokens sırası: kuşak, sonra disk yazımı): yeni belgeyle bir kez okunur.
  cevap = async () => ({ success: true, profile: { userId: 'u-ayse', username: 'ayse', bio: null }, iliski: 'yok', kendisi: false });
  k.epoch.oturumKusaginiIlerlet();
  void k.epoch.oturumDiskIsi(async () => { await bekle(); disk.set('traktAccessToken', 'B'); });
  k.al('ayse'); await bekle(); await bekle(); await bekle();
  assert.deepEqual(duz(istekler), [{ username: 'ayse', traktAccessToken: 'A' }, { username: 'ayse', traktAccessToken: 'B' }]);
  assert.equal(k.al('ayse').takipIliskisi, 'yok', 'yeni üyenin ilişkisi');
  assert.equal(k.al('ayse').isLoading, false);
  assert.equal(k.d.uygulanan.length, 1, 'yalnız yeni üyenin ilişkisi takip deposuna');
});

test('I-e: profil — ekran arkadayken oturum değişirse dönüşte önceki oturumun profili görünmez', async () => {
  const k = kimlikKancasi();
  k.d.yanit = async (ad) => ({ profile: { userId: ad, username: ad, bio: 'yalniz takipciye' }, iliski: 'takip', kendisi: false });
  k.al('ayse'); let kapat = k.d.odak(); await bekle(); kapat();
  assert.equal(k.al('ayse').profile?.about, 'yalniz takipciye');
  k.epoch.oturumKusaginiIlerlet();             // ekran odakta değilken çıkış + misafir girişi
  k.d.misafir = true;
  const y = beklet();
  k.d.yanit = () => y.promise;
  k.al('ayse'); kapat = k.d.odak();
  assert.equal(k.al('ayse').profile, null, 'önceki üyenin gördüğü bio misafire bir an bile kalmaz');
  assert.equal(k.al('ayse').isLoading, true);
  y.coz({ profile: { userId: 'ayse', username: 'ayse', bio: null }, iliski: 'yok', kendisi: false });
  await bekle(); kapat();
  assert.equal(k.al('ayse').profile?.about, null);
});

// ── I-d · Misafir açık listeler ───────────────────────────────────────────────────────────
async function misafirOrtami(t, yanit, secenek = {}) {
  const o = await ortam(t, yanit, { web: true, misafir: true, benimId: null, ...secenek });
  misafireGec(o);
  return o;
}
function misafireGec(o) {
  o.load('services/auth/sessionEpoch.ts').oturumKusaginiIlerlet();
  o.disk.delete('traktAccessToken');
  o.disk.set('traktGuestMode', 'true');
}
/** `AuthContext.saveTokens` gibi: kuşak ilerler, misafir işareti silinir, belge yazılır. */
function uyeGir(o, kim) {
  o.disk.delete('traktGuestMode');
  o.gir(kim);
}
const sahip = { id: id(9), username: 'sahip', display_name: null, avatar_url: null };

test('I-d: kapı tek yerde — yalnız user: ve detail: açık', async (t) => {
  const { api } = await ortam(t, (yol) => assert.fail(yol));
  for (const [anahtar, acik] of [['user:' + id(1), true], ['detail:' + id(1), true], ['mine', false], ['trakt:12', false], ['uyelik:show:5', false]]) {
    assert.equal(api.misafireAcikListeAnahtariMi(anahtar), acik, anahtar);
  }
  const kanca = kaynak('hooks/useKaymakListeleri.ts');
  assert.match(kanca, /misafireAcikListeAnahtariMi\(anahtar\)/);
  assert.doesNotMatch(kanca, /'user:'\)|startsWith\('detail:'/, 'kanca kapıyı kopyalamaz');
});

test('I-d: misafir başkasının açık listelerini ve liste detayını belgesiz okur', async (t) => {
  const o = await misafirOrtami(t, (yol, b) => {
    if (yol === '/list/user') return raf([liste(1)]);
    if (yol === '/list/detail') return { liste: liste(1, { sahip }), ogeler: [listeOgesi('movie', 1, 11, 'Bir', 1)], sonraki_imlec: null };
    assert.fail(yol);
  });
  assert.equal((await o.api.kullaniciListeleriniOku(id(9))).listeler.length, 1);
  assert.equal((await o.api.listeyiOku(id(1))).ogeler.length, 1);
  assert.deepEqual(o.istekler.map((r) => r.yol), ['/list/user', '/list/detail']);
  assert.ok(o.istekler.every((r) => !('traktAccessToken' in r.body)), 'belge alanı hiç yok');
});

test('I-d: misafirde öteki liste uçlarına istek SIFIR', async (t) => {
  const o = await misafirOrtami(t, (yol) => assert.fail(yol));
  const kapali = [
    () => o.api.listelerimiOku(), () => o.api.eskiListeyiCoz(12), () => o.api.listeOlustur({ ad: 'a', aciklama: '', gizlilik: 'herkes', sirali: true }),
    () => o.api.listeyiGuncelle(id(1), { ad: 'b' }), () => o.api.listeyiSil(id(1)), () => o.api.uyelikleriOku({ kaymakId: 'movie_' + '0'.repeat(32) }),
    () => o.api.uyelikleriYaz({ kaymakId: 'movie_' + '0'.repeat(32) }, []), () => o.api.listeOgesiniCikar(id(1), 'x'),
    () => o.api.listeOgesiniTasi(id(1), 'x', 'yukari'), () => o.api.listeyiSikayetEt(id(1), 'spam'), () => o.api.listeAktariminiBaslat(),
    () => o.api.traktListesiniAktar(5),
  ];
  for (const f of kapali) await assert.rejects(f(), (e) => e.code === 'oturum_gerekli');
  assert.deepEqual(o.istekler, []);
});

test('I-d: kip kapalı ve belge yoksa istek 0, oturum_gerekli', async (t) => {
  const o = await ortam(t, (yol) => assert.fail(yol));
  o.disk.delete('traktAccessToken');
  await assert.rejects(o.api.kullaniciListeleriniOku(id(9)), (e) => e.code === 'oturum_gerekli');
  await assert.rejects(o.api.listeyiOku(id(1)), (e) => e.code === 'oturum_gerekli');
  assert.deepEqual(o.istekler, []);
});

test('I-d: kip açık ama belge de varsa misafir isteği kurulmaz (bugünkü gibi oturum_gerekli)', async (t) => {
  const o = await misafirOrtami(t, (yol) => assert.fail(yol));
  o.disk.set('traktAccessToken', 'A');
  await assert.rejects(o.api.kullaniciListeleriniOku(id(9)), (e) => e.code === 'oturum_gerekli');
  assert.deepEqual(o.istekler, []);
});

test('I-d: misafir liste detay ekranı — liste görünür, menü/düzenleme/bildirme yok, tek istek', async (t) => {
  const o = await misafirOrtami(t, (yol) => {
    if (yol === '/list/detail') return { liste: liste(1, { sahip }), ogeler: [listeOgesi('movie', 1, 11, 'Birinci', 1)], sonraki_imlec: null };
    assert.fail(yol);
  });
  await o.goster(o.load('screens/KaymakListeDetayScreen.tsx').default);
  await bekle();
  const metin = o.dom.document.body.textContent;
  assert.ok(metin.includes('Birinci'), metin);
  assert.ok(!metin.includes(o.i18n.t('common:guestRestrictedMessage')));
  assert.equal(dugme(o.dom, o.i18n.t('media:listeMenu')), undefined);
  assert.deepEqual(o.istekler.map((r) => r.yol), ['/list/detail']);
});

test('I-d / K-62: bulunamayan ya da gizli liste «Bu liste gizli ya da kaldırılmış»', async (t) => {
  const o = await misafirOrtami(t, () => hataCevabi('liste_bulunamadi', { status: 404 }));
  await o.goster(o.load('screens/KaymakListeDetayScreen.tsx').default);
  await bekle();
  assert.ok(o.dom.document.body.textContent.includes('This list is private or has been removed.'));
  assert.equal(JSON.parse(kaynak('locales/tr/media.json')).listeBulunamadi, 'Bu liste gizli ya da kaldırılmış.');
  assert.equal(JSON.parse(kaynak('locales/en/media.json')).listeBulunamadi, 'This list is private or has been removed.');
});

test('I-d: misafir profil rafı listeleri gösterir; kendi rafı ve «Listeye Ekle» kapalı kalır', async (t) => {
  const o = await misafirOrtami(t, (yol) => {
    if (yol === '/list/user') return raf([liste(1, { ad: 'Açık liste' })]);
    assert.fail(yol);
  });
  await o.goster(o.load('components/lists/KaymakListeRafi.tsx').default, { userId: id(9) });
  await bekle();
  assert.ok(o.dom.document.body.textContent.includes('Açık liste'));
  const kanca = o.load('hooks/useKaymakListeleri.ts');
  const kendi = []; const ekle = [];
  await o.goster(() => { kendi.push(kanca.useKaymakListeleri()); ekle.push(kanca.useKaymakUyelikleri(12, 'movie', true)); return null; });
  await bekle();
  assert.equal(kendi.at(-1).misafir, true);
  assert.equal(ekle.at(-1).misafir, true);
  const { useKaymakListeStore } = o.load('store/kaymakListeStore.ts');
  assert.deepEqual(Object.keys(useKaymakListeStore.getState().kayitlar), ['user:' + id(9)], 'kapalı anahtarlar sorgulanmadı bile');
  assert.deepEqual(o.istekler.map((r) => r.yol), ['/list/user']);
});

// ── I-e · Oturum geçişi: liste kayıtları ──────────────────────────────────────────────────
test('I-e: misafir → üye → başka üye → misafir; yoldaki istek dahil liste kaydı karışmaz', async (t) => {
  const yoldaki = beklet();
  let bekletildi = false;
  const o = await misafirOrtami(t, async (yol, b) => {
    // Yalnız ilk MİSAFİR (belgesiz) isteği bekletilir; sıra değil gövde belirler (eski kodda asılı kalmasın).
    if (!b.traktAccessToken && !bekletildi) { bekletildi = true; await yoldaki.promise; return raf([liste(1, { ad: 'misafir-gordu' })]); }
    return raf([liste(2, { ad: 'okuyan:' + (b.traktAccessToken ?? 'misafir') })]);
  });
  const { listeSorgula, useKaymakListeStore } = o.load('store/kaymakListeStore.ts');
  const anahtar = 'user:' + id(9);
  const kayit = () => useKaymakListeStore.getState().kayitlar[anahtar]?.veri?.listeler?.[0]?.ad;
  const oku = () => o.api.kullaniciListeleriniOku(id(9));

  const misafirOkumasi = listeSorgula(anahtar, oku);
  await bekle();
  uyeGir(o, 'A');                               // üye girişi, misafir okuması yolda
  await listeSorgula(anahtar, oku);
  yoldaki.coz();
  await misafirOkumasi;
  assert.equal(kayit(), 'okuyan:A', 'misafirin yoldaki yanıtı üyenin kaydına yazılmadı');

  uyeGir(o, 'B');                               // başka üye
  assert.equal(kayit(), undefined, 'önceki üyenin kaydı görünmez');
  await listeSorgula(anahtar, oku);
  assert.equal(kayit(), 'okuyan:B');

  misafireGec(o);                               // yeniden misafir
  assert.equal(kayit(), undefined);
  await listeSorgula(anahtar, oku);
  assert.equal(kayit(), 'okuyan:misafir');
  assert.deepEqual(o.istekler.map((r) => r.body.traktAccessToken ?? 'misafir'), ['misafir', 'A', 'B', 'misafir']);
});

// ── I-f · Gizli hesap Trakt uyarısı ───────────────────────────────────────────────────────
test('I-f: uyarı metni onaylı metinle birebir, «Gizli hesap» bölümünde ve yalnız traktBagli iken', () => {
  assert.equal(JSON.parse(kaynak('locales/tr/settings.json')).gizliHesapTraktUyarisi,
    "Bu ayar yalnız KaymakTV'de geçerlidir. Trakt profilin herkese açıksa izlediklerin Trakt üzerinden görülebilir.");
  assert.equal(JSON.parse(kaynak('locales/en/settings.json')).gizliHesapTraktUyarisi,
    'This setting only applies to KaymakTV. If your Trakt profile is public, what you watch can still be seen on Trakt.');
  const ekran = kaynak(path.join('app', '(protected)', 'account-settings.tsx'));
  const bolum = ekran.slice(ekran.indexOf("t('settings:privacySection'"), ekran.indexOf("t('settings:privateAccountSwitch'"));
  assert.match(bolum, /traktBagli && <Text[^>]*>\{t\('settings:gizliHesapTraktUyarisi'\)\}<\/Text>/);
  assert.match(ekran, /const \{ traktBagli \} = useGirisYontemleri\(\);/);
  assert.equal(ekran.match(/gizliHesapTraktUyarisi/g).length, 1);
});
