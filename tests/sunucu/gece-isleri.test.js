// ==========================================================================
// GECE_ISLERI anahtarı (GNL-SERVER taşıması · D1)
// ==========================================================================
// 🔴 İDDİALAR: yalnız TAM '0' kapatır (yazım hatası açık bırakır = Pi'nin bugünkü davranışı) ·
// açıkken beş başlatıcı TAM BİR KEZ ve sırayla · kapalıyken HİÇBİRİ · server.js beş zamanlayıcıyı
// doğrudan çağırmaz, tek kapıdan geçer (biri unutulursa yakalanır) · /api/health `geceIsleri`
// bayrağını gösterir. Ağ YOK, gerçek zamanlayıcı kurulmaz (başlatıcılar sahte).

const path = require('path');
const fs = require('fs');
const { spawnSync } = require('node:child_process');
const { baslat, PROJE_KOKU } = require('../yardimci');

const T = baslat('GECE ISLERI ANAHTARI (D1)', { kokOneki: 'gece-isleri-' });
const { gnlBakimda, geceIsleriAcikMi, geceIsleriniBaslat } = require(path.join(PROJE_KOKU, 'server', 'geceIsleri'));

const BES = ['supurucu', 'yedek', 'backfill', 'ayna', 'sayac'];

function sahteBaslaticilar() {
  const cagri = [];
  return { cagri, liste: BES.map((ad) => [ad, () => { cagri.push(ad); }]) };
}

