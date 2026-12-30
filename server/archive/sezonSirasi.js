// ==========================================================================
// SEZON SIRASI — Trakt bir sezonu yeniden numaralandırınca arşiv düzelsin
// ==========================================================================
// Bölümün sahibi `trakt:episode` kimliğidir: `kaymak_id` değişmez, numarası değişir. Böylece izleme,
// puan ve yorum gerçek bölümle kalır. Yalnız KANITLI durumda çalışır; şüphede sezona hiç dokunmaz ve
// bugünkü yol (`KAYDIRMA_SUPHESI`, `uyumsuzYuva`) aynen sürer.
//
// `sezonPlani` saf hesaptır: önizleme betiği de aynı işlevi kullanır.

const { logSync } = require('./store');

const ONEK = 'SIRA_DUZELTILDI: ';
const GECICI_TABAN = -1_000_000;

const sayiMi = (n) => Number.isSafeInteger(n) && n >= 0;
const kimlikMi = (n) => Number.isSafeInteger(n) && n > 0;
const bolumlerOku = (sezon) => Array.isArray(sezon?.episodes) ? sezon.episodes : [];

/** Sezon yanıtı tam mı: sayı tutuyor, numaralar ve Trakt kimlikleri geçerli ve tekil. */
function sezonTamMi(sezon) {
  const bolumler = bolumlerOku(sezon);
  if (!sayiMi(sezon?.number) || !Array.isArray(sezon.episodes) || sezon.episode_count !== bolumler.length) return false;
  if (!bolumler.every((b) => sayiMi(b?.number) && kimlikMi(b?.ids?.trakt))) return false;
  return new Set(bolumler.map((b) => b.number)).size === bolumler.length &&
    new Set(bolumler.map((b) => b.ids.trakt)).size === bolumler.length;
}

/** Dizinin bütün yanıtı: hangi Trakt bölümü hangi sezonlarda, hangi sezon numarası kaç kez. */
function yanitOzeti(sezonlar) {
  const bolumSezonlari = new Map();
  const sezonSayilari = new Map();
  for (const sezon of sezonlar) {
    sezonSayilari.set(sezon?.number, (sezonSayilari.get(sezon?.number) ?? 0) + 1);
    for (const b of bolumlerOku(sezon)) {
      const id = String(b?.ids?.trakt);
      if (!bolumSezonlari.has(id)) bolumSezonlari.set(id, new Set());
      bolumSezonlari.get(id).add(sezon.number);
    }
  }
  return { bolumSezonlari, sezonSayilari };
}

/** Sezonun arşivdeki bölümleri, Trakt kimlikleriyle (emekliler ayrı). */
function sezonKayitlari(db, sezonId) {
  const kayitlar = new Map();
  for (const r of db.prepare(`SELECT e.kaymak_id, e.season_number, e.episode_number, e.title, x.source_id, x.retired_at
      FROM entities e LEFT JOIN external_ids x ON x.kaymak_id=e.kaymak_id AND x.source='trakt:episode'
      WHERE e.parent_id=? AND e.type='episode' ORDER BY e.episode_number`).all(sezonId)) {
    if (!kayitlar.has(r.kaymak_id)) {
      kayitlar.set(r.kaymak_id, { kaymak_id: r.kaymak_id, sezon: r.season_number, numara: r.episode_number, ad: r.title, etkin: [], emekli: [] });
    }
    if (r.source_id !== null) kayitlar.get(r.kaymak_id)[r.retired_at === null ? 'etkin' : 'emekli'].push(r.source_id);
  }
  return [...kayitlar.values()];
}

/**
 * Sezonun yeni sırası. Hiçbir şey yazmaz.
 *
 * @param {Object} sezon Trakt sezon yanıtı
 * @param {Object[]} kayitlar `sezonKayitlari` çıktısı
 * @param {Object} ozet `yanitOzeti` çıktısı
 * @param {(id: string) => boolean} kimlikBilinir kimlik arşivde (başka sezonda bile olsa) bir kayda bağlı mı
 * @returns {{durum: 'yok'|'duzeltilir'|'dokunulmaz', neden?: string, tasinan: Object[], yeni: number[]}}
 */
