const dinleyiciler = new Set<(sahip: string) => void>();

export function izlemeYaziminiDinle(dinleyici: (sahip: string) => void) {
  dinleyiciler.add(dinleyici);
}

export function izlemeYaziminiBildir(sahip: string) {
  for (const dinleyici of dinleyiciler) dinleyici(sahip);
}
