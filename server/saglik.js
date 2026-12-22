// ==========================================================================
// GET /api/health — LazyFetch + Katalog Arşivi sağlık ucu  (K8 · M531)
// ==========================================================================
// NEDEN VAR: LAZYFETCH-01 denetiminde (M530) "sistem şu an sağlıklı mı?"
// sorusunun tek cevabı SSH + `journalctl` + denetçi betiğiydi; `/api/health`
// 404 dönüyordu. Bu uç aynı soruyu tek `curl` ile cevaplar.
//
// 🔒 SÖZLEŞME — SALT OKUMA, SIRSIZ:
//   • Hiçbir şey YAZMAZ: devre kesici ve token kovası durumu DEĞİŞTİRMEDEN
//     okunur (`devreDurumu`, `kovaDurumu`), arşive yalnız SELECT atılır.
//   • Dosya yolu, `.env` değeri, hata metni (yol içerebilir), kullanıcı verisi
//     DÖNMEZ — yalnız sayılar ve durum kelimeleri. Uç herkese açık.
//   • Kendi sınırlayıcısı var (`saglikLimiter`, dakikada 30).
//   • Ağır sayım YOK: arşiv sayıları gecelik sayacın `meta`'ya yazdığı
//     değerlerden okunur (84 bin satırı her çağrıda COUNT etmek Pi'yi yorardı).
//
// HTTP durumu: LazyFetch ve arşiv açıksa 200, biri kapalıysa 503 — böylece
// harici bir izleyici gövdeyi ayrıştırmadan alarm verebilir.

const fs = require('fs');
const express = require('express');
const { saglikLimiter } = require('./security');
const { getLazyFetchStatus } = require('./lazyfetch/paths');
const { devreDurumu } = require('./lazyfetch/circuitBreaker');
const { kovaDurumu } = require('./lazyfetch/tokenBucket');
const { memoryCache, refreshQueue } = require('./lazyfetch/state');
const { getArchiveStatus, getDb } = require('./archive/db');
const { readFallbackStats } = require('./archive/stats');
const { archiveQueue } = require('./archive/queue');
const { kapiDurumu } = require('./archive/kanonik');
const { anlikAktarim } = require('./archive/anlikAktarim');
const { bugunkuAyna } = require('./archive/mirrorSchedule');
const { ayniAygitIzinli } = require('./archive/backup');
const { yedekOzeti } = require('./yedek/ozet');
const { geceIsleriAcikMi, gnlBakimda } = require('./geceIsleri');

const { radarSagligi } = require('./radar');
const { motorKapilari } = require('./bildirim/ayar');
const { motorSagligi } = require('./bildirim');

const SAGLAYICILAR = ['tmdb', 'trakt'];

/** Kökün bulunduğu diskin doluluk yüzdesi — `fs.statfs` yoksa/başarısızsa null. */
async function diskYuzdesi(kok) {
  if (!kok || typeof fs.promises.statfs !== 'function') return null;
  try {
    const s = await fs.promises.statfs(kok);
    if (!s.blocks) return null;
    return Math.round(((s.blocks - s.bavail) / s.blocks) * 1000) / 10;
  } catch (_) {
    return null;
  }
}

/** Gecelik sayacın son değerleri (`sayac.js` → `meta`). Sayaç hiç koşmadıysa null'lar. */
function arsivSayaclari(db) {
  const bos = { entities: null, externalIds: null, payloads: null, olculdu: null };
  if (!db) return bos;
  try {
    const oku = db.prepare('SELECT value FROM meta WHERE key = ?');
    const sayi = (k) => {
      const r = oku.get(k);
      const n = r ? Number(r.value) : NaN;
      return Number.isFinite(n) ? n : null;
    };
    const at = sayi('sayac_at');
    return {
      entities: sayi('sayac_entities'),
      externalIds: sayi('sayac_external_ids'),
      payloads: sayi('sayac_payloads'),
      olculdu: at ? new Date(at).toISOString() : null,
    };
  } catch (_) {
    return bos;
  }
}

/**
 * 🆕 Paket E (M558 · N-1/O-10): son ayna turu — «iki gece üst üste düştü» artık tek `curl`'de görünür.
 * Herkese açık uç: hata METNİ dönmez, yalnız kısa neden kodu (`http_502`, `network`, `exception`).
 */
