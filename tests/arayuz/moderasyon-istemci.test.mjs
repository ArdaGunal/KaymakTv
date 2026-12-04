// Moderasyon Faz 6 (MODERASYON_PLANI §7, FAZ_6.md): istemci tarafı.
//   a) Görünürlük yeniden doğrulaması (MD06): öne gelişte / ağa dönüşte gizlenen kart ve yorum düşer.
//   c) `403 hesap_kapali` (süresiz kapalı hesap beğeni/takip) kullanıcının dilinde açıklanır.
//   d) İnceleme kaydı veritabanına YAZILAN spoiler değerini kullanır (moderatör kilidi).
// Ağ yok: saf çekirdek davranışla, bağlantılar kaynak denetimiyle sınanır.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const T = yardimci.baslat('MODERASYON ISTEMCI (Faz 6)', { kokOneki: 'moderasyon-istemci-' });
const yukle = tsLoader(root, { zustand: require('zustand') });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const detay = oku('features/feed/hooks/useActivityDetail.ts');
T.ok('Detay tek kart RPC ile doğrulanır, erişim kaybında kart depodan düşer', detay.includes('await akisKartiniOku(') && detay.includes('if (!kart) useFeedStore.getState().removeActivity(id)'));

T.H('c) 403 hesap_kapali');
const { kapaliYanitiCoz, askiYanitiCoz } = yukle('utils/hesapAskisi.ts');
T.ok('403 hesap_kapali → itiraz adresi', JSON.stringify(kapaliYanitiCoz(403, { code: 'hesap_kapali', itiraz: 'destek@kaymaktv.com' })) === JSON.stringify({ itiraz: 'destek@kaymaktv.com' }));
T.ok('Adres bozuksa null (varsayilan adres kullanilir)', kapaliYanitiCoz(403, { code: 'hesap_kapali', itiraz: 'x' }).itiraz === null);
T.ok('Baska kod / durum kapali DEGIL',
  [[403, { code: 'hesap_askida' }], [403, {}], [401, { code: 'hesap_kapali' }], [200, { code: 'hesap_kapali' }], [undefined, undefined]]
    .every(([d, g]) => kapaliYanitiCoz(d, g) === null));
T.ok('hesap_kapali askı sayilmaz (ayri kutu)', askiYanitiCoz(403, { code: 'hesap_kapali' }) === null);
const kapi = oku('services/kuralOnayiKapisi.ts');
T.ok('Genel axios kancasi kapali reddini yakalar, hata aynen firlatilir',
  kapi.includes('const kapali = kapaliYanitiCoz(durum, govde);') && kapi.includes('if (kapali) kapaliKutusunuGoster(kapali);')
  && /kapaliKutusunuGoster\(kapali\);\s*return Promise\.reject\(hata\);/.test(kapi));
T.ok('Kutu askı kutusuyla ayni sikliği paylasir', /export function kapaliKutusunuGoster[\s\S]{0,200}ASKI_KUTUSU_ARALIGI_MS/.test(kapi));
const worker = path.resolve(root, '..', 'kaymaktv-feedback-worker', 'src', 'lib', 'kurallar.js');
if (fs.existsSync(worker)) {
  const w = fs.readFileSync(worker, 'utf8');
  T.ok('Worker ayni kodu ve itiraz alanini donduruyor', w.includes('code: "hesap_kapali"') && w.includes('itiraz: ITIRAZ_ADRESI'));
} else {
  console.log('  [ATLANDI] Worker deposu yaninda yok; kod esligi denetlenemedi');
}
for (const dil of ['tr', 'en']) {
  const d = JSON.parse(oku(`locales/${dil}/legal.json`));
  T.ok(`${dil}: kapali basligi + metni, adres yer tutuculu, hesap silme hakki`,
    typeof d.closedTitle === 'string' && d.closedTitle.length > 0 && d.closedAction.includes('{{adres}}')
    && /hesabını silebilirsin|delete your account/.test(d.closedAction));
}

T.H('e) Gizlilik metni: moderasyon saklama sureleri (AK-M1…M4, sema 086/089 ile ayni)');
const sureler = {
  tr: ['açıklama silinir', '90 gün', '180 gün', 'geri çevrilemeyen bir özeti', 'kapatmada 2 yıl', '2 yıl saklanır'],
  en: ['explanation you wrote is deleted', '90 days', '180 days', 'one-way summary', 'after 2 years for a closed account', 'kept for 2 years'],
};
for (const dil of ['tr', 'en']) {
  const metin = JSON.parse(oku(`locales/${dil}/legal.json`)).privacySections[6].text;
  T.ok(`${dil}: privacySections[6] dort kuralin hepsini soyler`, sureler[dil].every((p) => metin.includes(p)));
}
// Şema klasörü açık depoda git dışında (canlı şema kopyası commit edilmez): yalnız yerelde varsa denetlenir.
const semaDosyasi = path.join(root, 'supabase/schema/089_moderasyon_hesap_yasam.sql');
if (fs.existsSync(semaDosyasi)) {
  const sema = fs.readFileSync(semaDosyasi, 'utf8');
  T.ok('Sureler canli saklama isiyle ayni (90/180 gun, kayit 2 yil, kapali ozet 2 yil)',
    ["interval '90 days'", "interval '180 days'", "moderasyon_kaydi WHERE created_at < now() - interval '2 years'", "THEN now() + interval '2 years'"].every((p) => sema.includes(p)));
} else {
  console.log('  [ATLANDI] supabase/schema yerelde yok; sure esligi denetlenemedi');
}

T.H('d) Inceleme: yazilan spoiler degeri');
const inceleme = oku('features/feed/services/feedReviews.ts');
T.ok('Yanittaki noteSpoiler dogrulanir ve moderasyon degeri kullanilir',
  inceleme.includes("typeof response.data.noteSpoiler !== 'boolean'") && inceleme.includes("const noteSpoiler: boolean = response.data.noteSpoiler;"));
T.ok('Sonuc tipinde noteSpoiler var ve akistaki kart sunucudan yenilenir',
  inceleme.includes('updated: boolean; noteSpoiler: boolean') && inceleme.includes('invalidateAfterReviewChange(input.showId, input.mediaType, input.episodeNumber)') && /function invalidateAfterReviewChange[\s\S]*?invalidateFeedCache/.test(inceleme));

T.bitir();
