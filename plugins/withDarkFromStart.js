const { withMainApplication } = require('@expo/config-plugins');

/**
 * ==========================================================================
 * UYGULAMA İLK ANDAN KOYU — config plugin (v1.0.4 UI, 2026-12-22)
 * ==========================================================================
 *
 * 🔴 ÇÖZDÜĞÜ SORUN: telefon açık temada ve üç düğmeli gezinmedeyken uygulama
 * baştan açılınca sistem tuşlarının arkası beyaz kalıyordu. React Native bu
 * şeridin rengini ekran kurulurken BİR KEZ, o anki temaya göre seçer
 * (`WindowUtil.enableEdgeToEdge` → `UiModeUtils.isDarkMode`). `app.json`
 * `userInterfaceStyle: "dark"` ayarını uygulayan `expo-system-ui` ise koyuyu
 * ekran kurulduktan SONRA veriyor; şerit telefonun açık temasıyla kalıyordu.
 *
 * ✅ ÇÖZÜM: aynı koyu ayarını `MainApplication.onCreate`'te, hiçbir ekran
 * kurulmadan vermek. Yeni paket yok; `AppCompatDelegate` zaten uygulamada.
 *
 * Yalnız `userInterfaceStyle` "dark" iken yazar: ayar değişirse plugin susar.
 * `android/` her prebuild'de yeniden üretildiği için satır elle değil buradan
 * yazılır (aynı gerekçe: plugins/withReleaseSigning.js). İdempotent.
 */

const SATIR =
  'androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES)';

/** Saf işlev: Kotlin `MainApplication` metnine satırı ekler. Test edilir. */
function koyuBaslat(kaynak) {
  if (kaynak.includes(SATIR)) return kaynak;
  const desen = /(override fun onCreate\(\) \{\r?\n)([ \t]*)(super\.onCreate\(\)\r?\n)/;
  if (!desen.test(kaynak)) {
    throw new Error('[withDarkFromStart] MainApplication.onCreate beklenen biçimde değil.');
  }
  return kaynak.replace(desen, (_, bas, girinti, ust) => `${bas}${girinti}${ust}${girinti}${SATIR}\n`);
}

module.exports = function withDarkFromStart(config) {
  return withMainApplication(config, (cfg) => {
    const stil = cfg.android?.userInterfaceStyle ?? cfg.userInterfaceStyle;
    if (stil === 'dark') cfg.modResults.contents = koyuBaslat(cfg.modResults.contents);
    return cfg;
  });
};

// Test için
module.exports.koyuBaslat = koyuBaslat;
module.exports.SATIR = SATIR;
