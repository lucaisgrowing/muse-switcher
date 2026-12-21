# Muse Switcher 繁體中文（台灣用語）版

這個分支以上游 `lucaisgrowing/muse-switcher` v1.9.4 為基礎，把 Windows 桌面版介面改成台灣資訊科技用語的繁體中文。

## 做法

- 程式邏輯保留原本的簡體字串：這些字串會拿來比對 Muse 網頁文字與後端訊息，直接改字會讓登入判定、額度偵測、自動核准等功能失效。
- 只在顯示時轉換：`src/renderer/zh-tw.ts` 在中文模式下把畫面文字、`placeholder`／`title`／`aria-label` 屬性與 `confirm()`／`alert()` 對話框轉成繁體。使用者輸入框與標記 `data-no-i18n="1"` 的內容不轉換。英文模式不受影響。
- 對照表 `src/renderer/zh-tw-data.ts` 由 `scripts/gen_zh_tw.py` 產生：OpenCC `s2twp`（台灣片語）＋`s2tw`（單字備援）＋台灣資訊用語修正表（帳號、預設、連接埠、外掛、範本、權杖、憑證、自訂、用戶端、核准、權限、工作台、意見回饋、資料夾、群組聊天等）。
- 原生字串直接改：系統匣選單、選擇資料夾對話框標題、`tauri.conf.json` 說明與 NSIS 語言。
- `<html lang="zh-TW">`，字型優先使用微軟正黑體。

## 重新產生對照表

```bash
pip install opencc
python3 scripts/gen_zh_tw.py .
```

上游有新版本時：把這個分支 rebase 到新的 tag，再執行上面的指令重新產生對照表。

## 建置 Windows 版

在 Windows 上：

```bash
npm ci
npm run build:win
```

在 Linux 上交叉編譯（只產生 exe，不含安裝程式）：

```bash
npm ci && npm run build:ui && npm run build:mobile
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin
cd windows/src-tauri
XWIN_ACCEPT_LICENSE=1 cargo xwin build --release --target x86_64-pc-windows-msvc --features tauri/custom-protocol
# 產出：windows/src-tauri/target/x86_64-pc-windows-msvc/release/muse-switcher.exe
```

## 注意

- 程式內建的自動更新會下載上游官方版（簡體），請在設定中關閉「自動檢查更新」。
- 自行建置的 exe 沒有程式碼簽章，首次執行時 SmartScreen 會警告。
- 手機配對頁（`src/mobile`）仍為簡體。
