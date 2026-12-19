import { describe, expect, it, vi } from 'vitest';
import { DETAILS_ACTIONS, DETAILS_SCREEN, detailsActions } from '../guide/programme-details';
import { NOW_SCREEN } from '../guide/now-menu';
import { closeDialog, pressDialog, touchDetailsButtons } from './touch-programme';

describe("the touch guide's details and on-air menu (step 103e2)", () => {
  it("has the TV dialog's buttons but Close, each with its place in the dialog's row", () => {
    expect(touchDetailsButtons(detailsActions(true))).toEqual([
      { action: 'archive', index: 0 },
      { action: 'watch', index: 1 },
      { action: 'map', index: 2 },
    ]);
    // "Follow" second moves the rest along: the places stay the dialog's.
    expect(touchDetailsButtons(detailsActions(false, true, false, false, true))).toEqual([
      { action: 'remind', index: 0 },
      { action: 'follow', index: 1 },
      { action: 'watch', index: 2 },
    ]);
    // Wherever Close is, the others keep their own places.
    expect(touchDetailsButtons(['close', 'watch'])).toEqual([{ action: 'watch', index: 1 }]);
  });

  it("taps the dialog's own button while the dialog is on top, and nothing once it has gone", () => {
    const click = vi.fn();
    const nav = { top: { id: DETAILS_SCREEN, click } } as never;
    pressDialog(nav, DETAILS_SCREEN, DETAILS_ACTIONS, 2);
    expect(click).toHaveBeenCalledExactlyOnceWith(DETAILS_ACTIONS, 2);
    const gone = vi.fn();
    pressDialog({ top: { id: 'guide', click: gone } } as never, DETAILS_SCREEN, DETAILS_ACTIONS, 0);
    expect(gone).not.toHaveBeenCalled();
  });

  it('closes by Back on the dialog on top, and never Backs out of the screen under it', () => {
    const handle = vi.fn();
    closeDialog({ top: { id: NOW_SCREEN }, handle } as never, NOW_SCREEN);
    expect(handle).toHaveBeenCalledExactlyOnceWith('BACK');
    handle.mockClear();
    closeDialog({ top: { id: 'guide' }, handle } as never, NOW_SCREEN);
    expect(handle).not.toHaveBeenCalled();
  });
});
