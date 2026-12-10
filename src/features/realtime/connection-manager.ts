import { computeBackoff, DEFAULT_BACKOFF, type BackoffOptions } from "./backoff";

export type ConnectionStatus = "connecting" | "online" | "reconnecting" | "offline";

export type ConnectionState = {
  status: ConnectionStatus;
  /** Number of consecutive failed attempts (0 when online). */
  attempt: number;
  /** Epoch ms of the next scheduled reconnect, if any. */
  nextRetryAt: number | null;
  /** True while missed messages are being fetched / the outbox is flushing. */
  syncing: boolean;
  /** Increments on every successful (re)subscribe; lets other channels resubscribe. */
  epoch: number;
};

/** Channel statuses reported by Supabase Realtime's `subscribe()` callback. */
export type ChannelStatus = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";

export interface RealtimeTransport {
  connect(onStatus: (status: ChannelStatus, error?: Error) => void): void | Promise<void>;
  disconnect(): void | Promise<void>;
}

export type ConnectionManagerDeps = {
  transport: RealtimeTransport;
  /** Fetch everything newer than the last message we have, per open conversation. */
  resync: () => Promise<void>;
  /** Re-send messages waiting in the offline queue. */
  flushOutbox: () => Promise<unknown>;
  onStateChange: (state: ConnectionState) => void;
  backoff?: BackoffOptions;
  random?: () => number;
  now?: () => number;
  isBrowserOnline?: () => boolean;
  /** If a subscribe attempt hangs, treat it as failed after this many ms. */
  connectTimeoutMs?: number;
  onError?: (error: unknown) => void;
};

/**
 * Owns the lifecycle of the realtime connection:
 *
 *  connect ──SUBSCRIBED──► online ──(error/close/timeout)──► reconnecting
 *     ▲                       │                                  │
 *     │                       └─ resync() then flushOutbox()     │ wait computeBackoff(attempt)
 *     └──────────────────────────────────────────────────────────┘
 *
 *  browser "offline" event ─► offline (no retries while the device has no network)
 *  browser "online" event  ─► reconnect immediately, attempt counter reset
 *
 * Every connection attempt gets a generation number; status callbacks from an
 * older, torn-down channel are ignored, so a late "CLOSED" can't knock a fresh
 * connection offline.
 */
export class ConnectionManager {
  private state: ConnectionState = { status: "connecting", attempt: 0, nextRetryAt: null, syncing: false, epoch: 0 };
  private generation = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private simulatedOffline = false;
  private syncPromise: Promise<void> | null = null;

  constructor(private readonly deps: ConnectionManagerDeps) {}

  getState(): ConnectionState {
    return this.state;
  }

  /** True when HTTP requests are worth attempting (device online and not simulating offline). */
  canReachNetwork(): boolean {
    return !this.simulatedOffline && (this.deps.isBrowserOnline?.() ?? true);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    if (!this.canReachNetwork()) {
      this.setState({ status: "offline" });
      return;
    }
    this.setState({ status: "connecting" });
    this.openConnection();
  }

  async stop() {
    this.stopped = true;
    this.generation++;
    this.clearTimers();
    await this.deps.transport.disconnect();
  }

  /** Browser reported the device lost its network. */
  handleBrowserOffline() {
    if (this.stopped) return;
    this.generation++;
    this.clearTimers();
    this.setState({ status: "offline", nextRetryAt: null });
    void this.deps.transport.disconnect();
  }

  /** Browser reported the network is back: reconnect right away. */
  handleBrowserOnline() {
    if (this.stopped || !this.canReachNetwork()) return;
    this.setState({ attempt: 0 });
    this.reconnectNow();
  }

  /** Tab became visible again (mobile browsers freeze background sockets). */
  handleVisible() {
    if (this.stopped || this.state.status === "online" || !this.canReachNetwork()) return;
    this.reconnectNow();
  }

  /** "Retry now" button. */
  retryNow() {
    if (this.stopped || !this.canReachNetwork()) return;
    this.reconnectNow();
  }

  /** Demo helper: behave exactly as if the device went offline / came back. */
  setSimulatedOffline(offline: boolean) {
    this.simulatedOffline = offline;
    if (offline) this.handleBrowserOffline();
    else this.handleBrowserOnline();
  }

  isSimulatingOffline() {
    return this.simulatedOffline;
  }

  private reconnectNow() {
    this.generation++; // the channel we're about to tear down must not report back
    this.clearTimers();
    this.setState({ status: this.state.epoch === 0 ? "connecting" : "reconnecting", nextRetryAt: null });
    void Promise.resolve(this.deps.transport.disconnect()).then(() => this.openConnection());
  }

  private openConnection() {
    if (this.stopped) return;
    const generation = ++this.generation;

    const timeoutMs = this.deps.connectTimeoutMs ?? 15_000;
    this.connectTimer = setTimeout(() => {
      if (generation === this.generation && this.state.status !== "online") this.handleChannelStatus(generation, "TIMED_OUT");
    }, timeoutMs);

    try {
      const result = this.deps.transport.connect((status, error) => this.handleChannelStatus(generation, status, error));
      if (result instanceof Promise) {
        result.catch((error: unknown) => this.handleChannelStatus(generation, "CHANNEL_ERROR", error as Error));
      }
    } catch (error) {
      this.handleChannelStatus(generation, "CHANNEL_ERROR", error as Error);
    }
  }

  private handleChannelStatus(generation: number, status: ChannelStatus, error?: Error) {
    if (generation !== this.generation || this.stopped) return; // stale channel

    if (status === "SUBSCRIBED") {
      if (this.connectTimer) clearTimeout(this.connectTimer);
      this.connectTimer = null;
      this.setState({ status: "online", attempt: 0, nextRetryAt: null, epoch: this.state.epoch + 1 });
      void this.synchronize();
      return;
    }

    if (error) this.deps.onError?.(error);
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    this.generation++; // invalidate the failed channel's callbacks
    this.clearTimers();

    if (!this.canReachNetwork()) {
      this.setState({ status: "offline", nextRetryAt: null });
      void this.deps.transport.disconnect();
      return;
    }

    const attempt = this.state.attempt;
    const delay = computeBackoff(attempt, this.deps.backoff ?? DEFAULT_BACKOFF, this.deps.random);
    const now = this.deps.now?.() ?? Date.now();
    this.setState({ status: "reconnecting", attempt: attempt + 1, nextRetryAt: now + delay });

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void Promise.resolve(this.deps.transport.disconnect()).then(() => this.openConnection());
    }, delay);
  }

  /** After every (re)connect: catch up on missed messages, then send queued ones. */
  private synchronize(): Promise<void> {
    if (this.syncPromise) return this.syncPromise;
    this.setState({ syncing: true });
    this.syncPromise = (async () => {
      try {
        await this.deps.resync();
      } catch (error) {
        this.deps.onError?.(error);
      }
      try {
        await this.deps.flushOutbox();
      } catch (error) {
        this.deps.onError?.(error);
      }
    })().finally(() => {
      this.syncPromise = null;
      this.setState({ syncing: false });
    });
    return this.syncPromise;
  }

  private clearTimers() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.retryTimer = null;
    this.connectTimer = null;
  }

  private setState(patch: Partial<ConnectionState>) {
    this.state = { ...this.state, ...patch };
    this.deps.onStateChange(this.state);
  }
}
