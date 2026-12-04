import { onOturumKusagiDegisti, oturumKusagi } from '../../../services/auth/sessionEpoch';

export type Begeni = { begendim: boolean; sayac: number | null };
type Durum = Begeni & { revision: number; bekliyor: boolean };
export type BegeniHedefi = `activity:${string}` | `comment:${string}`;

const dinleyiciler = new Set<() => void>();
const istekler = new Map<BegeniHedefi, { niyet: boolean; sira: number }>();
let durumlar: ReadonlyMap<BegeniHedefi, Durum> = new Map();
let revision = 0;
export const begenileriOku = () => durumlar;
export const begeniOkumaSurumu = () => ++revision;

export function begenilereAboneOl(dinleyici: () => void) {
  dinleyiciler.add(dinleyici);
  return () => { dinleyiciler.delete(dinleyici); };
}

function yayinla(sonuc: ReadonlyMap<BegeniHedefi, Durum>) {
  durumlar = sonuc;
  dinleyiciler.forEach((d) => d());
}

function durumuYaz(hedef: BegeniHedefi, begeni: Begeni, bekliyor: boolean) {
  const sonraki = new Map(durumlar);
  sonraki.set(hedef, { ...begeni, bekliyor, revision: ++revision });
  yayinla(sonraki);
}

onOturumKusagiDegisti(() => {
  istekler.clear();
  yayinla(new Map());
});

export function begeniOkumasiniUygula(okumaSurumu: number, kartlar: readonly {
  id: string; kartTuru?: string; isLikedByMe?: boolean; likeCount?: number;
}[], tip: 'activity' | 'comment' = 'activity') {
  let sonraki: Map<BegeniHedefi, Durum> | undefined;
  for (const kart of kartlar) {
    if ((tip === 'activity' && kart.kartTuru !== 'gonderi') || typeof kart.isLikedByMe !== 'boolean' || kart.likeCount === undefined) continue;
    const hedef: BegeniHedefi = `${tip}:${kart.id}`;
    const onceki = durumlar.get(hedef);
    if (!onceki || onceki.bekliyor || onceki.revision > okumaSurumu) continue;
    sonraki ??= new Map(durumlar);
    sonraki.set(hedef, { ...onceki, begendim: kart.isLikedByMe, sayac: kart.likeCount, revision: okumaSurumu });
  }
  if (sonraki) yayinla(sonraki);
}

const iyimser = (kesin: Begeni, niyet: boolean): Begeni => ({
  begendim: niyet,
  sayac: kesin.sayac === null ? null : Math.max(0, kesin.sayac + Number(niyet) - Number(kesin.begendim)),
});

export async function begeniyiDegistir(hedef: BegeniHedefi, ilk: Begeni, yaz: (niyet: boolean) => Promise<Begeni>) {
  const epoch = oturumKusagi();
  const onceki = durumlar.get(hedef);
  const eldeki = onceki ?? ilk;
  const devamEden = istekler.get(hedef);
  if (devamEden) {
    devamEden.niyet = !devamEden.niyet;
    devamEden.sira++;
    durumuYaz(hedef, iyimser(eldeki, devamEden.niyet), true);
    return;
  }

  let kesin: Begeni = eldeki;
  let onaylandi = false;
  const istek = { niyet: !eldeki.begendim, sira: 0 };
  const guncel = () => epoch === oturumKusagi() && istekler.get(hedef) === istek;
  istekler.set(hedef, istek);
  durumuYaz(hedef, iyimser(kesin, istek.niyet), true);
  try {
    while (guncel()) {
      const { sira, niyet } = istek;
      try {
        kesin = await yaz(niyet);
        onaylandi = true;
      } catch (hata) {
        if (!guncel()) return;
        if (sira === istek.sira) throw hata;
      }
      if (!guncel()) return;
      if (sira === istek.sira || kesin.sayac === null) break;
      durumuYaz(hedef, iyimser(kesin, istek.niyet), true);
    }
  } finally {
    if (guncel()) {
      istekler.delete(hedef);
      if (onaylandi) durumuYaz(hedef, kesin, false);
      else {
        const sonraki = new Map(durumlar);
        if (onceki) sonraki.set(hedef, onceki);
        else sonraki.delete(hedef);
        yayinla(sonraki);
      }
    }
  }
  return epoch === oturumKusagi() ? kesin : undefined;
}
