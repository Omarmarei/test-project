/**
 * `/subscribe/confirm?t=&lang=`, the confirmation mail's link (RELAY step 83c2): one button that
 * confirms the address (`link-route.tsx`, `SubscribePage`).
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { linkMetadata, linkPage } from '../../../subscribe/link-route';

export function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  return linkMetadata('confirm', props);
}

export default function Page(props: LinkPageProps): Promise<ReactNode> {
  return linkPage('confirm', props);
}
