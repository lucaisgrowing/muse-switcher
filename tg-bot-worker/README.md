# Muse Switcher Telegram 群助手（Cloudflare Worker）

一个轻量、零服务器成本的 Cloudflare Worker，用于接管 Muse Switcher 官方 Telegram 交流群的日常欢迎与智能答疑，并与现有的 GitHub Actions 发版广播（`notify-telegram-release.yml`）共存互不冲突。

## 功能特性

- **新人入群欢迎**：自动欢迎新进群成员并附上官网（macOS / Windows / Android）与文档入口，内置 15 秒防刷屏冷却。
- **基础问题自动答疑**：接入任意 OpenAI 兼容大模型 API（DeepSeek / Gemini / OpenRouter / OpenAI / 中转站均可），内置最新 Muse Switcher 知识库。
- **Bug / 新需求礼貌分流**：遇到报错、崩溃或新功能建议时，礼貌确认收到并引导补充系统/版本/脱敏诊断信息，明确告知群主会亲自跟进，绝不胡乱承诺修复。
- **克制触发防打扰**：
  - `@机器人`、回复机器人消息、`/help`、私聊 → 必答；
  - 群聊中出现明确的 Muse Switcher 提问/报错关键词 → 主动礼貌搭话（带冷却与二次 `[SKIP]` 过滤，不打断群友闲聊或群主回复）。

## 3 分钟部署步骤

### 1. 关闭机器人隐私模式（让机器人能看到群内普通提问）
在 Telegram 找到 `@BotFather`：
1. 发送 `/setprivacy`
2. 选择你的机器人
3. 选择 `Disable`

### 2. 部署 Worker 并写入 Secrets

```bash
cd tg-bot-worker

# 1. 部署 Worker（会输出类似 https://muse-switcher-tg-bot.<你的子域>.workers.dev）
npx wrangler deploy

# 2. 写入必填 Secrets（不会写入代码库）
npx wrangler secret put TELEGRAM_BOT_TOKEN      # 与 GitHub Actions 用同一个即可
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET # 随便生成一串 32 位随机字符
npx wrangler secret put ALLOWED_CHAT_IDS        # 你的群 Chat ID（如 -100xxxxxxxxxx）
npx wrangler secret put LLM_API_KEY             # 大模型 API Key

# 3. 可选：如果不是 OpenAI 官方地址/模型，按需覆盖
npx wrangler secret put LLM_API_BASE            # 例如 https://api.deepseek.com/v1
npx wrangler secret put LLM_MODEL               # 例如 deepseek-chat
npx wrangler secret put BOT_USERNAME            # 机器人用户名（不含 @）
npx wrangler secret put OWNER_USER_IDS          # 群主 Telegram 数字 User ID（防插嘴）
```

### 3. 绑定 Telegram Webhook

```bash
curl -X POST "https://api.telegram.org/bot<你的BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://muse-switcher-tg-bot.<你的子域>.workers.dev/webhook",
    "secret_token": "<你刚才设置的TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "chat_member"]
  }'
```

返回 `{"ok":true,"result":true,"description":"Webhook was set"}` 即刻生效！
