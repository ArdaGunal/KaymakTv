import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// C4 · Yazıya dokunmak ≠ karta dokunmak. İnceleme → yapım sayfasında o inceleme.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKIS YAZIDAN YORUMA (C4)', { kokOneki: 'akis-yorum-' });
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const eylem = oku('features/feed/hooks/useActivityActions.tsx');
T.ok('Inceleme degilse yazi -> detay sayfasi', /activity\.activityType !== 'reviewed' \|\| !hasShow\) return openDetail\(\)/.test(eylem));
T.ok('Inceleme -> yapim sayfasi + yorum parametresi', /href \+ yorumEki\(activity, href\.includes\('\?'\)\)/.test(eylem) && /yorum=\$\{encodeURIComponent\(a\.id\)\}/.test(eylem));
T.ok('Bolum incelemesi -> bolum sayfasi (kimlik cozulur), olmazsa dizi', /openEpisode\(activity, diziyeGit, \{ yorum: activity\.id \}\)/.test(eylem));
const not = oku('features/feed/components/FeedActivityNote.tsx');
T.ok('Akis kartinda yazi dokunusu openText (eski: kendi notunda duzenleme)', /onPressText\?: \(\) => void/.test(not) && !/onPressEdit/.test(not) && /onPressText=\{actions\.openText\}/.test(oku('features/feed/components/FeedCard.tsx')));
T.ok('Duzenleme hala menude (Edit) ve alinti ikonunda', /onEdit: isOwnActivity && activity\.activityType !== 'rated' \? \(\) => setNoteModalVisible\(true\)/.test(eylem));
const kanca = oku('hooks/useScrollToComment.ts');
T.ok('Sayfa yalniz BIR KEZ kaydirir (kullanici kaydirinca geri ziplamaz)', /kaydirilan\.current === focusId\) return/.test(kanca) && /measureLayout/.test(kanca));
const bolum = oku('components/reviews/MediaCommentsSection.tsx');
T.ok('Yorum bolumu odaktaki incelemeyi sarar, vurgu soner', /reviewId === focusReviewId/.test(bolum) && /setTimeout\(\(\) => setVurguAcik\(false\), 3500\)/.test(bolum));
for (const s of ['show', 'movie', 'episode']) {
  const sayfa = oku(`app/${s}/[id].tsx`);
  const kaydirma = (sayfa.match(/(<ScrollView ref|<DetayKaydirma scrollRef)=\{yorumOdagi\.scrollRef\}/g) || []).length;
  T.ok(`${s} sayfasi: iki duzende de kaydirma ref'i + odak propu (${kaydirma})`, kaydirma === 2 && /focusReviewId=\{yorumOdagi\.focusId\}/.test(sayfa));
}
const kap = oku('components/detail/DetayKaydirma.tsx');
T.ok('DetayKaydirma ref\'i kaydirma alanina iletir', /<ScrollView\s+ref=\{scrollRef\}/.test(kap));
const kapanis = kap.indexOf('</ScrollView>');
T.ok('Geri, ev, uc nokta ve paylas kayan icerigin DISINDA (asagi inince kaybolmaz)',
  ['<ChevronLeft', '<Home', '<MoreVertical', '<Share2'].every((d) => kapanis > 0 && kap.indexOf(d) > kapanis)
  && !/onPress=\{handle(Back|Home)\}/.test(oku('components/MediaHero.tsx'))
  && !/<(ChevronLeft|Share2)/.test(oku('components/detail/EpisodeHeroMobile.tsx')));
// Uc nokta menusunden yazma: sayfa kullanicinin altindan kaymaz (2026-12-22).
const { useScrollToComment } = tsLoader(root, {
  react: { useCallback: (f) => f, useRef: (v) => ({ current: v }), useState: (v) => [v, () => {}] },
  'react-native': {}, 'expo-router': { useLocalSearchParams: () => ({}) },
})('hooks/useScrollToComment.ts');
const odak = useScrollToComment(); const kaymalar = [];
odak.scrollRef.current = { scrollTo: (h) => kaymalar.push(h.y) };
odak.yazmayiAc(); odak.yazma.acildi(); odak.yazma.yayinlandi({ measureLayout: (_k, ok) => ok(0, 900) });
T.ok('Yazmayi acmak ve yayinlamak sayfayi kaydirmaz', kaymalar.length === 0);
odak.yayinNotu.goster();
T.ok('Yalniz «Goster» inceleme bolumune indirir', kaymalar.join() === '750', kaymalar.join());
T.ok('«Akista yayinlanir» notu yalniz dizi/filmde; bolum sayfasi kendi notunu gosterir',
  /\sbolumSayfasi\s/.test(oku('app/episode/[id].tsx')) && !/bolumSayfasi/.test(oku('app/show/[id].tsx') + oku('app/movie/[id].tsx'))
  && /bolumSayfasi=\{bolumSayfasi\}/.test(bolum) && /bolumSayfasi\s*\?\s*t\('reviewPublishNoteEpisode'/.test(oku('components/reviews/WriteReviewSheet.tsx')));
T.bitir();
