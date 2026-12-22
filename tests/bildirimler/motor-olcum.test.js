// 104b · GNL ölçüm logu eki (MOTOR_TASARIM.md 9. sürüm §3.11, K-66/K-67): her başlayan tur için tek
// `[Bildirim] tur …` satırı; yalnız toplam sayılar, kimlik yok.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DAKIKA } = require('../../server/bildirim/ayar');
const { motoruBaslat, motoruDurdur } = require('../../server/bildirim');

const BAS = Date.parse('2026-11-22T12:00:00Z');
const tarih = '2026-11-22T12:15:00.000Z';
const icerik = { tur: 'show', trakt_id: 1, sezon: 2, bolum: 3, tarih, durum: 'kesin',
  an_turu: 'kesin', takvim_rev: 10, kimlik: 'show:1:2:3', olay_id: null };
const bilinmeyen = { ...icerik, trakt_id: 2, kimlik: 'show:2:2:3' };
const plan = (ek = {}) => ({
  kategori: 'bolum_yakinda', zaman_dilimi: 'UTC', kutu_an: new Date(BAS).toISOString(),
  planlanan_an: new Date(BAS).toISOString(), push_son_an: '2026-11-22T12:45:00.000Z', yakin_son: tarih,
  beklenen_rev: 10, icerikler: [icerik], birimler: [{ baslik: 'Dizi', sezon: 2, bolum: 3, icerikler: [icerik] }], ...ek,
});
const aday = (id, ek = {}) => ({ id, plan_surumu: 1, plan: plan(ek), gonderilebilir: true, kutu_id: 'kutu-' + id,
  zaman_dilimi: 'UTC', dil: 'tr', tercihler: { tumu: true, yayin: true } });
const bosSayfa = { satirlar: [], sonraki: null };
// planla satırı AC-KALMA §4/§8 alanlarını taşır (grup 12); gonder satırı değişmedi.
const TUR = /^\[Bildirim\] tur ad=(planla|gonder) bas=(\S+) sure=(\d+) sonuc=(tamam|bos|hata|kilitsiz|durdu) atlanan=(\d+)( sayfa=(\d+) takvim_belirsiz=(\d+) takvim_belirsiz_gecmis=(\d+))?( islenen=\d+ ertelenen=\d+ soguma=\d+ tek_okuma=\d+ tek_okuma_dusme=\d+ tek_okuma_butce=\d+ tek_okuma_ms_encok=\d+ toplam_son=\d+)? ic_hata=(\d+) deneme=(\d)$/;

function motorKur(t, worker, { kilit = true, gonder = true } = {}) {
  let an = BAS;
  const ortam = {
    MOTOR_PLANLA: '1', MOTOR_GONDER: gonder ? '1' : '0', MOTOR_SIR: 'm'.repeat(32), ICPUSH_SIR: 'p'.repeat(32),
    EXPO_PUBLIC_KAYMAK_WORKER_URL: 'https://worker.invalid',
  };
  const araliklar = new Map();
  const bekleyenler = new Set();
  const loglar = [];
  const uyarilar = [];
  motoruBaslat({
    ortam, saat: () => an, istemci: () => worker,
    takvimOku: () => new Map([['show:1', { ...icerik, aynalanan_rev: 10, baslik: 'Dizi', satirlar: [icerik] }]]),
    durumAc: () => (kilit ? { baslangic: BAS - DAKIKA, kapat() {} } : null),
    aralik: (calis, ms) => araliklar.set(ms, calis), ilk: () => {}, aralikSil: () => {},
    zamanAsimi: (calis, ms) => { const z = { calis, an: an + ms }; bekleyenler.add(z); return z; },
    zamanAsimiSil: (z) => bekleyenler.delete(z),
    gunluk: { log: (s) => loglar.push(s), warn: (s) => uyarilar.push(s) },
  });
  t.after(motoruDurdur);
  const turlar = () => loglar.filter((s) => s.startsWith('[Bildirim] tur ')).map((s) => {
    const m = s.match(TUR);
    assert.ok(m, 'tur satırı biçimi: ' + s);
    return { ad: m[1], bas: m[2], sure: +m[3], sonuc: m[4], atlanan: +m[5], sayfa: m[7] && +m[7],
      takvim_belirsiz: m[8] && +m[8], takvim_belirsiz_gecmis: m[9] && +m[9], planlaAlanlari: m[10], ic_hata: +m[11], deneme: +m[12], satir: s };
  });
  return {
    ortam, loglar, uyarilar, turlar, bekleyenler,
    planla: araliklar.get(15 * DAKIKA), gonder: araliklar.get(DAKIKA),
    ilerle: (ms) => { an += ms; },
    async zamanAsimlari(ms) {
      an += ms;
      for (const z of [...bekleyenler]) if (z.an <= an) { bekleyenler.delete(z); await z.calis(); }
    },
  };
}

