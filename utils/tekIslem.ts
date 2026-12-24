// Aynı yapımda aynı düğmeye art arda basma koruması (takip, bırak/devam, favori).
// Ekran ilk basışta iyimser döndüğü için ikinci basış TERS işlem olurdu: «ekle» bitmeden
// «sil» de yola çıkar, sunucuya hangi sırayla varacakları belli değildir. Görünür durum
// değişmez (düğme solmaz); kartlardaki `busyRef` ile aynı davranış.
//
// Kilit bileşende değil burada: kart, menü ve detay sayfası aynı yapımı paylaşır.
const suren = new Set<string>();

export type YapimEylemi = 'takip' | 'favori';

/** İşlem sürerken aynı anahtarla gelen çağrı yok sayılır; işlem düşse de kilit açılır. */
export async function tekIslem(anahtar: string, islem: () => unknown): Promise<void> {
  if (suren.has(anahtar)) return;
  suren.add(anahtar);
  try {
    await islem();
  } finally {
    suren.delete(anahtar);
  }
}

/** Takip ile bırak/devam AYNI kilidi paylaşır: ikisi de yapımın takip durumunu değiştirir. */
export const yapimKilidi = (eylem: YapimEylemi, tur: 'show' | 'movie', id: number) => `${eylem}:${tur}:${id}`;
