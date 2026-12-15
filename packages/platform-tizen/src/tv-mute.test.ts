import { describe, expect, it } from 'vitest';
import type { MarkStorage, MuteMark, MutePage, TvAudioControl } from './tv-mute';
import { TV_MUTE_MARK, TvMute, browserMutePage, recoverTvMute, storageMark, tvAudioControl, tvVolume } from './tv-mute';

/**
 * RELAY step 69d: Lablo's mute on AVPlay is the TV's own (`tizen.tvaudiocontrol`), which outlives
 * the app, so `TvMute` gives the sound back by the refine's rules.
 */

/** A fake `tizen.tvaudiocontrol`: the TV's mute, and every `setMute` call. */
class FakeAudio implements TvAudioControl {
  on = false;
  readonly calls: boolean[] = [];
  /** `setMute` throws (a firmware that refuses). */
  refuse = false;
  /** `isMute` throws. */
  unreadable = false;

  setMute(mute: boolean): void {
    this.calls.push(mute);
    if (this.refuse) throw Object.assign(new Error('refused'), { name: 'NotSupportedError' });
    this.on = mute;
  }

  isMute(): boolean {
    if (this.unreadable) throw new Error('unreadable');
    return this.on;
  }
}

class FakeMark implements MuteMark {
  on = false;
  readonly writes: boolean[] = [];

  read(): boolean {
    return this.on;
  }

  write(on: boolean): void {
    this.writes.push(on);
    this.on = on;
  }
}

/** A page whose visibility a test changes, firing its listeners as the browser would. */
class FakePage implements MutePage {
  isHidden = false;
  private visibility: (() => void)[] = [];
  private leave: (() => void)[] = [];

  hidden(): boolean {
    return this.isHidden;
  }

  onVisibility(listener: () => void): void {
    this.visibility.push(listener);
  }

  onLeave(listener: () => void): void {
    this.leave.push(listener);
  }

  hide(): void {
    this.isHidden = true;
    for (const l of this.visibility) l();
  }

  show(): void {
    this.isHidden = false;
    for (const l of this.visibility) l();
  }

  left(): void {
    for (const l of this.leave) l();
  }
}

function rig(page: FakePage | null = new FakePage()) {
  const audio = new FakeAudio();
  const mark = new FakeMark();
  const mute = new TvMute(audio, mark, page);
  return { audio, mark, mute, page };
}

describe('TvMute: the mute and its end', () => {
  it("mutes the TV, marks it Lablo's, and gives the sound back when the mute ends", () => {
    const { audio, mark, mute } = rig();
    mute.set(true);
    expect(audio.on).toBe(true);
    expect(audio.calls).toEqual([true]);
    expect(mark.on).toBe(true);
    mute.set(false);
    expect(audio.on).toBe(false);
    expect(audio.calls).toEqual([true, false]);
    expect(mark.on).toBe(false);
  });

  it('mutes once for two mutes in a row, and an unmute with no mute of its own calls nothing', () => {
    const { audio, mark, mute } = rig();
    mute.set(false);
    expect(audio.calls).toEqual([]);
    expect(mark.writes).toEqual([]);
    mute.set(true);
    mute.set(true);
    expect(audio.calls).toEqual([true]);
    expect(mark.writes).toEqual([true]);
  });

  it('leaves a TV the viewer had muted alone, and muted after', () => {
    const { audio, mark, mute } = rig();
    audio.on = true;
    mute.set(true);
    expect(audio.calls).toEqual([]);
    expect(mark.on).toBe(false);
    mute.set(false);
    expect(audio.calls).toEqual([]);
    expect(audio.on).toBe(true);
  });

  it("lets the viewer's keys win: a TV the viewer unmuted during Lablo's mute is not touched again", () => {
    const { audio, mark, mute } = rig();
    mute.set(true);
    // The TV's mute or volume key: the sound is back.
    audio.on = false;
    mute.set(false);
    expect(audio.calls).toEqual([true]);
    expect(audio.on).toBe(false);
    expect(mark.on).toBe(false);
    // A later mute is Lablo's again.
    mute.set(true);
    expect(audio.calls).toEqual([true, true]);
  });

  it('marks nothing when the TV refuses the mute, and never throws', () => {
    const { audio, mark, mute } = rig();
    audio.refuse = true;
    expect(() => mute.set(true)).not.toThrow();
    expect(audio.calls).toEqual([true]);
    expect(mark.on).toBe(false);
    expect(() => mute.set(false)).not.toThrow();
    // Nothing of Lablo's to give back.
    expect(audio.calls).toEqual([true]);
  });

  it('clears its mark even when the TV refuses the unmute; an unreadable TV is muted, then unmuted', () => {
    const { audio, mark, mute } = rig();
    mute.set(true);
    audio.refuse = true;
    expect(() => mute.set(false)).not.toThrow();
    expect(audio.calls).toEqual([true, false]);
    expect(mark.on).toBe(false);

    const other = rig();
    other.audio.unreadable = true;
    expect(() => other.mute.set(true)).not.toThrow();
    other.mute.set(true);
    expect(other.audio.calls).toEqual([true]);
    expect(other.mark.on).toBe(true);
    // An unreadable TV at the end: Lablo muted it, so it gives the sound back.
    expect(() => other.mute.set(false)).not.toThrow();
    expect(other.audio.calls).toEqual([true, false]);
    expect(other.mark.on).toBe(false);
  });
});

