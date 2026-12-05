type Dinleyici = () => void;

let kusak = 0;
const kusakDinleyicileri = new Set<Dinleyici>();
export const oturumKusagi = (): number => kusak;
/** Senkron — `removeKeys`in ilk satırı; ondan sonra çözülen eski istekler hiçbir şey yazmaz. */
export function oturumKusaginiIlerlet(): number {
  kusak++;
  for (const dinleyici of kusakDinleyicileri) {
    try { dinleyici(); }
    catch (error) { console.warn("[Oturum] Kuşak dinleyicisi sıfırlanamadı:", error); }
  }
  return kusak;
}

export function onOturumKusagiDegisti(dinleyici: Dinleyici): () => void {
  kusakDinleyicileri.add(dinleyici);
  return () => { kusakDinleyicileri.delete(dinleyici); };
}


export function oturumKorumasiniAl(baslangic = kusak): (() => boolean) & { dogrula: () => void } {
  const guncel = () => baslangic === kusak;
  return Object.assign(guncel, {
    dogrula: () => {
      if (!guncel()) throw Object.assign(new Error("Oturum değişti."), { code: "ERR_CANCELED" });
    },
  });
}

let diskSirasi: Promise<unknown> = Promise.resolve();

/** Oturum anahtarlarına yazma ve çıkış temizliği aynı sırada çalışır. */
export function oturumDiskIsi<T>(is: () => Promise<T>): Promise<T> {
  const sonuc = diskSirasi.then(is);
  diskSirasi = sonuc.catch(() => {});
  return sonuc;
}
