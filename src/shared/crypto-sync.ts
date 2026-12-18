import crypto from "node:crypto";
import type {
  CookieSpec,
  ExternalAgentRecord,
  GroupChatRecord,
  MuseAccountRecord,
  MuseCodeProviderRecord,
  PluginRecord,
  SiteAdapterConfig,
  SkillRecord,
  WebDavConfig,
  WebDavPushResult,
  WebDavTestResult,
} from "./types";

export interface EncryptedBackupEnvelope {
  format: "muse-switcher-backup-v1";
  kdf: "pbkdf2-sha256";
  iterations: number;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  exportedAtMs: number;
  summary: {
    accountCount: number;
    cookieAccountCount: number;
    groupCount: number;
    skillCount: number;
    pluginCount: number;
  };
}

export interface BackupPayload {
  version: number;
  exportedAtMs: number;
  accounts: MuseAccountRecord[];
  accountCookies: Record<string, CookieSpec[]>;
  groupChats: GroupChatRecord[];
  externalAgents: ExternalAgentRecord[];
  museCodeProviders?: MuseCodeProviderRecord[];
  skills: SkillRecord[];
  plugins: PluginRecord[];
  siteAdapterOverrides: SiteAdapterConfig[];
}

const PBKDF2_ITERATIONS = 120_000;

export function encryptBackupPayload(
  payload: BackupPayload,
  passphrase: string
): EncryptedBackupEnvelope {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error("加密口令长度至少需要 4 位");
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(cleanPass, salt, PBKDF2_ITERATIONS, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const cookieAccountCount = Object.values(payload.accountCookies).filter(
    (list) => Array.isArray(list) && list.length > 0
  ).length;

  return {
    format: "muse-switcher-backup-v1",
    kdf: "pbkdf2-sha256",
    iterations: PBKDF2_ITERATIONS,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    exportedAtMs: payload.exportedAtMs,
    summary: {
      accountCount: payload.accounts.length,
      cookieAccountCount,
      groupCount: payload.groupChats.length,
      skillCount: payload.skills.length,
      pluginCount: payload.plugins.filter((p) => !p.builtin).length,
    },
  };
}

export function decryptBackupEnvelope(
  rawJson: string,
  passphrase: string
): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch {
    throw new Error("备份文件不是合法的 JSON 格式");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("备份文件内容格式无效");
  }
  const env = parsed as Partial<EncryptedBackupEnvelope>;
  if (env.format !== "muse-switcher-backup-v1") {
    throw new Error("不支持的备份文件格式（需要 .musebackup 加密备份）");
  }
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error("请输入至少 4 位解密口令");
  }
  try {
    const salt = Buffer.from(env.salt || "", "base64");
    const iv = Buffer.from(env.iv || "", "base64");
    const tag = Buffer.from(env.tag || "", "base64");
    const ciphertext = Buffer.from(env.ciphertext || "", "base64");
    if (salt.length < 16 || iv.length !== 12 || tag.length !== 16) {
      throw new Error("备份加密参数无效");
    }
    const iterations =
      typeof env.iterations === "number" &&
      Number.isInteger(env.iterations) &&
      env.iterations >= 10_000 &&
      env.iterations <= 1_000_000
        ? env.iterations
        : PBKDF2_ITERATIONS;
    const key = crypto.pbkdf2Sync(cleanPass, salt, iterations, 32, "sha256");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const payload = JSON.parse(decrypted) as BackupPayload;
    if (!payload || !Array.isArray(payload.accounts)) {
      throw new Error("备份数据结构损坏");
    }
    return payload;
  } catch (err) {
    if (err instanceof Error && err.message.includes("损坏")) throw err;
    throw new Error("解密失败：口令不正确或备份文件已损坏");
  }
}

/**
 * Converts legacy Chrome extension `muse-accounts-YYYY-MM-DD.json` export into accounts + cookies.
 */
