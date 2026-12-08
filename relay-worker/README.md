# Muse Switcher — 免费公网加密中继（Cloudflare Worker）

如果手机和电脑**不在同一个 Wi-Fi**（例如出门用 4G/5G），可以 1 分钟将本目录部署到你自己的 Cloudflare 账号（**免费额度每天 10 万次请求**）。

中继只负责转发 **AES-256-GCM 端到端加密后的密文帧**，服务器看不到任何对话、账号信息或 Cookie。

## 一键部署步骤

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
4. 把它改成 `wss://muse-switcher-relay.<your-subdomain>.workers.dev` 填入桌面端 **「手机互联 → 公网加密中继」**，即可生成外网端到端加密配对二维码！
