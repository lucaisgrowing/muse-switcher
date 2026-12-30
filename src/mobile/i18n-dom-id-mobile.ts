import { EXACT_PHRASES_ID, REGEX_RULES_ID, localizeEmbeddedUnitsId } from "../renderer/i18n-dom-id";

export const MOBILE_EXACT_PHRASES_ID: Record<string, string> = {
  "⚠️ 该账号有待确认的工具授权": "⚠️ Akun ini memiliki izin alat yang belum dikonfirmasi",
  "拒绝": "Tolak",
  "允许": "Izinkan",
  "基础": "Dasar",
  "在线": "Online",
  "当前会话暂无消息，直接发一条消息开始吧": "Belum ada pesan di sesi ini, kirimkan pesan pertama untuk memulai",
  "↻ 重新同步历史记录": "↻ Sinkronkan ulang riwayat",
  "↑ 加载更早历史": "↑ Muat riwayat lebih lama",
  "🎬 视频已生成 · 可在电脑端查看或下载原片": "🎬 Video sudah dibuat · bisa dilihat atau diunduh di komputer",
  "我": "Saya",
  "Muse 正在思考回复…": "Muse sedang memikirkan balasan…",
  "■ 停止": "■ Berhenti",
  "群聊还没有消息，点下方 @成员 或直接发送": "Grup Chat belum ada pesan, ketik @anggota atau kirim langsung",
  "回复中": "Sedang membalas",
  "待授权": "Menunggu izin",
  "失败": "Gagal",
  "等待响应…": "Menunggu balasan…",
  "手机互联": "Koneksi Ponsel",
  "重连中": "Menyambung ulang",
  "连接中": "Menghubungkan",
  "GitHub 开源仓库": "Repositori GitHub terbuka",
  "Relay 手机互联连接设置": "Pengaturan Koneksi Ponsel Relay",
  "Relay 连接设置": "Pengaturan Koneksi Relay",
  "对话": "Percakapan",
  "空间": "Ruang",
  "群聊": "Grup Chat",
  "账号设置": "Pengaturan Akun",
  "Muse 导航": "Navigasi Muse",
  "+ 新对话": "+ Percakapan baru",
  "💬 主聊天": "💬 Obrolan utama",
  "🗂️ 空间": "🗂️ Ruang",
  "⚙️ 账号设置": "⚙️ Pengaturan Akun",
  "旁聊列表": "Daftar Percakapan Samping",
  "刷新旁聊列表": "Muat ulang daftar Percakapan Samping",
  "刷新旁聊": "Muat ulang Percakapan Samping",
  "正在从电脑端同步旁聊列表…": "Menyinkronkan daftar Percakapan Samping dari komputer…",
  "当前账号暂无旁聊，点右上角可新建或刷新": "Akun ini belum memiliki Percakapan Samping, ketuk ikon di kanan atas untuk membuat atau memuat ulang",
  "手机互联 · 配对电脑": "Koneksi Ponsel · Hubungkan ke komputer",
  "通过一个移动端管理电脑上的全部 Muse 账号": "Mengelola semua akun Muse di komputer dari ponsel",
  "扫码或粘贴配对链接": "Pindai kode atau tempel tautan pairing",
  "在电脑端 Muse Switcher 打开顶栏「手机互联」开启服务，直接用手机相机扫描二维码即可自动连接；也可以复制配对链接粘贴在下方：": "Di Muse Switcher di komputer, buka «Koneksi Ponsel» di bilah atas untuk mengaktifkan layanan, lalu pindai kode QR dengan kamera ponsel untuk terhubung otomatis; Anda juga bisa menyalin tautan pairing dan menempelkannya di bawah:",
  "完整配对链接（请从电脑端点「复制配对链接」）": "Tautan pairing lengkap (dari «Salin tautan pairing» di komputer)",
  "连接电脑端": "Hubungkan ke komputer",
  "提示": "Peringatan",
  "局域网 / Tailscale 直连": "LAN / Tailscale langsung",
  "：手机和电脑在同一 Wi-Fi（或 Tailscale）下零配置直连。": "· ponsel dan komputer di Wi-Fi yang sama (atau Tailscale) terhubung langsung tanpa konfigurasi.",
  "出门 4G/5G 远程连接": "Koneksi jarak jauh lewat 4G/5G saat keluar",
  "：可在电脑端配置免费的 Cloudflare Worker 中继地址，所有对话经 AES-256-GCM 端到端加密传输。": "· bisa mengatur alamat relay Cloudflare gratis di komputer, semua percakapan ditransfer dengan enkripsi end-to-end AES-256-GCM.",
  "凭证安全提示": "Peringatan keamanan kredensial",
  "：为兼容主屏幕 PWA，配对密钥保存在当前浏览器本地存储（": "· agar kompatibel dengan PWA layar utama, kunci pairing disimpan di penyimpanan lokal browser saat ini (",
  "）中；共享设备或录屏后，请在电脑端点击「重置配对密钥」立即作废旧令牌。": "); pada perangkat bersama atau saat merekam layar, klik «Reset kunci pairing» di komputer untuk langsung membatalkan token lama.",
  "粘贴电脑端复制的完整链接（必须包含 #pair=... 或 #relay=...&room=...&key=...）": "Tempel tautan lengkap yang disalin dari komputer (wajib memuat #pair=... atau #relay=...&room=...&key=...)",
  "⚡ 最充裕": "⚡ Paling banyak sisa",
  "🔗 Relay 连接": "🔗 Koneksi Relay",
  "切换 Muse 账号": "Ganti akun Muse",
  "同步状态与额度": "Sinkronkan status dan kuota",
  "同步状态": "Sinkronkan status",
  "暂无账号，请先在电脑端添加": "Belum ada akun, tambahkan dulu di komputer",
  "工作中": "Sedang bekerja",
  "正在同步账号": "Menyinkronkan akun",
  "刷新": "Muat ulang",
  "正在连接电脑端…": "Menghubungkan ke komputer…",
  "电脑端还没有添加 Muse 账号": "Komputer belum menambahkan akun Muse",
  "正在连接电脑端 Muse Switcher…": "Menghubungkan ke Muse Switcher di komputer…",
  "Muse 正在回复…": "Muse sedang membalas…",
  "↪ 续聊": "↪ Lanjutkan percakapan",
  "旁聊与会话列表": "Daftar Percakapan Samping dan sesi",
  "带上下文切到最充裕号继续聊": "Beralih ke akun dengan sisa paling banyak dan lanjutkan percakapan dengan konteks",
  "新对话": "Percakapan baru",
  "刷新消息": "Muat ulang pesan",
  "语音转文字输入": "Masukan suara menjadi teks",
  "语音输入": "Masukan suara",
  "发送图片": "Kirim gambar",
  "发送": "Kirim",
  "移除图片": "Hapus gambar",
  "快捷指令": "Perintah cepat",
  "关闭预览": "Tutup pratinjau",
  "Muse 手机网页同步 · 点按与滑动直控": "Sinkronisasi web Muse dari ponsel · kontrol sentuh dan geser langsung",
  "返回上一页": "Kembali ke halaman sebelumnya",
  "返回": "Kembali",
  "刷新画面": "Muat ulang tampilan",
  "Muse 空间": "Ruang Muse",
  "首次打开会同步该账号的 Muse 手机网页，约需 2–3 秒": "Pembukaan pertama akan menyinkronkan web Muse ponsel untuk akun ini, sekitar 2–3 detik",
  "返回空间列表": "Kembali ke daftar ruang",
  "刷新空间": "Muat ulang ruang",
  "💬 对话": "💬 Percakapan",
  "正在同步空间…": "Menyinkronkan ruang…",
  "空间内容正在电脑端加载，点击下方重新同步，或先在电脑端打开该空间。": "Isi ruang sedang dimuat di komputer, ketukkan di bawah untuk menyinkronkan ulang, atau buka ruang ini di komputer terlebih dahulu.",
  "↻ 重新同步": "↻ Sinkronkan ulang",
  "🖥️ 电脑端显示": "🖥️ Tampilkan di komputer",
  "刷新空间列表": "Muat ulang daftar ruang",
  "同步当前账号的 Muse 空间": "Sinkronkan ruang Muse untuk akun ini",
  "+ 新建": "+ Buat baru",
  "暂未扫描到左侧空间列表，你可以重新同步，或直接查看电脑端当前打开的网页实景。": "Daftar ruang di sisi kiri belum terdeteksi, Anda bisa menyinkronkan ulang atau langsung melihat tampilan web yang sedang terbuka di komputer.",
  "↻ 重新同步列表": "↻ Muat ulang daftar",
  "🖥️ 看当前网页实景": "🖥️ Lihat tampilan web saat ini",
  "在电脑端切到该账号前台": "Pindah ke akun ini di komputer",
  "当前账号": "Akun saat ini",
  "多账号群聊": "Grup Chat multi-akun",
  "支持 @成员 与 @Muse 自动选号": "Mendukung @anggota dan @Muse untuk memilih akun otomatis",
  "电脑端还没有创建群聊，可在电脑端「群聊室」新建": "Komputer belum membuat grup chat, buat di «Ruang Grup» di komputer",
  "群": "Grup",
  "@Muse 自动选号": "@Muse pilih akun otomatis",
  "返回群聊列表": "Kembali ke daftar grup chat",
  "刷新群聊": "Muat ulang grup chat",
  "在群里发言，可 @成员 或 @Muse…": "Berbicara di grup, bisa @anggota atau @Muse…",
  "重新同步 Muse 设置": "Sinkronkan ulang pengaturan Muse",
  "同步设置": "Sinkronkan pengaturan",
  "单账号 Muse 网页设置与额度同步": "Sinkronkan pengaturan web Muse dan kuota akun tunggal",
  "⚡ 同步额度": "⚡ Sinkronkan kuota",
  "🔄 刷新网页": "🔄 Muat ulang web",
  "💬 返回对话": "💬 Kembali ke percakapan",
  "绑定邮箱": "Tautkan email",
  "基础额度": "Kuota dasar",
  "重置时间": "Waktu reset",
  "正在从电脑端同步该账号的 Muse 网页设置…": "Menyinkronkan pengaturan web Muse akun ini dari komputer…",
  "已开启": "Dinyalakan",
  "已关闭": "Dimatikan",
  "暂未读取到该账号的网页设置项，请点右上角 ↻ 重试或点上方「电脑端显示」直接查看。": "Belum ada item pengaturan web akun ini yang terbaca, coba ketuk ↻ di kanan atas atau lihat langsung lewat «Tampilkan di komputer» di atas.",
  "Muse Relay 互联设置": "Pengaturan Koneksi Ponsel Muse Relay",
  "手机互联连接状态": "Status koneksi ponsel",
  "连接方式": "Cara koneksi",
  "目标地址": "Alamat tujuan",
  "电脑端主机": "Host komputer",
  "桌面端版本": "Versi desktop",
  "往返延迟": "Latensi bolak-balik",
  "复制配对链接": "Salin tautan pairing",
  "重新连接": "Sambung ulang",
  "解除配对": "Putus pairing",
  "界面语言": "Bahasa antarmuka",
  "跟随系统": "Ikuti Sistem",
  "简体中文": "Bahasa Mandarin Sederhana",
  "繁體中文": "Bahasa Mandarin Tradisional",
  "关于 Muse Switcher": "Tentang Muse Switcher",
  "：点底部「分享」→「添加到主屏幕」，即可全屏秒开并记住配对。": "：ketuk «Bagikan» di bagian bawah → «Tambahkan ke layar utama», agar terbuka penuh dan cepat serta mengingat pairing.",
  "开源项目": "Proyek open source",
  "电脑端在线": "Komputer online",
  "等待连接": "Menunggu koneksi",
  "公网端到端加密 Relay": "Relay terenkripsi end-to-end di jaringan publik",
  "刷新失败": "Gagal memuat ulang",
  "读取对话失败": "Gagal membaca percakapan",
  "读取群聊失败": "Gagal membaca grup chat",
  "空间同步超时，请重试": "Timeout sinkronisasi ruang, coba lagi",
  "同步旁聊列表失败": "Gagal menyinkronkan daftar percakapan samping",
  "同步空间列表失败": "Gagal menyinkronkan daftar ruang",
  "正在同步当前空间…": "Menyinkronkan ruang ini…",
  "打开空间失败": "Gagal membuka ruang",
  "同步网页操作失败": "Gagal menyinkronkan tindakan web",
  "会话": "Percakapan",
  "切换旁聊失败": "Gagal beralih ke percakapan samping",
  "读取页面失败": "Gagal membaca halaman",
  "当前浏览器暂不支持网页语音识别，可直接点键盘上的语音键输入": "Browser ini belum mendukung pengenalan suara web, Anda bisa langsung menekan tombol suara di keyboard untuk memasukkan teks",
  "正在聆听，请说话…": "Mendengarkan, bicara…",
  "语音识别未授权或失败，请检查麦克风权限": "Pengenalan suara tidak diizinkan atau gagal, periksa izin mikrofon",
  "无法启动语音输入，请检查浏览器麦克风权限": "Tidak bisa memulai input suara, periksa izin mikrofon browser",
  "选项点击失败": "Gagal mengklik opsi",
  "已拒绝本次授权": "Otorisasi ini ditolak",
  "已发送拒绝指令": "Instruksi penolakan sudah dikirim",
  "已允许本次授权": "Otorisasi ini diizinkan",
  "已发送允许指令": "Instruksi izin sudah dikirim",
  "授权操作失败": "Gagal melakukan otorisasi",
  "已发送停止指令": "Instruksi berhenti sudah dikirim",
  "停止失败": "Gagal menghentikan",
  "正在加载更早历史…": "Memuat riwayat lebih lama…",
  "加载更早历史失败": "Gagal memuat riwayat lebih lama",
  "正在同步当前账号历史记录…": "Menyinkronkan riwayat akun ini…",
  "这是裸中继地址，请回到电脑端点击「复制外网配对链接」（含房间号与密钥）再粘贴": "Ini alamat relay mentah, kembali ke komputer dan klik «Salin tautan pairing internet» (berisi nomor ruang dan kunci) lalu tempel",
  "无法识别配对链接，请从电脑端点击「复制配对链接」粘贴完整链接": "Tautan pairing tidak dikenali, klik «Salin tautan pairing» di komputer dan tempel tautan lengkap",
  "配对成功，正在连接电脑端…": "Pairing berhasil, sedang menyambung ke komputer…",
  "已发起新旁聊": "Percakapan samping baru sudah dibuka",
  "已开启新对话": "Percakapan baru sudah dibuka",
  "开启新对话失败": "Gagal membuka percakapan baru",
  "主对话": "Percakapan utama",
  "新建空间": "Buat ruang baru",
  "已在电脑端切到该账号前台": "Komputer sudah diarahkan ke tampilan depan akun ini",
  "切到电脑端前台失败": "Gagal mengarahkan ke tampilan depan komputer",
  "正在同步全部账号额度…": "Menyinkronkan kuota semua akun…",
  "正在刷新该账号的 Muse 网页…": "Menyegarkan web Muse akun ini…",
  "网页已刷新": "Web sudah dimuat ulang",
  "刷新网页失败": "Gagal memuat ulang web",
  "正在同步该账号的 Muse 网页设置…": "Menyinkronkan pengaturan web Muse akun ini…",
  "正在同步全部账号状态…": "Menyinkronkan status semua akun…",
  "切换失败": "Gagal beralih",
  "正在同步电脑端状态…": "Menyinkronkan status komputer…",
  "正在提取上下文并切换最充裕号…": "Mengambil konteks dan beralih ke akun dengan kuota paling banyak…",
  "最充裕号": "Akun dengan kuota paling banyak",
  "跨号续聊失败": "Gagal lanjutan percakapan antar akun",
  "[图片]": "[Gambar]",
  "发送失败": "Gagal mengirim",
  "群聊发送失败": "Gagal mengirim ke grup chat",
  "已复制完整配对链接，可在 Safari 直接打开": "Tautan pairing lengkap sudah disalin, bisa dibuka langsung di Safari",
  "请直接复制浏览器地址栏链接即可": "Silakan salin tautan dari bilah alamat browser saja",
  "正在重新连接…": "Menyambung ulang…",
  "已解除配对": "Pairing sudah dilepas",
  "配对密钥格式无效，请重新扫码配对": "Format kunci pairing tidak valid, lakukan pairing ulang dengan memindai kode",
  "配对密钥格式无效（需 32 字节）": "Format kunci pairing tidak valid (perlu 32 byte)",
  "中继连接异常，正在重试…": "Koneksi relay bermasalah, sedang mencoba lagi…",
  "无法建立 WebSocket 连接": "Tidak bisa membuat koneksi WebSocket",
  "电脑端 Muse Switcher 暂未在线": "Muse Switcher di komputer belum online",
  "电脑端 Muse Switcher 未在线，请确认电脑已打开应用并开启手机互联": "Muse Switcher di komputer belum online, pastikan komputer sudah membuka aplikasi dan mengaktifkan Koneksi Ponsel",
  "中继返回错误": "Relay mengembalikan kesalahan",
  "桌面端执行失败": "Eksekusi di desktop gagal",
  "配对令牌已失效，请在电脑端重新扫码配对": "Token pairing sudah kedaluwarsa, lakukan pairing ulang dengan memindai kode di komputer",
  "请求超时，请检查手机与电脑是否在同一网络": "Permintaan timeout, periksa apakah ponsel dan komputer berada di jaringan yang sama",
  "连接电脑失败": "Gagal menyambung ke komputer",
  "正在连接公网加密中继，请稍候重试…": "Menyambung ke relay terenkripsi internet, coba lagi sebentar…",
  "远程响应超时，请确认电脑端在线": "Respons dari jarak jauh timeout, pastikan komputer online",
  "连接已关闭": "Koneksi ditutup",
  "Muse Switcher · 手机互联": "Muse Switcher · Koneksi Ponsel"
};

