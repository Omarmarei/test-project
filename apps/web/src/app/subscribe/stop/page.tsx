/**
 * `/subscribe/stop?t=&lang=`, the unsubscribe link in every mail of the email updates (RELAY step
 * 83c2): one button that deletes the address (`link-route.tsx`, `SubscribePage`). The mail's
 * one-click `List-Unsubscribe-Post` goes straight to `/v1/subscribe/stop` instead.
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { LinkPageProps } from '../../../subscribe/link-route';
import { linkMetadata, linkPage } from '../../../subscribe/link-route';

export function generateMetadata(props: LinkPageProps): Promise<Metadata> {
  return linkMetadata('stop', props);
}

export default function Page(props: LinkPageProps): Promise<ReactNode> {
  return linkPage('stop', props);
}
