import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'NEXUS APEX — Your life. One system.', description: 'A considered home for your finances, focus, plans and progress.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
