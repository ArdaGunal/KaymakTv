// AKIS-BALON sınamalarının ortak ortamı: ham sunucu kartları, sahte saat ve gerçek modüller (tsLoader).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';

const require = createRequire(import.meta.url);
export const root = fileURLToPath(new URL('../..', import.meta.url));
export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const BEN = id(900);
export const ARK = id(901);
export const ARK2 = id(902);
const ADLAR = { [BEN]: 'ben', [ARK]: 'arkadas', [ARK2]: 'ikinci' };
export const at = (dk = 0) => new Date(Date.UTC(2026, 11, 26, 10, 0, 0) + dk * 60_000).toISOString();

/** Ham akış kartı (`akis_sayfasi` satırı). */
export function ham(n, { yazar = ARK, dk = 0, ...alanlar } = {}) {
  return {
    kart_id: id(n), user_id: yazar, kart_turu: 'gonderi', tur: 'gonderi', sirala_at: at(dk),
    yazar: { id: yazar, username: ADLAR[yazar] ?? 'kisi', display_name: null, avatar_url: null },
    like_count: 0, comment_count: 0, begendim: false, tekrar: false, note: 'not ' + n,
    ...alanlar,
  };
}

/** Ham maraton kartı: kimliği `n`, bölüm kartları `bolumler` (sunucu sırası). */
export function maraton(n, bolumler, { yazar = ARK, dk = 0 } = {}) {
  return ham(n, {
    yazar, dk, kart_turu: 'maraton', tur: 'izleme_bolum', tekrar_sayisi: 0, note: undefined,
    show_id: 301, show_title: 'Dizi', media_type: 'show',
    bolumler: bolumler.map((b) => ({ kart_id: id(b), kaymak_id: 'bolum-' + b, episode_number: 'S01E' + String(b).padStart(2, '0'), sirala_at: at(dk), tekrar: false })),
  });
}

export const sayfaVerisi = (kartlar) => ({ anlik: at(), imza: 'imza', kartlar, imlec: null });

/** Sahte saat: `zamanla`/`iptal`/`simdi` ve süre ilerletme (her ateşten sonra mikro/makro turlar beklenir). */
export function sahteSaat(bas = Date.UTC(2026, 11, 26, 10, 0, 0)) {
  let simdi = bas;
  let sira = 0;
  const bekleyen = new Map();
  const tur = () => new Promise((r) => setImmediate(r));
  return {
    simdi: () => simdi,
    zamanla: (ms, is) => { const k = ++sira; bekleyen.set(k, { an: simdi + ms, is }); return k; },
    iptal: (k) => { bekleyen.delete(k); },
    async ilerle(ms) {
      const hedef = simdi + ms;
      for (;;) {
        const siradaki = [...bekleyen.entries()].sort((a, b) => a[1].an - b[1].an)[0];
        if (!siradaki || siradaki[1].an > hedef) break;
        bekleyen.delete(siradaki[0]);
        simdi = siradaki[1].an;
        siradaki[1].is();
        for (let i = 0; i < 6; i++) await tur();
      }
      simdi = hedef;
      for (let i = 0; i < 6; i++) await tur();
    },
    bekleyenSayisi: () => bekleyen.size,
  };
}

/** Sahte React Native AppState: `currentState` değiştirilebilir, dinleyiciler tetiklenebilir. */
export function sahteAppState() {
  const dinleyiciler = new Set();
  return {
    currentState: 'active',
    addEventListener: (_ad, f) => { dinleyiciler.add(f); return { remove: () => dinleyiciler.delete(f) }; },
    degistir(durum) { this.currentState = durum; dinleyiciler.forEach((f) => f(durum)); },
  };
}

/**
 * Gerçek akisOku + feedStore + akisBakis + sessionEpoch. `supabase` verilmezse `rpc` sahte istemcisi kurulur:
 * `rpc(ad, param, secenek, yapici)` yanıt döndürür; `yapici.tekDeneme` sessiz bakışın bayrağını gösterir.
 */
export function balonOrtami({ rpc, supabase, globals = {}, kaynaklar } = {}) {
  const appState = sahteAppState();
  const istemci = supabase ?? {
    rpc(ad, param, secenek) {
      const y = { tekDeneme: false, tekrar: true, ad, param, secenek };
      return {
        retry(acik) { y.tekrar = acik; return this; },
        setHeader(baslik, deger) { if (baslik === 'x-kaymak-tek-deneme' && deger === '1') y.tekDeneme = true; return this; },
        then(coz, red) { return Promise.resolve().then(() => rpc(ad, param, secenek, y)).then(coz, red); },
      };
    },
  };
  const load = tsLoader(root, {
    './supabaseClient': { supabase: istemci, akisUyeBelgesiniDogrula: async () => {} },
    zustand: require('zustand'),
    'react-native': { AppState: appState },
  }, globals, kaynaklar);
  return {
    appState,
    ...load('features/feed/services/akisOku.ts'),
    ...load('features/feed/store/feedStore.ts'),
    ...load('services/auth/sessionEpoch.ts'),
    ...load('features/feed/services/akisBakis.ts'),
    ...load('features/feed/utils/yeniKart.ts'),
    ...load('features/feed/utils/bakisZamanlayici.ts'),
  };
}

export const kimlikler = (o, sekme = 'takip') => Array.from(o.akisListesiniOku(sekme).kartlar, (k) => k.id);
export const balonVar = (o, sekme = 'takip') =>
  o.akisListesiniOku(sekme).kaynak === 'ag' && o.useFeedStore.getState().bildirim[sekme] > o.akisListesiniOku(sekme).gorulenBildirim;
