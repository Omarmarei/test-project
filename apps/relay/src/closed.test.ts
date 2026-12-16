import { describe, expect, it } from 'vitest';
import { ClosedSockets, LATE_FRAMES } from './closed';
import { CLOSED, FakeSocket } from './fakes';
import { SOCKET_FRAMES } from './limits';

describe('the sockets an object has closed (step 98d4)', () => {
  function socket(): FakeSocket {
    const ws = new FakeSocket();
    ws.accept();
    return ws;
  }

  it('lets one send as many frames as a socket may at once, and no more', () => {
    expect([LATE_FRAMES, SOCKET_FRAMES.capacity]).toEqual([100, 100]);
    const sockets = new ClosedSockets<FakeSocket>();
    const ws = socket();
    sockets.add(ws);
    const heard = Array.from({ length: 101 }, () => sockets.heard(ws));
    expect(heard.indexOf(true)).toBe(99);
    expect(heard[100]).toBe(true);
  });

  it('knows its own after the object slept, by what the socket kept, and cuts those off at once', () => {
    const ws = socket();
    const other = socket();
    other.attachment = { units: 3, frames: 1 };
    new ClosedSockets<FakeSocket>().add(ws);
    const woken = new ClosedSockets<FakeSocket>();
    expect([woken.has(ws), woken.has(other), woken.has(socket())]).toEqual([true, false, false]);
    expect(woken.heard(ws)).toBe(true);
  });

  it('knows one whose connection has gone already, which can keep nothing', () => {
    const sockets = new ClosedSockets<FakeSocket>();
    const ws = socket();
    ws.readyState = CLOSED;
    sockets.add(ws);
    expect([sockets.has(ws), ws.attachment]).toEqual([true, null]);
  });
});
