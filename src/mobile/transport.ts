export type ConnectionConfig =
  | { mode: "lan"; hostUrl: string; token: string }
  | { mode: "relay"; relayUrl: string; roomId: string; e2eeKey: string };

const STORAGE_KEY = "muse_mobile_relay_conn_v1";

function b64UrlToBytes(input: string): Uint8Array {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  const b64 = (input + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function parsePairingInput(raw: string, fallbackOrigin?: string): ConnectionConfig | null {
  const text = (raw || "").trim();
  if (!text) return null;

  // Support full URL with hash fragment, hash-only string, or query string
  let paramsStr = "";
  let originFromUrl = fallbackOrigin || "";
  if (text.includes("#")) {
    const idx = text.indexOf("#");
    const before = text.slice(0, idx);
    paramsStr = text.slice(idx + 1);
    if (/^https?:\/\//i.test(before)) {
      try {
        originFromUrl = new URL(before).origin;
      } catch {
        // ignore
      }
    }
  } else if (text.includes("?")) {
    const idx = text.indexOf("?");
    const before = text.slice(0, idx);
    paramsStr = text.slice(idx + 1);
    if (/^https?:\/\//i.test(before)) {
      try {
        originFromUrl = new URL(before).origin;
      } catch {
        // ignore
      }
    }
  } else if (text.includes("=")) {
    paramsStr = text;
  } else {
    return null;
  }

  const sp = new URLSearchParams(paramsStr);
  const relay = (sp.get("relay") || "").trim();
  const room = (sp.get("room") || "").trim();
  const key = (sp.get("key") || "").trim();
  if (relay && room && key && /^(?:https?|wss?):\/\//i.test(relay)) {
    return { mode: "relay", relayUrl: relay.replace(/\/+$/, ""), roomId: room, e2eeKey: key };
  }

  const pair = (sp.get("pair") || sp.get("token") || "").trim();
  const host = (sp.get("host") || originFromUrl || "").trim().replace(/\/+$/, "");
  if (pair && host && /^https?:\/\//i.test(host)) {
    return { mode: "lan", hostUrl: host, token: pair };
  }

  return null;
}

export function loadSavedConnection(): ConnectionConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && obj.mode === "lan" && obj.hostUrl && obj.token) return obj;
    if (obj && obj.mode === "relay" && obj.relayUrl && obj.roomId && obj.e2eeKey) return obj;
  } catch {
    // ignore
  }
  return null;
}

export function buildPairingHash(cfg: ConnectionConfig): string {
  if (cfg.mode === "relay") {
    return `#relay=${encodeURIComponent(cfg.relayUrl)}&room=${encodeURIComponent(cfg.roomId)}&key=${encodeURIComponent(cfg.e2eeKey)}`;
  }
  const sameOrigin = typeof window !== "undefined" && window.location.origin === cfg.hostUrl;
  return sameOrigin
    ? `#pair=${encodeURIComponent(cfg.token)}`
    : `#host=${encodeURIComponent(cfg.hostUrl)}&pair=${encodeURIComponent(cfg.token)}`;
}

