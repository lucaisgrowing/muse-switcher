# Muse Switcher Telegram 社区助手

零依赖（仅需 Node.js 20+）轻量群管脚本，用于 `@MuseSwitcherBot`：

- **新成员入群欢迎语**（2 分钟后自动清理，不刷屏）
- **快捷指令**：`/download`、`/release`（实时拉取最新 GitHub Release）、`/faq`、`/relay`、`/issue`、`/rules`
- **防广告/防号商过滤**：自动清理非管理员发送的卖号、中转站硬广等垃圾消息

## 快速启动

1. 在 `tools/tg-bot/.env` 中写入你的 Bot Token（该文件已被 `.gitignore` 忽略，不会提交到 Git）：

```env
TELEGRAM_BOT_TOKEN=你的_bot_token
```

2. 运行：

```bash
node tools/tg-bot/index.mjs
```

如需后台常驻（macOS / Linux / VPS），可用 `pm2 start tools/tg-bot/index.mjs --name muse-tg-bot` 或 `systemd` 托管。

## GitHub Release 自动播报（零服务器成本）

仓库已配置 [notify-telegram-release.yml](../../.github/workflows/notify-telegram-release.yml)，只需在 GitHub 仓库 Secrets 中配置：
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`（群组数字 ID，例如 `-100xxxxxxxxxx`）

每次发布新 Release 时会自动向群组发送更新公告并尝试置顶。
