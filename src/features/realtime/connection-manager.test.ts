import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConnectionManager, type ChannelStatus, type ConnectionState, type RealtimeTransport } from "./connection-manager";

/** Controllable fake of the Supabase channel. */
function fakeTransport() {
  const callbacks: ((s: ChannelStatus, e?: Error) => void)[] = [];
  const transport: RealtimeTransport & { connects: number; disconnects: number } = {
    connects: 0,
    disconnects: 0,
    connect(onStatus) {
      transport.connects++;
      callbacks.push(onStatus);
    },
    disconnect() {
      transport.disconnects++;
    },
  };
  return {
    transport,
    /** Emit a status on the most recent channel. */
    emit: (status: ChannelStatus) => callbacks[callbacks.length - 1]?.(status),
    /** Emit a status on an older (torn-down) channel. */
    emitOn: (index: number, status: ChannelStatus) => callbacks[index]?.(status),
  };
}

function setup(opts: { online?: boolean } = {}) {
  const fake = fakeTransport();
  const states: ConnectionState[] = [];
  let browserOnline = opts.online ?? true;
  const calls: string[] = [];
  const resync = vi.fn(async () => {
    calls.push("resync");
  });
  const flushOutbox = vi.fn(async () => {
    calls.push("flush");
  });
  const manager = new ConnectionManager({
    transport: fake.transport,
    resync,
    flushOutbox,
    onStateChange: (s) => states.push(s),
    random: () => 0.5,
    now: () => 0,
    isBrowserOnline: () => browserOnline,
    connectTimeoutMs: 10_000,
  });
  return {
    ...fake,
    manager,
    resync,
    flushOutbox,
    calls,
    status: () => manager.getState().status,
    setBrowserOnline: (v: boolean) => (browserOnline = v),
  };
}

describe("ConnectionManager", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("goes online on SUBSCRIBED, then catches up BEFORE flushing the outbox", async () => {
    const t = setup();
    t.manager.start();
    expect(t.status()).toBe("connecting");

    t.emit("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(0);

    expect(t.status()).toBe("online");
    expect(t.calls).toEqual(["resync", "flush"]);
  });

  it("reconnects with exponential backoff + jitter after errors", async () => {
    const t = setup();
    t.manager.start();
    t.emit("SUBSCRIBED");

    t.emit("CHANNEL_ERROR");
    expect(t.status()).toBe("reconnecting");
    expect(t.manager.getState().nextRetryAt).toBe(750); // attempt 0: 500..1000, random 0.5
    expect(t.transport.connects).toBe(1);

    await vi.advanceTimersByTimeAsync(750);
    expect(t.transport.connects).toBe(2);

    t.emit("TIMED_OUT");
    expect(t.manager.getState().nextRetryAt).toBe(1500); // attempt 1: 1000..2000
    await vi.advanceTimersByTimeAsync(1500);
    t.emit("CLOSED");
    expect(t.manager.getState().nextRetryAt).toBe(3000); // attempt 2: 2000..4000

    await vi.advanceTimersByTimeAsync(3000);
    t.emit("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(0);
    expect(t.status()).toBe("online");
    expect(t.manager.getState().attempt).toBe(0); // reset after success
    expect(t.resync).toHaveBeenCalledTimes(2); // initial connect + reconnect
  });

  it("treats a subscribe that never answers as a timeout", async () => {
    const t = setup();
    t.manager.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.status()).toBe("reconnecting");
  });

  it("stops retrying while the device is offline and reconnects immediately when it's back", async () => {
    const t = setup();
    t.manager.start();
    t.emit("SUBSCRIBED");

    t.setBrowserOnline(false);
    t.manager.handleBrowserOffline();
    expect(t.status()).toBe("offline");

    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.transport.connects).toBe(1); // no pointless retries

    t.setBrowserOnline(true);
    t.manager.handleBrowserOnline();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.status()).toBe("reconnecting");
    expect(t.transport.connects).toBe(2);

    t.emit("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(0);
    expect(t.status()).toBe("online");
    expect(t.calls).toEqual(["resync", "flush", "resync", "flush"]);
  });

  it("ignores late status events from a channel that was already replaced", async () => {
    const t = setup();
    t.manager.start();
    t.emit("SUBSCRIBED");
    t.emit("CHANNEL_ERROR");
    await vi.advanceTimersByTimeAsync(750);
    t.emit("SUBSCRIBED"); // new channel is healthy
    await vi.advanceTimersByTimeAsync(0);

    t.emitOn(0, "CLOSED"); // old channel finally reports it closed
    expect(t.status()).toBe("online");
  });

  it("simulated offline (demo toggle) behaves like a real outage", async () => {
    const t = setup();
    t.manager.start();
    t.emit("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(0);

    t.manager.setSimulatedOffline(true);
    expect(t.status()).toBe("offline");
    expect(t.manager.canReachNetwork()).toBe(false);

    t.manager.setSimulatedOffline(false);
    await vi.advanceTimersByTimeAsync(0);
    t.emit("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(0);
    expect(t.status()).toBe("online");
    expect(t.flushOutbox).toHaveBeenCalledTimes(2);
  });

  it("starts in offline mode when the device has no network", () => {
    const t = setup({ online: false });
    t.manager.start();
    expect(t.status()).toBe("offline");
    expect(t.transport.connects).toBe(0);
  });
});
