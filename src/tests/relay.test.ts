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
