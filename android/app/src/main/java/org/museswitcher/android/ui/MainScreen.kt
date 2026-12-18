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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.DrawerState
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
import org.museswitcher.android.ui.theme.AtelierDanger
import org.museswitcher.android.ui.theme.AtelierOnline
import org.museswitcher.android.ui.theme.AtelierPrimaryLight
import org.museswitcher.android.ui.theme.AtelierWarn

@Composable
fun MainScreen(
    drawerState: DrawerState,
    snackbarHostState: SnackbarHostState,
    accounts: List<AccountRecord>,
    activeAccountId: String?,
    pageProgress: Int,
    multiProfileSupported: Boolean,
    systemWebViewVersion: String,
    webViewContainer: FrameLayout,
    onOpenDrawer: () -> Unit,
    onSelectAccount: (AccountRecord) -> Unit,
    onAddAccount: () -> Unit,
    onEditAccount: (AccountRecord) -> Unit,
    onTogglePin: (AccountRecord) -> Unit,
    onDeleteAccount: (AccountRecord) -> Unit,
    onReload: () -> Unit,
    onGoHome: () -> Unit,
    onOpenSettings: () -> Unit,
    onQuickImportBackup: () -> Unit,
) {
    val sortedAccounts = accounts.sortedWith(
        compareByDescending<AccountRecord> { it.pinned }.thenBy { it.createdAtMs }
    )
    val activeAccount = sortedAccounts.firstOrNull { it.id == activeAccountId }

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
                                text = "${accounts.size} 个独立容器账号",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        IconButton(onClick = onOpenSettings) {
                            Icon(Icons.Default.Settings, contentDescription = "设置")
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
                            Text("新增账号")
                        }
                        OutlinedButton(onClick = onQuickImportBackup) {
                            Icon(Icons.Default.CloudDownload, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("导入")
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
                                .height(54.dp)
                                .padding(horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            IconButton(
                                onClick = onOpenDrawer,
                                modifier = Modifier.size(36.dp),
                            ) {
                                Icon(Icons.Default.Menu, contentDescription = "账号列表")
                            }

                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.surface)
                                    .border(0.5.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(8.dp))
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
                            Spacer(Modifier.width(7.dp))

                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable { onOpenDrawer() },
                            ) {
                                Text(
                                    text = "Muse Switcher",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (activeAccount != null) {
                                    val sub = buildAccountSubtitle(activeAccount)
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .widthIn(max = if (sub.isNotEmpty()) 120.dp else 200.dp)
                                                .clip(RoundedCornerShape(99.dp))
                                                .background(MaterialTheme.colorScheme.primaryContainer)
                                                .padding(horizontal = 6.dp, vertical = 1.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(5.5.dp)
                                                    .clip(CircleShape)
                                                    .background(statusDotColor(activeAccount))
                                            )
                                            Spacer(Modifier.width(4.dp))
                                            Text(
                                                text = activeAccount.alias,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.SemiBold,
                                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        if (sub.isNotEmpty()) {
                                            Text(
                                                text = sub,
                                                modifier = Modifier.weight(1f, fill = false),
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }

                            IconButton(onClick = onGoHome, modifier = Modifier.size(36.dp)) {
                                Icon(Icons.Default.Home, contentDescription = "主页", modifier = Modifier.size(20.dp))
                            }
                            IconButton(onClick = onReload, modifier = Modifier.size(36.dp)) {
                                Icon(Icons.Default.Refresh, contentDescription = "刷新", modifier = Modifier.size(20.dp))
                            }
                            IconButton(onClick = onOpenSettings, modifier = Modifier.size(36.dp)) {
                                Icon(Icons.Default.Settings, contentDescription = "设置", modifier = Modifier.size(20.dp))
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

                        if (!multiProfileSupported) {
                            Surface(
                                color = AtelierWarn.copy(alpha = 0.14f),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = "系统 WebView 版本偏旧（$systemWebViewVersion），已启用 Cookie 快照隔离模式；建议升级「Android System WebView」至 119+ 以获得完整网页排版与原生多容器秒切。",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = AtelierWarn,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }
            },
            bottomBar = {
                if (sortedAccounts.size >= 2) {
                    Surface(
                        color = MaterialTheme.colorScheme.background,
                        tonalElevation = 2.dp,
                    ) {
                        Column(modifier = Modifier.navigationBarsPadding()) {
                            HorizontalDivider(thickness = 0.5.dp)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState())
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                sortedAccounts.forEach { acc ->
                                    val selected = acc.id == activeAccountId
                                    val bg = if (selected) {
                                        MaterialTheme.colorScheme.primaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.surface
                                    }
                                    val borderCol = if (selected) {
                                        MaterialTheme.colorScheme.primary
                                    } else {
                                        MaterialTheme.colorScheme.outline
                                    }
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(99.dp))
                                            .background(bg)
                                            .border(1.dp, borderCol, RoundedCornerShape(99.dp))
                                            .clickable { onSelectAccount(acc) }
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(7.dp)
                                                .clip(CircleShape)
                                                .background(statusDotColor(acc))
                                        )
                                        Spacer(Modifier.width(6.dp))
                                        Text(
                                            text = acc.alias,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            color = if (selected) {
                                                MaterialTheme.colorScheme.onPrimaryContainer
                                            } else {
                                                MaterialTheme.colorScheme.onSurface
                                            },
                                            maxLines = 1,
                                        )
                                        acc.quota?.remainingPercent?.let { rem ->
                                            Spacer(Modifier.width(5.dp))
                                            Text(
                                                text = "$rem%",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = if (rem <= 15) AtelierDanger else MaterialTheme.colorScheme.onSurfaceVariant,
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
                    .padding(innerPadding),
            ) {
                if (activeAccount == null) {
                    EmptyAccountsView(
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
    onSelect: () -> Unit,
    onEdit: () -> Unit,
    onTogglePin: () -> Unit,
    onDelete: () -> Unit,
) {
    val bg = if (isActive) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f) else MaterialTheme.colorScheme.surface
    val border = if (isActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(12.dp))
            .clickable { onSelect() }
            .padding(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AccountAvatar(
                alias = account.alias,
                colorHex = account.avatarColor,
                statusColor = statusDotColor(account),
                sizeDp = 34,
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = account.alias,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val sub = buildAccountSubtitle(account).ifEmpty { account.email ?: "点击进入登录" }
                Text(
                    text = sub,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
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
                        contentDescription = "置顶",
                        tint = if (account.pinned) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp),
                    )
                }
                IconButton(onClick = onEdit, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Default.Edit, contentDescription = "编辑", modifier = Modifier.size(16.dp))
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(32.dp)) {
                    Icon(
                        Icons.Default.Delete,
                        contentDescription = "删除",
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
            text = "每个账号独立系统级 WebView 容器，零串号秒切；也可直接导入电脑端导出的 .musebackup 加密备份，5 秒迁移全部账号。",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(20.dp))
        Button(onClick = onAddAccount, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.Add, contentDescription = null)
            Spacer(Modifier.width(6.dp))
            Text("新建第一个 Muse 账号")
        }
        Spacer(Modifier.height(10.dp))
        OutlinedButton(onClick = onImportBackup, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.CloudDownload, contentDescription = null)
            Spacer(Modifier.width(6.dp))
            Text("导入桌面端 .musebackup 加密备份")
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

private fun buildAccountSubtitle(acc: AccountRecord): String {
    val parts = mutableListOf<String>()
    if (acc.authState == "logged_out") {
        parts.add("需登录")
    } else if (acc.botState == "needs_auth") {
        parts.add("待批准权限")
    } else if (acc.botState == "working") {
        parts.add("回复中…")
    }
    acc.quota?.remainingPercent?.let { parts.add("剩余 $it%") }
    if (parts.isEmpty() && !acc.email.isNullOrBlank()) {
        parts.add(acc.email)
    }
    return parts.joinToString(" · ")
}
