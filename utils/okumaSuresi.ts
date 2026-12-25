export const OKUMA_SURESI = {
  ozet: 12_000,
  sezonlar: 25_000,
  benzerler: 12_000,
  bolum: 12_000,
  tmdb: 10_000,
  trend: 12_000,
} as const;

export type OkumaSecenegi = { sureMs: number };

export function sureyleSinirla<T>(islem: Promise<T>, sureMs: number): Promise<T> {
  let sayac: ReturnType<typeof setTimeout>;
  const sinir = new Promise<never>((_, reject) => {
    sayac = setTimeout(() => reject(new Error('İstek süresi doldu.')), sureMs);
  });
  return Promise.race([islem, sinir]).finally(() => clearTimeout(sayac));
}
