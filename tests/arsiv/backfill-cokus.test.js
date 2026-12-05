const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { baslat, AR } = require('../yardimci');

const T = baslat('ARSIV GECE TURU COKUSU', { kokOneki: 'ar-backfill-cokus-' });
const dosya = path.join(AR, 'backfillSchedule.js');
const sabitSaat = new Date();
sabitSaat.setHours(2, 15, 0, 0);

function altSurec(kok, komut, mutant = false) {
  function calistir(dosya, saat, komut, mutant) {
    Date.now = () => saat;
    const fs = require('node:fs');
    const Module = require('node:module');
    const path = require('node:path');
    const db = require(path.join(path.dirname(dosya), 'db'));
    db.initArchive();
    let zam = require(dosya);
    if (mutant) {
      const kaynak = fs.readFileSync(dosya, 'utf8');
      const mod = new Module(dosya, module);
      mod.filename = dosya;
      mod.paths = module.paths;
      mod._compile(kaynak.replace("'trakt', 'tur_basladi', ?)", "'trakt', 'tur_sayilmadi', ?)"), dosya);
      zam = mod.exports;
    }
    global.fetch = () => { throw new Error('Gercek ag cagrisi'); };
    const config = {
      limit: 10, fetcher: {},
      kaynakOku: async () => ({ ok: true, items: [{ traktId: '444001', type: 'show' }] }),
      tamamlaFn: async ({ limit }) => {
        fs.writeSync(1, 'LIMIT=' + limit + '\n');
        if (komut === 'cokme') throw new Error('simule cokme');
        // Aynı SQLite dosyasını açık bırakıp finally/kapanış işlerini atla.
        process.exit(17);
      },
    };
    if (komut === 'cokme') {
      zam.runBackfill(config).then(sonuc => {
        fs.writeSync(1, 'EKSIK=' + sonuc.eksik + '\n');
        db.closeArchive();
      });
    } else {
      zam.startBackfillSchedule(config, { saat: () => new Date(saat), acilisMs: 1, yenidenMs: 0 });
      setTimeout(() => { zam.stopBackfillSchedule(); db.closeArchive(); }, 120);
    }
  }
  const arg = [dosya, sabitSaat.getTime(), komut, mutant].map(x => JSON.stringify(x)).join(', ');
  return spawnSync(process.execPath, ['--no-warnings', '-e', '(' + calistir + ')(' + arg + ')'], {
    cwd: T.kok, encoding: 'utf8', timeout: 5000, env: {
      ...process.env, ARCHIVE_ROOT: path.join(kok, 'archive'), LAZYFETCH_ROOT: T.kok,
      EXPO_PUBLIC_TRAKT_CLIENT_ID: 'test', GNL_BAKIM: '0',
    },
  });
}

function defter(kok) {
  const db = new DatabaseSync(path.join(kok, 'archive', 'katalog.db'), { readOnly: true });
  try {
    return db.prepare("SELECT endpoint, detail FROM sync_log WHERE event = 'backfill' ORDER BY id").all();
  } finally { db.close(); }
}

function ucAcilis(kok, mutant) {
  const [ilk, ikinci, son] = Array.from({ length: 3 }, () => altSurec(kok, 'kes', mutant));
  return { ilk, ikinci, son, kayitlar: defter(kok) };
}

function dogruSinir({ ilk, ikinci, son, kayitlar }) {
  return ilk.status === 17 && ilk.stdout.includes('LIMIT=10')
    && ikinci.status === 17 && ikinci.stdout.includes('LIMIT=0')
    && son.status === 0 && !son.stdout.includes('LIMIT=')
    && kayitlar.length === 2 && kayitlar.every(k => k.endpoint === 'tur_basladi');
}

const normal = ucAcilis(path.join(T.kok, 'normal'), false);
T.ok('Iki sert kesinti, iki kalici deneme ve ucuncu acilista sifir is', dogruSinir(normal),
  [normal.ilk, normal.ikinci, normal.son].map(r => [r.status, r.stdout, r.stderr]));
const mutant = ucAcilis(path.join(T.kok, 'mutant'), true);
T.ok('Baslangic kaydini saymayan mutasyon ucuncu turu acar ve iddiayi dusurur',
  !dogruSinir(mutant) && mutant.son.status === 17 && mutant.son.stdout.includes('LIMIT=10'));

const cokmeKok = path.join(T.kok, 'cokme');
const cokme = altSurec(cokmeKok, 'cokme');
T.ok('Saglam kaynak sonrasi yakalanan cokme tek eksik kayit birakir', cokme.status === 0
  && cokme.stdout.includes('EKSIK=true') && defter(cokmeKok).filter(k => k.endpoint === 'tur_eksik').length === 1);
T.bitir();