export const MOBILE_REGEX_RULES_ID: Array<[RegExp, string]> = [
  [new RegExp('^来源: ([\\s\\S]+?) · 子帧: ([\\s\\S]+?)\\/([\\s\\S]+)$'), 'Sumber: {{1}} · sub-frame: {{2}}/{{3}}'],
  [new RegExp('^([\\s\\S]+?) 位成员 · ([\\s\\S]+)$'), '{{1}} anggota · {{2}}'],
  [new RegExp('^共 ([\\s\\S]+) 个空间 · 点击同步网页$'), 'Total {{1}} ruang · ketuk untuk menyinkronkan web'],
  [new RegExp('^语音消息([\\s\\S]+) · 可在电脑端收听$'), 'Pesan suara{{1}} · bisa didengarkan di komputer'],
  [new RegExp('^([\\s\\S]+) · Muse 网页设置$'), '{{1}} · Pengaturan Web Muse'],
  [new RegExp('^切换 Muse 账号 \\(([\\s\\S]+)\\)$'), 'Ganti akun Muse ({{1}})'],
  [new RegExp('^正在加载 ([\\s\\S]+) 手机空间…$'), 'Memuat ruang ponsel {{1}}…'],
  [new RegExp('^基础满 · 额外 ([\\s\\S]+)%$'), 'Dasar penuh · Tambahan {{1}}%'],
  [new RegExp('^([\\s\\S]+) · 额度与快捷控制$'), '{{1}} · Kuota dan kontrol cepat'],
  [new RegExp('^正在切换到「([\\s\\S]+)」…$'), 'Beralih ke «{{1}}»…'],
  [new RegExp('^已切至最充裕号：([\\s\\S]+)$'), 'Beralih ke akun dengan kuota paling banyak: {{1}}'],
  [new RegExp('^给 ([\\s\\S]+) 发消息…$'), 'Kirim pesan ke {{1}}…'],
  [new RegExp('^([\\s\\S]+) · 账号设置$'), '{{1}} · Pengaturan Akun'],
  [new RegExp('^正在打开「([\\s\\S]+)」…$'), 'Membuka «{{1}}»…'],
  [new RegExp('^正在同步「([\\s\\S]+)」…$'), 'Menyinkronkan «{{1}}»…'],
  [new RegExp('^已续聊切换至 ([\\s\\S]+)$'), 'Lanjutan percakapan beralih ke {{1}}'],
  [new RegExp('^旁聊 · ([\\s\\S]+)$'), 'Percakapan samping · {{1}}'],
  [new RegExp('^空间 · ([\\s\\S]+)$'), 'Ruang · {{1}}'],
  [new RegExp('^([\\s\\S]+) · 空间$'), '{{1}} · Ruang'],
  [new RegExp('^请求失败 \\(([\\s\\S]+)\\)$'), 'Permintaan gagal ({{1}})'],
  [new RegExp('^已用 ([\\s\\S]+)%$'), 'Terpakai {{1}}%'],
  [new RegExp('^([\\s\\S]+) 条消息$'), '{{1}} pesan'],
  [new RegExp('^已选择：([\\s\\S]+)$'), 'Sudah dipilih: {{1}}'],
  [new RegExp('^([\\s\\S]+) 成员$'), '{{1}} anggota'],
];

