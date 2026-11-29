import type { Page } from '@playwright/test';

/** The screen's colour (r, g, b) at each point, from a screenshot the page decodes itself. */
export async function colours(page: Page, points: ReadonlyArray<readonly [number, number]>): Promise<number[][]> {
  const png = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(
    async ({ png, points }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (ctx === null) return [];
      ctx.drawImage(img, 0, 0);
      return points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3)));
    },
    { png, points },
  );
}
