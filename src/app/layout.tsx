import type { Metadata } from 'next';
import './globals.css';
import './stage-three.css';
import './stage-two.css';
export const metadata: Metadata = {
  title: 'NEXUS APEX — Your life. One system.',
  description: 'A considered home for your finances, focus, plans and progress.',
  icons: {
    icon: ['/favicon.ico', '/icon.svg'],
    shortcut: '/favicon.ico',
  },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
