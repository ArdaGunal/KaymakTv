import { OUTBOX_PREFIX, validateJob, izlemeNiyetleriniTamamla, izlemeIsiTamam, kaymakaYazildi, traktEklemesiniDusur, isHedefte,
  type WatchedDraft, type WatchedJob, type WatchedPart, type OutboxSession, type SurenSilme, type TraktHedefi } from './types';

/** M465 · Bizim sunucuya aynı anda gönderilen en çok sezon parçası. */
const KAYMAK_DALGA = 4;
/** Aynı istekle düzelmeyecek yanıtlar: iş «gönderilemedi» olur, kuyruk sürer. */
const KALICI = new Set([400, 403, 404, 409, 410, 422]);
class KatalogBekliyor extends Error {
  constructor(public neden: unknown) { super('Sezon kataloğu okunamadı.'); }
}

type Ports = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  expand: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<number[]>;
  kaymak: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<void>;
  trakt: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<void>;
  refresh: (session: OutboxSession) => Promise<void>;
  /** `jobs`: KaymakTV'ye henüz yazılıp okunmamışlar. `traktBekleyen`: yalnız Trakt adımı kalan iş sayısı. */
  changed: (jobs: WatchedJob[], error: boolean, basarisiz: WatchedJob[], traktBekleyen: number) => void;
};

