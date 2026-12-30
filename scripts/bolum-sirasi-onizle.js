#!/usr/bin/env node
// Bölüm sırası önizlemesi: hangi bölüm hangi numaraya geçer, hangi sezona neden dokunulmaz.
// YALNIZ OKUR (dosya salt okunur açılır). Yedeğin kopyasında çalıştır:
//   node scripts/bolum-sirasi-onizle.js <katalog.db> [--yanit <klasör>]
// Kaynak arşivdeki son sezon yanıtıdır. `--yanit` klasöründeki `src<traktId>.json` varsa onun yerine geçer:
// Radar, sırası çakışan dizinin yanıtını saklamadığı için kayma saklı yanıtta görünmeyebilir.
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const { sezonPlani, sezonKayitlari, yanitOzeti } = require('../server/archive/sezonSirasi');

const [dosya, ...ek] = process.argv.slice(2);
if (!dosya || !fs.existsSync(dosya)) { console.error('Kullanım: node scripts/bolum-sirasi-onizle.js <katalog.db> [--yanit <klasör>]'); process.exit(1); }
const yanitKlasoru = ek[0] === '--yanit' ? ek[1] : null;

const db = new DatabaseSync(dosya, { readOnly: true });
const diziler = db.prepare(`SELECT p.kaymak_id, p.body, max(p.fetched_at) fetched_at, e.title,
    (SELECT source_id FROM external_ids x WHERE x.kaymak_id=p.kaymak_id AND x.source='trakt:show' AND x.retired_at IS NULL) trakt
  FROM payloads p JOIN entities e USING(kaymak_id) WHERE p.provider='trakt' AND p.endpoint='show_seasons' GROUP BY p.kaymak_id`);
const sezonBul = db.prepare("SELECT kaymak_id FROM entities WHERE parent_id=? AND type='season' AND season_number=?");
const kimlikBul = db.prepare("SELECT 1 FROM external_ids WHERE source='trakt:episode' AND source_id=?");
const kimlikBilinir = (id) => !!kimlikBul.get(id);

const toplam = { dizi: 0, duzeltilir: 0, dokunulmaz: 0, tasinan: 0, yeni: 0 };
for (const d of diziler.iterate()) {
  toplam.dizi++;
  const canli = yanitKlasoru && path.join(yanitKlasoru, `src${d.trakt}.json`);
  const canliVar = !!canli && fs.existsSync(canli);
  const sezonlar = JSON.parse(canliVar ? fs.readFileSync(canli, 'utf8') : gunzipSync(d.body));
  if (!Array.isArray(sezonlar)) continue;
  const ozet = yanitOzeti(sezonlar);
  for (const sezon of sezonlar) {
    const sezonId = sezonBul.get(d.kaymak_id, sezon?.number)?.kaymak_id;
    if (!sezonId) continue;
    const plan = sezonPlani(sezon, sezonKayitlari(db, sezonId), ozet, kimlikBilinir);
    if (plan.durum === 'yok') continue;
    toplam[plan.durum]++;
    const kaynak = canliVar ? 'güncel yanıt' : `saklı yanıt ${new Date(d.fetched_at).toISOString().slice(0, 10)}`;
    console.log(`\n${d.title ?? '(adsız)'} · trakt ${d.trakt ?? '-'} · S${sezon.number} · ${kaynak} · ` +
      (plan.durum === 'duzeltilir' ? 'DÜZELTİLİR' : `DOKUNULMAZ: ${plan.neden}`));
    for (const t of plan.tasinan) {
      const ad = t.ad && t.ad !== t.eskiAd ? `${t.eskiAd ?? '(adsız)'} → ${t.ad}` : t.eskiAd ?? '(adsız)';
      console.log(`  E${t.eski} → E${t.yeni}  ${ad}`);
    }
    if (plan.durum !== 'duzeltilir') continue;
    toplam.tasinan += plan.tasinan.length;
    toplam.yeni += plan.yeni.length;
    if (plan.yeni.length) console.log(`  yeni bölüm: ${plan.yeni.map((n) => `E${n}`).join(', ')}`);
  }
}
db.close();
console.log(`\nToplam: ${toplam.dizi} dizi okundu · düzeltilecek sezon ${toplam.duzeltilir} (${toplam.tasinan} bölüm taşınır, ${toplam.yeni} yeni bölüm) · dokunulmayan sezon ${toplam.dokunulmaz}`);
