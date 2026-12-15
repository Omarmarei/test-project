/** The phone remote's home-screen icons (RELAY step 96x), the manifest's two sizes: PNGs drawn at build (`ui/app-icon.tsx`). */
import { appIcon } from '../../../ui/app-icon';
import { REMOTE_ICON_SIZES } from '../../../remote/manifest';

export const dynamicParams = false;

export function generateStaticParams(): { size: string }[] {
  return REMOTE_ICON_SIZES.map((size) => ({ size: String(size) }));
}

export async function GET(_request: Request, { params }: { readonly params: Promise<{ readonly size: string }> }): Promise<Response> {
  return appIcon(Number((await params).size));
}
