package org.museswitcher.android

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.AccountRouting
import org.museswitcher.android.data.AccountStore
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.BackupAccountDto
import org.museswitcher.android.data.BackupCrypto
import org.museswitcher.android.data.BackupPayload
import org.museswitcher.android.data.CookieParser
import org.museswitcher.android.data.CookieSpec
import org.museswitcher.android.data.DesktopBackupCollections
import org.museswitcher.android.data.MuseNotificationHelper
import org.museswitcher.android.data.PersistedAppState
import org.museswitcher.android.data.QuickPromptRecord
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.UpdateInstaller
import org.museswitcher.android.data.WebDavConfig
import org.museswitcher.android.data.WebDavSync
import org.museswitcher.android.net.AccountProxyManager
import org.museswitcher.android.ui.AccountEditorSheet
import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.MainScreen
import org.museswitcher.android.ui.PassphraseDialog
import org.museswitcher.android.ui.QuickPromptsSheet
import org.museswitcher.android.ui.SettingsScreen
import org.museswitcher.android.ui.UpdateAvailableDialog
import org.museswitcher.android.ui.theme.MuseAtelierTheme
import org.museswitcher.android.webview.ProfileWebViewPool
import java.io.File
import java.util.UUID

class MainActivity : ComponentActivity() {
    companion object {
        private val AVATAR_PALETTE = listOf(
            "#0064E0", "#0E9F6E", "#7C3AED", "#D97706", "#DC2626", "#0891B2", "#4F46E5",
        )
    }

    private lateinit var store: AccountStore
    private lateinit var webViewPool: ProfileWebViewPool

    private var appState by mutableStateOf(PersistedAppState())
    private var pageProgress by mutableIntStateOf(0)
    private var toastMessage by mutableStateOf<String?>(null)
    private var busyStatus by mutableStateOf<String?>(null)
    private var updateInfo by mutableStateOf<ReleaseUpdateInfo?>(null)
    private var showUpdateDialog by mutableStateOf(false)
    private var updateDownloadProgress by mutableStateOf<Float?>(null)
    private var pendingInstallApk: File? = null
    private var promptedUnknownSourcesForPending = false
    private var hasNotificationPerm by mutableStateOf(true)

    private var isAppForeground = false

    private var showAccountEditor by mutableStateOf(false)
    private var editingAccount by mutableStateOf<AccountRecord?>(null)
    private var pendingDeleteAccount by mutableStateOf<AccountRecord?>(null)
    private var showSettings by mutableStateOf(false)
    private var showQuickPrompts by mutableStateOf(false)
    private var pendingImportUri by mutableStateOf<Uri?>(null)
    private var pendingExportUri by mutableStateOf<Uri?>(null)

    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null

