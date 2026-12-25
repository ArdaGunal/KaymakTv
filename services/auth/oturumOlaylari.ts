/**
 * v1.0.4 · Oturum olayları — İMPORTSUZ: kuyruklar ve kimlik önbelleği gibi hafif modüller de dinler.
 * `oturumDenetimi.ts` bunları yeniden dışa açar (bugünkü çağıranlar değişmez).
 */
type Dinleyici = () => void;

const dinleyiciler = { gecersiz: [] as Dinleyici[], sureDoldu: [] as Dinleyici[], disk: [] as Dinleyici[] };
let isleniyor = false;
const abone = (liste: Dinleyici[], d: Dinleyici) => {
  liste.push(d);
  return () => { const i = liste.indexOf(d); if (i >= 0) liste.splice(i, 1); };
};
const yay = (liste: Dinleyici[]) => liste.forEach((d) => {
  try { d(); } catch (e) { console.warn('[oturum] dinleyici hatası:', e); }
});

export const onHesapGecersiz = (d: Dinleyici): (() => void) => abone(dinleyiciler.gecersiz, d);
/** Ç7: Worker `neden: "sure_doldu"` dedi → işaretleri koruyan çıkış (`removeKeys("sureDoldu")`). */
export const onOturumSuresiDoldu = (d: Dinleyici): (() => void) => abone(dinleyiciler.sureDoldu, d);

/** Tek seferlik: çıkış sürerken gelen diğer 401'ler (ör. çıkışın kendi push silme isteği) yok sayılır. */
function tekCikis(liste: Dinleyici[]): void {
  if (isleniyor) return;
  isleniyor = true;
  yay(liste);
  setTimeout(() => { isleniyor = false; }, 5000);
}
export const hesapGecersizBildir = (): void => tekCikis(dinleyiciler.gecersiz);
export const oturumSuresiDolduBildir = (): void => tekCikis(dinleyiciler.sureDoldu);

/**
 * Bellekteki belge diskle uyuşmuyor olabilir (Ç7 412 · karar 5d · eski web sekmesi): `AuthContext`
 * diski yeniden okur; başka belge ya da başka hesap varsa sekme ona geçer.
 */
export const onDiskOturumuDenetle = (d: Dinleyici): (() => void) => abone(dinleyiciler.disk, d);
export const diskOturumunuDenetle = (): void => yay(dinleyiciler.disk);

/**
 * Ç7 Kenar 2: Worker 412 `sahip_uyusmuyor` dedi ya da kuyruğun sahibi belgedeki kişi değil. Kimlik
 * önbelleği atılır (`userBlocks` dinler), disk yeniden okunur: disk başka hesaba aitse sekme ona geçer.
 * İş sahibinin anahtarında kalır.
 */
const sahipDinleyicileri: Dinleyici[] = [];
export const onSahipUyusmadi = (d: Dinleyici): (() => void) => abone(sahipDinleyicileri, d);
export function sahipUyusmadi(): void {
  yay(sahipDinleyicileri);
  diskOturumunuDenetle();
}