export function translateMobileZhToId(raw: string): string {
  if (!raw || !/[\u3400-\u9fff]/.test(raw)) {
    return raw;
  }
  const rawTrimmed = raw.trim();
  if (!rawTrimmed) return raw;
  const normalized = rawTrimmed.includes("\r") ? rawTrimmed.replace(/\r\n?/g, "\n") : rawTrimmed;
  const exact =
    MOBILE_EXACT_PHRASES_ID[rawTrimmed] ??
    MOBILE_EXACT_PHRASES_ID[normalized] ??
    EXACT_PHRASES_ID[rawTrimmed] ??
    EXACT_PHRASES_ID[normalized];
  if (exact !== undefined) {
    return raw.replace(rawTrimmed, () => exact);
  }
  for (const [pat, rep] of MOBILE_REGEX_RULES_ID) {
    const m = normalized.match(pat);
    if (m) {
      const replaced = rep.replace(/\{\{(\d+)\}\}/g, (_tok, n) => String(m[Number(n)] ?? ""));
      return raw.replace(rawTrimmed, () => replaced);
    }
  }
  for (const [pat, rep, translateUnits = false] of REGEX_RULES_ID) {
    if (pat.test(normalized)) {
      const translated = normalized.replace(pat, rep);
      const replaced = translateUnits ? localizeEmbeddedUnitsId(translated) : translated;
      return raw.replace(rawTrimmed, () => replaced);
    }
  }
  const unitPass = localizeEmbeddedUnitsId(normalized);
  if (unitPass !== normalized) {
    return raw.replace(rawTrimmed, () => unitPass);
  }
  return raw;
}

