import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '失智據點活動紀錄系統',
    short_name: '活動紀錄',
    description: '失智據點活動、長者、健康、財務與評鑑資料管理系統。',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f3f7fb',
    theme_color: '#f3f7fb',
    orientation: 'any',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
