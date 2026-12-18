'use client';

/** The copy's "Print" button: the browser's own print dialog, which prints the copy alone (receipt.css). */
import type { ReactNode } from 'react';

export function PrintButton({ label }: { readonly label: string }): ReactNode {
  return (
    <button className="site-page__button receipt__print" type="button" onClick={() => window.print()} data-testid="receipt-print">
      {label}
    </button>
  );
}
