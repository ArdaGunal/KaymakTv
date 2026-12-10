import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsLoader } from '../ts-test-loader.mjs';
import yardimci from '../yardimci.js';

// M728 · Maraton kartı aralığı bölüm numarasından (sunucu sırası zamana göre).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('MARATON ARALIGI (M728)', { kokOneki: 'maraton-araligi-' });
const mod = tsLoader(root, {
  './supabaseClient': { supabase: {}, akisUyeBelgesiniDogrula: async () => {} },
});
const { maratonAraligi, bolumKoduKarsilastir } = mod('features/feed/utils/maratonAraligi.ts');
const { akisKartiniDonustur } = mod('features/feed/services/akisOku.ts');
const oku = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const yazar = '00000000-0000-4000-8000-000000000011';
const kimlik = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const maraton = (bolumler, tekrarSayisi = 0) => akisKartiniDonustur({
  kart_id: kimlik(900), user_id: yazar, kart_turu: 'maraton', tur: 'izleme_bolum',
  sirala_at: '2026-12-05T22:38:50Z', begendim: false, like_count: 0, comment_count: 0, tekrar: false,
  tekrar_sayisi: tekrarSayisi, show_title: 'Cupertino',
  yazar: { id: yazar, username: 'arda', display_name: null, avatar_url: null },
  bolumler: bolumler.map(([kod, at, tekrar = false], i) => ({
    kart_id: kimlik(i + 1), sirala_at: at, tekrar, kaymak_id: 'ep:' + kod, episode_number: kod,
  })),
});

// Yerel DB'deki gerçek dizilim (2026-12-10): toplu içe alım 22:38:00 eşit damga,
// sunucu sırası kimliğe göre karışık; sonra E01 ve E05 tekrar izlemesi.
const es = '2026-12-05T22:38:00Z';
const cupertino = maraton([
  ['S01E06', es], ['S01E08', es], ['S01E04', es], ['S01E05', es], ['S01E03', es],
  ['S01E07', es], ['S01E02', es], ['S01E09', es], ['S01E01', es],
  ['S01E01', '2026-12-05T22:38:20Z', true], ['S01E05', '2026-12-05T22:38:50Z', true],
], 2);
T.ok(`Esit damgali toplu izleme + sonda tekrar: S01E01 – S01E09 (${cupertino.episodeRange})`,
  cupertino.firstEpisode === 'S01E01' && cupertino.lastEpisode === 'S01E09' && cupertino.episodeRange === 'S01E01 – S01E09');
T.ok('Bolum sayisi tekrarsiz 9, tekrar sayisi 2, olay kimlikleri korunur',
  cupertino.episodeCount === 9 && cupertino.tekrarSayisi === 2 && cupertino.originalActivityIds.length === 11);

const tersTekrar = maraton([
  ['S01E10', '2026-12-05T20:00:00Z'], ['S01E11', '2026-12-05T21:00:00Z'], ['S01E12', '2026-12-05T22:00:00Z'],
  ['S01E03', '2026-12-05T23:00:00Z', true],
], 1);
T.ok(`Ters sirada gelen tekrar izleme son bolum olmaz (${tersTekrar.episodeRange || 'sayi'})`,
  tersTekrar.firstEpisode === 'S01E03' && tersTekrar.lastEpisode === 'S01E12' && tersTekrar.episodeRange === '');

const kopuk = maraton([['S01E08', es], ['S01E01', es], ['S01E02', es]]);
T.ok('Ayni sezonda kopuk bolum (E01, E02, E08): aralik bos, kart sayi gosterir',
  kopuk.episodeRange === '' && kopuk.episodeCount === 3 && kopuk.firstEpisode === 'S01E01' && kopuk.lastEpisode === 'S01E08');

T.ok('Sezon gecisi kopukluk sayilmaz (S01E09, S01E10, S02E01)',
  maratonAraligi(['S02E01', 'S01E10', 'S01E09']).episodeRange === 'S01E09 – S02E01');
T.ok('Sayisal siralama: E10 E9dan sonra, S10 S2den sonra',
  ['S01E10', 'S10E01', 'S01E09', 'S02E01'].sort(bolumKoduKarsilastir).join() === 'S01E09,S01E10,S02E01,S10E01');
T.ok('Ayni bolum tekrar edilse de tek bolum: aralik tek kod',
  JSON.stringify(maratonAraligi(['S01E05', 'S01E05'])) === '{"firstEpisode":"S01E05","lastEpisode":"S01E05","episodeRange":"S01E05"}');
T.ok('Cozulemeyen ve bos kodlar sona / atlanir, aralik bozulmaz',
  maratonAraligi(['', 'x', 'S01E02', 'S01E01']).firstEpisode === 'S01E01' && maratonAraligi(['', '']).episodeRange === '');

const kart = oku('features/feed/components/MarathonFeedCard.tsx');
T.ok('Kart: aralik bosken bolum sayisi metni', /episodeRange\s*\?\s*t\('marathonRangeWatched'[\s\S]*?:\s*t\('marathonEpisodesWatched', \{ count: activity\.episodeCount \}\)/.test(kart));
for (const dil of ['tr', 'en']) {
  const j = JSON.parse(oku(`locales/${dil}/feed.json`));
  T.ok(`${dil}: marathonEpisodesWatched _one/_other var`,
    j.marathonEpisodesWatched_one?.includes('{{count}}') && j.marathonEpisodesWatched_other?.includes('{{count}}'));
}
T.bitir();
