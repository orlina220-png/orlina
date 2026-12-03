import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ORLINA Boutique Admin',
    short_name: 'ORLINA Admin',
    description: 'Manage your ORLINA boutique and receive new order notifications.',
    start_url: '/admin',
    display: 'standalone',
    background_color: '#fffafb',
    theme_color: '#532735',
    icons: [
      { src: '/brand/orlina-icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/orlina-icon-32.png', sizes: '32x32', type: 'image/png' },
    ],
  };
}
