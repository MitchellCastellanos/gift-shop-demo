import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DEMO GIFTS',
    short_name: 'DEMO',
    description: 'Paniers-cadeaux élégants à Montréal / Elegant gift baskets in Montréal',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF5EC',
    theme_color: '#06271E',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
