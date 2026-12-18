import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { parsePairingInput } from "../mobile/transport";

test("Relay pairing URL parser handles LAN, Tailscale, and remote E2EE URLs", () => {
  const lan = parsePairingInput("http://192.168.1.25:17420/#pair=abcdef1234567890");
  assert.deepEqual(lan, {
    mode: "lan",
    hostUrl: "http://192.168.1.25:17420",
    token: "abcdef1234567890",
  });

  const tailscale = parsePairingInput("#pair=tok999999999999", "http://100.64.0.9:17420");
  assert.deepEqual(tailscale, {
    mode: "lan",
    hostUrl: "http://100.64.0.9:17420",
    token: "tok999999999999",
  });

  const remote = parsePairingInput(
    "https://museswitcher.org/mobile/#relay=wss%3A%2F%2Frelay.example.workers.dev&room=aabbccddeeff001122334455&key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
  );
  assert.deepEqual(remote, {
    mode: "relay",
    relayUrl: "wss://relay.example.workers.dev",
    roomId: "aabbccddeeff001122334455",
    e2eeKey: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  });

  assert.equal(parsePairingInput("not-a-valid-link"), null);
  assert.equal(
    parsePairingInput("#relay=javascript%3Aalert(1)&room=aabbccddeeff001122334455&key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"),
    null
  );
});

test("Relay AES-256-GCM wire envelope matches Web Crypto / CryptoKit / Rust layout", async () => {
  const keyBytes = crypto.randomBytes(32);
  const ivBytes = crypto.randomBytes(12);
  const payload = JSON.stringify({ id: "req_1", method: "relay.snapshot", params: {} });

  // Encrypt with Node crypto (equivalent to Swift CryptoKit / Rust aes-gcm: ciphertext || 16-byte tag)
  const cipher = crypto.createCipheriv("aes-256-gcm", keyBytes, ivBytes);
  const enc = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combinedCt = Buffer.concat([enc, tag]);

  // Decrypt with standard Web Crypto API (identical to src/mobile/transport.ts)
  const webKey = await crypto.webcrypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plainBuf = await crypto.webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: ivBytes },
    webKey,
    combinedCt
  );
  const decoded = JSON.parse(new TextDecoder().decode(plainBuf));
  assert.equal(decoded.id, "req_1");
  assert.equal(decoded.method, "relay.snapshot");
});

test("Relay worker advertises v2 authHeader, accepts Bearer/Subprotocol/legacy auth, and echoes subprotocol", async () => {
  const path = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const workerUrl = pathToFileURL(path.resolve(process.cwd(), "relay-worker/src/worker.js")).href;
  const esmImport = new Function("u", "return import(u)") as (u: string) => Promise<{
    default: { fetch: (req: Request, env: unknown) => Promise<Response> };
    RelayRoom: new (state: unknown) => { fetch: (req: Request) => Promise<Response> };
  }>;
  const mod = await esmImport(workerUrl);
  const worker = mod.default;
  const { RelayRoom } = mod;

  // 1. /health reports v2 + authHeader: true
  const healthRes = await worker.fetch(new Request("https://relay.example.org/health"), {});
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.service, "muse-switcher-relay");
  assert.equal(healthJson.version, 2);
  assert.equal(healthJson.authHeader, true);

  // 2. Mock Durable Object state + WebSocketPair + Response (Node's Fetch Response forbids 101)
  const origWebSocketPair = (globalThis as Record<string, unknown>).WebSocketPair;
  const origResponse = globalThis.Response;
  class MockWebSocketPair {
    0 = { send() {}, close() {} };
    1 = { send() {}, close() {} };
  }
  class PatchedResponse extends origResponse {
    public ws?: unknown;
    public customStatus?: number;
    public customHeaders?: Headers;
    constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
      if (init && init.status === 101) {
        super(null, { status: 200, headers: init.headers });
        this.ws = init.webSocket;
        this.customStatus = 101;
        this.customHeaders = new Headers(init.headers);
      } else {
        super(body, init);
      }
    }
  }
  (globalThis as Record<string, unknown>).WebSocketPair = MockWebSocketPair;
  globalThis.Response = PatchedResponse as typeof Response;
  try {
    const store = new Map<string, unknown>();
    const sockets: Array<{ ws: unknown; tags: string[] }> = [];
    const state = {
      storage: {
        get: async (k: string) => store.get(k),
        put: async (k: string, v: unknown) => {
          store.set(k, v);
        },
      },
      acceptWebSocket(ws: unknown, tags: string[]) {
        sockets.push({ ws, tags });
      },
      getWebSockets(tag: string) {
        return sockets.filter((s) => s.tags.includes(tag)).map((s) => s.ws);
      },
      getTags(ws: unknown) {
        return sockets.find((s) => s.ws === ws)?.tags ?? [];
      },
    };
    const room = new RelayRoom(state);
    const tok = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

    // Register with Authorization: Bearer
    const r1 = (await room.fetch(
      new Request("https://relay.example.org/ws?room=room1234567890&role=host", {
        headers: { Upgrade: "websocket", Authorization: `Bearer ${tok}` },
      })
    )) as unknown as PatchedResponse;
    assert.equal(r1.customStatus, 101);

    // Reject wrong token with 403
    const rBad = await room.fetch(
      new Request("https://relay.example.org/ws?room=room1234567890&role=host", {
        headers: { Upgrade: "websocket", Authorization: "Bearer wrong_token_000000000000" },
      })
    );
    assert.equal(rBad.status, 403);

    // Accept Sec-WebSocket-Protocol: muse-host.<token> AND echo it back on 101
    const rProto = (await room.fetch(
      new Request("https://relay.example.org/ws?room=room1234567890&role=host", {
        headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": `muse-host.${tok}` },
      })
    )) as unknown as PatchedResponse;
    assert.equal(rProto.customStatus, 101);
    assert.equal(rProto.customHeaders?.get("Sec-WebSocket-Protocol"), `muse-host.${tok}`);

    // Accept legacy ?token= for backwards compatibility
    const rLegacy = (await room.fetch(
      new Request(`https://relay.example.org/ws?room=room1234567890&role=host&token=${tok}`, {
        headers: { Upgrade: "websocket" },
      })
    )) as unknown as PatchedResponse;
    assert.equal(rLegacy.customStatus, 101);
  } finally {
    (globalThis as Record<string, unknown>).WebSocketPair = origWebSocketPair;
    globalThis.Response = origResponse;
  }
});