function sonAynaDurumu(db) {
  if (!db) return null;
  try {
    const r = db.prepare("SELECT at, detail FROM sync_log WHERE event = 'mirror' ORDER BY id DESC LIMIT 1").get();
    const bugun = bugunkuAyna();
    if (!r) return { at: null, basarili: null, bugunDeneme: bugun.deneme };
    const d = String(r.detail || '');
    const basarili = d.startsWith('yazilan=');
    const yazilan = basarili ? Number((d.match(/^yazilan=(\d+)/) || [])[1]) || 0 : null;
    const neden = basarili ? null : ((d.match(/basarisiz: (\w+)/) || d.match(/^(exception)/) || [])[1] || 'bilinmeyen');
    return { at: new Date(r.at).toISOString(), basarili, yazilan, neden, bugunDeneme: bugun.deneme, bugunBasarili: bugun.basarili };
  } catch (_) {
    return null;
  }
}

/** Uç gövdesi — saf veri, Express'ten bağımsız (testler doğrudan çağırır). */
async function saglikRaporu() {
  const lf = getLazyFetchStatus();
  const arsiv = getArchiveStatus();
  const db = arsiv.enabled ? getDb() : null;
  const geriDusus = db ? readFallbackStats(db) : null;

  const saglayicilar = {};
  for (const p of SAGLAYICILAR) saglayicilar[p] = { devre: devreDurumu(p), kova: kovaDurumu(p) };
  const motor = motorKapilari();

  return {
    ok: !!lf.enabled && !!arsiv.enabled,
    at: new Date().toISOString(),
    calismaSuresiSn: Math.round(process.uptime()),
    // Taşıma D1: beş gece zamanlayıcısı kurulu mu (`GECE_ISLERI=0` → false; prova sunucusu).
    geceIsleri: geceIsleriAcikMi(),
    gnlBakim: gnlBakimda(),
    radar: radarSagligi(),
    // planla: plan turu durumu ve uyarılar (MOTOR_AC_KALMA_COZUM §4); yalnız sayı/an, kullanıcı kimliği yok.
    motor: { sirOrtamDegiskeni: 'MOTOR_SIR', MOTOR_PLANLA: motor.planla, MOTOR_GONDER: motor.gonder, planla: motorSagligi() },
    lazyfetch: {
      etkin: !!lf.enabled,
      diskDolulukYuzde: lf.enabled ? await diskYuzdesi(lf.root) : null,
      bellekKayit: memoryCache.size,
      yenileme: refreshQueue.getStats(),
      saglayicilar,
    },
    arsiv: {
      etkin: !!arsiv.enabled,
      sayac: arsivSayaclari(db),
      // 🆕 M551 — süreç başından beri, bellekten (yeniden başlatmada sıfırlanır). `kuyruk.yazilan`
      // arşive giren canlı yazımı, `kanonikKapi` kapının geçirdiği/reddettiği sorguları sayar.
      kuyruk: archiveQueue.getStats(),
      anlikAktarim: anlikAktarim.getStats(),
      sonAyna: sonAynaDurumu(db),
      // Taşıma D3: yedek arşivle AYNI diske izinli mi (tek diskli sunucu, geçici) — gözden kaçmasın.
      yedekAyniAygit: ayniAygitIzinli(),
      // 029: yedeklerin zamanı + kopya sayıları + son geri yükleme sınaması (yol/ad DÖNMEZ).
      yedek: yedekOzeti(),
      kanonikKapi: kapiDurumu(),
      geriDusus: geriDusus
        ? {
            toplam: geriDusus.toplam,
            sonAt: geriDusus.sonAt ? new Date(geriDusus.sonAt).toISOString() : null,
            aileler: geriDusus.aileler,
          }
        : null,
    },
  };
}

const router = express.Router();

router.get('/', saglikLimiter, async (req, res) => {
  try {
    const rapor = await saglikRaporu();
    res.setHeader('Cache-Control', 'no-store');
    res.status(rapor.ok ? 200 : 503).json(rapor);
  } catch (error) {
    // Hata metni dışarı verilmez (yol içerebilir) — yalnız sunucu günlüğüne.
    console.error('[saglik] rapor uretilemedi:', error?.message || error);
    res.status(500).json({ ok: false });
  }
});

module.exports = router;
module.exports.saglikRaporu = saglikRaporu;
