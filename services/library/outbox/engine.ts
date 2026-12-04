import { OUTBOX_PREFIX, validateJob, izlemeNiyetleriniTamamla, izlemeIsiTamam, type WatchedDraft, type WatchedJob, type WatchedPart, type OutboxSession } from './types';

/** M465 · Bizim sunucuya aynı anda gönderilen en çok sezon parçası. */
const KAYMAK_DALGA = 4;

type Ports = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  expand: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<number[]>;
  kaymak: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<void>;
  trakt: (job: WatchedJob, part: WatchedPart, session: OutboxSession) => Promise<void>;
  refresh: (session: OutboxSession) => Promise<void>;
  changed: (jobs: WatchedJob[], error: boolean, basarisiz: WatchedJob[]) => void;
};

/** Yaz-önce günlüğü. Tek sürücü, seri disk güncellemeleri, sabit tarih damgası. */
export function createWatchedOutbox(ports: Ports) {
  let session: OutboxSession | null = null;
  let generation = 0;
  let jobs: WatchedJob[] = [];
  let loaded = false;
  let serial = Promise.resolve();
  let flight: Promise<void> | null = null;
  let counter = 0;
  let hataliIzlemeyiTazele = false;
  const lock = <T>(work: () => Promise<T>): Promise<T> => {
    const task = serial.then(work);
    serial = task.then(() => {}, () => {});
    return task;
  };
  const valid = (s: OutboxSession, gen: number) => session === s && generation === gen;
  const save = (owner: string, list: WatchedJob[]) =>
    ports.write(OUTBOX_PREFIX + owner, JSON.stringify({ version: 1, jobs: list }));
  const pending = () => jobs.filter((job) => job.basarisiz === undefined);
  const bildir = (error = false) => ports.changed(pending(), error, jobs.filter((job) => job.basarisiz !== undefined));
  const requireSession = () => {
    if (!session || !loaded) throw new Error('İşaretleme kuyruğu için oturum henüz hazır değil.');
    return session;
  };
  const update = (s: OutboxSession, gen: number, id: string, job: WatchedJob) => lock(async () => {
    if (!valid(s, gen)) throw new Error('İşaretleme oturumu değişti.');
    const next = jobs.map((j) => j.id === id ? job : j);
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
    hataliIzlemeyiTazele = false;
    bildir();
  };
  const start = async (s: OutboxSession) => {
    stop();
    session = s;
    const gen = generation;
    // Önceki oturumun uçuşu bitmeden belirsiz Trakt POST'u tekrarlanmaz.
    await flight?.catch(() => {});
    await lock(async () => {
      const raw = await ports.read(OUTBOX_PREFIX + s.owner);
      if (!valid(s, gen)) return;
      if (raw) {
        const data = JSON.parse(raw);
        if (data.version !== 1 || !Array.isArray(data.jobs)
          || !data.jobs.every((j: WatchedJob) => validateJob(j, s.owner))) {
          throw new Error('İşaretleme günlüğü okunamadı; korunuyor, üzerine yazılmadı.');
        }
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
  const drain = (): Promise<void> => {
    if (flight) return flight;
    if (!session || !loaded || !hataliIzlemeyiTazele && pending().length === 0) return Promise.resolve();
    const s = session;
    const gen = generation;
    const run = async () => {
      try {
        while (valid(s, gen) && pending().length > 0) {
          const pendingJob = pending().find((j) => !izlemeIsiTamam(j));
          if (!pendingJob) {
            const completed = new Set(pending().map((j) => j.id));
            await ports.refresh(s);
            if (!valid(s, gen)) return;
            hataliIzlemeyiTazele = false;
            await lock(async () => {
              if (!valid(s, gen)) return;
              const next = jobs.filter((j) => !completed.has(j.id));
              await save(s.owner, next);
              if (!valid(s, gen)) return;
              jobs = next;
              bildir();
            });
            continue;
          }
          let job = JSON.parse(JSON.stringify(pendingJob)) as WatchedJob;
          try {
            for (const part of job.parts) {
              if (!valid(s, gen)) return;
              if (part.episodes === '*') {
                part.episodes = await ports.expand(job, part, s);
                if (!part.episodes.length) throw { durum: 400 };
                await update(s, gen, job.id, job);
              }
            }
            // M465 · H7: bizim yazmamız aynı damgayla tekrar güvenli (idempotent)
            // → çok sezonlu plan sezon sezon SIRAYLA değil. Ölçüm: 4 sezon ≈
            // 4 × 1,3 sn ≈ 5,6 sn bekliyordu. 🔴 İLK PARÇA TEK BAŞINA: katalogda
            // eksik varsa Worker o yazmada Pi'den çeker (`cozVeGerekirseCek`);
            // paralel yazmalar aynı eksiği görüp Pi'nin TEK kovalı oran sınırına
            // aynı anda yüklenmesin. Kalanlar en çok 4'lü dalgalarla. Her parçanın
            // kontrol noktası kendi yazması bitince diske iner; kill/replay yalnız
            // bitmemiş parçaları tekrarlar. Trakt aşağıda SIRALI kalır.
            const niyetli = izlemeNiyetleriniTamamla(job, true);
            if (niyetli !== job) {
              job = niyetli;
              await update(s, gen, job.id, job);
            }
            const bekleyen = job.parts.filter((p) => !p.kaymakDone && p.niyet !== 'toplu_temsilci');
            const kaymakYaz = async (part: WatchedPart) => {
              await ports.kaymak(job, part, s);
              part.kaymakDone = true;
              await update(s, gen, job.id, job);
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
            for (let i = 0; i < job.parts.length; i++) {
              const part = job.parts[i];
              if (!valid(s, gen)) return;
              if (job.trakt && !part.traktDone) {
                if (!valid(s, gen)) return;
                // Trakt POST idempotent DEĞİL: uçuş notu önce diske, belirsiz
                // uçuşun tekrarında adaptör geçmişi kontrol edip yalnız eksik yazar.
                const replay = !!part.traktStarted;
                part.traktStarted = true;
                await update(s, gen, job.id, job);
                if (!valid(s, gen)) return;
                await ports.trakt(job, { ...part, traktStarted: replay }, s);
                part.traktDone = true;
                await update(s, gen, job.id, job);
              }
            }
            if (!valid(s, gen)) return;
            // Hızlı bir turun bütün yazmaları biter, sonra TEK tam tazeleme.
          } catch (error) {
            if (!valid(s, gen)) return;
            const hata = error as { durum?: number; response?: { status?: number } };
            const durum = hata.response?.status ?? hata.durum;
            if (durum !== 400 && durum !== 403 && durum !== 404 && durum !== 409 && durum !== 410 && durum !== 422) throw error;
            // Son geçerli kontrol noktası, kısmi ve belirsiz ACK alan yazmaları korur.
            const kayit = jobs.find((j) => j.id === job.id) ?? pendingJob;
            await update(s, gen, job.id, { ...kayit, basarisiz: durum });
            if (valid(s, gen)) hataliIzlemeyiTazele = true;
          }
        }
        if (hataliIzlemeyiTazele && valid(s, gen)) {
          await ports.refresh(s);
          if (valid(s, gen)) {
            hataliIzlemeyiTazele = false;
            bildir();
          }
        }
      } catch (error) {
        // Oturum kapandıysa eski uçuşun sonucu yeni hesaba uygulanmaz.
        // Diskteki son checkpoint aynı sahibin sonraki girişinde sürdürülür.
        if (!valid(s, gen)) return;
        bildir(true);
        throw error;
      }
    };
    const promise = run().finally(() => { if (flight === promise) flight = null; });
    flight = promise;
    return promise;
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
  return { start, stop, enqueue, drain, retryFailed, discardFailed, current: () => session, pending };
}
