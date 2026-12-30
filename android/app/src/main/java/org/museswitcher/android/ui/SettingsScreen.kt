package org.museswitcher.android.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import org.museswitcher.android.BuildConfig
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.WebDavConfig
import org.museswitcher.android.ui.theme.AtelierOnline
import org.museswitcher.android.ui.theme.AtelierWarn

@Composable
fun SettingsScreen(
    snackbarHostState: SnackbarHostState,
    settings: AppSettings,
    locale: UiLocale,
    notificationsActive: Boolean,
    multiProfileSupported: Boolean,
    systemWebViewVersion: String,
    busyText: String?,
    updateInfo: ReleaseUpdateInfo?,
    updateDownloadProgress: Float?,
    onBack: () -> Unit,
    onUpdateSettings: (AppSettings) -> Unit,
    onToggleNotifications: (Boolean) -> Unit,
    onTestWebDav: (WebDavConfig) -> Unit,
    onPullWebDav: (WebDavConfig, String) -> Unit,
    onPushWebDav: (WebDavConfig, String) -> Unit,
    onPickImportBackup: () -> Unit,
    onPickExportBackup: () -> Unit,
    onCheckUpdate: () -> Unit,
    onInstallUpdate: (ReleaseUpdateInfo) -> Unit,
    onOpenUrl: (String) -> Unit,
) {
    var davUrl by remember(settings.webDav.url) { mutableStateOf(settings.webDav.url) }
    var davUser by remember(settings.webDav.username) { mutableStateOf(settings.webDav.username) }
    var davPass by remember(settings.webDav.password) { mutableStateOf(settings.webDav.password) }
    var davFile by remember(settings.webDav.filename) { mutableStateOf(settings.webDav.filename) }
    var syncPassphrase by remember { mutableStateOf("") }

    fun currentDav() = WebDavConfig(
        url = davUrl.trim(),
        username = davUser.trim(),
        password = davPass,
        filename = davFile.trim().ifEmpty { "muse-switcher-sync.musebackup" },
    )

    BackHandler {
        onUpdateSettings(settings.copy(webDav = currentDav()))
        onBack()
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(color = MaterialTheme.colorScheme.background) {
                Column(modifier = Modifier.statusBarsPadding()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .padding(horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(onClick = {
                            onUpdateSettings(settings.copy(webDav = currentDav()))
                            onBack()
                        }) {
                            Icon(
                                Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = AppLang.tr(locale, "返回", "Back", "뒤로", "Назад"),
                            )
                        }
                        Text(
                            text = AppLang.tr(locale, "设置与跨端同步", "Settings & Sync", "설정 및 동기화", "Настройки и синхронизация"),
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    if (busyText != null || updateDownloadProgress != null) {
                        if (updateDownloadProgress != null) {
                            LinearProgressIndicator(
                                progress = { updateDownloadProgress.coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().height(2.dp),
                            )
                        } else {
                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth().height(2.dp))
                        }
                    } else {
                        HorizontalDivider(thickness = 0.5.dp)
                    }
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (busyText != null) {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = busyText,
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    )
                }
            }

            // 1. Auto-approve Card
            SettingsSectionCard(
                icon = Icons.Default.Shield,
                title = AppLang.tr(locale, "工具权限自动审批", "Tool Auto-Approval", "도구 권한 자동 승인", "Автоодобрение инструментов"),
                subtitle = AppLang.tr(
                    locale,
                    "减少频繁手动点「允许」，始终保护退出登录与支付等账号底线",
                    "Auto-approve safe tool prompts while always protecting logout & billing.",
                    "안전한 도구 권한 요청만 자동 승인하며 로그아웃 및 결제는 항상 보호합니다.",
                    "Автоматически одобряет безопасные запросы инструментов, защищая выход и оплату.",
                ),
            ) {
                SettingsToggleRow(
                    title = AppLang.tr(locale, "自动批准 Muse 工具权限卡片", "Auto-approve Muse tool requests", "Muse 도구 권한 요청 자동 승인", "Автоодобрение запросов Muse"),
                    subtitle = AppLang.tr(locale, "检测到权限请求卡片时自动放行", "Clicks Allow automatically when safe prompts appear", "안전한 권한 요청이 나타나면 자동으로 허용합니다", "Автоматически нажимает «Разрешить» для безопасных запросов"),
                    checked = settings.autoApproveEnabled,
                    onCheckedChange = { onUpdateSettings(settings.copy(autoApproveEnabled = it)) },
                )
                if (settings.autoApproveEnabled) {
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp), thickness = 0.5.dp)
                    SettingsToggleRow(
                        title = AppLang.tr(locale, "优先点击「总是允许 / 始终允许」", "Prefer \"Always Allow\"", "「항상 허용」 우선", "Сначала «Всегда разрешать»"),
                        subtitle = AppLang.tr(locale, "关闭则优先点击「允许一次」", "Turn off to prefer \"Allow Once\"", "끄면 「한 번 허용」을 우선 선택합니다", "Если выключено, выбирает «Разрешить один раз»"),
                        checked = settings.autoApprovePreferAlways,
                        onCheckedChange = { onUpdateSettings(settings.copy(autoApprovePreferAlways = it)) },
                    )
                    HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp), thickness = 0.5.dp)
                    SettingsToggleRow(
                        title = AppLang.tr(locale, "放行全部工具与联网权限", "Allow all tool & network requests", "모든 도구 및 네트워크 요청 허용", "Разрешать все инструменты и сеть"),
                        subtitle = AppLang.tr(locale, "覆盖「允许 Muse 打开直接连接」等联网授权", "Includes direct connection & external network prompts", "직접 연결 및 외부 네트워크 권한 요청을 포함합니다", "Включает прямые подключения и внешние сетевые запросы"),
                        checked = settings.autoApproveAllTools,
                        onCheckedChange = { onUpdateSettings(settings.copy(autoApproveAllTools = it)) },
                    )
                }
            }

            // 2. Notifications & Updates Card
            SettingsSectionCard(
                icon = Icons.Default.Notifications,
                title = AppLang.tr(locale, "提醒与自动更新", "Alerts & Auto-Update", "알림 및 자동 업데이트", "Уведомления и обновления"),
                subtitle = AppLang.tr(
                    locale,
                    "后台回复完毕及时提醒，应用内一键校验 SHA-256 升级",
                    "Get notified when background replies finish; verify SHA-256 on in-app updates.",
                    "백그라운드 응답 완료 알림을 받고 앱 내 업데이트의 SHA-256을 검증합니다.",
                    "Уведомления о завершении ответов в фоне и проверка SHA-256 при обновлении.",
                ),
            ) {
                SettingsToggleRow(
                    title = AppLang.tr(locale, "后台回复完成与权限提醒", "Background reply & approval alerts", "백그라운드 응답 및 권한 승인 알림", "Уведомления о ответах и одобрениях"),
                    subtitle = AppLang.tr(
                        locale,
                        "切去其他应用时，Muse 回答完或待审批发送系统通知",
                        "Notify when a background account finishes replying or needs approval",
                        "백그라운드 계정의 응답이 완료되거나 권한 승인이 필요하면 알립니다",
                        "Уведомлять, когда фоновый аккаунт ответил или ждёт одобрения",
                    ),
                    checked = notificationsActive,
                    onCheckedChange = onToggleNotifications,
                )
                HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp), thickness = 0.5.dp)
                SettingsToggleRow(
                    title = AppLang.tr(locale, "启动时自动检查更新", "Check for updates on launch", "앱 시작 시 업데이트 확인", "Проверять обновления при запуске"),
                    subtitle = AppLang.tr(
                        locale,
                        "发现新版后弹窗提示，支持应用内校验并覆盖安装",
                        "Prompt when a new GitHub Release is available for in-app install",
                        "새 GitHub 릴리스가 있으면 앱 내 설치를 안내합니다",
                        "Уведомлять о новых релизах на GitHub для установки внутри приложения",
                    ),
                    checked = settings.autoCheckUpdates,
                    onCheckedChange = { onUpdateSettings(settings.copy(autoCheckUpdates = it)) },
                )
            }

            // 3. Local .musebackup & WebDAV Sync Card
            SettingsSectionCard(
                icon = Icons.Default.Sync,
                title = AppLang.tr(locale, "跨端加密同步（Mac / Win 互通）", "Encrypted Sync (Mac / Win)", "암호화 동기화(Mac/Windows)", "Шифрованная синхронизация (Mac / Win)"),
                subtitle = AppLang.tr(
                    locale,
                    "AES-256-GCM 端到端加密，5 秒迁移桌面端全部账号、登录态与快捷指令",
                    "AES-256-GCM E2EE backup compatible with macOS & Windows clients.",
                    "AES-256-GCM 종단 간 암호화 백업으로 macOS 및 Windows와 호환됩니다.",
                    "E2EE-бэкап AES-256-GCM, совместимый с клиентами macOS и Windows.",
                ),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    ActionTileButton(
                        icon = Icons.Default.Download,
                        title = AppLang.tr(locale, "导入 .musebackup", "Import .musebackup", ".musebackup 가져오기", "Импорт .musebackup"),
                        subtitle = AppLang.tr(locale, "从文件恢复账号", "Restore from file", "파일에서 복원", "Восстановить из файла"),
                        primary = true,
                        onClick = onPickImportBackup,
                        modifier = Modifier.weight(1f),
                    )
                    ActionTileButton(
                        icon = Icons.Default.Upload,
                        title = AppLang.tr(locale, "导出 .musebackup", "Export .musebackup", ".musebackup 내보내기", "Экспорт .musebackup"),
                        subtitle = AppLang.tr(locale, "备份到本机文件", "Save encrypted file", "암호화된 파일로 저장", "Сохранить шифр. файл"),
                        primary = false,
                        onClick = onPickExportBackup,
                        modifier = Modifier.weight(1f),
                    )
                }

                HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp), thickness = 0.5.dp)

                Text(
                    text = AppLang.tr(locale, "WebDAV 云同步（坚果云 / Nextcloud / NAS）", "WebDAV Cloud Sync", "WebDAV 클라우드 동기화", "Облачная синхронизация WebDAV"),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = davUrl,
                    onValueChange = { davUrl = it },
                    label = { Text(AppLang.tr(locale, "服务器地址", "Server URL", "서버 URL", "URL сервера")) },
                    placeholder = { Text("https://dav.example.com/dav/muse/") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = davUser,
                        onValueChange = { davUser = it },
                        label = { Text(AppLang.tr(locale, "用户名", "Username", "사용자 이름", "Логин")) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = davPass,
                        onValueChange = { davPass = it },
                        label = { Text(AppLang.tr(locale, "应用密码", "App Password", "앱 암호", "Пароль приложения")) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f),
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = syncPassphrase,
                    onValueChange = { syncPassphrase = it },
                    label = {
                        Text(
                            AppLang.tr(
                                locale,
                                "同步加密口令（至少 4 位，与电脑端一致）",
                                "Sync Passphrase (min 4 chars, same as Desktop)",
                                "동기화 암호(최소 4자, 데스크톱과 동일)",
                                "Пароль синхронизации (мин. 4 символа, как на ПК)",
                            )
                        )
                    },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        enabled = busyText == null && davUrl.isNotBlank(),
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onTestWebDav(d)
                        },
                        shape = RoundedCornerShape(10.dp),
                    ) { Text(AppLang.tr(locale, "测速", "Test", "연결 테스트", "Тест")) }
                    Button(
                        enabled = busyText == null && syncPassphrase.trim().length >= 4 && davUrl.isNotBlank(),
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onPullWebDav(d, syncPassphrase.trim())
                        },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Default.CloudDownload, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text(AppLang.tr(locale, "拉取同步", "Pull", "다운로드", "Скачать"))
                    }
                    OutlinedButton(
                        enabled = busyText == null && syncPassphrase.trim().length >= 4 && davUrl.isNotBlank(),
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onPushWebDav(d, syncPassphrase.trim())
                        },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Default.CloudUpload, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text(AppLang.tr(locale, "加密上传", "Push", "업로드", "Загрузить"))
                    }
                }
            }

            // 4. Appearance, Language & WebView Engine Card
            SettingsSectionCard(
                icon = Icons.Default.Palette,
                title = AppLang.tr(locale, "外观、语言与浏览器内核", "Appearance, Language & Engine", "외관, 언어 및 WebView", "Оформление, язык и движок"),
                subtitle = AppLang.tr(locale, "定制语言、主题、保活数量与页面模式", "Language, theme, warm pool & WebView mode", "언어, 테마, 대기 WebView 수 및 WebView 모드를 설정합니다", "Язык, тема, пул прогретых WebView и режим"),
            ) {
                Text(AppLang.tr(locale, "界面语言 / Language", "Language / 界面语言", "인터페이스 언어", "Язык интерфейса"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(8.dp))
                PillSelectorRow(
                    options = listOf(
                        "system" to AppLang.tr(locale, "跟随系统", "System", "시스템", "Авто"),
                        "zh-CN" to "简体中文",
                        "zh-TW" to "繁體中文",
                        "en-US" to "English",
                        "ko-KR" to "한국어",
                        "ru-RU" to "Русский",
                        "id-ID" to "Bahasa Indonesia",
                    ),
                    selectedKey = settings.language,
                    onSelect = { onUpdateSettings(settings.copy(language = it)) },
                )

                Spacer(Modifier.height(12.dp))
                Text(AppLang.tr(locale, "主题模式", "Theme", "테마", "Тема"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(8.dp))
                PillSelectorRow(
                    options = listOf(
                        "system" to AppLang.tr(locale, "跟随系统", "System", "시스템", "Системная"),
                        "light" to AppLang.tr(locale, "浅色纸白", "Light", "밝게", "Светлая"),
                        "dark" to AppLang.tr(locale, "深色护眼", "Dark", "어둡게", "Тёмная"),
                    ),
                    selectedKey = settings.darkMode,
                    onSelect = { onUpdateSettings(settings.copy(darkMode = it)) },
                )

                Spacer(Modifier.height(12.dp))
                Text(AppLang.tr(locale, "后台秒切保活窗口数", "Warm WebView Pool Size", "백그라운드 대기 WebView 수", "Пул фоновых WebView"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(8.dp))
                PillSelectorRow(
                    options = listOf(
                        "2" to AppLang.tr(locale, "2 个（省内存）", "2 (Light)", "2개(메모리 절약)", "2 (экономно)"),
                        "4" to AppLang.tr(locale, "4 个（均衡）", "4 (Balanced)", "4개(균형)", "4 (баланс)"),
                        "6" to AppLang.tr(locale, "6 个（极速）", "6 (Fast)", "6개(빠른 전환)", "6 (быстро)"),
                    ),
                    selectedKey = settings.maxWarmWebViews.toString(),
                    onSelect = { onUpdateSettings(settings.copy(maxWarmWebViews = it.toIntOrNull() ?: 4)) },
                )

                HorizontalDivider(modifier = Modifier.padding(vertical = 10.dp), thickness = 0.5.dp)

                SettingsToggleRow(
                    title = AppLang.tr(locale, "桌面版网页 UA 模式", "Desktop Browser User-Agent", "데스크톱 브라우저 User-Agent", "User-Agent десктопного браузера"),
                    subtitle = AppLang.tr(locale, "适合平板或大屏手机查看完整桌面排版", "Useful on tablets or large screens", "태블릿이나 대화면 휴대전화에서 유용합니다", "Удобно на планшетах и больших экранах"),
                    checked = settings.desktopUserAgent,
                    onCheckedChange = { onUpdateSettings(settings.copy(desktopUserAgent = it)) },
                )

                HorizontalDivider(modifier = Modifier.padding(vertical = 10.dp), thickness = 0.5.dp)

                SettingsToggleRow(
                    title = AppLang.tr(locale, "显示底部快捷切号栏", "Show Bottom Account Switcher Bar", "하단 계정 빠른 전환 바 표시", "Нижняя панель быстрого переключения"),
                    subtitle = AppLang.tr(locale, "在底部保留一行单手快捷切号胶囊；关闭则通过顶栏抽屉切号", "Keep a compact one-thumb account strip at the bottom; turn off to switch via the topbar drawer", "하단에 한 손 계정 전환 바를 유지합니다. 끄면 상단 서랍에서 전환합니다", "Оставляет компактную панель аккаунтов внизу; если выключено — переключение через верхнее меню"),
                    checked = settings.showBottomAccountBar,
                    onCheckedChange = { onUpdateSettings(settings.copy(showBottomAccountBar = it)) },
                )

                HorizontalDivider(modifier = Modifier.padding(vertical = 10.dp), thickness = 0.5.dp)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            AppLang.tr(locale, "系统 WebView 内核版本", "System WebView Version", "시스템 WebView 버전", "Версия системного WebView"),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = if (multiProfileSupported) {
                                AppLang.tr(
                                    locale,
                                    "v$systemWebViewVersion · 已启用原生多 Profile 隔离",
                                    "v$systemWebViewVersion · Native Multi-Profile Active",
                                    "v$systemWebViewVersion · 기본 다중 프로필 격리 활성화",
                                    "v$systemWebViewVersion · Нативные профили активны",
                                )
                            } else {
                                AppLang.tr(
                                    locale,
                                    "v$systemWebViewVersion · 建议升级 Android System WebView 119+",
                                    "v$systemWebViewVersion · Update Android System WebView to 119+",
                                    "v$systemWebViewVersion · Android System WebView 119 이상으로 업데이트 권장",
                                    "v$systemWebViewVersion · Обновите Android System WebView до 119+",
                                )
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (multiProfileSupported) AtelierOnline else AtelierWarn,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .clip(CircleShape)
                            .background(if (multiProfileSupported) AtelierOnline else AtelierWarn)
                    )
                }
            }

            // 5. About & In-App Update Card
            SettingsSectionCard(
                icon = Icons.Default.Info,
                title = "Muse Switcher Android",
                subtitle = AppLang.tr(
                    locale,
                    "当前版本 v${BuildConfig.VERSION_NAME} · MIT 免费开源",
                    "Version v${BuildConfig.VERSION_NAME} · Open Source (MIT)",
                    "버전 v${BuildConfig.VERSION_NAME} · 오픈 소스(MIT)",
                    "Версия v${BuildConfig.VERSION_NAME} · Открытый исходный код (MIT)",
                ),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Button(
                        enabled = busyText == null && updateDownloadProgress == null,
                        onClick = onCheckUpdate,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) { Text(AppLang.tr(locale, "检查更新", "Check Updates", "업데이트 확인", "Проверить обновления")) }
                    OutlinedButton(
                        onClick = { onOpenUrl("https://github.com/lucaisgrowing/muse-switcher") },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) { Text("GitHub") }
                }
                if (updateInfo != null) {
                    Spacer(Modifier.height(10.dp))
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = if (updateInfo.hasUpdate) {
                                    AppLang.tr(locale, "发现新版本 ${updateInfo.tagName}", "New version ${updateInfo.tagName} available", "새 버전 ${updateInfo.tagName} 사용 가능", "Доступна новая версия ${updateInfo.tagName}")
                                } else {
                                    AppLang.tr(locale, "当前已是最新版本（${updateInfo.tagName}）", "Up to date (${updateInfo.tagName})", "최신 버전입니다(${updateInfo.tagName})", "Установлена последняя версия (${updateInfo.tagName})")
                                },
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                            )
                            val notes = updateInfo.notesFor(locale)
                            if (notes.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(notes, style = MaterialTheme.typography.bodySmall)
                            }
                            if (updateDownloadProgress != null) {
                                Spacer(Modifier.height(8.dp))
                                val pct = (updateDownloadProgress * 100f).toInt().coerceIn(0, 100)
                                Text(
                                    text = AppLang.tr(locale, "下载并校验 SHA-256（$pct%）…", "Downloading & verifying ($pct%)…", "다운로드 및 검증 중($pct%)…", "Загрузка и проверка ($pct%)…"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Spacer(Modifier.height(4.dp))
                                LinearProgressIndicator(
                                    progress = { updateDownloadProgress.coerceIn(0f, 1f) },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            } else if (updateInfo.hasUpdate) {
                                Spacer(Modifier.height(8.dp))
                                Button(
                                    onClick = {
                                        if (updateInfo.apkDownloadUrl != null) {
                                            onInstallUpdate(updateInfo)
                                        } else {
                                            onOpenUrl(updateInfo.htmlUrl)
                                        }
                                    },
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        if (updateInfo.apkDownloadUrl != null) {
                                            AppLang.tr(locale, "立即更新（应用内校验安装）", "Update Now (In-App Install)", "지금 업데이트(앱 내 설치)", "Обновить сейчас (в приложении)")
                                        } else {
                                            AppLang.tr(locale, "前往 Release 页面", "Open Release Page", "릴리스 페이지 열기", "Открыть страницу релиза")
                                        }
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun SettingsSectionCard(
    icon: ImageVector,
    title: String,
    subtitle: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp)),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(MaterialTheme.colorScheme.primaryContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp),
                    )
                }
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(
                        subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.height(14.dp))
            content()
        }
    }
}

@Composable
private fun SettingsToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.width(10.dp))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun ActionTileButton(
    icon: ImageVector,
    title: String,
    subtitle: String,
    primary: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val bg = if (primary) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant
    val borderColor = if (primary) MaterialTheme.colorScheme.primary.copy(alpha = 0.35f) else MaterialTheme.colorScheme.outline
    val fg = if (primary) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface

    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(bg)
            .border(1.dp, borderColor, RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(6.dp))
        Text(title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = fg)
        Text(
            subtitle,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun PillSelectorRow(
    options: List<Pair<String, String>>,
    selectedKey: String,
    onSelect: (String) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(11.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEach { (key, label) ->
            val selected = key == selectedKey
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (selected) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .then(
                        if (selected) Modifier.border(
                            0.5.dp,
                            MaterialTheme.colorScheme.outline,
                            RoundedCornerShape(9.dp),
                        ) else Modifier
                    )
                    .clickable { onSelect(key) }
                    .padding(vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