const planYazildi = { durum: 'uygulandi', eklenen: 1, degisen: 0, ayni: 0, iptal: 0, duzeltme: 0 };
const planGirdisi = (kullanicilar) => ({
  satirlar: kullanicilar.map((user_id) => ({ user_id, goruntu: 'v', takip: [], onceki: [], izlenen: [], olaylar: [] })),
  sonraki: null,
});

test('tur satırı beş sonuçta yazılır; bas/sure/deneme doğru, mevcut planla satırı korunur', async (t) => {
  let girdi = planGirdisi([]);
  const worker = {
    planGirdisi: async () => girdi, planYaz: async () => planYazildi,
    gonderimAdaylari: async () => bosSayfa,
  };
  const m = motorKur(t, worker);
  await m.planla(); // boş sayfa: sayaçlar 0 → bos
  girdi = planGirdisi(['u1']);
  m.ilerle(5);
  await m.planla(); // bir kullanıcı → tamam
  const [bos, tamam] = m.turlar();
  assert.deepEqual([bos.sonuc, tamam.sonuc], ['bos', 'tamam']);
  assert.equal(bos.bas, '2026-11-22T12:00:00.000Z');
  assert.equal(tamam.bas, '2026-11-22T12:00:00.005Z');
  assert.equal(bos.sayfa, undefined); // planla satırında gönderim alanları yok
  assert.equal(m.loglar.filter((s) => s.startsWith('[Bildirim] planla {')).length, 2);

  // hata: dış .catch; mevcut uyarı satırı aynen kalır, 30 sn sonraki yeniden deneme deneme=2 ile kendi satırını alır.
  worker.planGirdisi = async () => { m.ilerle(40); throw Object.assign(new Error('x'), { status: 502, uc: 'planGirdisi' }); };
  await m.planla();
  // AC-KALMA §2: düşen sayfa tekli okunur (2 × 40 ms); tekli de düşünce tur kesilir ve UYARI satırı yazılır.
  assert.match(m.uyarilar.at(-2), /^\[Bildirim\] planla http_502 uc=planGirdisi sure=80 deneme=1 neden=-$/);
  assert.equal(m.uyarilar.at(-1), '[Bildirim] UYARI planla tek_okuma_dusme=1');
  assert.deepEqual(m.turlar().at(-1), { ...m.turlar().at(-1), sonuc: 'hata', sure: 80, deneme: 1 });
  worker.planGirdisi = async () => planGirdisi([]);
  await m.zamanAsimlari(30_000);
  assert.deepEqual([m.turlar().at(-1).sonuc, m.turlar().at(-1).deneme], ['bos', 2]);

  // gonder boş tur: sayfa=1 (boş son sayfa okunan bir sayfadır), takvim 0.
  await m.gonder();
  const g = m.turlar().at(-1);
  assert.deepEqual([g.ad, g.sonuc, g.sayfa, g.takvim_belirsiz, g.takvim_belirsiz_gecmis, g.ic_hata], ['gonder', 'bos', 1, 0, 0, 0]);
});

test('kilitsiz ve durdu (tur başlamadan ve tur içinde) ayrı yazılır', async (t) => {
  const kilitsiz = motorKur(t, { gonderimAdaylari: async () => bosSayfa }, { kilit: false });
  await kilitsiz.gonder();
  assert.equal(kilitsiz.turlar().at(-1).sonuc, 'kilitsiz');
  await motoruDurdur();

  let m;
  const worker = { gonderimAdaylari: async () => { m.ortam.MOTOR_GONDER = '0'; return bosSayfa; } };
  m = motorKur(t, worker);
  await m.gonder(); // tur içinde kapı kapandı
  assert.equal(m.turlar().at(-1).sonuc, 'durdu');
  m.ortam.MOTOR_GONDER = '1';
  worker.gonderimAdaylari = async () => assert.fail('başlamamalı');
  const ucus = m.gonder();
  m.ortam.MOTOR_GONDER = '0'; // calis() geçti, uçuşun ilk adımından önce kapandı (index.js :66)
  await ucus;
  assert.equal(m.turlar().at(-1).sonuc, 'durdu');
  assert.equal(m.turlar().length, 2);
});