const HAS_CJK = /[\u3400-\u9fff]/;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);
const ATTRS = ["placeholder", "title", "aria-label", "data-tooltip", "alt"];
const doneText = new WeakMap<Node, string>();
const doneAttr = new WeakMap<Element, Record<string, string>>();

function convertTextNode(node: Node): void {
  if (doneText.get(node) === node.nodeValue) return;
  const parent = node.parentElement;
  if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return;
  if (parent.closest('[data-no-i18n="1"]')) return;
  const val = node.nodeValue;
  if (!val || !HAS_CJK.test(val)) return;
  const next = translateMobileZhToId(val);
  doneText.set(node, next);
  if (next !== val) node.nodeValue = next;
}

function convertAttrs(el: Element): void {
  if (el.closest('[data-no-i18n="1"]')) return;
  let done = doneAttr.get(el);
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr);
    if (!value || !HAS_CJK.test(value) || done?.[attr] === value) continue;
    const next = translateMobileZhToId(value);
    if (!done) doneAttr.set(el, (done = {}));
    done[attr] = next;
    if (next !== value) el.setAttribute(attr, next);
  }
}

export function applyMobileIndonesianDomPass(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    convertTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    convertTextNode(node);
    node = walker.nextNode();
  }
  if (root.nodeType === Node.ELEMENT_NODE) convertAttrs(root as Element);
  (root as ParentNode).querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")).forEach(convertAttrs);
}

