const ON_EK = '@kaymak_trakt_oauth_donus:';
const DENEME_ANAHTARI = ON_EK + 'deneme';
const islenenDonusler = new Set<string>();
let sorguDenemesi: string | undefined;

// 64 bit FNV-1a, sorguyu (yetki kodu dahil) depoya yazmadan eşler.
function donusIzi(deger: string): string {
  let iz = 0xcbf29ce484222325n;
  for (let i = 0; i < deger.length; i++) {
    iz = BigInt.asUintN(64, (iz ^ BigInt(deger.charCodeAt(i))) * 0x100000001b3n);
  }
  return iz.toString(16);
}

function sorguDenemesiniOku(): string {
  if (sorguDenemesi === undefined) {
    try {
      sorguDenemesi = window.sessionStorage.getItem(DENEME_ANAHTARI) ?? '';
    } catch {
      sorguDenemesi = '';
    }
  }
  return sorguDenemesi;
}

export function oauthDonusIlkMi(state: string | null, sorgu: string): boolean {
  const iz = state ? 'state:' + donusIzi(state) : 'sorgu:' + donusIzi(sorguDenemesiniOku() + ':' + sorgu);
  const anahtar = ON_EK + iz;
  if (islenenDonusler.has(anahtar)) return false;
  islenenDonusler.add(anahtar);
  try {
    const depo = window.sessionStorage;
    if (depo.getItem(anahtar) !== null) return false;
    depo.setItem(anahtar, '1');
  } catch {
    // Depo erişilemiyorsa bu sayfadaki tekrarları bellek engeller.
  }
  return true;
}

export function oauthDonusYeniDeneme(state: string): void {
  // Yeni bir giriş yalnız state göndermeyen dönüşlerin izini geçersiz kılar.
  sorguDenemesi = donusIzi(state);
  try {
    window.sessionStorage.setItem(DENEME_ANAHTARI, sorguDenemesi);
  } catch {
    // Yönlendirme depo erişimine bağlı değil.
  }
}
