import React from 'react';

// Yalnız indirme sayfasının marka ve yön simgeleri; ortak `components/icons` dosyasına girmez.
const cizgi = {
  viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
} as const;

export const PlaySimgesi = () => (
  <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor" aria-hidden><path d="M6 4v16l14-8z" /></svg>
);

export const InstagramSimgesi = () => (
  <svg {...cizgi}>
    <rect x="2" y="2" width="20" height="20" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5v.01" />
  </svg>
);

export const TikTokSimgesi = () => (
  <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden>
    <path d="M12.525.02c1.310-.02 2.610-.01 3.910-.02.08 1.530.63 3.090 1.750 4.170 1.120 1.110 2.700 1.620 4.240 1.790v4.030c-1.440-.05-2.890-.35-4.200-.97-.57-.26-1.100-.59-1.620-.93-.01 2.920.01 5.840-.02 8.750-.08 1.400-.54 2.790-1.350 3.940-1.310 1.920-3.580 3.170-5.910 3.210-1.430.08-2.860-.31-4.080-1.030-2.020-1.190-3.440-3.370-3.650-5.710-.02-.5-.03-1-.01-1.490.18-1.900 1.120-3.720 2.580-4.960 1.660-1.440 3.980-2.130 6.150-1.720.02 1.480-.04 2.960-.04 4.440-.99-.32-2.150-.23-3.020.37-.63.41-1.110 1.040-1.360 1.750-.21.51-.15 1.070-.14 1.610.24 1.640 1.820 3.020 3.5 2.870 1.120-.01 2.190-.66 2.770-1.610.19-.33.4-.67.41-1.060.1-1.790.06-3.570.07-5.360.01-4.030-.01-8.050.02-12.070z" />
  </svg>
);

/** Safari'nin Paylaş simgesi: kutudan yukarı çıkan ok. */
export const PaylasSimgesi = () => (
  <svg {...cizgi}><path d="M8 9H6v12h12V9h-2M12 15V3M8.5 6.5 12 3l3.5 3.5" /></svg>
);

export const EkleSimgesi = () => (
  <svg {...cizgi}><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
);

export const TarayiciSimgesi = () => (
  <svg {...cizgi}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></svg>
);
