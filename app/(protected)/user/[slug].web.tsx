import React from 'react';
import { useResponsive } from '../../../hooks/useResponsive';
import PublicProfileDesktop from '../../../screens/PublicProfileDesktop';
import PublicProfileMobile from '../../../screens/PublicProfileMobile';

/**
 * Başkasının profili, web. Bu dosya YALNIZ ekranı seçer: veri kancaları burada dursaydı
 * dar ekranda bir kez burada, bir kez `PublicProfileMobile` içinde çalışırdı
 * (`/social/profile` her açılışta iki kez gidiyordu; öz-denetim A4, 2026-12-23).
 */
export default function PublicProfileScreenWeb() {
  const { isDesktop } = useResponsive();
  return isDesktop ? <PublicProfileDesktop /> : <PublicProfileMobile />;
}
