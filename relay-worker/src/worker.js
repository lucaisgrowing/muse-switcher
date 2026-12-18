/**
 * Muse Switcher E2EE WebSocket Relay (Cloudflare Worker + Durable Objects)
 *
 * Security model:
 * - Zero plaintext visibility: desktop host and mobile clients encrypt all RPC payloads
 *   locally using AES-256-GCM with the key embedded in the pairing QR code fragment (#key=...).
 * - This worker only routes opaque encrypted frames between `host` and `client` sockets
 *   inside the same `roomId` Durable Object.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (url.pathname === "/health" || url.pathname === "/") {
      return new Response(
        JSON.stringify({ ok: true, service: "muse-switcher-relay", version: 2, authHeader: true }),
        { status: 200, headers: { "Content-Type": "application/json", ...CORS_HEADERS } }
      );
    }
    if (url.pathname === "/ws") {
      const room = (url.searchParams.get("room") || "").trim();
      const role = (url.searchParams.get("role") || "client").trim();
      if (!/^[a-zA-Z0-9_-]{12,64}$/.test(room)) {
        return new Response("Invalid room id", { status: 400, headers: CORS_HEADERS });
      }
      if (role !== "host" && role !== "client") {
        return new Response("Invalid role", { status: 400, headers: CORS_HEADERS });
      }
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426, headers: CORS_HEADERS });
      }
      const id = env.RELAY_ROOM.idFromName(room);
      const stub = env.RELAY_ROOM.get(id);
      return stub.fetch(request);
    }
    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  },
};

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const MAX_FRAME_BYTES = 512 * 1024;
const MAX_CLIENTS_PER_ROOM = 16;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_FRAMES = 180;

export class RelayRoom {
  constructor(state) {
    this.state = state;
    this.rateCounters = new WeakMap();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get("role") === "host" ? "host" : "client";
    let selectedProto = null;

    // Authenticate desktop host registration (persisting SHA-256 hash of host token in DO storage)
    // Accepts Authorization: Bearer <token>, Sec-WebSocket-Protocol: muse-host.<token>, or legacy ?token=
    if (role === "host") {
      const authHeader = (request.headers.get("Authorization") || "").trim();
      const protoHeader = (request.headers.get("Sec-WebSocket-Protocol") || "").trim();
      let token = "";
      if (authHeader.toLowerCase().startsWith("bearer ")) {
        token = authHeader.slice(7).trim();
      } else if (protoHeader) {
        const parts = protoHeader.split(",").map((s) => s.trim());
        const hit = parts.find((p) => p.startsWith("muse-host."));
        if (hit) {
          token = hit.slice("muse-host.".length).trim();
          selectedProto = hit;
        }
      }
      if (!token) {
        token = (url.searchParams.get("token") || "").trim();
      }
      if (token.length < 16 || token.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
        return new Response("Forbidden: host token required", { status: 403, headers: CORS_HEADERS });
      }
      const tokenHash = await sha256Hex(token);
      const storedHash = await this.state.storage.get("hostTokenHash");
      if (storedHash) {
        if (!constantTimeEqual(tokenHash, storedHash)) {
          return new Response("Forbidden: invalid host token", { status: 403, headers: CORS_HEADERS });
        }
      } else {
        await this.state.storage.put("hostTokenHash", tokenHash);
      }
    } else {
      const existingClients = this.state.getWebSockets("client");
      if (existingClients.length >= MAX_CLIENTS_PER_ROOM) {
        return new Response("Too many client connections in room", { status: 429, headers: CORS_HEADERS });
      }
    }

    const pair = new WebSocketPair();
    const [clientSide, serverSide] = Object.values(pair);

    // If the authenticated desktop host reconnects, replace stale host sockets in this room
    if (role === "host") {
      for (const oldHost of this.state.getWebSockets("host")) {
        try {
          oldHost.close(1000, "replaced_by_new_host");
        } catch (_) {}
      }
    }

    this.state.acceptWebSocket(serverSide, [role]);

    const hosts = this.state.getWebSockets("host");
    const clients = this.state.getWebSockets("client");

    // Inform newly joined socket of current room presence
    this.safeSend(serverSide, {
      type: "presence",
      hostOnline: hosts.length > 0,
      clients: clients.length,
    });

    // Notify opposite side about presence change
    if (role === "host") {
      for (const c of clients) {
        this.safeSend(c, { type: "presence", hostOnline: true, clients: clients.length });
      }
    } else {
      for (const h of hosts) {
        this.safeSend(h, { type: "presence", hostOnline: true, clients: clients.length });
      }
    }

    const upgradeHeaders = selectedProto ? { "Sec-WebSocket-Protocol": selectedProto } : undefined;
    return new Response(null, { status: 101, webSocket: clientSide, headers: upgradeHeaders });
  }

  async webSocketMessage(ws, message) {
    const byteLen =
      typeof message === "string"
        ? message.length * 2
        : message && typeof message.byteLength === "number"
          ? message.byteLength
          : 0;
    if (byteLen > MAX_FRAME_BYTES * 2) {
      this.safeSend(ws, { type: "error", message: "frame_too_large" });
      return;
    }
    const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
    if (raw.length > MAX_FRAME_BYTES) {
      this.safeSend(ws, { type: "error", message: "frame_too_large" });
      return;
    }

    const now = Date.now();
    let bucket = this.rateCounters.get(ws);
    if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
      bucket = { start: now, count: 0 };
      this.rateCounters.set(ws, bucket);
    }
    bucket.count += 1;
    if (bucket.count > RATE_MAX_FRAMES) {
      this.safeSend(ws, { type: "error", message: "rate_limited" });
      return;
    }

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      return;
    }

    const tags = this.state.getTags(ws);
    const role = tags.includes("host") ? "host" : "client";
    const hosts = this.state.getWebSockets("host");
    const clients = this.state.getWebSockets("client");

    if (parsed && parsed.type === "ping") {
      this.safeSend(ws, {
        type: "pong",
        hostOnline: hosts.length > 0,
        clients: clients.length,
        ts: Date.now(),
      });
      return;
    }

    // Forward opaque E2EE envelopes between desktop host and mobile clients
    if (role === "client") {
      if (hosts.length === 0) {
        this.safeSend(ws, {
          type: "error",
          id: parsed && parsed.id ? parsed.id : null,
          message: "host_offline",
        });
        return;
      }
      for (const h of hosts) {
        try {
          h.send(raw);
        } catch (_) {}
      }
    } else {
      for (const c of clients) {
        try {
          c.send(raw);
        } catch (_) {}
      }
    }
  }

  async webSocketClose(ws) {
    this.broadcastPresence(ws);
  }

  async webSocketError(ws) {
    this.broadcastPresence(ws);
  }

  broadcastPresence(closingWs) {
    const hosts = this.state.getWebSockets("host").filter((s) => s !== closingWs);
    const clients = this.state.getWebSockets("client").filter((s) => s !== closingWs);
    const payload = { type: "presence", hostOnline: hosts.length > 0, clients: clients.length };
    for (const h of hosts) this.safeSend(h, payload);
    for (const c of clients) this.safeSend(c, payload);
  }

  safeSend(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch (_) {}
  }
}