export function parseLegacyChromeExtensionExport(rawJson: string): {
  accounts: Array<{ alias: string; note: string; savedAt: number; cookies: CookieSpec[] }>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.trim());
  } catch {
    throw new Error("旧版扩展导出文件不是合法 JSON");
  }
  if (!parsed || typeof parsed !== "object" || !("profiles" in parsed)) {
    throw new Error("未检测到旧版 Muse Switcher 扩展的 profiles 字段");
  }
  const profiles = (parsed as { profiles: Record<string, unknown> }).profiles;
  if (!profiles || typeof profiles !== "object") {
    throw new Error("profiles 格式无效");
  }

  const out: Array<{ alias: string; note: string; savedAt: number; cookies: CookieSpec[] }> = [];
  for (const val of Object.values(profiles)) {
    if (!val || typeof val !== "object") continue;
    const p = val as Record<string, unknown>;
    const rawCookies = Array.isArray(p.cookies) ? p.cookies : [];
    const cookies: CookieSpec[] = [];
    for (const c of rawCookies) {
      if (!c || typeof c !== "object") continue;
      const co = c as Record<string, unknown>;
      if (typeof co.name !== "string" || !co.name) continue;
      cookies.push({
        name: co.name,
        value: typeof co.value === "string" ? co.value : "",
        domain: typeof co.domain === "string" && co.domain ? co.domain : ".muse.ai",
        path: typeof co.path === "string" && co.path ? co.path : "/",
        secure: Boolean(co.secure),
        httpOnly: Boolean(co.httpOnly),
        sameSite:
          co.sameSite === "lax" || co.sameSite === "strict" || co.sameSite === "none"
            ? co.sameSite
            : "unspecified",
        expirationDate: typeof co.expirationDate === "number" ? co.expirationDate : undefined,
        hostOnly: Boolean(co.hostOnly),
        session: Boolean(co.session),
      });
    }
    out.push({
      alias: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "导入账号",
      note: typeof p.note === "string" ? p.note.trim() : "",
      savedAt: typeof p.savedAt === "number" ? p.savedAt : Date.now(),
      cookies,
    });
  }
  if (out.length === 0) {
    throw new Error("旧版扩展备份中没有任何可导入的账号");
  }
  return { accounts: out };
}

function resolveWebDavFileUrl(cfg: WebDavConfig): string {
  const base = cfg.url.trim();
  if (!base) throw new Error("请填写 WebDAV 地址");
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error("WebDAV 地址格式无效");
  }
  const host = parsed.hostname.toLowerCase();
  const isLan =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("192.168.") ||
    host.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith(".local");
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLan)) {
    throw new Error("公网 WebDAV 仅支持 HTTPS（局域网地址可使用 HTTP）");
  }
  const filename = (cfg.filename || "muse-switcher-sync.musebackup").trim().replace(/^\/+/, "");
  const cleanBase = parsed.toString().replace(/\/+$/, "");
  if (cleanBase.endsWith(`/${filename}`)) return cleanBase;
  return `${cleanBase}/${filename}`;
}

function buildWebDavAuthHeader(cfg: WebDavConfig): Record<string, string> {
  if (!cfg.username && !cfg.password) return {};
  const token = Buffer.from(`${cfg.username}:${cfg.password}`, "utf8").toString("base64");
  return { Authorization: `Basic ${token}` };
}

export async function testWebDavConnection(cfg: WebDavConfig): Promise<WebDavTestResult> {
  const remoteUrl = resolveWebDavFileUrl(cfg);
  const headers = buildWebDavAuthHeader(cfg);
  try {
    const res = await fetch(remoteUrl, { method: "HEAD", headers });
    if (res.status === 200 || res.status === 204) {
      return {
        ok: true,
        remoteUrl,
        fileExists: true,
        message: "连接成功，云端已存在同步文件",
      };
    }
    if (res.status === 404) {
      return {
        ok: true,
        remoteUrl,
        fileExists: false,
        message: "连接成功，云端尚无备份文件（上传后自动创建）",
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        remoteUrl,
        fileExists: false,
        message: `认证失败（HTTP ${res.status}），请检查用户名与应用密码`,
      };
    }
    return {
      ok: false,
      remoteUrl,
      fileExists: false,
      message: `服务器返回 HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      remoteUrl,
      fileExists: false,
      message: `无法连接 WebDAV：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function pushEncryptedWebDav(
  cfg: WebDavConfig,
  payload: BackupPayload,
  passphrase: string
): Promise<WebDavPushResult> {
  const remoteUrl = resolveWebDavFileUrl(cfg);
  const envelope = encryptBackupPayload(payload, passphrase);
  const body = JSON.stringify(envelope, null, 2);
  const res = await fetch(remoteUrl, {
    method: "PUT",
    headers: {
      ...buildWebDavAuthHeader(cfg),
      "Content-Type": "application/json; charset=utf-8",
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`WebDAV 上传失败（HTTP ${res.status}）`);
  }
  return {
    remoteUrl,
    accountCount: envelope.summary.accountCount,
    cookieAccountCount: envelope.summary.cookieAccountCount,
    sizeBytes: Buffer.byteLength(body, "utf8"),
  };
}

export async function pullEncryptedWebDav(
  cfg: WebDavConfig,
  passphrase: string
): Promise<BackupPayload> {
  const remoteUrl = resolveWebDavFileUrl(cfg);
  const res = await fetch(remoteUrl, {
    method: "GET",
    headers: buildWebDavAuthHeader(cfg),
  });
  if (res.status === 404) {
    throw new Error("云端尚未找到备份文件，请先在另一端点击加密上传");
  }
  if (!res.ok) {
    throw new Error(`WebDAV 拉取失败（HTTP ${res.status}）`);
  }
  const raw = await res.text();
  return decryptBackupEnvelope(raw, passphrase);
}
