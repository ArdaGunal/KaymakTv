import type { TFunction } from 'i18next';

/** `bitis` (epoch ms) gelene dek kalan saniye; geçmişte ya da yoksa 0. */
export const kalanSaniye = (bitis: number | null | undefined, simdi: number): number =>
  bitis && bitis > simdi ? Math.ceil((bitis - simdi) / 1000) : 0;

/** 60 sn'nin üstü yukarı yuvarlanmış dakika, altı saniye. Kalan yoksa boş metin. */
export const kalanSureMetni = (t: TFunction, sn: number): string =>
  sn <= 0 ? '' : sn > 60 ? t('common:sureDakika', { n: Math.ceil(sn / 60) }) : t('common:sureSaniye', { n: sn });
