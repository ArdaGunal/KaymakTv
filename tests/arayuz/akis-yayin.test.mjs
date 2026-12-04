import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// M476 · Gönderi yayınının kararlılığı (C2 cihaz testinde bulundu, 2026-10-10).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKIS YAYIN KARARLILIGI (M476)', { kokOneki: 'akis-yayin-' });
const load = tsLoader(root);
const { formatRelativeTime } = load('utils/formatRelativeTime.ts');
const t = (k) => ({ 'common:justNow': 'Just now' }[k] ?? k);
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');
T.ok('Birkac saniye ileri damga = Just now', formatRelativeTime(new Date(Date.now() + 4000).toISOString(), t) === 'Just now');

// Kaynak bağlantıları.
const yorum = oku('features/feed/hooks/useFeedComments.ts');
T.ok('Yorum sayaci KESIN deger (+1 yarisi yok)', /commentCount: count/.test(yorum) && !/commentCount \?\? 0\) \+ 1/.test(yorum));
const worker = path.join(root, '../kaymaktv-feedback-worker-akis/src/routes/feedPost.js');
if (fs.existsSync(worker)) {
  const w = fs.readFileSync(worker, 'utf8');
  T.ok('Worker kart kimligi ve kesin spoiler degerini dondurur', /activity: \{ id: sonuc\.id/.test(w) && /noteSpoiler: sonuc\.note_spoiler/.test(w));
}
// C37 (M489): var olan hesaba Google ile giriste ad/foto yerelde yoktu → iyimser kart
// «Kaymak Kullanicisi», gonderi kutusu «?». AuthContext sunucudan tamamlar; yedek ad onbelleklenmez.
const auth = fs.readFileSync(path.join(root, 'context/AuthContext.tsx'), 'utf8');
T.ok('Google oturumunda yerel ad/foto yoksa sunucudan tamamlanir (acilis + giris)',
  /provider === 'google' && \(!username \|\| !avatarUrl\)\) yerelProfiliTamamla\(token\)/.test(auth)
  && /if \(guncel\(\) && !profile\?\.username\) yerelProfiliTamamla\(sessionToken\)/.test(auth));
const feedSatir = fs.readFileSync(path.join(root, 'features/feed/hooks/useAkisSayfasi.ts'), 'utf8').split(String.fromCharCode(10)).length;
T.ok(`useAkisSayfasi.ts 400 satir altinda (${feedSatir})`, feedSatir < 400);

T.H('Gercek begeni kuyrugu ve Worker adaptoru');
const id = '00000000-0000-4000-8000-000000000010';
const yazar = '00000000-0000-4000-8000-000000000011';
let send;
const mod = tsLoader(root, {
  axios: { default: { post: (...args) => send(...args) } },
  './supabaseClient': { supabase: {} },
  '../../../services/kuralOnayiKapisi': {},
});
const social = mod('features/feed/services/feedSocial.ts');
const queue = mod('features/feed/services/begeniKuyrugu.ts');
const { akisKartiniDonustur } = mod('features/feed/services/akisOku.ts');
const { oturumKusaginiIlerlet } = mod('services/auth/sessionEpoch.ts');
const hedef = 'activity:' + id;
const ilk = { begendim: false, sayac: 3 };
const okuBegeni = () => queue.begenileriOku().get(hedef);
const yaz = (niyet) => social.setLike('test-token', 'activity', id, niyet);
for (const tur of ['gonderi', 'izleme_notu', 'inceleme']) {
  oturumKusaginiIlerlet();
  const kart = akisKartiniDonustur({ kart_id: id, user_id: yazar, kart_turu: 'gonderi', tur,
    sirala_at: '2026-12-04T10:00:00Z', begeni: false, begendim: false, like_count: 3, comment_count: 0, tekrar: false,
    yazar: { id: yazar, username: 'test', display_name: null, avatar_url: null } });
  const cagrilar = [];
  send = async (url, body) => {
    assert.ok(url.endsWith('/feed/like'));
    assert.equal(body.targetId, kart.id);
    cagrilar.push(body.like);
    return { data: { success: true, begendim: body.like, like_count: body.like ? 18 : 12 } };
  };
  for (let i = 0; i < 3; i++) await queue.begeniyiDegistir(hedef, { begendim: kart.isLikedByMe, sayac: kart.likeCount }, yaz);
  T.ok(tur + ' begen / geri al / yeniden begen kesin Worker sayaciyla', cagrilar.join() === 'true,false,true'
    && okuBegeni().begendim && okuBegeni().sayac === 18);
}

oturumKusaginiIlerlet();
const istekler = [];
send = (_url, body) => new Promise((resolve) => istekler.push({ niyet: body.like, resolve }));
const eskiOkuma = queue.begeniOkumaSurumu();
const ilkTik = queue.begeniyiDegistir(hedef, ilk, yaz);
const geriAl = queue.begeniyiDegistir(hedef, ilk, yaz);
T.ok('Ust uste tiklar siralanir ve son niyet aninda gorunur', istekler.length === 1 && !okuBegeni().begendim);
await geriAl;
istekler[0].resolve({ data: { success: true, begendim: true, like_count: 9 } });
await new Promise(setImmediate);
T.ok('Son niyet ilk yaniti bekler ve kesin sayaci taban alir', istekler[1].niyet === false && okuBegeni().sayac === 8);
istekler[1].resolve({ data: { success: true, begendim: false, like_count: 15 } });
await ilkTik;
queue.begeniOkumasiniUygula(eskiOkuma, [{ id, kartTuru: 'gonderi', isLikedByMe: true, likeCount: 2 }]);
T.ok('Gec gelen eski okuma kesin cevabi ezmez', !okuBegeni().begendim && okuBegeni().sayac === 15);

send = async () => { throw Object.assign(new Error('bakim'), { response: { status: 503 } }); };
await assert.rejects(queue.begeniyiDegistir(hedef, ilk, yaz));
T.ok('Basarisiz yazim son kesin duruma doner', !okuBegeni().begendim && okuBegeni().sayac === 15);

let yanitVer;
send = () => new Promise((resolve) => { yanitVer = resolve; });
const A = queue.begeniyiDegistir(hedef, ilk, yaz);
oturumKusaginiIlerlet();
yanitVer({ data: { success: true, begendim: true, like_count: 16 } });
await A;
T.ok('A hesabinin gec yazim yaniti yeni oturuma girmez', !okuBegeni());

send = async (url) => ({ data: url.endsWith('/delete')
  ? { success: true, silindi: true, comment_count: 31 }
  : { success: true, begendim: false, like_count: null } });
T.ok('Yorum silme Worker sayacini oldugu gibi dondurur', await social.deleteComment('test-token', id) === 31);
T.ok('Erisilemeyen kartta geri alma kesin; sayaç acilmaz', (await yaz(false)).sayac === null);
oturumKusaginiIlerlet();
send = async () => { throw { response: { status: 503 } }; };
await assert.rejects(queue.begeniyiDegistir(hedef, ilk, yaz));
T.ok('İlk beğeni hatasından sonra bayat sayaç kapısı kalmaz', !okuBegeni());
send = async () => ({ data: { success: true, begendim: false, like_count: null } });
await queue.begeniyiDegistir(hedef, ilk, yaz);
T.ok('Kesin null sayaç eski sayıya düşmez', okuBegeni().sayac === null);
T.bitir();