describe('TvMute: hidden, shown and gone', () => {
  it('gives the sound back while the page hides, and mutes again on show while the mute is wanted', () => {
    const { audio, mark, mute, page } = rig();
    mute.set(true);
    page!.hide();
    expect(audio.on).toBe(false);
    expect(mark.on).toBe(false);
    page!.show();
    expect(audio.on).toBe(true);
    expect(mark.on).toBe(true);
    expect(audio.calls).toEqual([true, false, true]);
  });

  it('does not mute a hidden page, and mutes once it shows', () => {
    const { audio, mute, page } = rig();
    page!.hide();
    mute.set(true);
    expect(audio.calls).toEqual([]);
    page!.show();
    expect(audio.calls).toEqual([true]);
  });

  it('mutes nothing on show once the mute ended while hidden', () => {
    const { audio, mute, page } = rig();
    mute.set(true);
    page!.hide();
    mute.set(false);
    page!.show();
    expect(audio.calls).toEqual([true, false]);
    expect(audio.on).toBe(false);
  });

  it('a show with no mute wanted, or a hide with none of its own, calls nothing', () => {
    const { audio, mark, page } = rig();
    page!.hide();
    page!.show();
    expect(audio.calls).toEqual([]);
    expect(mark.writes).toEqual([]);
    // The viewer's own mute stays through a hide.
    const other = rig();
    other.audio.on = true;
    other.mute.set(true);
    other.page!.hide();
    expect(other.audio.calls).toEqual([]);
    expect(other.audio.on).toBe(true);
  });

  it('gives the sound back when the page leaves (pagehide)', () => {
    const { audio, mark, mute, page } = rig();
    mute.set(true);
    page!.left();
    expect(audio.on).toBe(false);
    expect(mark.on).toBe(false);
  });

  it('release() (the app exiting) gives the sound back', () => {
    const { audio, mark, mute } = rig();
    mute.set(true);
    mute.release();
    expect(audio.calls).toEqual([true, false]);
    expect(mark.on).toBe(false);
    mute.release();
    expect(audio.calls).toEqual([true, false]);
  });

  it('works with no page to watch (always shown)', () => {
    const { audio, mute } = rig(null);
    mute.set(true);
    mute.set(false);
    expect(audio.calls).toEqual([true, false]);
  });
});

describe('recoverTvMute: a mute Lablo left behind (a crash, the TV switched off)', () => {
  it('unmutes a TV still muted under a mark, and clears the mark', () => {
    const audio = new FakeAudio();
    const mark = new FakeMark();
    audio.on = true;
    mark.on = true;
    recoverTvMute(audio, mark);
    expect(audio.calls).toEqual([false]);
    expect(mark.on).toBe(false);
  });

  it('clears a mark whose mute the viewer already ended, calling nothing', () => {
    const audio = new FakeAudio();
    const mark = new FakeMark();
    mark.on = true;
    recoverTvMute(audio, mark);
    expect(audio.calls).toEqual([]);
    expect(mark.on).toBe(false);
  });

  it("leaves the viewer's own mute (no mark), and copes with no TV API or a refusal", () => {
    const audio = new FakeAudio();
    const mark = new FakeMark();
    audio.on = true;
    recoverTvMute(audio, mark);
    expect(audio.calls).toEqual([]);
    expect(mark.writes).toEqual([]);

    const orphan = new FakeMark();
    orphan.on = true;
    recoverTvMute(null, orphan);
    expect(orphan.on).toBe(true);

    const refusing = new FakeAudio();
    refusing.on = true;
    refusing.refuse = true;
    const marked = new FakeMark();
    marked.on = true;
    expect(() => recoverTvMute(refusing, marked)).not.toThrow();
    expect(marked.on).toBe(false);

    // A TV that can't say: the mark is Lablo's, so it unmutes.
    const unreadable = new FakeAudio();
    unreadable.unreadable = true;
    const left = new FakeMark();
    left.on = true;
    recoverTvMute(unreadable, left);
    expect(unreadable.calls).toEqual([false]);
    expect(left.on).toBe(false);
  });
});

