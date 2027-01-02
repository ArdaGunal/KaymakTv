// Trakt bir bölümün TMDB kimliğini değiştirdiğinde eski kimlik de etkin kalıyordu.
// Bu çift kayıt yedek sınamasını düşürüyordu.
// Eski TVDB/IMDb kimlikleri, dışarıdan içe aktarılan eski dosyaları eşleştirmek için etkin kalır.
const sorgular = new WeakMap();

function digerTmdbKimlikleriniEmekliEt(db, kaymakId, kaynak, gelen, simdi) {
  if (kaynak !== 'tmdb:season' && kaynak !== 'tmdb:episode') return;

  let sorgu = sorgular.get(db);
  if (!sorgu) {
    sorgu = {
      // Günlük için değişen kimlikleri aynı sorgudan al.
      emekliEt: db.prepare(`
        UPDATE external_ids SET retired_at = ?, last_seen_at = ?
        WHERE kaymak_id = ? AND source = ? AND source_id <> ? AND retired_at IS NULL
        RETURNING source_id
      `),
      gunlukYaz: db.prepare(
        'INSERT INTO sync_log (at, event, kaymak_id, detail) VALUES (?, ?, ?, ?)'
      ),
    };
    sorgular.set(db, sorgu);
  }

  const emekliler = sorgu.emekliEt.all(simdi, simdi, kaymakId, kaynak, gelen);
  if (!emekliler.length) return;

  sorgu.gunlukYaz.run(
    simdi,
    'conflict',
    kaymakId,
    `KIMLIK_DEGISIMI: ${kaynak} | emekli: ${emekliler.map((e) => e.source_id).join(', ')} | gelen: ${gelen}`
  );
}

module.exports = { digerTmdbKimlikleriniEmekliEt };
