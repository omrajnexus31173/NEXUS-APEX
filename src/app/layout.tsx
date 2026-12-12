import type { Metadata } from 'next';
import './globals.css';
import './stage-three.css';
import './stage-two.css';
export const metadata: Metadata = {
  title: 'NEXUS APEX — Your life. One system.',
  description: 'A considered home for your finances, focus, plans and progress.',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }],
    shortcut: '/favicon.ico',
    apple: '/brand/nexus-apex-apple-touch-icon.png',
  },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
