import React from 'react';
import { useTranslation } from 'react-i18next';
import { useMisafirProfil } from '../hooks/useMisafirProfil';
import ProfilBosNotu from './ProfilBosNotu';

/** Misafire kapalı bölüm: ne göreceğini söyler, «Giriş Yap» düğmesi verir. */
export default function MisafirNotu({ konu }: { konu: 'misafirProfil' | 'misafirIzledikleri' | 'misafirAktivite' | 'misafirAg' }) {
  const { t } = useTranslation('media');
  const { girisAc } = useMisafirProfil();
  return <ProfilBosNotu metin={t(konu)} onGiris={girisAc} />;
}
