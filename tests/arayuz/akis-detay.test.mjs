import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// C2 · Detay sayfası (yayın) + yarım pencere (sistem kaydı).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKIS DETAY (C2)', { kokOneki: 'akis-detay-' });
const load = tsLoader(root, {
  'expo-router': { useRouter: () => ({}) },
  react: { useCallback: (f) => f, useState: (v) => [v, () => {}] },
  '../../../services/api/shows': { getEpisodeDetail: async () => ({}) },
});
const { isUserPublished } = load('features/feed/utils/activityKind.ts');
const { formatExactDate } = load('utils/formatExactDate.ts');
const { parseEpisodeCode } = load('features/feed/hooks/useOpenEpisode.ts');
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// Ayrım — Worker yorum kapısıyla aynı kural (not VEYA puan).
T.ok('Gonderi = yayin', isUserPublished({ kartTuru: 'gonderi', activityType: 'posted', note: 'x' }));
T.ok('Inceleme = yayin', isUserPublished({ kartTuru: 'gonderi', activityType: 'reviewed', note: 'x' }));
T.ok('Puan karti = sistem', !isUserPublished({ kartTuru: 'sistem', activityType: 'rated', rating: 8 }));
T.ok('Alintili izleme = yayin', isUserPublished({ kartTuru: 'gonderi', activityType: 'watched_episode', note: 'harika' }));
T.ok('Ciplak izleme = sistem', !isUserPublished({ kartTuru: 'sistem', activityType: 'watched_episode' }));

// Tam tarih.
const simdi = new Date(2026, 9, 10, 12, 0);
const buYil = formatExactDate(new Date(2026, 9, 10, 9, 5).toISOString(), 'en', simdi);
T.ok(`Bu yil: gun ay · SS:DD, yil yok (${buYil})`, /· 09:05$/.test(buYil) && !/2026/.test(buYil));
T.ok('Gecmis yil yazilir', /2025/.test(formatExactDate(new Date(2025, 11, 3, 21, 14).toISOString(), 'tr', simdi)));
T.ok('Bozuk tarih bos', formatExactDate('x', 'tr') === '' && formatExactDate(undefined, 'tr') === '');

// Bölüm kodu.
T.ok('S01E24 cozulur', JSON.stringify(parseEpisodeCode('S01E24')) === '{"season":1,"episode":24}');
T.ok('Bozuk kod null (dizi sayfasina dusulur)', parseEpisodeCode('') === null && parseEpisodeCode('1x24') === null);

// Bağlantılar.
const kart = oku('features/feed/components/FeedCard.tsx');
const detay = oku('features/feed/components/detail/PublishedActivityDetail.tsx');
const bolum = oku('features/feed/hooks/useOpenEpisode.ts');
T.ok('Yorum ikonu -> detay, yorum kutusu odakli', /actions\.openDetail\(true\)/.test(kart) && /\?yorum=1/.test(oku('features/feed/hooks/useActivityActions.tsx')) && /focusComposer=\{yorum === '1'\}/.test(oku('app/activity/[id].tsx')));
T.ok('Eski alttan yorum penceresi kalkti', !fs.existsSync(path.join(root, 'features/feed/components/FeedCommentSheet.tsx')));
T.ok('Yazilmis yorumla cikis onay ister (Y16 korumasi tasindi)', /beforeRemove/.test(detay) && /confirmAsync/.test(detay));
T.ok('Bolume git: kimlik katalogdan cozulur, 0 ile ACILMAZ', /getEpisodeDetail/.test(bolum) && /if \(!epId\) return fallback\(\)/.test(bolum));
T.ok('Sistem detayinda sosyal eylem satiri yok', !oku('features/feed/components/detail/SystemActivityBody.tsx').includes('ActivityActionBar'));
T.bitir();
