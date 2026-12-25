import { jwtYuku } from '../../features/feed/utils/supabaseBelgeZamani';

/**
 * v1.0.4 · Ç7 (K-78) · KaymakTV oturum belgesinin yükü ve belgeyi değiştiren işlerin kilidi.
 *
 * Belge `kaymak_session_v1.` + HS256 JWT: `sub` = `users.id`, `iat`/`exp`/`ilk` SANİYE. İmza istemcide
 * DOĞRULANMAZ; yük yalnız «ne zaman yenilenmeli» ve «bu belge kimin» sorularına bakar. Süre kararını
 * yalnız Worker verir: cihaz saati çıkış yaptırmaz.
 */
const ONEK = 'kaymak_session_v1.';

export type BelgeYuku = { sub: string; iat: number; exp: number };

export function kaymakBelgeYuku(token: string | null | undefined): BelgeYuku | null {
  if (typeof token !== 'string' || !token.startsWith(ONEK)) return null;
  const yuk = jwtYuku(token.slice(ONEK.length)) as Partial<BelgeYuku> | null;
  if (!yuk || typeof yuk.sub !== 'string' || !yuk.sub) return null;
  if (!Number.isFinite(yuk.iat) || !Number.isFinite(yuk.exp)) return null;
  return { sub: yuk.sub.toLowerCase(), iat: yuk.iat as number, exp: yuk.exp as number };
}

/** Oturumun hesabı (`users.id`): Google'da erişim belgesinden, Trakt'lı hesapta `kaymakOturum`'dan. */
export function oturumSahibi(token: string | null, kaymakOturum: string | null): string | null {
  return kaymakBelgeYuku(token)?.sub ?? kaymakBelgeYuku(kaymakOturum)?.sub ?? null;
}

/**
 * Kenar 1 kilidi: belgeyi değiştiren işler (sessiz yenileme, «diğer cihazlardan çık») sırayla koşar.
 * Süreç içinde zincir; web'de ayrıca `navigator.locks` (`kaymak-oturum-belge`) sekmeleri sıraya sokar.
 * Tarayıcıda yoksa kilitsiz sürer: zararı bir fazla istek.
 */
export const BELGE_KILIDI = 'kaymak-oturum-belge';
type Kilitler = { request: (ad: string, ...a: unknown[]) => Promise<unknown> };
const kilitler = (): Kilitler | null => {
  const l = (globalThis as { navigator?: { locks?: Kilitler } }).navigator?.locks;
  return l && typeof l.request === 'function' ? l : null;
};

let zincir: Promise<unknown> = Promise.resolve();
let tutulan = 0;
/** Bu süreç şu an kilidi tutuyor mu (kilit içindeki işin kendi 401'i kilidi beklememeli). */
export const yerelKilitte = (): boolean => tutulan > 0;

export function belgeKilidi<T>(is: () => Promise<T>): Promise<T> {
  const calistir = async () => {
    tutulan++;
    try { return await is(); } finally { tutulan--; }
  };
  const l = kilitler();
  const sonuc = zincir.then(() => (l ? l.request(BELGE_KILIDI, calistir) as Promise<T> : calistir()));
  zincir = sonuc.catch(() => {});
  return sonuc;
}

/** Başka sekmenin (ya da bu sürecin) belge işi bitene dek bekler; en çok `sinirMs`. */
export async function belgeKilidiniBekle(sinirMs = 20_000): Promise<void> {
  const l = kilitler();
  const bekle = Promise.all([
    zincir,
    l ? l.request(BELGE_KILIDI, { mode: 'shared' }, async () => {}) : null,
  ]).catch(() => {});
  let zaman: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([bekle, new Promise((coz) => { zaman = setTimeout(coz, sinirMs); })]);
  clearTimeout(zaman);
}
