// `plugins/withDarkFromStart.js` -> koyuBaslat testi.
//
// Telefon acik temada + uc dugmeli gezinmede sistem tuslarinin arkasi beyaz
// kaliyordu. Plugin koyu temayi MainApplication.onCreate'te verir. Burada:
// satir super.onCreate()'ten hemen sonra ve loadReactNative'den once, TEK kez;
// baska satira dokunulmaz; beklenmeyen dosyada sessizce gecmez, patlar.

const fs = require('fs');
const path = require('path');
const { koyuBaslat, SATIR } = require('../../plugins/withDarkFromStart');

const KOK = path.join(__dirname, '..', '..');
let gecti = 0, kaldi = 0;
const kontrol = (ad, sart) => {
  if (sart) { gecti++; console.log('  ✅ ' + ad); }
  else { kaldi++; console.log('  ❌ ' + ad); }
};
const say = (metin, parca) => metin.split(parca).length - 1;

const ORNEK = `class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
  }
}
`;

const cikti = koyuBaslat(ORNEK);
kontrol('satir tek kez eklendi', say(cikti, SATIR) === 1);
kontrol('super.onCreate() hemen ardinda', cikti.includes(`    super.onCreate()\n    ${SATIR}\n`));
kontrol('loadReactNative oncesinde', cikti.indexOf(SATIR) < cikti.indexOf('loadReactNative'));
kontrol('baska satir degismedi', cikti.replace(`    ${SATIR}\n`, '') === ORNEK);
kontrol('ikinci kosu fark yaratmaz', koyuBaslat(cikti) === cikti);
kontrol('CRLF dosyada da eklenir', say(koyuBaslat(ORNEK.replace(/\n/g, '\r\n')), SATIR) === 1);

let patladi = false;
try { koyuBaslat('class MainApplication {}'); } catch { patladi = true; }
kontrol('beklenmeyen dosyada hata firlatir', patladi);

const app = JSON.parse(fs.readFileSync(path.join(KOK, 'app.json'), 'utf8')).expo;
kontrol('app.json plugin listesinde', app.plugins.includes('./plugins/withDarkFromStart'));
kontrol('app.json uygulama koyu', app.userInterfaceStyle === 'dark');

console.log(`\n${kaldi === 0 ? '🎉 TUMU GECTI' : '🔴 BASARISIZ'} — gecen ${gecti}, kalan ${kaldi}`);
process.exit(kaldi === 0 ? 0 : 1);
