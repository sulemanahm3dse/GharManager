import type { MetadataRoute } from 'next';
import { APP_NAME } from '@/config/constants';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: 'Ghar',
    description: 'Household operating system',
    start_url: '/',
    display: 'standalone',
    background_color: '#f7f4ef',
    theme_color: '#0f5c4c',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
