// v1.0.4 · Ç7 testlerinin ortak parçaları: sahte Kaymak oturum belgesi, Worker taklidi, bekleme.
import { tarayici } from './oturum-tarayici.mjs';
import { tamYanit } from './kutuphane-yaniti.mjs';

export const uuidA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const uuidB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const GUN = 86400;

/** `kaymak_session_v1.` + HS256 JWT (imza sahte). `gunOnce`: belgenin yaşı. */
export function belge(sub, gunOnce = 0, omurGun = 30, ek = '') {
  const iat = Math.floor(Date.now() / 1000) - gunOnce * GUN;
  return `kaymak_session_v1.${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, iat, exp: iat + omurGun * GUN, ilk: iat, sv: 1 })}.imza${ek}`;
}

export const firsat = () => new Promise((coz) => setImmediate(coz));
export async function bekle(kosul, ad = 'koşul', tur = 400) {
  for (let i = 0; i < tur; i++) {
    if (await kosul()) return;
    await firsat();
  }
  throw new Error('Gerçekleşmedi: ' + ad);
}

export const izlemeTaslagi = (mediaId) => ({ mediaType: 'movie', mediaId, watchedAt: new Date().toISOString(), parts: [{}] });

/**
 * Bir sekme: gerçek istemci modülleri + Worker taklidi. `worker[yol]` → yanıt üreten işlev (gövde, config).
 * Tanımsız yol 503 döner (profil tamamlama gibi yan istekler). Giden her istek `istekler`'e yazılır.
 */
export function sekme(t, secenek = {}) {
  const s = tarayici(t, secenek);
  const istekler = [];
  const worker = {
    '/library/sync': (g) => (secenek.sync ? secenek.sync(g) : { data: tamYanit() }),
    '/account/profile/get': () => ({ data: { success: true, profile: { username: 'ad', avatar_url: null } } }),
  };
  s.ag.axios = async (config) => {
    const yol = new URL(config.url).pathname;
    let govde = null;
    try { govde = typeof config.data === 'string' ? JSON.parse(config.data) : config.data ?? null; } catch { /* boş */ }
    istekler.push({ yol, govde, bearer: config.headers?.Authorization ?? null });
    return worker[yol] ? worker[yol](govde, config) : { status: 503, data: {} };
  };
  s.ag.fetch = async () => Response.json({ success: false }, { status: 503 });
  const m = {
    epoch: s.load('services/auth/sessionEpoch.ts'),
    kimlik: s.load('features/feed/services/userBlocks.ts'),
    izleme: s.load('services/library/outbox/runtime.ts'),
    gizleme: s.load('services/library/hiddenOutbox/runtime.ts'),
    olay: s.load('services/auth/oturumOlaylari.ts'),
    temizlik: s.load('services/auth/cikisTemizligi.ts'),
  };
  return { ...s, istekler, worker, m };
}

/** Diske Google oturumu yazar (giriş ekranı olmadan; açılışta okunur). */
export function googleDiski(storage, token) {
  storage.setItem('traktAccessToken', token);
  storage.setItem('traktAuthProvider', 'google');
  storage.setItem('kaymakMyUsername', 'ad');
  storage.setItem('kaymakMyAvatarUrl', 'https://img.invalid/a.png');
}

/** Sekmeler arası `navigator.locks` benzeri: tek sıra (paylaşımlı istek de sıraya girer). */
export function ortakKilitler() {
  let zincir = Promise.resolve();
  const istekler = [];
  return {
    istekler,
    request(ad, a, b) {
      istekler.push(ad);
      const is = typeof a === 'function' ? a : b;
      const sonuc = zincir.then(() => is());
      zincir = sonuc.catch(() => {});
      return sonuc;
    },
  };
}

export const isler = (storage, onek, sahip) => JSON.parse(storage.getItem(onek + sahip) ?? '{"jobs":[]}').jobs;
export const IZLEME = 'kaymak-watched-outbox-v1:';
export const GIZLEME = 'kaymak-hidden-outbox-v1:';
