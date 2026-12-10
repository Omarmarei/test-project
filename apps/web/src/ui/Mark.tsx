/**
 * The mark in a page (RELAY step 89a): `mark-shapes.ts`' shapes, the outline in the text's colour
 * (`currentColor`) and the dot in the accent (`site.css`). Decoration: the link around it carries
 * the name.
 */
import type { ReactNode } from 'react';
import { MARK } from './mark-shapes';

export function Mark({ size = MARK.size }: { readonly size?: number }): ReactNode {
  const { screen, dot } = MARK;
  return (
    <svg className="site-mark" width={size} height={size} viewBox={`0 0 ${MARK.size} ${MARK.size}`} fill="none" aria-hidden="true" focusable="false">
      <rect x={screen.x} y={screen.y} width={screen.width} height={screen.height} rx={screen.rx} stroke="currentColor" strokeWidth={MARK.stroke} />
      <path d={MARK.stand} stroke="currentColor" strokeWidth={MARK.stroke} strokeLinecap="round" />
      <circle className="site-mark__dot" cx={dot.cx} cy={dot.cy} r={dot.r} />
    </svg>
  );
}
