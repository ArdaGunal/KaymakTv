import { tsLoader } from '../ts-test-loader.mjs';
import { bekleyenYanit, bosalt, miniReact, sahteZaman } from '../mini-react.mjs';
import yardimci from '../yardimci.js';

const T = yardimci.baslat('EKRAN KILIT GIZLILIK');
const R = miniReact();
const timers = sahteZaman();
let simdi = 100_000;
const auth = { accessToken: 'hesap1', isGuest: false };
const bildirim = [];
const istekler = [];
let oneGelince;
const sessiz = { ...console, warn() {} };
const globals = { Date: { now: () => simdi }, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, console: sessiz };
const yukle = tsLoader(T.PROJE_KOKU, {
  react: R,
  'react-i18next': { useTranslation: () => ({ t: (a) => a }) },
  '../context/AuthContext': { useAuth: () => auth },
  '../features/feed/hooks/useOneGelince': { useOneGelince: (fn, etkin) => { oneGelince = etkin ? fn : () => {}; } },
  '../utils/confirmDialog': { notify: (...args) => bildirim.push(args) },
  '../../../services/kuralOnayiKapisi': {},
  axios: { default: { post: (url, body, config) => {
    const yanit = bekleyenYanit();
    istekler.push({ url, body, config, ...yanit });
    return yanit.soz;
  } } },
}, globals);
const { useProfilePrivacy } = yukle('hooks/useProfilePrivacy.ts');
const { oturumKusaginiIlerlet } = yukle('services/auth/sessionEpoch.ts');
const son = () => istekler.at(-1);
const yaz = (data, status = 200) => son().coz({ status, data });
const oku = (isPrivate) => yaz({ success: true, isPrivate });
const ekran = R.baglan(useProfilePrivacy);
oku(false);
await bosalt();

T.H('5xx, gec tamamlanma ve 60 saniye');
const ilk = ekran().setPrivacy(true);
T.ok('Istegin suresi 30 saniye ve anahtar iyimser', son().config.timeout === 30_000 && ekran().isPrivate && ekran().isSaving);
son().reddet({ response: { status: 503, data: { success: false } } });
T.ok('5xx geri almaz ve tek bildirim gosterir', (await ilk).onaylananIstek === 0 && ekran().isPrivate &&
  ekran().okunamadi && !ekran().isSaving && bildirim.length === 1 && bildirim[0][0] === 'settings:gizlilikBelirsizBaslik');
simdi += 59_000;
ekran().yenidenDene();
oku(false);
await bosalt();
T.ok('Ilk okuma eskiyse belirsizlik surer', ekran().okunamadi && ekran().isPrivate && bildirim.length === 1);
oneGelince();
oku(true);
await bosalt();
T.ok('Ikinci okuma istenen degerse belirsizlik biter', !ekran().okunamadi && ekran().isPrivate && bildirim.length === 1);

T.H('Acik ret ve belirsiz yanitlar');
for (const [status, data] of [[403, undefined], [200, { success: false }]]) {
  const ret = ekran().setPrivacy(false).catch((e) => e);
  yaz(data, status);
  T.ok(`${status} acik reti geri alinir ve firlatilir`, !!(await ret).message && ekran().isPrivate && !ekran().okunamadi);
}
const belirsiz = ekran().setPrivacy(false);
yaz('okunamayan govde');
await belirsiz;
simdi += 60_000;
ekran().yenidenDene();
oku(true);
await bosalt();
T.ok('60 saniye dolunca eski deger kabul edilir', !ekran().okunamadi && ekran().isPrivate);
const geciciRet = ekran().setPrivacy(false);
son().reddet({ response: { status: 408 } });
T.ok('408 acik ret sayilmaz', (await geciciRet).onaylananIstek === 0 && ekran().okunamadi && !ekran().isPrivate);
ekran().yenidenDene();
oku(false);
await bosalt();
const zamanAsimi = ekran().setPrivacy(true);
timers.ilerle();
T.ok('Askida kalan yazma sure asiminda belirsiz biter', (await zamanAsimi).onaylananIstek === 0 && ekran().okunamadi);

T.H('Hesap kusagi');
ekran().yenidenDene();
const eskiOkuma = son();
auth.accessToken = 'hesap2';
oturumKusaginiIlerlet();
oku(true);
eskiOkuma.coz({ status: 200, data: { success: true, isPrivate: false } });
await bosalt();
T.ok('Onceki hesabin gec okumasi yeni ayara yazilmaz', ekran().isPrivate && !ekran().okunamadi);
const eskiYazma = ekran().setPrivacy(false);
const yazmaYaniti = son();
const bildirimSayisi = bildirim.length;
auth.accessToken = 'hesap3';
oturumKusaginiIlerlet();
oku(true);
yazmaYaniti.reddet({ response: { status: 503 } });
await eskiYazma;
await bosalt();
T.ok('Onceki hesabin gec yazmasi bildirim cikarmaz ve yeni ayara dokunmaz', ekran().isPrivate &&
  !ekran().okunamadi && bildirimSayisi === bildirim.length);
R.ayir();

T.H('Kimlik belgesi govde suresi');
let deneme = 0;
let signal;
const kimlik = tsLoader(T.PROJE_KOKU, {}, {
  ...globals,
  AbortController,
  fetch: async (_url, config) => {
    deneme++;
    if (deneme === 1) {
      signal = config.signal;
      return { ok: true, status: 200, json: () => bekleyenYanit().soz };
    }
    return { ok: true, status: 200, json: async () => ({ success: true, token: 'belge', expiresAt: simdi + 100_000 }) };
  },
})('features/feed/services/supabaseKimlik.ts');
kimlik.supabaseKimlikKaynaginiAyarla('hesap3');
const belge = kimlik.supabaseErisimTokeni();
await bosalt();
T.ok('Basliktan sonra govde zamanlayicisi halen kurulu', deneme === 1 && timers.bekleyenSayisi() === 1 && !signal.aborted);
timers.ilerle();
T.ok('Govde takilinca abort ve bir tekrar deneme', await belge === 'belge' && signal.aborted && deneme === 2);

let bozukIstek = 0;
const bozuk = tsLoader(T.PROJE_KOKU, {}, {
  ...globals,
  AbortController,
  fetch: async () => {
    bozukIstek++;
    return { ok: true, status: 200, json: async () => { throw new SyntaxError('JSON'); } };
  },
})('features/feed/services/supabaseKimlik.ts');
bozuk.supabaseKimlikKaynaginiAyarla('hesap3');
T.ok('Bozuk JSON davranisi korunur ve 200 tekrar denenmez', await bozuk.supabaseErisimTokeni() === null && bozukIstek === 1);
T.bitir();
