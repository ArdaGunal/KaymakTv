// ==========================================================================
// ARAYUZ — Gorunen ad her yuzeyde ayni kural (1.0.1 Dal 2, kullanici karari 2026-11-15)
// ==========================================================================
// Kural `utils/profilAdi.ts` (profil basligiyla ayni): gorunen ad farkliysa «Ad» + «@ad»,
// yoksa ya da ayniysa yalniz «ad» (@ yok). Akis karti, akis detay satiri, maraton karti,
// yorum, takip agi, arama, takip istegi ve bildirim bu tek yardimciyi kullanir; satir ici
// `displayName || @username` kopyasi kalmaz. Akis/yorum verisi `display_name`i 083 ile okur.
// Cikti ASCII (tests/yardimci.js kurali).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';
import { tsLoader } from '../ts-test-loader.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = yardimci.baslat('ARAYUZ AD YUZEYLERI (1.0.1 Dal 2)', { kokOneki: 'arayuz-ad-yuzeyleri-' });
const oku = (p) => fs.readFileSync(path.join(KOK, p), 'utf8');

T.H('1 · Yuzeyler ortak yardimciyi kullanir, satir ici kopya yok');
const yuzeyler = {
  'akis karti': 'features/feed/components/FeedCard.tsx',
  'akis detay satiri': 'features/feed/components/detail/ActivityAuthorRow.tsx',
  'maraton karti': 'features/feed/components/MarathonFeedCard.tsx',
  'akis yorumu': 'features/feed/components/FeedCommentItem.tsx',
  'takip agi': 'features/publicProfile/components/NetworkUserCard.tsx',
  'kullanici aramasi': 'features/feed/components/UserSearchResults.tsx',
  'takip istegi': 'app/(protected)/notifications.tsx',
};
for (const [ad, dosya] of Object.entries(yuzeyler)) {
  const k = oku(dosya);
  T.ok(`${ad}: profilAdSatirlari kullaniliyor`, /profilAdSatirlari\(/.test(k));
  T.ok(`${ad}: satir ici «displayName || @username» yok`, !/displayName \|\| `@\$\{/.test(k));
  T.ok(`${ad}: kosulsuz «@{...username}» cizimi yok`, !/>@\{[a-z.]*username\}</.test(k));
}
T.ok('akis karti: ad yerine ham username cizilmiyor', !/>\{activity\.user\.username\}</.test(oku(yuzeyler['akis karti'])));
T.ok('akis yorumu: ad yerine ham username cizilmiyor', !/>\{comment\.username\}</.test(oku(yuzeyler['akis yorumu'])));

T.H('2 · Veri: akis ve yorum display_name tasir');
const okumaSql = oku('supabase/schema/_TASLAK_akis_c_okuma.sql');
const load = tsLoader(KOK, { './supabaseClient': { supabase: {} } });
const { akisKartiniDonustur } = load('features/feed/services/akisOku.ts');
const { profilAdSatirlari } = load('utils/profilAdi.ts');
const kimlik = '00000000-0000-4000-8000-000000000001';
const kartOku = (display_name) => akisKartiniDonustur({
  kart_id: kimlik, user_id: kimlik, kart_turu: 'gonderi', tur: 'gonderi',
  sirala_at: '2026-12-04T10:00:00Z', like_count: 0, comment_count: 0, begendim: false, tekrar: false,
  yazar: { id: kimlik, username: 'ArdaGnl', display_name, avatar_url: null },
});
const sosyal = oku('features/feed/services/feedSocial.ts');
T.ok('akis SQL kartinda yazar.display_name kullanicinin display_name alanindan gelir',
  /jsonb_build_object\([^)]*'display_name',\s*u\.display_name[^)]*\)[\s\S]{0,100}AS yazar/.test(okumaSql));
T.ok('kanonik kart donusturucu gorunen adi ve null degerini korur',
  kartOku('Arda Gunal').user.displayName === 'Arda Gunal' && kartOku(null).user.displayName === null);
T.ok('yorum secimi display_name iceriyor', /user:users!inner\(id, trakt_slug, username, display_name, avatar_url\)/.test(sosyal));
T.ok('yorum eslemesi displayName yaziyor', /displayName: row\.user\.display_name \?\? null/.test(sosyal));
T.ok('kanonik kart adi profil basligiyla ayni kurali uygular',
  /profilAdSatirlari\(name, username\)/.test(oku('components/profile/ProfilAdBlogu.tsx')) &&
  [
    ['  Arda Gunal  ', 'Arda Gunal', '@ArdaGnl'],
    ['  ARDAGNL ', 'ArdaGnl', null],
    [null, 'ArdaGnl', null],
    ['  ', 'ArdaGnl', null],
    ['Yeni Ad', 'Yeni Ad', '@ArdaGnl'],
  ].every(([sunucuAdi, baslik, altSatir]) => {
    const { displayName, username } = kartOku(sunucuAdi).user;
    const sonuc = profilAdSatirlari(displayName, username);
    return sonuc.baslik === baslik && sonuc.altSatir === altSatir;
  }));


T.H('3 · 083 kolon izni yalniz display_name');
const m083 = oku('supabase/schema/083_display_name_okuma_izni.sql')
  .split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
T.ok('083: display_name anon + authenticated okunur', /GRANT SELECT \(display_name\) ON users TO anon, authenticated;/.test(m083));
T.ok('083: REVOKE yok (028 izin listesi korunur)', !/REVOKE/i.test(m083));
T.ok('083: baska kolon acilmiyor', !/\b(bio|google_sub|is_private|publish_|ad_onaylandi_at)\b/.test(m083));

T.bitir();
