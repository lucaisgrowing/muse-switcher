# Muse Switcher — 免费公网加密中继（Cloudflare Worker）

如果手机和电脑**不在同一个 Wi-Fi**（例如出门用 4G/5G），可以 1 分钟将本目录部署到你自己的 Cloudflare 账号（**免费额度每天 10 万次请求**）。

中继只负责转发 **AES-256-GCM 端到端加密后的密文帧**，服务器看不到任何对话、账号信息或 Cookie。

## 一键部署步骤

> ⚠️ **注意**：必须先 `cd relay-worker` 进入本目录再执行命令！如果在仓库根目录直接运行，Wrangler 会报 `Could not detect a directory containing static files`。

1. 在电脑终端进入本目录并登录 Cloudflare：
   ```bash
   cd relay-worker
   npx wrangler login
   ```
2. 部署 Worker：
   ```bash
   npx wrangler deploy
   ```
3. 部署完成后终端会打印一个域名，例如：
   `https://muse-switcher-relay.<your-subdomain>.workers.dev`
4. 直接粘贴到桌面端 **「手机互联 → 公网加密中继」**（自动兼容 `https://` 与 `wss://`），点击 **「保存并连接」** 会自动执行 3 步实测（地址规范化 + `/health` 检测 + WebSocket 加密通道握手），绿勾通过后扫码即可在 4G/5G 外网畅聊！

## 常见问题排查

- **`Could not detect a directory containing static files`**：未进入 `relay-worker` 目录，请先运行 `cd relay-worker` 再执行 `npx wrangler deploy`。
- **不确定是否部署成功**：把终端输出整段粘贴进桌面端「手机互联 → 部署报错一键排障」即可自动诊断并实测连通性。