(async () => {
  T.H('geceIsleriAcikMi');
  for (const [deger, beklenen] of [[undefined, true], ['', true], ['1', true], ['false', true], ['kapali', true], ['00', true], ['0', false], [' 0 ', false]]) {
    T.ok(`GECE_ISLERI=${JSON.stringify(deger)} -> ${beklenen ? 'acik' : 'KAPALI'}`, geceIsleriAcikMi(deger === undefined ? {} : { GECE_ISLERI: deger }) === beklenen);
  }

  T.H('geceIsleriniBaslat');
  const a = sahteBaslaticilar();
  const ra = geceIsleriniBaslat({ ortam: {}, baslaticilar: a.liste });
  T.ok('Acikken bes baslatici TAM BIR KEZ ve SIRAYLA', a.cagri.join() === BES.join(), a.cagri.join());
  T.ok('Acik rapor: acik=true, kurulan bes', ra.acik === true && ra.kurulan.join() === BES.join());

  const k = sahteBaslaticilar();
  const uyarilar = [];
  const eski = console.warn;
  console.warn = (...x) => { uyarilar.push(x.join(' ')); };
  const rk = geceIsleriniBaslat({ ortam: { GECE_ISLERI: '0' }, baslaticilar: k.liste });
  console.warn = eski;
  T.ok('🔴 Kapaliyken HICBIRI cagrilmaz', k.cagri.length === 0, k.cagri.join());
  T.ok('Kapali rapor: acik=false, kurulan bos', rk.acik === false && rk.kurulan.length === 0);
  T.ok('Kapaliyken tek satir uyari (bes zamanlayicinin adiyla)', uyarilar.length === 1 && uyarilar[0].includes('KAPALI') && BES.every((ad) => uyarilar[0].includes(ad)), uyarilar[0]);

  T.H('server.js baglantisi');
  const sunucu = fs.readFileSync(path.join(PROJE_KOKU, 'server.js'), 'utf8');
  const dogrudan = ['startSweeperSchedule', 'startBackupSchedule', 'startBackfillSchedule', 'startMirrorSchedule', 'startSayacSchedule']
    .filter((ad) => new RegExp(`\\b${ad}\\(`).test(sunucu));
  T.ok('🔴 Bes zamanlayici server.js te DOGRUDAN cagrilmiyor', dogrudan.length === 0, dogrudan.join());
  T.ok('geceIsleriniBaslat server.js te TAM BIR KEZ', (sunucu.match(/geceIsleriniBaslat\(/g) || []).length === 1);
  const blok = (sunucu.match(/geceIsleriniBaslat\(\{[\s\S]*?\n\}\);/) || [''])[0];
  const sira = [...blok.matchAll(/\['(\w+)', (start\w+Schedule)\]/g)].map((m) => m[1]);
  T.ok('🔴 Kapiya bes baslatici da bagli, bugunku sirayla', sira.join() === BES.join(), sira.join());
  T.ok('Isindirma (salt okuma) kapinin DISINDA', sunucu.indexOf('startSupabaseIsitma()') > sunucu.indexOf('geceIsleriniBaslat(') && !blok.includes('Isitma'));
  T.ok('initArchive kapidan ONCE (acilis gorunurlugu)', sunucu.indexOf('initArchive();') < sunucu.indexOf('geceIsleriniBaslat('));

  T.H('GNL_BAKIM=1');
  const bakim = { GNL_BAKIM: '1', RADAR_ACIK: '1', MOTOR_PLANLA: '1', MOTOR_GONDER: '1',
    RADAR_SIR: 'x'.repeat(32), MOTOR_SIR: 'x'.repeat(32), PI_SYNC_SECRET: 'x'.repeat(32),
    EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid' };
  const b = sahteBaslaticilar();
  geceIsleriniBaslat({ ortam: bakim, baslaticilar: b.liste });
  T.ok('Bakimda bes gece isi kurulmaz', gnlBakimda(bakim) && b.cagri.length === 0);
  const sunucuModulu = ad => require(path.join(PROJE_KOKU, 'server', ad));
  T.ok('Bakimda Radar ve Bildirim baslamaz', sunucuModulu('radar').radariBaslat({ ortam: bakim }) === null
    && sunucuModulu('bildirim').motoruBaslat({ ortam: bakim }) === null);
  const isitma = sunucuModulu('supabaseIsitma').startSupabaseIsitma(bakim);
  if (isitma) clearInterval(isitma);
  T.ok('Bakimda isitma kurulmaz', isitma === null);

  const betik = path.join(PROJE_KOKU, 'scripts', 'arsiv-tamamla.js');
  const elle = spawnSync(process.execPath, ['-e', `
    process.argv = [process.execPath, ${JSON.stringify(betik)}, '--uygula'];
    global.fetch = () => { throw new Error('bakimda ag cagrisi'); };
    require(${JSON.stringify(betik)});
  `], { cwd: T.kok, env: { ...process.env, ...bakim }, encoding: 'utf8' });
  T.ok('Elle tamamlama bakimda tek satirla ve hatasiz bekler', elle.status === 0 && !elle.stderr
    && elle.stdout.trim() === '[Arsiv tamamla] GNL bakimda — tur beklemede.', elle.stderr || elle.stdout);

  const baslik = spawnSync(process.execPath, [path.join(PROJE_KOKU, 'scripts', 'baslik-doldur.js'), '--uygula'],
    { cwd: T.kok, env: { ...process.env, ...bakim }, encoding: 'utf8' });
  T.ok('Baslik doldurma DB acmadan bakimda bekler', baslik.status === 0 && !baslik.stderr
    && baslik.stdout.trim() === '[Baslik doldur] GNL bakimda — tur beklemede.', baslik.stderr || baslik.stdout);

  T.H('Worker yazim zamanlayicilari icin statik kapi denetimi');
  const kaynak = ad => fs.readFileSync(path.join(PROJE_KOKU, ad), 'utf8');
  const kapi = [
    ['server/geceIsleri.js', 'if (!geceIsleriAcikMi(ortam))'],
    ['server/radar/ayar.js', '&& geceIsleriAcikMi(ortam)'],
    ['server/bildirim/ayar.js', 'geceIsleriAcikMi(ortam) &&'],
    ['server/archive/backfillSchedule.js', 'if (gnlBakimda()) return null;'],
    ['server/archive/mirrorSchedule.js', 'if (gnlBakimda()) return null;'],
    ['server/archive/anlikAktarim.js', "if (gnlBakimda() || process.env.ANLIK_AKTARIM"],
    ['server/supabaseIsitma.js', 'if (gnlBakimda(ortam)) return null;'],
  ];
  T.ok('Yazim zamanlayicilari ve isitma ortak kapiya bagli', kapi.every(([ad, kural]) => kaynak(ad).includes(kural)));
  const serverDir = path.join(PROJE_KOKU, 'server');
  const bayragiOkuyanlar = fs.readdirSync(serverDir, { recursive: true }).filter(ad => /\.[cm]?js$/.test(ad))
    .filter(ad => /(?:process\.env|ortam)\.GNL_BAKIM\b/.test(kaynak(path.join('server', ad))));
  T.ok('GNL_BAKIM yalniz geceIsleri.js kapisinda okunur', bayragiOkuyanlar.join() === 'geceIsleri.js', bayragiOkuyanlar.join());

  T.H('/api/health bayragi');
  const { initArchive } = require(path.join(PROJE_KOKU, 'server', 'archive', 'db'));
  initArchive();
  const { saglikRaporu } = require(path.join(PROJE_KOKU, 'server', 'saglik'));
  const ortam = { ...process.env };
  Object.assign(process.env, bakim);
  let okuma = 0;
  const { runBackfill } = sunucuModulu('archive/backfillSchedule');
  const arsiv = await runBackfill({ kaynakOku: async () => { okuma++; throw new Error('bakimda kaynak okundu'); } });
  T.ok('Gece arsivi bakimda kaynagi okumadan bekler', arsiv.atlandi === 'bakim' && okuma === 0);
  const anlik = sunucuModulu('archive/anlikAktarim').createAnlikAktarim({
    fazlariKur: () => [{ faz: 'entities', satirlar: [{}] }],
    gonder: async () => ({ ok: true }),
  });
  const anlikYanit = await anlik.hemen('show_bakim');
  const saglikBakim = await saglikRaporu();
  T.ok('Bakimda anlik aktarim kuyruga girmez', !anlikYanit.ok && anlik.getStats().alinan === 0);
  T.ok('Saglik bakim durumunu gosterir', saglikBakim.gnlBakim === true && saglikBakim.geceIsleri === false);
  for (const anahtar of Object.keys(bakim)) {
    if (ortam[anahtar] === undefined) delete process.env[anahtar];
    else process.env[anahtar] = ortam[anahtar];
  }
  delete process.env.GECE_ISLERI;
  T.ok('GECE_ISLERI yok -> geceIsleri:true', (await saglikRaporu()).geceIsleri === true);
  process.env.GECE_ISLERI = '0';
  const r0 = await saglikRaporu();
  T.ok('GECE_ISLERI=0 -> geceIsleri:false', r0.geceIsleri === false);
  delete process.env.GECE_ISLERI;
  delete process.env.ARCHIVE_BACKUP_AYNI_AYGIT;
  T.ok('D3: yedekAyniAygit varsayilan false', r0.arsiv.yedekAyniAygit === false);
  process.env.ARCHIVE_BACKUP_AYNI_AYGIT = '1';
  T.ok("D3: ARCHIVE_BACKUP_AYNI_AYGIT=1 -> yedekAyniAygit:true (gozden kacmasin)", (await saglikRaporu()).arsiv.yedekAyniAygit === true);
  delete process.env.ARCHIVE_BACKUP_AYNI_AYGIT;
  require(path.join(PROJE_KOKU, 'server', 'archive', 'db')).closeArchive();

  T.bitir();
})();