function sezonPlani(sezon, kayitlar, ozet, kimlikBilinir) {
  const sahip = new Map();
  for (const k of kayitlar) for (const id of [...k.etkin, ...k.emekli]) sahip.set(id, k);
  const bolumler = bolumlerOku(sezon);
  const kimlik = (b) => String(b?.ids?.trakt);
  const tasinan = bolumler.filter((b) => sahip.has(kimlik(b)) && sahip.get(kimlik(b)).numara !== b.number)
    .map((b) => ({ kayit: sahip.get(kimlik(b)), bolum: b }));
  const sonuc = (durum, neden, ek = {}) => ({
    durum, ...(neden ? { neden } : {}),
    tasinan: tasinan.map(({ kayit, bolum }) => ({
      kaymak_id: kayit.kaymak_id, eski: kayit.numara, yeni: bolum.number, trakt: kimlik(bolum),
      eskiAd: kayit.ad, ad: typeof bolum.title === 'string' && bolum.title.trim() ? bolum.title : null,
    })),
    yeni: [], ...ek,
  });
  if (!tasinan.length) return sonuc('yok');

  const dur = (neden) => sonuc('dokunulmaz', neden);
  if (!sezonTamMi(sezon) || ozet.sezonSayilari.get(sezon.number) !== 1) return dur('sezon_yaniti_eksik');
  if (kayitlar.some((k) => k.sezon !== sezon.number)) return dur('sezon_numarasi_farkli');
  const yanittaki = new Set(bolumler.map(kimlik));
  if (tasinan.some(({ kayit }) => kayit.etkin.length > 1)) return dur('kayitta_birden_cok_kimlik');
  // Trakt bir bölümün eski kimliğini başka bölüme vermiş olabilir (Cupertino 1x10). Kimlik kayıttan kayda
  // taşınmaz. Yalnız taşınanlara bakmak yetmez: yeri tutan emekli kimlik de sezonu yarım bırakırdı.
  if (bolumler.some((b) => sahip.get(kimlik(b))?.emekli.includes(kimlik(b)))) return dur('emekli_kimlik_geri_gelmis');
  // Sezonlar arası taşınma: buradaki kayıt yanıtın başka sezonunda ya da yanıttaki bölüm başka sezonun kaydında.
  const sezonDisi = (id) => [...(ozet.bolumSezonlari.get(id) ?? [])].some((no) => no !== sezon.number);
  if (kayitlar.some((k) => k.etkin.some(sezonDisi))) return dur('baska_sezona_tasinmis');
  const sahipsiz = bolumler.filter((b) => !sahip.has(kimlik(b)));
  if (sahipsiz.some((b) => kimlikBilinir(kimlik(b)))) return dur('baska_sezondan_gelmis');

  const numarada = new Map(kayitlar.map((k) => [k.numara, k]));
  const hedefler = new Set(tasinan.map(({ bolum }) => bolum.number));
  const engelVar = bolumler.map((b) => numarada.get(b.number))
    .some((k) => k && !k.etkin.some((id) => yanittaki.has(id)) && (k.etkin.length || hedefler.has(k.numara)));
  if (engelVar) return dur('yuvada_yanitta_olmayan_bolum');
  return sonuc('duzeltilir', null, { yeni: sahipsiz.map((b) => b.number) });
}

/** Saklı yanıttan ya da son düzeltmenin kaynağından eski yanıt sırayı geri oynatamaz. */
function eskiYanitMi(db, diziId, sezonId, cekilmeAt) {
  if (!Number.isFinite(cekilmeAt)) return true;
  const sakli = db.prepare("SELECT max(fetched_at) at FROM payloads WHERE kaymak_id=? AND provider='trakt' AND endpoint='show_seasons'").get(diziId).at;
  if (sakli > cekilmeAt) return true;
  const son = db.prepare(`SELECT max(CAST(substr(detail, instr(detail,'kaynak=')+7) AS INTEGER)) at FROM sync_log
    WHERE event='conflict' AND detail LIKE '${ONEK}%' AND kaymak_id IN (SELECT kaymak_id FROM entities WHERE parent_id=?)`).get(sezonId).at;
  return son > cekilmeAt;
}

function planiYaz(db, plan, { sezonId, sezonNo, cekilmeAt }) {
  const simdi = Date.now();
  // Tekil indeks aynı numarada iki bölüme izin vermez: önce hepsi geçici eksi numaraya, sonra hedefe.
  const bosalt = db.prepare('UPDATE entities SET episode_number=? WHERE kaymak_id=? AND parent_id=? AND episode_number=?');
  const yerlestir = db.prepare(`UPDATE entities SET episode_number=?, title=COALESCE(?,title), updated_at=max(updated_at,?)
    WHERE kaymak_id=? AND episode_number=?`);
  const kaydet = db.prepare("INSERT INTO sync_log (at,event,kaymak_id,detail) VALUES (?,'conflict',?,?)");
  const tekSatir = (r) => { if (r.changes !== 1) throw new Error('plan kaydi degismis'); };
  for (const t of plan.tasinan) tekSatir(bosalt.run(GECICI_TABAN - t.eski, t.kaymak_id, sezonId, t.eski));
  for (const t of plan.tasinan) {
    tekSatir(yerlestir.run(t.yeni, t.ad, simdi, t.kaymak_id, GECICI_TABAN - t.eski));
    kaydet.run(simdi, t.kaymak_id, `${ONEK}S${sezonNo} E${t.eski} -> E${t.yeni} trakt:episode/${t.trakt} kaynak=${cekilmeAt}`);
  }
}

/**
 * Sezonun sırasını yanıta göre düzeltir. Açık bir işlemin içinden çağrılır.
 * Ya bütün taşımalar yazılır ya hiçbiri; hata sezonu eski hâlinde bırakır ve `sync_log`'a düşer.
 *
 * @returns {number} numarası değişen bölüm sayısı
 */
function sezonSirasiniDuzelt(db, { diziId, sezonId, sezon, ozet, cekilmeAt }) {
  // Yanıt başka dizinin sezon kimliğini taşıyabilir: o dizinin sırası bu yanıtla oynamaz.
  if (db.prepare('SELECT parent_id FROM entities WHERE kaymak_id=?').get(sezonId)?.parent_id !== diziId) return 0;
  const bul = db.prepare("SELECT 1 FROM external_ids WHERE source='trakt:episode' AND source_id=?");
  const plan = sezonPlani(sezon, sezonKayitlari(db, sezonId), ozet, (id) => !!bul.get(id));
  if (plan.durum !== 'duzeltilir' || eskiYanitMi(db, diziId, sezonId, cekilmeAt)) return 0;
  db.exec('SAVEPOINT sezon_sirasi');
  try {
    planiYaz(db, plan, { sezonId, sezonNo: sezon.number, cekilmeAt });
  } catch (error) {
    db.exec('ROLLBACK TO sezon_sirasi');
    db.exec('RELEASE sezon_sirasi');
    logSync({ event: 'error', provider: 'trakt', endpoint: 'show_seasons', kaymakId: sezonId, detail: `sezon sirasi: ${error.message}` });
    return 0;
  }
  db.exec('RELEASE sezon_sirasi');
  return plan.tasinan.length;
}

module.exports = { sezonPlani, sezonKayitlari, yanitOzeti, sezonSirasiniDuzelt };
