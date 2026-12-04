import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yardimci from '../yardimci.js';

// M468 · A1: silme/geri alma sonrası açık Profil › Aktiviteler listesi tazelenir.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('AKTIVITE LISTESI SILMEDE TAZELENIR (M468 / A1)', { kokOneki: 'aktivite-tazeleme-' });
const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const api = src('services/api/library.ts');
const kanca = src('features/feed/hooks/useAkisSayfasi.ts');
T.ok('Kütüphane silme ve puan ACK’i ortak okuma görünürlüğünü işaretler',
  api.indexOf("res.data?.success !== true") < api.indexOf('akisGorunurlugunuYenile();'));
T.ok('Ortak depo degisince profil ve akis ayni kancadan yenilenir',
  /useFeedStore\(\(s\) => s\.degisiklik\)/.test(kanca) && /degisiklik, istekSahibi\]/.test(kanca));
T.bitir();