export function buildPairingShareUrl(cfg: ConnectionConfig): string {
  const base =
    typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}`
      : "https://museswitcher.org/mobile/";
  return `${base}${buildPairingHash(cfg)}`;
}

export function syncUrlHash(_cfg: ConnectionConfig): void {
  // Scrub pairing credentials from the browser URL bar once persisted to localStorage
  // so E2EE keys / bearer tokens do not linger in browser history or screenshots.
  try {
    if (window.location.hash) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  } catch {
    // ignore
  }
}

export function saveConnection(cfg: ConnectionConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore private mode storage failures
  }
  syncUrlHash(cfg);
}

export function clearConnection(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch {
    // ignore
  }
}

export function consumeUrlPairing(): ConnectionConfig | null {
  const hash = window.location.hash || "";
  if (!hash || hash.length < 4) return null;
  const parsed = parsePairingInput(window.location.href, window.location.origin);
  if (parsed) {
    saveConnection(parsed);
  }
  return parsed;
}

export interface TransportStatus {
  connected: boolean;
  hostOnline: boolean;
  latencyMs: number | null;
  error: string | null;
}

export class RelayTransport {
  private cfg: ConnectionConfig;
  private ws: WebSocket | null = null;
  private cryptoKey: CryptoKey | null = null;
  private pending = new Map<
    string,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: number }
  >();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastRxAt = 0;
  private onWakeBound: (() => void) | null = null;
  private destroyed = false;
  public status: TransportStatus = {
    connected: false,
    hostOnline: false,
    latencyMs: null,
    error: null,
  };
  private onStatusChange: (s: TransportStatus) => void;

  constructor(cfg: ConnectionConfig, onStatusChange: (s: TransportStatus) => void) {
    this.cfg = cfg;
    this.onStatusChange = onStatusChange;
  }

  get config(): ConnectionConfig {
    return this.cfg;
  }

  private emitStatus(patch: Partial<TransportStatus>): void {
    this.status = { ...this.status, ...patch };
    this.onStatusChange(this.status);
  }

  async connect(): Promise<void> {
    if (this.cfg.mode === "lan") {
      this.emitStatus({ connected: true, hostOnline: true, error: null });
      return;
    }
    if (!this.cryptoKey) {
      let rawKey: Uint8Array;
      try {
        rawKey = b64UrlToBytes(this.cfg.e2eeKey);
      } catch {
        this.emitStatus({ connected: false, hostOnline: false, error: "配对密钥格式无效，请重新扫码配对" });
        return;
      }
      if (rawKey.length !== 32) {
        this.emitStatus({ connected: false, hostOnline: false, error: "配对密钥格式无效（需 32 字节）" });
        return;
      }
      const keyBuf = rawKey.buffer.slice(rawKey.byteOffset, rawKey.byteOffset + rawKey.byteLength) as ArrayBuffer;
      this.cryptoKey = await crypto.subtle.importKey("raw", keyBuf, "AES-GCM", false, [
        "encrypt",
        "decrypt",
      ]);
    }
    this.attachWakeListeners();
    this.openWebSocket();
  }

  private attachWakeListeners(): void {
    if (this.onWakeBound || typeof window === "undefined") return;
    this.onWakeBound = () => {
      if (this.destroyed || this.cfg.mode !== "relay") return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const stale = this.lastRxAt > 0 && Date.now() - this.lastRxAt > 20000;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || stale) {
        this.forceReconnect();
      } else {
        try {
          this.ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
        } catch {
          this.forceReconnect();
        }
      }
    };
    window.addEventListener("online", this.onWakeBound);
    window.addEventListener("focus", this.onWakeBound);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onWakeBound);
    }
  }

  private forceReconnect(): void {
    if (this.destroyed || this.cfg.mode !== "relay") return;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    const old = this.ws;
    this.ws = null;
    if (old) {
      old.onclose = null;
      old.onerror = null;
      old.onmessage = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
    this.openWebSocket();
  }

  private openWebSocket(): void {
    if (this.destroyed || this.cfg.mode !== "relay") return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const base = this.cfg.relayUrl.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://");
    const wsUrl = `${base}/ws?room=${encodeURIComponent(this.cfg.roomId)}&role=client`;
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      this.lastRxAt = Date.now();
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.lastRxAt = Date.now();
        this.emitStatus({ connected: true, error: null });
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - this.lastRxAt > 34000) {
            this.forceReconnect();
            return;
          }
          try {
            ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
          } catch {
            this.forceReconnect();
          }
        }, 15000);
      };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        this.lastRxAt = Date.now();
        void this.handleWsMessage(String(ev.data || ""));
      };
      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.emitStatus({ error: "中继连接异常，正在重试…" });
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.emitStatus({ connected: false, hostOnline: false });
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.destroyed) {
          if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = window.setTimeout(() => this.openWebSocket(), 2200);
        }
      };
    } catch (e) {
      this.emitStatus({
        connected: false,
        hostOnline: false,
        error: e instanceof Error ? e.message : "无法建立 WebSocket 连接",
      });
    }
  }

  private async handleWsMessage(raw: string): Promise<void> {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === "presence" || msg.type === "pong") {
      this.emitStatus({
        connected: true,
        hostOnline: Boolean(msg.hostOnline),
        error: msg.hostOnline ? null : "电脑端 Muse Switcher 暂未在线",
      });
      return;
    }
    if (msg.type === "error") {
      const id = typeof msg.id === "string" ? msg.id : "";
      const errText =
        msg.message === "host_offline"
          ? "电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联"
          : String(msg.message || "中继返回错误");
      if (id && this.pending.has(id)) {
        const p = this.pending.get(id)!;
        window.clearTimeout(p.timer);
        this.pending.delete(id);
        p.reject(new Error(errText));
      } else {
        this.emitStatus({ hostOnline: msg.message !== "host_offline", error: errText });
      }
      return;
    }
    if (msg.type === "e2ee" && typeof msg.iv === "string" && typeof msg.ct === "string" && this.cryptoKey) {
      try {
        const iv = b64ToBytes(msg.iv);
        const ct = b64ToBytes(msg.ct);
        const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
        const ctBuf = ct.buffer.slice(ct.byteOffset, ct.byteOffset + ct.byteLength) as ArrayBuffer;
        const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivBuf }, this.cryptoKey, ctBuf);
        const plainText = new TextDecoder().decode(plainBuf);
        const resp = JSON.parse(plainText) as { id?: string; ok?: boolean; data?: unknown; error?: string; dir?: string; roomId?: string };
        if (resp.dir && resp.dir !== "h2c") return;
        if (resp.roomId && this.cfg.mode === "relay" && resp.roomId !== this.cfg.roomId) return;
        if (resp.id && this.pending.has(resp.id)) {
          const p = this.pending.get(resp.id)!;
          window.clearTimeout(p.timer);
          this.pending.delete(resp.id);
          if (resp.ok) p.resolve(resp.data);
          else p.reject(new Error(resp.error || "桌面端执行失败"));
        }
      } catch {
        // ignore invalid/foreign frame
      }
    }
  }

  async rpc<T = unknown>(method: string, params: Record<string, unknown> = {}, timeoutMs = 25000): Promise<T> {
    const started = performance.now();
    if (this.cfg.mode === "lan") {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(`${this.cfg.hostUrl}/api/rpc`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.cfg.token}`,
          },
          body: JSON.stringify({ method, params }),
          signal: ctrl.signal,
        });
        window.clearTimeout(timer);
        if (res.status === 401) {
          throw new Error("配对令牌已失效，请在电脑端重新扫码配对");
        }
        const json = (await res.json()) as { ok?: boolean; data?: T; error?: string };
        const latency = Math.round(performance.now() - started);
        if (!json.ok) {
          throw new Error(json.error || `请求失败 (${res.status})`);
        }
        this.emitStatus({ connected: true, hostOnline: true, latencyMs: latency, error: null });
        return json.data as T;
      } catch (e) {
        window.clearTimeout(timer);
        const msg =
          e instanceof Error && e.name === "AbortError"
            ? "请求超时，请检查手机与电脑是否在同一网络"
            : e instanceof Error
              ? e.message
              : "连接电脑失败";
        this.emitStatus({ connected: false, hostOnline: false, error: msg });
        throw new Error(msg);
      }
    }

    // Remote E2EE WebSocket RPC
    if (!this.cryptoKey) await this.connect();
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.openWebSocket();
      throw new Error("正在连接公网加密中继，请稍候重试…");
    }
    const id = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = new TextEncoder().encode(
      JSON.stringify({
        id,
        method,
        params,
        ts: Date.now(),
        dir: "c2h",
        roomId: this.cfg.roomId,
      })
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.cryptoKey!, payload);
    const envelope = {
      v: 1,
      type: "e2ee",
      id,
      iv: bytesToB64(iv),
      ct: bytesToB64(new Uint8Array(ctBuf)),
    };

    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("远程响应超时，请确认电脑端在线"));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          this.emitStatus({
            connected: true,
            hostOnline: true,
            latencyMs: Math.round(performance.now() - started),
            error: null,
          });
          resolve(v as T);
        },
        reject,
        timer,
      });
      this.ws!.send(JSON.stringify(envelope));
    });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.onWakeBound && typeof window !== "undefined") {
      window.removeEventListener("online", this.onWakeBound);
      window.removeEventListener("focus", this.onWakeBound);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", this.onWakeBound);
      }
      this.onWakeBound = null;
    }
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    for (const p of this.pending.values()) {
      window.clearTimeout(p.timer);
      p.reject(new Error("连接已关闭"));
    }
    this.pending.clear();
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
  }
}