    private val webFileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { res ->
        val cb = pendingFileCallback
        pendingFileCallback = null
        if (cb == null) return@registerForActivityResult
        val uris = WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data)
            ?: if (res.resultCode == RESULT_OK) {
                val clip = res.data?.clipData
                if (clip != null && clip.itemCount > 0) {
                    Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
                } else {
                    res.data?.data?.let { arrayOf(it) }
                }
            } else {
                null
            }
        cb.onReceiveValue(uris)
    }

    private val importBackupLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) pendingImportUri = uri
    }

    private val exportBackupLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/octet-stream")
    ) { uri ->
        if (uri != null) pendingExportUri = uri
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasNotificationPerm = granted
        val isEn = isEn()
        if (granted) {
            updateSettings(appState.settings.copy(notificationsEnabled = true))
            showMessage(AppLang.bi(isEn, "已开启后台通知提醒", "Background alerts enabled"))
        } else {
            updateSettings(appState.settings.copy(notificationsEnabled = false))
            showMessage(AppLang.bi(isEn, "未授予通知权限，可在系统设置中开启", "Notification permission denied"))
        }
    }

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val apk = pendingInstallApk
        pendingInstallApk = null
        if (apk != null && apk.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                try {
                    UpdateInstaller.launchApkInstaller(this, apk)
                    showUpdateDialog = false
                } catch (e: Exception) {
                    showMessage(e.message ?: AppLang.bi(isEn(), "拉起安装器失败", "Failed to launch installer"))
                }
            } else {
                showMessage(AppLang.bi(isEn(), "未开启安装未知应用权限，可在设置中重试更新", "Install unknown apps permission not granted"))
            }
        }
    }

    private fun isEn(): Boolean = AppLang.isEnglish(appState.settings.language)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        store = AccountStore(applicationContext)
        appState = store.load()
        hasNotificationPerm = MuseNotificationHelper.hasNotificationPermission(this)
        MuseNotificationHelper.ensureChannel(applicationContext, isEn())

        webViewPool = ProfileWebViewPool(
            context = this,
            getLatestAccount = { id -> appState.accounts.firstOrNull { it.id == id } },
            onFileChooserRequest = { callback, params ->
                pendingFileCallback?.onReceiveValue(null)
                pendingFileCallback = callback
                try {
                    webFileChooserLauncher.launch(params.createIntent())
                } catch (_: Exception) {
                    pendingFileCallback = null
                    callback.onReceiveValue(null)
                    showMessage(AppLang.bi(isEn(), "无法打开系统文件选择器", "Unable to open file picker"))
                }
            },
            onStatusUpdate = { accId, authState, botState ->
                handleAccountStatusUpdate(accId, authState, botState)
            },
            onQuotaUpdate = { accId, quota ->
                mutateAccount(accId) { it.copy(quota = quota) }
            },
            onAutoApproved = { _, label ->
                showMessage(AppLang.bi(isEn(), "已自动批准：$label", "Auto-approved: $label"))
            },
            onPageProgress = { accId, progress ->
                if (accId == appState.activeAccountId) {
                    pageProgress = progress
                }
            },
            onToast = { showMessage(it) },
        )
        webViewPool.updateSettings(appState.settings)

        val notifiedId = intent?.getStringExtra(MuseNotificationHelper.EXTRA_ACCOUNT_ID)
        val initialAccount = notifiedId?.let { id -> appState.accounts.firstOrNull { it.id == id } }
            ?: appState.accounts.firstOrNull { it.id == appState.activeAccountId }
            ?: appState.accounts.firstOrNull()
        if (initialAccount != null) {
            selectAccount(initialAccount)
        }

        // Silent background update check on launch (when enabled)
        if (appState.settings.autoCheckUpdates) {
            runCheckUpdate(silent = true)
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (showSettings) {
                        showSettings = false
                        return
                    }
                    if (webViewPool.goBackActive()) return
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            },
        )

        setContent {
            val english = AppLang.isEnglish(appState.settings.language)
            MuseAtelierTheme(darkModePref = appState.settings.darkMode) {
                val drawerState = rememberDrawerState(DrawerValue.Closed)
                val snackbarHostState = remember { SnackbarHostState() }
                val scope = rememberCoroutineScope()

                LaunchedEffect(toastMessage) {
                    val msg = toastMessage ?: return@LaunchedEffect
                    toastMessage = null
                    snackbarHostState.showSnackbar(msg)
                }

                if (showSettings) {
                    SettingsScreen(
                        snackbarHostState = snackbarHostState,
                        settings = appState.settings,
                        isEn = english,
                        notificationsActive = appState.settings.notificationsEnabled && hasNotificationPerm,
                        multiProfileSupported = webViewPool.isMultiProfileSupported,
                        systemWebViewVersion = webViewPool.systemWebViewVersion,
                        busyText = busyStatus,
                        updateInfo = updateInfo,
                        updateDownloadProgress = updateDownloadProgress,
                        onBack = { showSettings = false },
                        onUpdateSettings = { next -> updateSettings(next) },
                        onToggleNotifications = { enabled -> handleToggleNotifications(enabled) },
                        onTestWebDav = { dav -> runTestWebDav(dav) },
                        onPullWebDav = { dav, pass -> runPullWebDav(dav, pass) },
                        onPushWebDav = { dav, pass -> runPushWebDav(dav, pass) },
                        onPickImportBackup = { importBackupLauncher.launch(arrayOf("*/*")) },
                        onPickExportBackup = {
                            exportBackupLauncher.launch("muse-switcher-android-${System.currentTimeMillis() / 1000}.musebackup")
                        },
                        onCheckUpdate = { runCheckUpdate(silent = false) },
                        onInstallUpdate = { info -> runInstallUpdate(info) },
                        onOpenUrl = { url -> openExternalTrustedUrl(url) },
                    )
                } else {
                    MainScreen(
                        drawerState = drawerState,
                        snackbarHostState = snackbarHostState,
                        accounts = appState.accounts,
                        activeAccountId = appState.activeAccountId,
                        pageProgress = pageProgress,
                        multiProfileSupported = webViewPool.isMultiProfileSupported,
                        systemWebViewVersion = webViewPool.systemWebViewVersion,
                        isEn = english,
                        updateInfo = updateInfo,
                        webViewContainer = webViewPool.containerView(),
                        onOpenDrawer = { scope.launch { drawerState.open() } },
                        onSelectAccount = { acc ->
                            selectAccount(acc)
                            scope.launch { drawerState.close() }
                        },
                        onAddAccount = {
                            editingAccount = null
                            showAccountEditor = true
                            scope.launch { drawerState.close() }
                        },
                        onEditAccount = { acc ->
                            editingAccount = acc
                            showAccountEditor = true
                            scope.launch { drawerState.close() }
                        },
                        onTogglePin = { acc ->
                            mutateAccount(acc.id) { it.copy(pinned = !it.pinned) }
                        },
                        onDeleteAccount = { acc ->
                            pendingDeleteAccount = acc
                        },
                        onSwitchBestQuota = { runSwitchBestQuota() },
                        onContinueHandoff = { runContinueHandoff() },
                        onOpenQuickPrompts = { showQuickPrompts = true },
                        onOpenUpdateDialog = {
                            scope.launch { drawerState.close() }
                            showUpdateDialog = true
                        },
                        onReload = { webViewPool.reloadActive() },
                        onGoHome = { webViewPool.goHomeActive() },
                        onOpenSettings = {
                            showSettings = true
                            scope.launch { drawerState.close() }
                        },
                        onQuickImportBackup = {
                            scope.launch { drawerState.close() }
                            importBackupLauncher.launch(arrayOf("*/*"))
                        },
                    )
                }

                if (showAccountEditor) {
                    AccountEditorSheet(
                        editing = editingAccount,
                        defaultAlias = AppLang.bi(
                            english,
                            "Muse 账号 ${appState.accounts.size + 1}",
                            "Muse Account ${appState.accounts.size + 1}",
                        ),
                        isEn = english,
                        onDismiss = { showAccountEditor = false },
                        onSave = { alias, note, tz, proxyText, cookieText ->
                            if (saveAccount(editingAccount, alias, note, tz, proxyText, cookieText)) {
                                showAccountEditor = false
                            }
                        },
                    )
                }

                if (showQuickPrompts) {
                    QuickPromptsSheet(
                        prompts = appState.settings.quickPrompts,
                        isEn = english,
                        onDismiss = { showQuickPrompts = false },
                        onInsertPrompt = { prompt ->
                            showQuickPrompts = false
                            insertQuickPrompt(prompt)
                        },
                        onSavePrompts = { nextList ->
                            updateSettings(appState.settings.copy(quickPrompts = nextList))
                        },
                    )
                }

                val pendingUpdate = updateInfo
                if (showUpdateDialog && pendingUpdate != null && pendingUpdate.hasUpdate) {
                    UpdateAvailableDialog(
                        info = pendingUpdate,
                        downloadProgress = updateDownloadProgress,
                        isEn = english,
                        onDismiss = { showUpdateDialog = false },
                        onInstallNow = { runInstallUpdate(pendingUpdate) },
                        onOpenInBrowser = {
                            showUpdateDialog = false
                            openExternalTrustedUrl(pendingUpdate.htmlUrl)
                        },
                    )
                }

                val toDelete = pendingDeleteAccount
                if (toDelete != null) {
                    AlertDialog(
                        onDismissRequest = { pendingDeleteAccount = null },
                        title = { Text(AppLang.bi(english, "删除账号容器", "Delete Account Container")) },
                        text = {
                            Text(
                                AppLang.bi(
                                    english,
                                    "确认删除「${toDelete.alias}」及其独立 WebView 登录数据？此操作不可撤销。",
                                    "Delete \"${toDelete.alias}\" and its isolated WebView session? This cannot be undone.",
                                )
                            )
                        },
                        confirmButton = {
                            TextButton(onClick = {
                                pendingDeleteAccount = null
                                deleteAccount(toDelete)
                            }) { Text(AppLang.bi(english, "确认删除", "Delete")) }
                        },
                        dismissButton = {
                            TextButton(onClick = { pendingDeleteAccount = null }) {
                                Text(AppLang.bi(english, "取消", "Cancel"))
                            }
                        },
                    )
                }

                val impUri = pendingImportUri
                if (impUri != null) {
                    PassphraseDialog(
                        title = AppLang.bi(english, "解密并导入 .musebackup", "Import .musebackup"),
                        subtitle = AppLang.bi(
                            english,
                            "输入导出备份时设置的口令，所有账号、登录态和快捷指令将自动导入。",
                            "Enter the backup passphrase to restore accounts, sessions, and quick prompts.",
                        ),
                        confirmLabel = AppLang.bi(english, "解密导入", "Import"),
                        isEn = english,
                        onDismiss = { pendingImportUri = null },
                        onConfirm = { pass ->
                            pendingImportUri = null
                            importBackupFromUri(impUri, pass)
                        },
                    )
                }

                val expUri = pendingExportUri
                if (expUri != null) {
                    PassphraseDialog(
                        title = AppLang.bi(english, "加密导出 .musebackup", "Export .musebackup"),
                        subtitle = AppLang.bi(
                            english,
                            "使用 AES-256-GCM 加密打包全部账号与 Cookie，可直接导入 macOS / Windows 桌面端。",
                            "Encrypts all accounts and cookies with AES-256-GCM for macOS / Windows sync.",
                        ),
                        confirmLabel = AppLang.bi(english, "加密导出", "Export"),
                        isEn = english,
                        onDismiss = { pendingExportUri = null },
                        onConfirm = { pass ->
                            pendingExportUri = null
                            exportBackupToUri(expUri, pass)
                        },
                    )
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        isAppForeground = true
    }

    override fun onResume() {
        super.onResume()
        hasNotificationPerm = MuseNotificationHelper.hasNotificationPermission(this)
        val apk = pendingInstallApk
        if (apk != null && apk.exists() && isAppForeground) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                pendingInstallApk = null
                promptedUnknownSourcesForPending = false
                try {
                    UpdateInstaller.launchApkInstaller(this, apk)
                    showUpdateDialog = false
                } catch (e: Exception) {
                    showMessage(e.message ?: AppLang.bi(isEn(), "拉起安装器失败", "Failed to launch installer"))
                }
            } else if (!promptedUnknownSourcesForPending) {
                promptedUnknownSourcesForPending = true
                showMessage(
                    AppLang.bi(
                        isEn(),
                        "请先允许安装未知来源应用，授权后将自动安装更新",
                        "Allow installing unknown apps to finish the update",
                    )
                )
                try {
                    unknownSourcesLauncher.launch(UpdateInstaller.createUnknownSourcesIntent(this))
                } catch (_: Exception) {
                    pendingInstallApk = null
                    promptedUnknownSourcesForPending = false
                }
            }
        }
    }

    override fun onStop() {
        isAppForeground = false
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val targetId = intent.getStringExtra(MuseNotificationHelper.EXTRA_ACCOUNT_ID) ?: return
        val acc = appState.accounts.firstOrNull { it.id == targetId } ?: return
        showSettings = false
        selectAccount(acc)
    }

    override fun onDestroy() {
        webViewPool.destroyAll()
        super.onDestroy()
    }

    private fun handleAccountStatusUpdate(accId: String, authState: String, botState: String) {
        val prev = appState.accounts.firstOrNull { it.id == accId }
        mutateAccount(accId) { it.copy(authState = authState, botState = botState) }
        if (accId != appState.activeAccountId && botState == "idle") {
            webViewPool.pauseIfBackgroundIdle(accId)
        }
        if (prev == null || !appState.settings.notificationsEnabled) return
        val shouldNotifyBackground = !isAppForeground || accId != appState.activeAccountId
        if (!shouldNotifyBackground) return

        if (prev.botState != "needs_auth" && botState == "needs_auth") {
            MuseNotificationHelper.notifyAccountEvent(
                context = applicationContext,
                accountId = accId,
                alias = prev.alias,
                isApproval = true,
                isEn = isEn(),
            )
        } else if (prev.botState == "working" && botState == "idle") {
            MuseNotificationHelper.notifyAccountEvent(
                context = applicationContext,
                accountId = accId,
                alias = prev.alias,
                isApproval = false,
                isEn = isEn(),
            )
        }
    }

    private fun handleToggleNotifications(enabled: Boolean) {
        if (!enabled) {
            updateSettings(appState.settings.copy(notificationsEnabled = false))
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !MuseNotificationHelper.hasNotificationPermission(this)
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            MuseNotificationHelper.ensureChannel(applicationContext, isEn())
            updateSettings(appState.settings.copy(notificationsEnabled = true))
        }
    }

    private fun runSwitchBestQuota() {
        val best = AccountRouting.pickBestQuotaAccount(appState.accounts, excludeId = null)
        if (best == null) {
            showMessage(AppLang.bi(isEn(), "暂无可切换的健康账号", "No available account to switch to"))
            return
        }
        if (best.id == appState.activeAccountId) {
            showMessage(AppLang.bi(isEn(), "当前「${best.alias}」已是额度最充裕账号", "\"${best.alias}\" already has the best quota"))
            return
        }
        selectAccount(best)
        val rem = AccountRouting.remainingQuotaPercent(best)
        val suffix = rem?.let { AppLang.bi(isEn(), "（剩余 $it%）", " ($it% left)") } ?: ""
        showMessage(AppLang.bi(isEn(), "已切至最充裕号「${best.alias}」$suffix", "Switched to \"${best.alias}\"$suffix"))
    }

    private fun runContinueHandoff() {
        val current = appState.accounts.firstOrNull { it.id == appState.activeAccountId } ?: return
        val target = AccountRouting.pickBestQuotaAccount(appState.accounts, excludeId = current.id)
        if (target == null) {
            showMessage(AppLang.bi(isEn(), "没有其他可用账号可接力续聊", "No other healthy account available for handoff"))
            return
        }
        showMessage(AppLang.bi(isEn(), "正在提取上下文并切往「${target.alias}」…", "Extracting context for \"${target.alias}\"…"))
        webViewPool.extractActiveTranscript { transcript ->
            val prompt = AccountRouting.buildContinueHandoffPrompt(
                rawTranscript = transcript,
                sourceAlias = current.alias,
                isEn = isEn(),
            )
            selectAccount(target)
            webViewPool.injectTextToAccount(target, prompt) { ok ->
                if (ok) {
                    showMessage(
                        AppLang.bi(
                            isEn(),
                            "已将上下文填入「${target.alias}」输入框，点击发送即可续聊",
                            "Context filled into \"${target.alias}\" composer — tap Send to continue",
                        )
                    )
                } else {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    cm?.setPrimaryClip(ClipData.newPlainText("Muse Handoff", prompt))
                    showMessage(
                        AppLang.bi(
                            isEn(),
                            "已切到「${target.alias}」并将续聊上下文复制到剪贴板，页面加载后粘贴即可",
                            "Switched to \"${target.alias}\" and copied context to clipboard — paste once loaded",
                        )
                    )
                }
            }
        }
    }

    private fun insertQuickPrompt(prompt: QuickPromptRecord) {
        val current = appState.accounts.firstOrNull { it.id == appState.activeAccountId } ?: return
        webViewPool.injectTextToAccount(current, prompt.content) { ok ->
            if (ok) {
                showMessage(AppLang.bi(isEn(), "已填入：${prompt.label}", "Inserted: ${prompt.label}"))
            } else {
                showMessage(AppLang.bi(isEn(), "未找到页面输入框，请进入对话页后再试", "Composer not found — open a chat first"))
            }
        }
    }

    private fun persist(next: PersistedAppState) {
        appState = next
        store.save(next)
    }

    private fun showMessage(msg: String) {
        toastMessage = msg
    }

    private fun updateSettings(next: AppSettings) {
        persist(appState.copy(settings = next))
        webViewPool.updateSettings(next)
    }

    private fun selectAccount(account: AccountRecord, reloadIfExisting: Boolean = false) {
        if (appState.activeAccountId != account.id) {
            persist(appState.copy(activeAccountId = account.id))
        }
        webViewPool.showAccount(account, reloadIfExisting = reloadIfExisting)
    }

    private fun mutateAccount(accountId: String, transform: (AccountRecord) -> AccountRecord) {
        val updated = appState.accounts.map { if (it.id == accountId) transform(it) else it }
        persist(appState.copy(accounts = updated))
    }

    private fun saveAccount(
        existing: AccountRecord?,
        alias: String,
        note: String,
        timezone: String?,
        proxyText: String?,
        cookieText: String,
    ): Boolean {
        val normalizedProxy = try {
            AccountProxyManager.normalizeProxyInput(proxyText)
        } catch (e: Exception) {
            showMessage(e.message ?: AppLang.bi(isEn(), "代理地址格式无效", "Invalid proxy URL"))
            return false
        }
        val parsedCookies = if (cookieText.isNotBlank()) {
            try {
                CookieParser.parseCookieInput(cookieText)
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "Cookie 格式无效", "Invalid cookie format"))
                return false
            }
        } else {
            emptyList()
        }
        val emailHint = CookieParser.extractEmailHint(parsedCookies)
        val expiryMs = CookieParser.summarizeExpiryMs(parsedCookies)
        val proxyChanged = existing != null && (existing.proxyUrl ?: "") != (normalizedProxy ?: "")

        val target: AccountRecord
        if (existing == null) {
            val id = UUID.randomUUID().toString()
            val color = AVATAR_PALETTE[appState.accounts.size % AVATAR_PALETTE.size]
            target = AccountRecord(
                id = id,
                alias = alias,
                email = emailHint,
                note = note,
                timezone = timezone,
                proxyUrl = normalizedProxy,
                avatarColor = color,
                cookieExpiryMs = expiryMs,
            )
            persist(
                appState.copy(
                    accounts = appState.accounts + target,
                    activeAccountId = target.id,
                )
            )
        } else {
            target = existing.copy(
                alias = alias,
                note = note,
                timezone = timezone,
                proxyUrl = normalizedProxy,
                email = emailHint ?: existing.email,
                cookieExpiryMs = expiryMs ?: existing.cookieExpiryMs,
            )
            mutateAccount(existing.id) { target }
        }

        if (parsedCookies.isNotEmpty()) {
            val count = webViewPool.importCookiesToProfile(target, parsedCookies)
            showMessage(
                AppLang.bi(
                    isEn(),
                    "已写入 $count 条 Cookie 至「${target.alias}」",
                    "Imported $count cookies into \"${target.alias}\"",
                )
            )
        }
        selectAccount(target, reloadIfExisting = proxyChanged)
        return true
    }

    private fun deleteAccount(account: AccountRecord) {
        webViewPool.deleteAccountProfile(account)
        val remaining = appState.accounts.filterNot { it.id == account.id }
        val nextActive = if (appState.activeAccountId == account.id) {
            remaining.firstOrNull()?.id
        } else {
            appState.activeAccountId
        }
        persist(appState.copy(accounts = remaining, activeAccountId = nextActive))
        remaining.firstOrNull { it.id == nextActive }?.let { webViewPool.showAccount(it) }
        showMessage(
            AppLang.bi(
                isEn(),
                "已删除账号「${account.alias}」及其独立容器",
                "Deleted \"${account.alias}\" and its container",
            )
        )
    }

    private fun buildBackupPayload(): BackupPayload {
        val cookiesMap = LinkedHashMap<String, List<CookieSpec>>()
        for (acc in appState.accounts) {
            val list = webViewPool.exportCookiesFromProfile(acc)
            if (list.isNotEmpty()) cookiesMap[acc.id] = list
        }
        val dc = appState.desktopCollections
        return BackupPayload(
            version = 1,
            exportedAtMs = System.currentTimeMillis(),
            accounts = appState.accounts.map {
                BackupAccountDto(
                    id = it.id,
                    alias = it.alias,
                    email = it.email,
                    note = it.note,
                    tags = it.tags,
                    pinned = it.pinned,
                    timezone = it.timezone,
                    proxyUrl = it.proxyUrl,
                    createdAtMs = it.createdAtMs,
                    authState = if (it.authState == "ok") "authenticated" else it.authState,
                )
            },
            accountCookies = cookiesMap,
            quickPrompts = appState.settings.quickPrompts,
            groupChats = dc.groupChats,
            externalAgents = dc.externalAgents,
            museCodeProviders = dc.museCodeProviders,
            skills = dc.skills,
            plugins = dc.plugins,
            siteAdapterOverrides = dc.siteAdapterOverrides,
        )
    }

    private fun mergeImportedPayload(payload: BackupPayload): String {
        val byId = appState.accounts.associateBy { it.id }.toMutableMap()
        var added = 0
        var updated = 0
        var cookieAccounts = 0

        for (dto in payload.accounts) {
            val normAuth = when (dto.authState) {
                "ok", "authenticated" -> "authenticated"
                "logged_out" -> "logged_out"
                else -> "unknown"
            }
            val existing = byId[dto.id]
            val merged = if (existing == null) {
                added += 1
                AccountRecord(
                    id = dto.id,
                    alias = dto.alias,
                    email = dto.email,
                    note = dto.note,
                    tags = dto.tags,
                    pinned = dto.pinned,
                    timezone = dto.timezone,
                    proxyUrl = dto.proxyUrl,
                    avatarColor = AVATAR_PALETTE[(byId.size) % AVATAR_PALETTE.size],
                    createdAtMs = dto.createdAtMs,
                    authState = normAuth,
                )
            } else {
                updated += 1
                existing.copy(
                    alias = dto.alias,
                    email = dto.email ?: existing.email,
                    note = dto.note.ifBlank { existing.note },
                    tags = dto.tags.ifEmpty { existing.tags },
                    pinned = dto.pinned,
                    timezone = dto.timezone ?: existing.timezone,
                    proxyUrl = dto.proxyUrl ?: existing.proxyUrl,
                    authState = if (normAuth != "unknown") normAuth else existing.authState,
                )
            }
            byId[merged.id] = merged

            val cookies = payload.accountCookies[dto.id].orEmpty()
            if (cookies.isNotEmpty()) {
                val n = webViewPool.importCookiesToProfile(merged, cookies)
                if (n > 0) cookieAccounts += 1
            }
        }

        val mergedPrompts = if (payload.quickPrompts.isNotEmpty()) {
            val map = LinkedHashMap<String, QuickPromptRecord>()
            appState.settings.quickPrompts.forEach { map[it.id] = it }
            payload.quickPrompts.forEach { map[it.id] = it }
            map.values.toList()
        } else {
            appState.settings.quickPrompts
        }

        val prevDc = appState.desktopCollections
        val nextDc = DesktopBackupCollections(
            groupChats = payload.groupChats.ifEmpty { prevDc.groupChats },
            externalAgents = payload.externalAgents.ifEmpty { prevDc.externalAgents },
            museCodeProviders = payload.museCodeProviders.ifEmpty { prevDc.museCodeProviders },
            skills = payload.skills.ifEmpty { prevDc.skills },
            plugins = payload.plugins.ifEmpty { prevDc.plugins },
            siteAdapterOverrides = payload.siteAdapterOverrides.ifEmpty { prevDc.siteAdapterOverrides },
        )

        val finalList = byId.values.toList()
        val nextActiveId = appState.activeAccountId?.takeIf { id -> finalList.any { it.id == id } }
            ?: finalList.firstOrNull()?.id
        persist(
            appState.copy(
                accounts = finalList,
                activeAccountId = nextActiveId,
                settings = appState.settings.copy(quickPrompts = mergedPrompts),
                desktopCollections = nextDc,
            )
        )
        finalList.firstOrNull { it.id == nextActiveId }?.let { webViewPool.showAccount(it) }
        return AppLang.bi(
            isEn(),
            "导入完成：新增 $added、更新 $updated 个账号，恢复 $cookieAccounts 个登录态",
            "Imported: +$added new, $updated updated, $cookieAccounts sessions restored",
        )
    }

    private fun importBackupFromUri(uri: Uri, passphrase: String) {
        lifecycleScope.launch {
            busyStatus = AppLang.bi(isEn(), "正在解密备份…", "Decrypting backup…")
            try {
                val raw = withContext(Dispatchers.IO) {
                    contentResolver.openInputStream(uri)?.use { WebDavSync.readBoundedBytes(it) }
                        ?: throw IllegalStateException(AppLang.bi(isEn(), "无法读取所选文件", "Cannot read selected file"))
                }
                val payload = withContext(Dispatchers.Default) {
                    BackupCrypto.decryptEnvelopeBytes(raw, passphrase)
                }
                showMessage(mergeImportedPayload(payload))
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "导入失败", "Import failed"))
            } finally {
                busyStatus = null
            }
        }
    }

    private fun exportBackupToUri(uri: Uri, passphrase: String) {
        lifecycleScope.launch {
            busyStatus = AppLang.bi(isEn(), "正在加密导出…", "Encrypting backup…")
            try {
                val payload = buildBackupPayload()
                val json = withContext(Dispatchers.Default) {
                    BackupCrypto.encryptToJson(payload, passphrase)
                }
                withContext(Dispatchers.IO) {
                    contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(json.toByteArray(Charsets.UTF_8))
                    } ?: throw IllegalStateException(AppLang.bi(isEn(), "无法写入目标文件", "Cannot write target file"))
                }
                showMessage(
                    AppLang.bi(
                        isEn(),
                        "已加密导出 ${payload.accounts.size} 个账号",
                        "Exported ${payload.accounts.size} encrypted accounts",
                    )
                )
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "导出失败", "Export failed"))
            } finally {
                busyStatus = null
            }
        }
    }

    private fun runTestWebDav(cfg: WebDavConfig) {
        lifecycleScope.launch {
            busyStatus = AppLang.bi(isEn(), "正在测试 WebDAV 连接…", "Testing WebDAV connection…")
            try {
                showMessage(WebDavSync.testConnection(cfg))
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "连接失败", "Connection failed"))
            } finally {
                busyStatus = null
            }
        }
    }

    private fun runPullWebDav(cfg: WebDavConfig, passphrase: String) {
        lifecycleScope.launch {
            busyStatus = AppLang.bi(isEn(), "正在从 WebDAV 拉取并解密…", "Pulling & decrypting from WebDAV…")
            try {
                val bytes = WebDavSync.pullBackupBytes(cfg)
                val payload = withContext(Dispatchers.Default) {
                    BackupCrypto.decryptEnvelopeBytes(bytes, passphrase)
                }
                showMessage(mergeImportedPayload(payload))
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "拉取失败", "Pull failed"))
            } finally {
                busyStatus = null
            }
        }
    }

    private fun runPushWebDav(cfg: WebDavConfig, passphrase: String) {
        lifecycleScope.launch {
            busyStatus = AppLang.bi(isEn(), "正在加密上传到 WebDAV…", "Encrypting & pushing to WebDAV…")
            try {
                val payload = buildBackupPayload()
                val json = withContext(Dispatchers.Default) {
                    BackupCrypto.encryptToJson(payload, passphrase)
                }
                showMessage(WebDavSync.pushBackup(cfg, json))
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "上传失败", "Push failed"))
            } finally {
                busyStatus = null
            }
        }
    }

    private fun runCheckUpdate(silent: Boolean) {
        lifecycleScope.launch {
            if (!silent) {
                busyStatus = AppLang.bi(isEn(), "正在检查 GitHub 最新版本…", "Checking GitHub releases…")
            }
            try {
                val info = WebDavSync.fetchLatestRelease(BuildConfig.VERSION_NAME)
                updateInfo = info
                if (info.hasUpdate) {
                    showUpdateDialog = true
                } else if (!silent) {
                    showMessage(
                        AppLang.bi(
                            isEn(),
                            "当前已是最新版本（v${BuildConfig.VERSION_NAME}）",
                            "Already up to date (v${BuildConfig.VERSION_NAME})",
                        )
                    )
                }
            } catch (e: Exception) {
                if (!silent) {
                    showMessage(e.message ?: AppLang.bi(isEn(), "检查更新失败", "Update check failed"))
                }
            } finally {
                if (!silent) busyStatus = null
            }
        }
    }

    private fun runInstallUpdate(info: ReleaseUpdateInfo) {
        if (updateDownloadProgress != null) return
        lifecycleScope.launch {
            updateDownloadProgress = 0.02f
            try {
                val apkFile = UpdateInstaller.downloadAndVerifyApk(
                    context = applicationContext,
                    info = info,
                    onProgress = { pct ->
                        lifecycleScope.launch(Dispatchers.Main) {
                            updateDownloadProgress = pct
                        }
                    },
                )
                if (!isAppForeground) {
                    promptedUnknownSourcesForPending = false
                    pendingInstallApk = apkFile
                    showMessage(
                        AppLang.bi(
                            isEn(),
                            "新版 APK 已校验就绪，回到应用将自动安装",
                            "Verified APK ready — return to app to install",
                        )
                    )
                } else {
                    val outcome = UpdateInstaller.launchApkInstaller(this@MainActivity, apkFile)
                    if (outcome == UpdateInstaller.InstallOutcome.PERMISSION_REQUIRED) {
                        promptedUnknownSourcesForPending = true
                        pendingInstallApk = apkFile
                        showMessage(
                            AppLang.bi(
                                isEn(),
                                "请开启「允许来自此来源的应用」，返回后将自动继续安装",
                                "Enable 'Install unknown apps' — returning will resume installation",
                            )
                        )
                        unknownSourcesLauncher.launch(UpdateInstaller.createUnknownSourcesIntent(this@MainActivity))
                    } else {
                        showUpdateDialog = false
                    }
                }
            } catch (e: Exception) {
                showMessage(e.message ?: AppLang.bi(isEn(), "应用内更新失败", "In-app update failed"))
            } finally {
                updateDownloadProgress = null
            }
        }
    }

    private fun openExternalTrustedUrl(url: String) {
        if (!WebDavSync.isTrustedUrl(url)) {
            showMessage(AppLang.bi(isEn(), "已拦截不受信任的更新链接", "Blocked untrusted update URL"))
            return
        }
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: Exception) {
            showMessage(AppLang.bi(isEn(), "未找到可用浏览器打开链接", "No browser app found to open link"))
        }
    }
}