/** Yaz-önce günlüğü. İki şerit (KaymakTV, Trakt), her biri tek uçuş; seri disk güncellemeleri, sabit tarih damgası. */
export function createWatchedOutbox(ports: Ports) {
  let session: OutboxSession | null = null;
  let generation = 0;
  let jobs: WatchedJob[] = [];
  let loaded = false;
  let serial = Promise.resolve();
  let kaymakUcusu: Promise<void> | null = null;
  let traktUcusu: { gen: number; sonuc: Promise<void> } | null = null;
  let traktDuragi = 0;
  let kilit: unknown;
  let counter = 0;
  let hataliIzlemeyiTazele = false;
  /** İş olmasa da istenen tam okumalar (`oku`). */
  const okuyacaklar = new Set<(okundu: boolean) => void>();
  /** Oturum yeniden başlasa da (erişim yenilendi) durur; silme bitince ya da hesap değişince kalkar. */
  const silmeler = new Set<SurenSilme>();
  const lock = <T>(work: () => Promise<T>): Promise<T> => {
    const task = serial.then(work);
    serial = task.then(() => {}, () => {});
    return task;
  };
  const valid = (s: OutboxSession, gen: number) => session === s && generation === gen;
  const save = (owner: string, list: WatchedJob[]) =>
    ports.write(OUTBOX_PREFIX + owner, JSON.stringify({ version: 1, jobs: list, ...(kilit ? { traktKilidi: kilit } : {}) }));
  const pending = () => jobs.filter((job) => job.basarisiz === undefined);
  /** Ekranda bekleyen: KaymakTV'ye yazılıp geri okunmamış. */
  const ekranda = () => pending().filter((job) => !job.okundu);
  /** İçeriği şu an siliniyor: Trakt eklemesi silmeden önce yazılıp onunla silinmesin. */
  const silmeSuruyor = (job: WatchedJob) => [...silmeler].some((x) => x.owner === job.owner && isHedefte(job, x.hedef));
  /** Trakt adımı, KaymakTV'ye yazılmış her iş için; sunucu okuması düşse de Trakt yazımı bekletilmez. */
  const traktaGidecek = () => session?.trakt
    ? pending().filter((job) => kaymakaYazildi(job) && !izlemeIsiTamam(job) && !silmeSuruyor(job)) : [];
  const bildir = (error = false) =>
    ports.changed(ekranda(), error, jobs.filter((job) => job.basarisiz !== undefined),
      pending().filter((job) => job.okundu).length);
  const requireSession = () => {
    if (!session || !loaded) throw new Error('İşaretleme kuyruğu için oturum henüz hazır değil.');
    return session;
  };
  const update = (s: OutboxSession, gen: number, id: string, degistir: (job: WatchedJob) => WatchedJob | null) => lock(async () => {
    if (!valid(s, gen)) throw new Error('İşaretleme oturumu değişti.');
    const next = jobs.flatMap((j) => j.id === id ? degistir(j) ?? [] : [j]);
    await save(s.owner, next);
    if (!valid(s, gen)) throw new Error('İşaretleme oturumu değişti.');
    jobs = next;
    bildir();
  });

  const stop = () => {
    generation++;
    session = null;
    loaded = false;
    jobs = [];
    kilit = undefined;
    hataliIzlemeyiTazele = false;
    bildir();
  };
  const start = async (s: OutboxSession) => {
    stop();
    session = s;
    const gen = generation;
    // Önceki oturumun yazımı bitmeden aynı iş yeniden gönderilmez (Trakt'ınkini `traktaYaz` bekler).
    await kaymakUcusu?.catch(() => {});
    await lock(async () => {
      const raw = await ports.read(OUTBOX_PREFIX + s.owner);
      if (!valid(s, gen)) return;
      if (raw) {
        const data = JSON.parse(raw);
        if (data.version !== 1 || !Array.isArray(data.jobs)
          || !data.jobs.every((j: WatchedJob) => validateJob(j, s.owner))) {
          throw new Error('İşaretleme günlüğü okunamadı; korunuyor, üzerine yazılmadı.');
        }
        kilit = data.traktKilidi;
        jobs = data.jobs.map((job: WatchedJob) => izlemeNiyetleriniTamamla(job, true));
        if (jobs.some((job, i) => job !== data.jobs[i])) await save(s.owner, jobs);
        if (!valid(s, gen)) return;
      }
      loaded = true;
      bildir();
    });
  };
  const enqueue = async (draft: WatchedDraft) => {
    const s = requireSession();
    const gen = generation;
    const job: WatchedJob = { ...izlemeNiyetleriniTamamla(draft, false), id: `${Date.now()}-${++counter}-${Math.random().toString(36).slice(2)}`, owner: s.owner, trakt: s.trakt };
    if (!validateJob(job, s.owner)) throw new Error('Geçersiz işaretleme işlemi.');
    await lock(async () => {
      if (!valid(s, gen)) throw new Error('İşaretleme oturumu değişti.');
      const next = [...jobs, job];
      // setItem tamamlanmadan başarı/iyimser tik ve ağ yazması YOK.
      await save(s.owner, next);
      if (!valid(s, gen)) throw new Error('İşaretleme oturumu değişti.');
      jobs = next;
      bildir();
    });
    return job;
  };
  /** Kesin ret: iş işaretlenir, kuyruk sürer. Döner: işaretlendi mi. */
  const kaliciHata = async (s: OutboxSession, gen: number, id: string, error: unknown) => {
    const hata = error as { durum?: number; response?: { status?: number } };
    const durum = hata.response?.status ?? hata.durum;
    if (!durum || !KALICI.has(durum)) return false;
    // Son geçerli kontrol noktası, kısmi ve belirsiz ACK alan yazmaları korur.
    await update(s, gen, id, (job) => ({ ...job, basarisiz: durum }));
    return true;
  };

  /** Bir işin KaymakTV yazımı. `false` = sezon kataloğu şu an okunamadı, yazıma geçilmedi. */
  const isiYaz = async (s: OutboxSession, gen: number, ilk: WatchedJob) => {
    let job = JSON.parse(JSON.stringify(ilk)) as WatchedJob;
    const kaydet = () => update(s, gen, job.id, () => job);
    for (const part of job.parts) {
      if (part.episodes !== '*') continue;
      try {
        part.episodes = await ports.expand(job, part, s);
      } catch (error) {
        const durum = (error as { response?: { status?: number } })?.response?.status;
        throw durum && KALICI.has(durum) ? error : new KatalogBekliyor(error);
      }
      if (!part.episodes.length) throw { durum: 400 };
      await kaydet();
    }
    // M465 · H7: bizim yazmamız aynı damgayla tekrar güvenli (idempotent)
    // → çok sezonlu plan sezon sezon SIRAYLA değil. Ölçüm: 4 sezon ≈
    // 4 × 1,3 sn ≈ 5,6 sn bekliyordu. 🔴 İLK PARÇA TEK BAŞINA: katalogda
    // eksik varsa Worker o yazmada Pi'den çeker (`cozVeGerekirseCek`);
    // paralel yazmalar aynı eksiği görüp Pi'nin TEK kovalı oran sınırına
    // aynı anda yüklenmesin. Kalanlar en çok 4'lü dalgalarla. Her parçanın
    // kontrol noktası kendi yazması bitince diske iner; kill/replay yalnız
    // bitmemiş parçaları tekrarlar.
    const niyetli = izlemeNiyetleriniTamamla(job, true);
    if (niyetli !== job) {
      job = niyetli;
      await kaydet();
    }
    const bekleyen = job.parts.filter((p) => !p.kaymakDone && p.niyet !== 'toplu_temsilci');
    const kaymakYaz = async (part: WatchedPart) => {
      await ports.kaymak(job, part, s);
      part.kaymakDone = true;
      await kaydet();
    };
    if (bekleyen.length > 0) await kaymakYaz(bekleyen[0]);
    for (let i = 1; i < bekleyen.length; i += KAYMAK_DALGA) {
      if (!valid(s, gen)) return;
      const dalga = await Promise.allSettled(bekleyen.slice(i, i + KAYMAK_DALGA).map(kaymakYaz));
      const hata = dalga.find((sonuc) => sonuc.status === 'rejected');
      if (hata?.status === 'rejected') throw hata.reason;
    }
    for (const part of job.parts) {
      if (!valid(s, gen)) return;
      if (!part.kaymakDone && part.niyet === 'toplu_temsilci') await kaymakYaz(part);
    }
  };

  /** Tek tam okuma: teyitli işler ekrandan düşer; Trakt adımı kalan iş `okundu` olarak bekler. */
  const okuVeDus = async (s: OutboxSession, gen: number) => {
    const teyitli = new Set(pending().filter((j) => !j.okundu && kaymakaYazildi(j)).map((j) => j.id));
    await ports.refresh(s);
    await lock(async () => {
      if (!valid(s, gen)) return;
      const next = jobs.flatMap((j) => !teyitli.has(j.id) ? [j] : izlemeIsiTamam(j) ? [] : [{ ...j, okundu: true }]);
      if (teyitli.size) await save(s.owner, next);
      if (!valid(s, gen)) return;
      hataliIzlemeyiTazele = false;
      jobs = next;
      bildir();
    });
  };

  /**
   * 1. şerit · bütün işlerin KaymakTV yazımı + tek tam okuma (P2/Q1). Trakt'ı beklemez.
   * Tek uçuş: eşzamanlı çağrılar aynı sözü paylaşır.
   */
  const kaymakaYaz = (): Promise<void> => {
    if (kaymakUcusu) return kaymakUcusu;
    if (!session || !loaded || !hataliIzlemeyiTazele && !okuyacaklar.size && !ekranda().length) return Promise.resolve();
    const s = session;
    const gen = generation;
    const run = async () => {
      const katalogsuz = new Map<string, unknown>();
      try {
        while (valid(s, gen)) {
          const job = ekranda().find((j) => !kaymakaYazildi(j) && !katalogsuz.has(j.id));
          if (job) {
            try {
              await isiYaz(s, gen, job);
            } catch (error) {
              if (!valid(s, gen)) return;
              // Sezon kataloğu okunamayan iş arkadakileri durdurmaz; turun sonunda hata olarak döner.
              if (error instanceof KatalogBekliyor) katalogsuz.set(job.id, error.neden);
              else if (await kaliciHata(s, gen, job.id, error)) hataliIzlemeyiTazele = true;
              else throw error;
            }
            continue;
          }
          const isIcin = hataliIzlemeyiTazele || ekranda().some(kaymakaYazildi);
          const isteyenler = [...okuyacaklar]; // yalnız kendinden SONRA başlayan okuma sayılır
          if (!isIcin && !isteyenler.length) break;
          okuyacaklar.clear();
          try {
            await okuVeDus(s, gen);
            isteyenler.forEach((bitti) => bitti(true));
          } catch (error) {
            isteyenler.forEach((bitti) => bitti(false));
            // Yalnız istek içinse kuyruk hatası değildir: şerit beklemeye geçip sonraki işareti geciktirmesin.
            if (isIcin) throw error;
          }
        }
        if (valid(s, gen) && katalogsuz.size) throw katalogsuz.values().next().value;
      } catch (error) {
        // Oturum kapandıysa eski uçuşun sonucu yeni hesaba uygulanmaz.
        // Diskteki son checkpoint aynı sahibin sonraki girişinde sürdürülür.
        if (!valid(s, gen)) return;
        bildir(true);
        throw error;
      }
    };
    const promise = run().finally(() => { if (kaymakUcusu === promise) kaymakUcusu = null; });
    kaymakUcusu = promise;
    return promise;
  };

  /** Kuyrukta iş olmasa da tam okuma; okunamadıysa ya da oturum kapandıysa `false`. */
  const oku = async (): Promise<boolean> => {
    let sonuc: boolean | undefined;
    const bitti = (okundu: boolean) => { sonuc = okundu; };
    okuyacaklar.add(bitti);
    try {
      while (sonuc === undefined && session && loaded) await kaymakaYaz();
    } catch { /* yazım hatası şeridindir */ } finally { okuyacaklar.delete(bitti); }
    return sonuc === true;
  };

  /** 2. şerit · KaymakTV'ye yazılmış işlerin Trakt yazımı; sıralı (Trakt POST'u idempotent değil). */
  const traktaYaz = (): Promise<void> => {
    if (traktUcusu?.gen === generation) return traktUcusu.sonuc;
    if (!session?.trakt || !loaded || !traktaGidecek().length) return Promise.resolve();
    const s = session;
    const gen = generation;
    const onceki = traktUcusu?.sonuc;
    const run = async () => {
      // Önceki oturumun uçuşu bitmeden belirsiz Trakt POST'u tekrarlanmaz.
      await onceki?.catch(() => {});
      while (valid(s, gen) && !traktDuragi) {
        const job = traktaGidecek()[0];
        if (!job) return;
        const i = job.parts.findIndex((p) => !p.traktDone);
        const parca = (yama: Partial<WatchedPart>) => update(s, gen, job.id, (j) => {
          const yeni = { ...j, parts: j.parts.map((p, k) => k === i ? { ...p, ...yama } : p) };
          return yeni.okundu && izlemeIsiTamam(yeni) ? null : yeni; // son parça: iş aynı disk yazımında düşer
        });
        try {
          // Uçuş notu önce diske; belirsiz uçuşun tekrarında adaptör geçmişi kontrol edip yalnız eksik yazar.
          await parca({ traktStarted: true });
          if (!valid(s, gen)) return;
          await ports.trakt(job, { ...job.parts[i], traktStarted: !!job.parts[i].traktStarted }, s);
          await parca({ traktDone: true });
        } catch (error) {
          if (!valid(s, gen)) return;
          if (!await kaliciHata(s, gen, job.id, error)) throw error;
        }
      }
    };
    const ucus = { gen, sonuc: run().finally(() => { if (traktUcusu === ucus) traktUcusu = null; }) };
    traktUcusu = ucus;
    return ucus.sonuc;
  };

  /** KaymakTV silmesi gönderilmeden hemen önce (kuyruk boşalmış olmalı). `silmeyiBitir` MUTLAKA çağrılır. */
  const silmeyeBasla = (hedef: TraktHedefi): SurenSilme => {
    const { owner } = requireSession();
    const silme = { owner, hedef, kapsanan: new Set(jobs.filter((j) => j.parts.some((p) => p.kaymakDone)).map((j) => j.id)) };
    silmeler.add(silme);
    return silme;
  };
  const silmeyiBitir = (silme: SurenSilme) => { silmeler.delete(silme); };
  const silmeleriBirak = () => silmeler.clear();

  /** Kaldırılan izlemenin bekleyen Trakt eklemesi: yoldaki POST biter, sonra düşer (çağıran Trakt'tan da siler). */
  const traktiDusur = async ({ owner, hedef, kapsanan }: SurenSilme, watchedAt?: string) => {
    if (!session || !loaded || session.owner !== owner) return;
    const s = session;
    const gen = generation;
    traktDuragi++;
    try {
      await traktUcusu?.sonuc.catch(() => {});
      await lock(async () => {
        if (!valid(s, gen)) return;
        const next = traktEklemesiniDusur(jobs, { ...hedef, watchedAt }, kapsanan);
        if (next === jobs) return;
        await save(s.owner, next);
        if (!valid(s, gen)) return;
        jobs = next;
        bildir();
      });
    } finally {
      traktDuragi--;
    }
  };

  /** Trakt kilidi kuyrukla aynı kayıtta: uygulama kapanınca sıfırlanmaz, çıkışta kuyrukla birlikte silinir. */
  const kilidiYaz = (yeni: unknown) => {
    const s = requireSession();
    const gen = generation;
    return lock(async () => {
      if (!valid(s, gen) || (kilit ?? null) === (yeni ?? null)) return;
      kilit = yeni ?? undefined;
      await save(s.owner, jobs);
    });
  };
  const retryFailed = async () => {
    const s = requireSession();
    const gen = generation;
    await lock(async () => {
      if (!valid(s, gen) || !jobs.some((j) => j.basarisiz !== undefined)) return;
      const next = jobs.map(({ basarisiz, ...job }) => job);
      await save(s.owner, next);
      if (!valid(s, gen)) return;
      jobs = next;
      bildir();
    });
  };
  const discardFailed = (ids: readonly string[]) => {
    const s = requireSession();
    const gen = generation;
    const secilenler = new Set(ids);
    return lock(async () => {
      if (!valid(s, gen)) return;
      const next = jobs.filter((job) => job.basarisiz === undefined || !secilenler.has(job.id));
      if (next.length === jobs.length) return;
      await save(s.owner, next);
      if (!valid(s, gen)) return;
      jobs = next;
      bildir();
    });
  };
  return { start, stop, enqueue, kaymakaYaz, traktaYaz, silmeyeBasla, silmeyiBitir, silmeleriBirak, traktiDusur, retryFailed, discardFailed, oku,
    /** KaymakTV'ye yazılmamış iş kalmadı (Trakt şeridi ancak o zaman başlar). */
    yazimBitti: () => pending().every(kaymakaYazildi), kilit: () => kilit, kilidiYaz, current: () => session, pending: ekranda };
}
