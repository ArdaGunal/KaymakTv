// MISAFIR-1B I-b · K-36 kilidi: istemci kaynağı Trakt adını (`users.trakt_slug`) hiçbir yoldan
// İSTEMEZ. Sütun adı bir dizgede (select, eq, order, filtre) ya da bir alan adında geçerse kırmızı.
// Yorumlar serbest (tarihçe anlatır); karar TypeScript sözdizim ağacıyla verilir, düz metin aramasıyla değil.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import yardimci from '../yardimci.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = yardimci.baslat('TRAKT_SLUG KILIDI (MISAFIR-1B I-b)', { kokOneki: 'trakt-slug-kilidi-' });

// İstemci paketine giren klasörler (sunucu, Worker, betikler ve testler değil).
const ISTEMCI = ['app', 'components', 'constants', 'context', 'features', 'hooks', 'screens', 'services', 'store', 'types', 'utils'];
const ARANAN = /trakt_slug/i;

function dosyalar(klasor) {
  const tam = path.join(root, klasor);
  if (!fs.existsSync(tam)) return [];
  return fs.readdirSync(tam, { withFileTypes: true }).flatMap((g) => {
    const yol = path.join(klasor, g.name);
    if (g.isDirectory()) return g.name === 'node_modules' ? [] : dosyalar(yol);
    return /\.(tsx?|jsx?|mjs|cjs)$/.test(g.name) ? [yol] : [];
  });
}

/** Yorum DIŞINDAKİ her düğümde (dizge, şablon parçası, ad) `trakt_slug` arar: TypeScript'in kendi ağacı. */
function sutunIstekleri(metin, dosya = 'x.ts') {
  const tur = /\.tsx$|\.jsx$/.test(dosya) ? ts.ScriptKind.TSX : /\.m?js$|\.cjs$/.test(dosya) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const kaynak = ts.createSourceFile(dosya, metin, ts.ScriptTarget.Latest, true, tur);
  const bulunan = [];
  const gez = (dugum) => {
    if ((ts.isStringLiteralLike(dugum) || ts.isTemplateLiteralToken(dugum) || ts.isIdentifier(dugum) || ts.isPrivateIdentifier(dugum))
      && ARANAN.test(dugum.text)) bulunan.push(dugum.getText(kaynak));
    ts.forEachChild(dugum, gez);
  };
  gez(kaynak);
  return bulunan;
}

T.H('Denetleyici kendini sinar (kilit gercekten yakalar)');
T.ok('select dizgesi yakalanir', sutunIstekleri("q.select('id, trakt_slug, username')").length === 1);
T.ok('eq sutunu yakalanir', sutunIstekleri("q.from('users').select('id').eq('trakt_slug', s)").length === 1);
T.ok('sablon dizgesi yakalanir', sutunIstekleri('q.select(`id, ${a}, trakt_slug`)').length === 1 && sutunIstekleri('q.select(`trakt_slug${a}`)').length === 1);
T.ok('JSX ve duz JS de taranir', sutunIstekleri("const a = <T s='trakt_slug' />;", 'a.tsx').length === 1 && sutunIstekleri("x.eq('trakt_slug')", 'a.js').length === 1);
T.ok('alan adi yakalanir', sutunIstekleri('const x = row.user.trakt_slug;').length === 1);
T.ok('Yorum serbest', sutunIstekleri('// `users.trakt_slug` eskiden\n/* trakt_slug */ const a = 1;').length === 0);
T.ok('camelCase alan (traktSlug) bu kilidin konusu degil', sutunIstekleri('const traktSlug = p.traktSlug;').length === 0);

T.H('Istemci kaynagi: trakt_slug sutun istegi yok');
const hepsi = ISTEMCI.flatMap(dosyalar);
T.ok('Taranacak istemci dosyasi bulundu', hepsi.length > 200);
const ihlaller = hepsi.flatMap((f) => sutunIstekleri(fs.readFileSync(path.join(root, f), 'utf8'), f).map((b) => `${f}: ${b}`));
T.ok('Hicbir istemci dosyasi trakt_slug istemiyor' + (ihlaller.length ? ' -> ' + ihlaller.join(' | ') : ''), ihlaller.length === 0);
// Bilinen iki eski yer ayrıca adıyla (kilit bir gün klasör listesinden düşerse de görünsün).
for (const f of ['features/feed/services/feedSocial.ts', 'features/feed/services/userBlocks.ts']) {
  T.ok(`${f} trakt_slug istemiyor`, sutunIstekleri(fs.readFileSync(path.join(root, f), 'utf8'), f).length === 0);
}

T.bitir();