describe('storageMark (localStorage)', () => {
  class FakeStorage implements MarkStorage {
    readonly items = new Map<string, string>();
    broken = false;

    getItem(key: string): string | null {
      if (this.broken) throw new Error('SecurityError');
      return this.items.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
      if (this.broken) throw new Error('QuotaExceededError');
      this.items.set(key, value);
    }

    removeItem(key: string): void {
      if (this.broken) throw new Error('SecurityError');
      this.items.delete(key);
    }
  }

  it(`keeps the mark under ${TV_MUTE_MARK} and removes it when cleared`, () => {
    const storage = new FakeStorage();
    const mark = storageMark(storage);
    expect(mark.read()).toBe(false);
    mark.write(true);
    expect(storage.items.get('lablo.tvMuted')).toBe('1');
    expect(mark.read()).toBe(true);
    expect(storageMark(storage).read()).toBe(true);
    mark.write(false);
    expect(storage.items.has('lablo.tvMuted')).toBe(false);
    expect(mark.read()).toBe(false);
  });

  it('reads only its own value as a mark', () => {
    const storage = new FakeStorage();
    storage.items.set(TV_MUTE_MARK, '0');
    expect(storageMark(storage).read()).toBe(false);
  });

  it('reads no mark from a storage that throws or is missing, and never throws', () => {
    const storage = new FakeStorage();
    storage.items.set(TV_MUTE_MARK, '1');
    storage.broken = true;
    const mark = storageMark(storage);
    expect(mark.read()).toBe(false);
    expect(() => mark.write(true)).not.toThrow();
    expect(() => mark.write(false)).not.toThrow();
    const none = storageMark(null);
    expect(none.read()).toBe(false);
    expect(() => none.write(true)).not.toThrow();
  });
});

describe('tvAudioControl and browserMutePage', () => {
  it('finds tizen.tvaudiocontrol only with both calls', () => {
    const api = { setMute: () => undefined, isMute: () => false };
    expect(tvAudioControl({ tvaudiocontrol: api })).toBe(api);
    expect(tvAudioControl({ tvaudiocontrol: { setMute: () => undefined } })).toBeNull();
    expect(tvAudioControl({ tvaudiocontrol: { isMute: () => false } })).toBeNull();
    expect(tvAudioControl({ tvaudiocontrol: null })).toBeNull();
    expect(tvAudioControl({})).toBeNull();
    expect(tvAudioControl(undefined)).toBeNull();
    expect(tvAudioControl(null)).toBeNull();
  });

  it("watches the document's visibility and the window's pagehide", () => {
    const docListeners: Record<string, (() => void)[]> = {};
    const winListeners: Record<string, (() => void)[]> = {};
    const doc = {
      hidden: false,
      addEventListener: (type: string, l: () => void) => (docListeners[type] ??= []).push(l),
    };
    const win = { addEventListener: (type: string, l: () => void) => (winListeners[type] ??= []).push(l) };
    const page = browserMutePage(doc, win)!;
    expect(page.hidden()).toBe(false);
    doc.hidden = true;
    expect(page.hidden()).toBe(true);
    const seen: string[] = [];
    page.onVisibility(() => seen.push('visibility'));
    page.onLeave(() => seen.push('leave'));
    expect(Object.keys(docListeners)).toEqual(['visibilitychange']);
    expect(Object.keys(winListeners)).toEqual(['pagehide']);
    docListeners.visibilitychange![0]!();
    winListeners.pagehide![0]!();
    expect(seen).toEqual(['visibility', 'leave']);
  });

  it('gives no page without a document or a window (tests, workers)', () => {
    const doc = { hidden: false, addEventListener: () => undefined };
    expect(browserMutePage(undefined, { addEventListener: () => undefined })).toBeNull();
    expect(browserMutePage(doc, undefined)).toBeNull();
  });
});

describe("the TV's volume (RELAY step 96x: the phone's sound buttons)", () => {
  /** A fake with the volume's calls too: a step brings a muted TV's sound back, as Samsung's pages say. */
  class FakeVolume extends FakeAudio {
    level = 10;
    setVolumeUp(): void {
      if (this.refuse) throw new Error('refused');
      this.on = false;
      this.level += 1;
    }
    setVolumeDown(): void {
      if (this.refuse) throw new Error('refused');
      this.on = false;
      this.level -= 1;
    }
  }

  it('turns the volume a step up or down, and brings the sound back', () => {
    const api = new FakeVolume();
    const volume = tvVolume({ tvaudiocontrol: api })!;
    expect([volume.up(), volume.up(), volume.down(), api.level]).toEqual([true, true, true, 11]);
    expect(volume.muted()).toBe(false);
    api.on = true;
    expect(volume.muted()).toBe(true);
    expect([volume.unmute(), api.on, api.calls]).toEqual([true, false, [false]]);
  });

  it('says when the TV refuses a call, and reads an unreadable mute as none', () => {
    const api = new FakeVolume();
    api.on = true;
    api.refuse = true;
    const volume = tvVolume({ tvaudiocontrol: api })!;
    expect([volume.up(), volume.down(), volume.unmute()]).toEqual([false, false, false]);
    api.unreadable = true;
    expect(volume.muted()).toBe(false);
  });

  it('is none without the API or its volume calls', () => {
    const { setMute, isMute } = FakeAudio.prototype;
    for (const tizen of [undefined, null, {}, { tvaudiocontrol: { setMute, isMute } }, { tvaudiocontrol: { setMute, isMute, setVolumeUp: () => undefined } }, { tvaudiocontrol: { setMute, isMute, setVolumeDown: () => undefined } }]) expect(tvVolume(tizen)).toBeNull();
  });
});
