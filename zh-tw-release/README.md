# 繁體中文版成品（Muse Switcher 1.9.4，台灣用語）

由本分支原始碼建置（Linux 交叉編譯，`cargo xwin`）。這是非官方修改版，exe 沒有程式碼簽章。

| 路徑 | 用途 |
|---|---|
| `muse-switcher.exe` | Windows 主程式。先安裝官方 1.9.4，結束程式後取代 `%LOCALAPPDATA%\Muse Switcher\muse-switcher.exe`（原檔請先備份） |
| `mobile/` | 手機配對頁，結構與安裝資料夾的 `mobile\` 相同（含 `assets\`），直接覆蓋同名檔案 |
| `SHA256SUMS.txt` | 檔案的 SHA-256 |

注意：

- 程式的自動更新會裝回上游官方簡體版，請在設定中關閉「自動檢查更新」。
- 首次執行時 SmartScreen 會警告。
- 4G/5G 中繼模式預設開啟 museswitcher.org 的官方手機頁，仍為簡體。
- 作法與重新建置方式見根目錄的 `ZH-TW.md`。