test('çakışan tetik atlanan sayılır, sonraki satırda görünüp sıfırlanır; dur() ve yeniden deneme beklemesi sayılmaz', async (t) => {
  const bekle = Promise.withResolvers();
  let ilk = true;
  const worker = {
    planGirdisi: async () => { throw Object.assign(new Error('x'), { status: 502, uc: 'planGirdisi' }); },
    gonderimAdaylari: async () => { if (ilk) { ilk = false; await bekle.promise; } return bosSayfa; },
  };
  const m = motorKur(t, worker);
  const ucus = m.gonder();
  // Uçuş sürerken iki tetik: ikisi de aynı uçuşu döndürür, tur başlatmaz.
  assert.equal(m.gonder(), ucus);
  assert.equal(m.gonder(), ucus);
  assert.equal(m.turlar().length, 0);
  bekle.resolve();
  await ucus;
  assert.equal(m.turlar().at(-1).atlanan, 2);
  await m.gonder();
  assert.equal(m.turlar().at(-1).atlanan, 0);

  // dur(): kapı kapalıyken gelen tetik sayılmaz ve satır yazmaz.
  m.ortam.MOTOR_GONDER = '0';
  await m.gonder();
  m.ortam.MOTOR_GONDER = '1';
  await m.gonder();
  assert.equal(m.turlar().at(-1).atlanan, 0);
  assert.equal(m.turlar().length, 3);

  // planla yeniden deneme beklemesi (:63) sayılmaz.
  await m.planla();
  assert.equal(m.bekleyenler.size, 1);
  await m.planla();
  worker.planGirdisi = async () => planGirdisi([]);
  await m.zamanAsimlari(30_000);
  const planlar = m.turlar().filter((x) => x.ad === 'planla');
  assert.deepEqual(planlar.map((x) => [x.sonuc, x.atlanan, x.deneme]), [['hata', 0, 1], ['bos', 0, 2]]);
});

test('takvim_belirsiz toplamları; mevcut gonder satırı yalnız yeni alanlarla genişler; kimlik yok', async (t) => {
  const yollar = [];
  const worker = {
    gonderimAdaylari: async () => ({ satirlar: [
      aday('teslim-gelecek', { icerikler: [bilinmeyen] }),
      aday('teslim-gecmis', { icerikler: [bilinmeyen], push_son_an: '2026-11-22T11:00:00.000Z' }),
      aday('teslim-gecerli'),
    ], sonraki: null }),
    teslim: async (girdi) => { yollar.push(girdi.id); return { durum: 'uygulandi', gonderim_idler: ['niyet-1'] }; },
    push: async ({ gonderim_idler }) => ({ sonuclar: gonderim_idler.map((id) => ({ id, durum: 'kabul_edildi' })) }),
  };
  const m = motorKur(t, worker);
  await m.gonder();
  assert.deepEqual(yollar, ['teslim-gecerli']); // belirsizler Worker'a gitmez (karar değişmedi)
  const tur = m.turlar().at(-1);
  assert.deepEqual([tur.sonuc, tur.sayfa, tur.takvim_belirsiz, tur.takvim_belirsiz_gecmis, tur.ic_hata], ['tamam', 1, 2, 1, 0]);
  const json = m.loglar.find((s) => s.startsWith('[Bildirim] gonder {'));
  assert.deepEqual(JSON.parse(json.slice(json.indexOf('{'))), {
    kutu: 0, istek: 1, iptal: 0, cakisma: 0, hata: 0, sayfa: 1, takvim_belirsiz: 2, takvim_belirsiz_gecmis: 1,
  });
  for (const s of m.loglar.filter((x) => x.startsWith('[Bildirim] tur '))) {
    for (const yasak of ['teslim-', 'niyet-', 'kutu-', 'show:', 'p'.repeat(32), 'm'.repeat(32)]) assert.ok(!s.includes(yasak), s);
  }
});

test('dış hata sonraki sayfada: hata satırı o ana kadarki kısmi toplamları taşır; kimlik yok (Codex kod denetimi 1/5)', async (t) => {
  let cagri = 0;
  const worker = {
    gonderimAdaylari: async () => {
      cagri++;
      if (cagri === 1) return { satirlar: [
        aday('teslim-gelecek', { icerikler: [bilinmeyen] }),
        aday('teslim-gecmis', { icerikler: [bilinmeyen], push_son_an: '2026-11-22T11:00:00.000Z' }),
        aday('teslim-gecerli'),
      ], sonraki: 'imlec-2' };
      throw Object.assign(new Error('x'), { status: 502, uc: 'gonderimAdaylari' });
    },
    teslim: async () => { throw new Error('ic'); }, // aday düzeyinde iç hata → ic_hata
    push: async () => ({ sonuclar: [] }),
  };
  const m = motorKur(t, worker);
  await m.gonder();
  assert.equal(cagri, 2);
  assert.match(m.uyarilar.at(-1), /^\[Bildirim\] gonder http_502 uc=gonderimAdaylari /);
  const tur = m.turlar().at(-1);
  assert.deepEqual([tur.ad, tur.sonuc, tur.sayfa, tur.takvim_belirsiz, tur.takvim_belirsiz_gecmis, tur.ic_hata],
    ['gonder', 'hata', 1, 2, 1, 1]);
  for (const yasak of ['teslim-', 'imlec', 'kutu-', 'show:']) assert.ok(!tur.satir.includes(yasak), tur.satir);
  // İlk sayfada hata: kısmi toplam sıfır, satır yine yazılır.
  cagri = 1;
  await m.gonder();
  assert.deepEqual([m.turlar().at(-1).sonuc, m.turlar().at(-1).sayfa, m.turlar().at(-1).ic_hata], ['hata', 0, 0]);
});