let observer: MutationObserver | null = null;
let liveEnabled = false;
let dialogsPatched = false;

function patchNativeDialogs(): void {
  if (dialogsPatched || typeof window === "undefined") return;
  dialogsPatched = true;
  const origConfirm = window.confirm.bind(window);
  const origAlert = window.alert.bind(window);
  const origPrompt = window.prompt.bind(window);
  window.confirm = (msg?: string) => origConfirm(liveEnabled && msg ? translateMobileZhToId(String(msg)) : msg);
  window.alert = (msg?: unknown) => origAlert(liveEnabled && msg ? translateMobileZhToId(String(msg)) : msg);
  window.prompt = (msg?: string, def?: string) =>
    origPrompt(liveEnabled && msg ? translateMobileZhToId(String(msg)) : msg, def);
}

export function setMobileIndonesianLiveConversion(on: boolean): void {
  if (typeof document === "undefined" || !document.body) return;
  liveEnabled = on;
  patchNativeDialogs();
  if (!on) {
    observer?.disconnect();
    observer = null;
    return;
  }
  applyMobileIndonesianDomPass(document.body);
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (!liveEnabled) return;
    for (const r of records) {
      if (r.type === "characterData") convertTextNode(r.target);
      else if (r.type === "attributes" && r.target.nodeType === Node.ELEMENT_NODE) convertAttrs(r.target as Element);
      else r.addedNodes.forEach((n) => applyMobileIndonesianDomPass(n));
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
}
