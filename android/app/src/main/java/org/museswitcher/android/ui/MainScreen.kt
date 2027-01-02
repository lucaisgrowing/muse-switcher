package org.museswitcher.android.ui

import android.widget.FrameLayout
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Forward
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.DrawerState
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import org.museswitcher.android.R
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.AccountRouting
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.ui.theme.AtelierDanger
import org.museswitcher.android.ui.theme.AtelierOnline
import org.museswitcher.android.ui.theme.AtelierPrimaryLight
import org.museswitcher.android.ui.theme.AtelierWarn
import org.museswitcher.android.webview.DownloadProgressState

@Composable
fun MainScreen(
    drawerState: DrawerState,
    snackbarHostState: SnackbarHostState,
    accounts: List<AccountRecord>,
    activeAccountId: String?,
    pageProgress: Int,
    multiProfileSupported: Boolean,
    systemWebViewVersion: String,
    locale: UiLocale,
    showBottomAccountBar: Boolean = false,
    downloadProgress: DownloadProgressState? = null,
    updateInfo: ReleaseUpdateInfo?,
    webViewContainer: FrameLayout,
    onOpenDrawer: () -> Unit,
    onSelectAccount: (AccountRecord) -> Unit,
    onAddAccount: () -> Unit,
    onEditAccount: (AccountRecord) -> Unit,
    onTogglePin: (AccountRecord) -> Unit,
    onDeleteAccount: (AccountRecord) -> Unit,
    onSwitchBestQuota: () -> Unit,
    onContinueHandoff: () -> Unit,
    onOpenQuickPrompts: () -> Unit,
    onOpenUpdateDialog: () -> Unit,
    onReload: () -> Unit,
    onGoHome: () -> Unit,
    onOpenSettings: () -> Unit,
    onQuickImportBackup: () -> Unit,
) {
    val sortedAccounts = accounts.sortedWith(
        compareByDescending<AccountRecord> { it.pinned }.thenBy { it.createdAtMs }
    )
    val activeAccount = sortedAccounts.firstOrNull { it.id == activeAccountId }
    var moreMenuExpanded by remember { mutableStateOf(false) }
    var legacyBannerDismissed by remember { mutableStateOf(false) }

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = drawerState.isOpen,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = MaterialTheme.colorScheme.background,
                modifier = Modifier.width(304.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(
                                text = "Muse Switcher",
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = AppLang.tr(
                                    locale,
                                    "${accounts.size} 个独立容器账号",
                                    "${accounts.size} isolated containers",
                                    "독립 컨테이너 계정 ${accounts.size}개",
                                    "Изолированных контейнеров: ${accounts.size}",
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        IconButton(onClick = onOpenSettings) {
                            Icon(
                                Icons.Default.Settings,
                                contentDescription = AppLang.tr(locale, "设置", "Settings", "설정", "Настройки"),
                            )
                        }
                    }

                    if (updateInfo?.hasUpdate == true) {
                        Spacer(Modifier.height(8.dp))
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onOpenUpdateDialog() },
                        ) {
                            Text(
                                text = AppLang.tr(
                                    locale,
                                    "新版本 ${updateInfo.tagName} 可用 · 点击更新",
                                    "Update ${updateInfo.tagName} available · Tap to install",
                                    "새 버전 ${updateInfo.tagName} 사용 가능 · 눌러서 업데이트",
                                    "Доступна версия ${updateInfo.tagName} · Нажмите для обновления",
                                ),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            )
                        }
                    }

                    Spacer(Modifier.height(10.dp))

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Button(onClick = onAddAccount, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(AppLang.tr(locale, "新增账号", "Add", "추가", "Добавить"))
                        }
                        OutlinedButton(onClick = onQuickImportBackup) {
                            Icon(Icons.Default.CloudDownload, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(AppLang.tr(locale, "导入", "Import", "가져오기", "Импорт"))
                        }
                    }

                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider()
                    Spacer(Modifier.height(8.dp))

                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        items(sortedAccounts, key = { it.id }) { acc ->
                            DrawerAccountCard(
                                account = acc,
                                isActive = acc.id == activeAccountId,
                                locale = locale,
                                onSelect = { onSelectAccount(acc) },
                                onEdit = { onEditAccount(acc) },
                                onTogglePin = { onTogglePin(acc) },
                                onDelete = { onDeleteAccount(acc) },
                            )
                        }
                    }
                }
            }
        },
    ) {
        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            containerColor = MaterialTheme.colorScheme.background,
            topBar = {
                Surface(
                    color = MaterialTheme.colorScheme.background,
                    tonalElevation = 1.dp,
                ) {
                    Column(modifier = Modifier.statusBarsPadding()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(52.dp)
                                .padding(horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.surface)
                                    .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.65f), RoundedCornerShape(8.dp))
                                    .clickable { onOpenDrawer() },
                                contentAlignment = Alignment.Center,
                            ) {
                                Image(
                                    painter = painterResource(id = R.mipmap.ic_launcher_foreground),
                                    contentDescription = "Muse Switcher",
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .graphicsLayer(scaleX = 1.55f, scaleY = 1.55f),
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            if (activeAccount != null) {
                                val remPct = AccountRouting.remainingQuotaPercent(activeAccount)
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable { onOpenDrawer() }
                                        .padding(horizontal = 4.dp, vertical = 2.dp),
                                    verticalArrangement = Arrangement.Center,
                                ) {
                                    Text(
                                        text = "Muse Switcher",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                    )
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(statusDotColor(activeAccount)),
                                        )
                                        Text(
                                            text = activeAccount.alias,
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.widthIn(max = 136.dp),
                                        )
                                        if (remPct != null) {
                                            Text(
                                                text = "$remPct%",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = when {
                                                    remPct <= 15 -> AtelierDanger
                                                    remPct >= 60 -> AtelierOnline
                                                    else -> MaterialTheme.colorScheme.primary
                                                },
                                            )
                                        }
                                        quotaResetLabel(activeAccount, locale)?.let { reset ->
                                            Text(
                                                text = reset,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = MaterialTheme.colorScheme.primary,
                                                maxLines = 1,
                                            )
                                        }
                                        Text(
                                            text = if (sortedAccounts.size >= 2) "▾ ${sortedAccounts.size}" else "▾",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            } else {
                                Text(
                                    text = "Muse Switcher",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { onOpenDrawer() },
                                )
                            }

                            if (sortedAccounts.size >= 2) {
                                IconButton(
                                    onClick = onSwitchBestQuota,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        Icons.Default.Bolt,
                                        contentDescription = AppLang.tr(locale, "最充裕号", "Best Quota", "잔여 사용량 최대", "Макс. квота"),
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                            if (activeAccount != null) {
                                IconButton(
                                    onClick = onOpenQuickPrompts,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        Icons.Default.AutoAwesome,
                                        contentDescription = AppLang.tr(locale, "快捷指令", "Quick Prompts", "바로가기 프롬프트", "Быстрые промпты"),
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                            }
                            Box {
                                IconButton(
                                    onClick = { moreMenuExpanded = true },
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Icon(
                                        Icons.Default.MoreVert,
                                        contentDescription = AppLang.tr(locale, "更多", "More", "더 보기", "Ещё"),
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                                DropdownMenu(
                                    expanded = moreMenuExpanded,
                                    onDismissRequest = { moreMenuExpanded = false },
                                ) {
                                    if (sortedAccounts.size >= 2 && activeAccount != null) {
                                        DropdownMenuItem(
                                            leadingIcon = {
                                                Icon(Icons.AutoMirrored.Filled.Forward, contentDescription = null, modifier = Modifier.size(18.dp))
                                            },
                                            text = { Text(AppLang.tr(locale, "跨号续聊（Continue）", "Continue on Best Account", "잔여 사용량이 가장 많은 계정에서 이어서 대화", "Продолжить на лучшем аккаунте")) },
                                            onClick = {
                                                moreMenuExpanded = false
                                                onContinueHandoff()
                                            },
                                        )
                                    }
                                    DropdownMenuItem(
                                        leadingIcon = {
                                            Icon(Icons.Default.Home, contentDescription = null, modifier = Modifier.size(18.dp))
                                        },
                                        text = { Text(AppLang.tr(locale, "返回 muse.ai 主页", "Muse Home", "Muse 홈", "Главная Muse")) },
                                        onClick = {
                                            moreMenuExpanded = false
                                            onGoHome()
                                        },
                                    )
                                    DropdownMenuItem(
                                        leadingIcon = {
                                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                                        },
                                        text = { Text(AppLang.tr(locale, "刷新当前页面", "Reload Page", "페이지 새로고침", "Обновить страницу")) },
                                        onClick = {
                                            moreMenuExpanded = false
                                            onReload()
                                        },
                                    )
                                    DropdownMenuItem(
                                        leadingIcon = {
                                            Icon(Icons.Default.Settings, contentDescription = null, modifier = Modifier.size(18.dp))
                                        },
                                        text = { Text(AppLang.tr(locale, "设置与跨端同步", "Settings & Sync", "설정 및 동기화", "Настройки и синхронизация")) },
                                        onClick = {
                                            moreMenuExpanded = false
                                            onOpenSettings()
                                        },
                                    )
                                }
                            }
                        }

                        if (pageProgress in 1..99) {
                            LinearProgressIndicator(
                                progress = { pageProgress / 100f },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(2.dp),
                            )
                        } else {
                            HorizontalDivider(thickness = 0.5.dp)
                        }

                        if (!multiProfileSupported && !legacyBannerDismissed) {
                            Surface(
                                color = AtelierWarn.copy(alpha = 0.14f),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = AppLang.tr(
                                            locale,
                                            "兼容模式提示：当前系统 WebView 为 $systemWebViewVersion（如鸿蒙卓易通等环境），已自动启用 Cookie 快照隔离模式，可正常使用；若系统支持升级 Android System WebView 119+ 将自动开启原生多容器秒切。",
                                            "Compatibility mode: System WebView is $systemWebViewVersion. Cookie snapshot isolation is active and usable; updating Android System WebView to 119+ enables native multi-profile switching.",
                                            "호환 모드: 현재 시스템 WebView 버전은 ${systemWebViewVersion}입니다. 쿠키 스냅샷 격리 모드가 활성화되어 정상 사용 가능합니다. Android System WebView를 119 이상으로 업데이트하면 기본 다중 프로필 전환이 활성화됩니다.",
                                            "Режим совместимости: системный WebView $systemWebViewVersion. Работает изоляция снимков Cookie; обновление Android System WebView до 119+ включит нативные профили.",
                                        ),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = AtelierWarn,
                                        modifier = Modifier.weight(1f),
                                    )
                                    IconButton(
                                        onClick = { legacyBannerDismissed = true },
                                        modifier = Modifier.size(28.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Close,
                                            contentDescription = AppLang.tr(locale, "关闭提示", "Dismiss", "닫기", "Скрыть"),
                                            tint = AtelierWarn,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }
                        if (downloadProgress != null) {
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 6.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(
                                            text = "↓ ${downloadProgress.fileName}",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        val progressLabel = if (downloadProgress.totalBytes > 0L) {
                                            val pct = ((downloadProgress.receivedBytes * 100L) / downloadProgress.totalBytes).coerceIn(0L, 100L)
                                            "${pct}% · ${formatCompactSize(downloadProgress.receivedBytes)} / ${formatCompactSize(downloadProgress.totalBytes)}"
                                        } else {
                                            formatCompactSize(downloadProgress.receivedBytes)
                                        }
                                        Text(
                                            text = progressLabel,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                    if (downloadProgress.totalBytes > 0L) {
                                        val frac = (downloadProgress.receivedBytes.toFloat() / downloadProgress.totalBytes.toFloat()).coerceIn(0f, 1f)
                                        LinearProgressIndicator(
                                            progress = { frac },
                                            modifier = Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(99.dp)),
                                        )
                                    } else {
                                        LinearProgressIndicator(
                                            modifier = Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(99.dp)),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            },
            bottomBar = {
                if (showBottomAccountBar && sortedAccounts.size >= 2) {
                    Surface(
                        color = MaterialTheme.colorScheme.background,
                        tonalElevation = 1.dp,
                    ) {
                        Column(modifier = Modifier.navigationBarsPadding()) {
                            HorizontalDivider(thickness = 0.5.dp)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState())
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                sortedAccounts.forEach { acc ->
                                    val selected = acc.id == activeAccountId
                                    val remPct = AccountRouting.remainingQuotaPercent(acc)
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(99.dp))
                                            .background(
                                                if (selected) MaterialTheme.colorScheme.primaryContainer
                                                else MaterialTheme.colorScheme.surface
                                            )
                                            .border(
                                                width = if (selected) 1.dp else 0.75.dp,
                                                color = if (selected) MaterialTheme.colorScheme.primary
                                                else MaterialTheme.colorScheme.outline.copy(alpha = 0.6f),
                                                shape = RoundedCornerShape(99.dp),
                                            )
                                            .clickable { onSelectAccount(acc) }
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(statusDotColor(acc)),
                                        )
                                        Text(
                                            text = acc.alias,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer
                                            else MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.widthIn(max = 104.dp),
                                        )
                                        if (remPct != null) {
                                            Text(
                                                text = "$remPct%",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (selected) MaterialTheme.colorScheme.primary
                                                else MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            },
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .consumeWindowInsets(innerPadding)
                    .imePadding(),
            ) {
                if (activeAccount == null) {
                    EmptyAccountsView(
                        locale = locale,
                        onAddAccount = onAddAccount,
                        onImportBackup = onQuickImportBackup,
                    )
                } else {
                    AndroidView(
                        factory = {
                            (webViewContainer.parent as? android.view.ViewGroup)?.removeView(webViewContainer)
                            webViewContainer
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

@Composable
private fun DrawerAccountCard(
    account: AccountRecord,
    isActive: Boolean,
    locale: UiLocale,
    onSelect: () -> Unit,
    onEdit: () -> Unit,
    onTogglePin: () -> Unit,
    onDelete: () -> Unit,
) {
    val bg = if (isActive) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f) else MaterialTheme.colorScheme.surface
    val border = if (isActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.65f)
    val remPct = AccountRouting.remainingQuotaPercent(account)
    val usedFraction = remPct?.let { ((100 - it).coerceIn(0, 100)) / 100f }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(14.dp))
            .clickable { onSelect() }
            .padding(11.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AccountAvatar(
                alias = account.alias,
                colorHex = account.avatarColor,
                statusColor = statusDotColor(account),
                sizeDp = 36,
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        text = account.alias,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (!account.proxyUrl.isNullOrBlank()) {
                        Text(
                            text = AppLang.tr(locale, "代理", "Proxy", "프록시", "Прокси"),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier
                                .clip(RoundedCornerShape(99.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer)
                                .padding(horizontal = 6.dp, vertical = 1.dp),
                        )
                    }
                }
                val sub = buildAccountSubtitle(account, locale)
                    .ifEmpty { account.email ?: AppLang.tr(locale, "点击进入登录", "Tap to sign in", "눌러서 로그인", "Нажмите для входа") }
                Text(
                    text = sub,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (usedFraction != null) {
            Spacer(Modifier.height(7.dp))
            LinearProgressIndicator(
                progress = { usedFraction },
                color = when {
                    remPct <= 15 -> AtelierDanger
                    remPct >= 60 -> AtelierOnline
                    else -> MaterialTheme.colorScheme.primary
                },
                trackColor = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(99.dp)),
            )
        }

        if (isActive) {
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onTogglePin, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Default.PushPin,
                        contentDescription = AppLang.tr(locale, "置顶", "Pin", "상단 고정", "Закрепить"),
                        tint = if (account.pinned) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp),
                    )
                }
                IconButton(onClick = onEdit, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Default.Edit,
                        contentDescription = AppLang.tr(locale, "编辑", "Edit", "편집", "Изменить"),
                        modifier = Modifier.size(16.dp),
                    )
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Default.Delete,
                        contentDescription = AppLang.tr(locale, "删除", "Delete", "삭제", "Удалить"),
                        tint = AtelierDanger,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun AccountAvatar(
    alias: String,
    colorHex: String,
    statusColor: Color,
    sizeDp: Int,
) {
    val bgColor = try {
        Color(android.graphics.Color.parseColor(colorHex))
    } catch (_: Exception) {
        AtelierPrimaryLight
    }
    Box(modifier = Modifier.size(sizeDp.dp)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(9.dp))
                .background(bgColor),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = alias.trim().take(1).uppercase().ifEmpty { "M" },
                color = Color.White,
                fontWeight = FontWeight.Bold,
                style = MaterialTheme.typography.labelLarge,
            )
        }
        Box(
            modifier = Modifier
                .size(9.dp)
                .align(Alignment.BottomEnd)
                .clip(CircleShape)
                .background(statusColor)
                .border(1.5.dp, MaterialTheme.colorScheme.surface, CircleShape),
        )
    }
}

@Composable
private fun EmptyAccountsView(
    locale: UiLocale,
    onAddAccount: () -> Unit,
    onImportBackup: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(28.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = "Muse Switcher for Android",
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = AppLang.tr(
                locale,
                "每个账号独立系统级 WebView 容器，零串号秒切；也可直接导入电脑端导出的 .musebackup 加密备份，5 秒迁移全部账号。",
                "OS-level isolated WebView container per Muse account. Import an encrypted .musebackup from macOS/Windows to migrate all sessions in seconds.",
                "Muse 계정별로 독립된 시스템 WebView 컨테이너를 사용합니다. macOS/Windows에서 내보낸 암호화된 .musebackup을 가져오면 로그인 상태를 빠르게 이전할 수 있습니다.",
                "Изолированный системный WebView-контейнер для каждого аккаунта Muse. Импортируйте шифрованный .musebackup с macOS/Windows, чтобы перенести все сессии за секунды.",
            ),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(20.dp))
        Button(onClick = onAddAccount, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.Add, contentDescription = null)
            Spacer(Modifier.width(6.dp))
            Text(AppLang.tr(locale, "新建第一个 Muse 账号", "Add First Muse Account", "첫 Muse 계정 추가", "Добавить первый аккаунт Muse"))
        }
        Spacer(Modifier.height(10.dp))
        OutlinedButton(onClick = onImportBackup, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.CloudDownload, contentDescription = null)
            Spacer(Modifier.width(6.dp))
            Text(AppLang.tr(locale, "导入桌面端 .musebackup 加密备份", "Import Desktop .musebackup", "데스크톱 .musebackup 가져오기", "Импорт .musebackup с ПК"))
        }
    }
}

private fun statusDotColor(acc: AccountRecord): Color = when {
    acc.authState == "logged_out" -> AtelierDanger
    acc.botState == "needs_auth" -> AtelierWarn
    acc.botState == "working" -> AtelierPrimaryLight
    acc.authState == "ok" || acc.authState == "authenticated" -> AtelierOnline
    else -> Color(0xFF94A3B8)
}

private fun buildAccountSubtitle(acc: AccountRecord, locale: UiLocale): String {
    val parts = mutableListOf<String>()
    if (acc.authState == "logged_out") {
        parts.add(AppLang.tr(locale, "需登录", "Sign in", "로그인 필요", "Войти"))
    } else if (acc.botState == "needs_auth") {
        parts.add(AppLang.tr(locale, "待批准权限", "Approval needed", "권한 승인 필요", "Ждёт одобрения"))
    } else if (acc.botState == "working") {
        parts.add(AppLang.tr(locale, "回复中…", "Replying…", "응답 중…", "Отвечает…"))
    }
    AccountRouting.remainingQuotaPercent(acc)?.let {
        parts.add(AppLang.tr(locale, "剩余 $it%", "$it% left", "잔여 $it%", "ост. $it%"))
    }
    quotaResetLabel(acc, locale)?.let { parts.add(it) }
    if (!acc.proxyUrl.isNullOrBlank()) {
        parts.add(AppLang.tr(locale, "独立代理", "Proxy", "프록시", "Прокси"))
    }
    if (parts.isEmpty() && !acc.email.isNullOrBlank()) {
        parts.add(acc.email)
    }
    return parts.joinToString(" · ")
}

private fun formatCompactSize(bytes: Long): String {
    if (bytes < 0L) return "0 B"
    val kb = bytes / 1024.0
    if (kb < 1.0) return "$bytes B"
    val mb = kb / 1024.0
    if (mb < 1.0) return String.format(java.util.Locale.US, "%.0f KB", kb)
    return String.format(java.util.Locale.US, "%.1f MB", mb)
}

/** Reset date of the Muse quota in the user's date format, e.g. "2027/1/5 重置" / "resets 1/5/2027". */
internal fun quotaResetLabel(acc: AccountRecord, locale: UiLocale): String? {
    val ms = acc.quota?.resetsAtMs ?: return null
    if (ms < System.currentTimeMillis() - 3_600_000L) return null
    val javaLocale = when (locale) {
        UiLocale.CHINESE -> java.util.Locale.SIMPLIFIED_CHINESE
        UiLocale.TRADITIONAL_CHINESE -> java.util.Locale.TRADITIONAL_CHINESE
        UiLocale.ENGLISH -> java.util.Locale.US
        UiLocale.KOREAN -> java.util.Locale.KOREA
        UiLocale.RUSSIAN -> java.util.Locale("ru", "RU")
        UiLocale.INDONESIAN -> java.util.Locale("id", "ID")
    }
    val pattern = android.text.format.DateFormat.getBestDateTimePattern(javaLocale, "yMd")
    val day = java.text.SimpleDateFormat(pattern, javaLocale).format(java.util.Date(ms))
    return AppLang.tr(locale, "$day 重置", "resets $day", "$day 초기화", "сброс $day")
}
