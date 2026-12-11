import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { WORDS } from '../ui/words';
import './admin.css';

export const metadata: Metadata = {
  title: WORDS.title,
  robots: { index: false, follow: false },
};

// Every page renders per request: the CSP's nonce is new each time (src/proxy.ts), and the pages
// show live data.
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
