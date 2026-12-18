package org.museswitcher.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import org.museswitcher.android.BuildConfig
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.AppSettings
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.WebDavConfig

private val COMMON_TIMEZONES = listOf(
    "" to "跟随系统时区（默认）",
    "America/Los_Angeles" to "美国西部 · 洛杉矶",
    "America/New_York" to "美国东部 · 纽约",
    "Europe/London" to "英国 · 伦敦",
    "Europe/Berlin" to "德国 · 柏林",
    "Asia/Singapore" to "新加坡",
    "Asia/Tokyo" to "日本 · 东京",
    "Asia/Hong_Kong" to "中国香港",
    "Asia/Taipei" to "中国台北",
    "Asia/Shanghai" to "中国上海",
    "Asia/Ho_Chi_Minh" to "越南 · 胡志明市",
    "UTC" to "UTC",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountEditorDialog(
    editing: AccountRecord?,
    defaultAlias: String,
    onDismiss: () -> Unit,
    onSave: (alias: String, note: String, timezone: String?, cookieText: String) -> Unit,
) {
    var alias by remember(editing) { mutableStateOf(editing?.alias ?: "") }
    var note by remember(editing) { mutableStateOf(editing?.note ?: "") }
    var timezone by remember(editing) { mutableStateOf(editing?.timezone ?: "") }
    var cookieText by remember(editing) { mutableStateOf("") }
    var tzExpanded by remember { mutableStateOf(false) }

    val selectedTzLabel = COMMON_TIMEZONES.firstOrNull { it.first == timezone }?.second
        ?: timezone.ifBlank { "跟随系统时区（默认）" }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (editing == null) "新增 Muse 账号" else "编辑账号") },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = alias,
                    onValueChange = { alias = it },
                    label = { Text("账号别名") },
                    placeholder = { Text("如：主力号 / 备用 2 号") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("备注（选填）") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                ExposedDropdownMenuBox(
                    expanded = tzExpanded,
                    onExpandedChange = { tzExpanded = it },
                ) {
                    OutlinedTextField(
                        value = selectedTzLabel,
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("锁定时区（选填）") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = tzExpanded) },
                        modifier = Modifier
                            .menuAnchor(MenuAnchorType.PrimaryNotEditable)
                            .fillMaxWidth(),
                    )
                    ExposedDropdownMenu(
                        expanded = tzExpanded,
                        onDismissRequest = { tzExpanded = false },
                    ) {
                        COMMON_TIMEZONES.forEach { (tzValue, label) ->
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    timezone = tzValue
                                    tzExpanded = false
                                },
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = cookieText,
                    onValueChange = { cookieText = it },
                    label = { Text("粘贴导入 Cookie（可选）") },
                    placeholder = { Text("支持 JSON / Netscape cookies.txt / Cookie Header") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val cleanAlias = alias.trim().ifEmpty { defaultAlias }
                    onSave(cleanAlias, note.trim(), timezone.trim().ifEmpty { null }, cookieText.trim())
                }
            ) {
                Text(if (editing == null) "创建并打开" else "保存")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        },
    )
}

@Composable
fun PassphraseDialog(
    title: String,
    subtitle: String,
    confirmLabel: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var pass by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(
                    value = pass,
                    onValueChange = { pass = it },
                    label = { Text("备份加密口令（至少 4 位）") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = pass.trim().length >= 4,
                onClick = { onConfirm(pass.trim()) },
            ) {
                Text(confirmLabel)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消") }
        },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsDialog(
    settings: AppSettings,
    busyText: String?,
    updateInfo: ReleaseUpdateInfo?,
    onDismiss: () -> Unit,
    onUpdateSettings: (AppSettings) -> Unit,
    onTestWebDav: (WebDavConfig) -> Unit,
    onPullWebDav: (WebDavConfig, String) -> Unit,
    onPushWebDav: (WebDavConfig, String) -> Unit,
    onPickImportBackup: () -> Unit,
    onPickExportBackup: () -> Unit,
    onCheckUpdate: () -> Unit,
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

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("设置与跨端同步") },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (busyText != null) {
                    Text(
                        text = busyText,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }

                // 1. Auto-approve section
                Text("工具权限自动审批", fontWeight = FontWeight.SemiBold)
                SettingSwitchRow(
                    title = "自动批准 Muse 工具权限卡片",
                    checked = settings.autoApproveEnabled,
                    onCheckedChange = { onUpdateSettings(settings.copy(autoApproveEnabled = it)) },
                )
                if (settings.autoApproveEnabled) {
                    SettingSwitchRow(
                        title = "优先点击「总是允许 / 始终允许」",
                        checked = settings.autoApprovePreferAlways,
                        onCheckedChange = { onUpdateSettings(settings.copy(autoApprovePreferAlways = it)) },
                    )
                    SettingSwitchRow(
                        title = "自动放行全部工具与联网权限（保留账号安全底线）",
                        checked = settings.autoApproveAllTools,
                        onCheckedChange = { onUpdateSettings(settings.copy(autoApproveAllTools = it)) },
                    )
                }

                HorizontalDivider()

                // 2. Display & Performance
                Text("外观与性能", fontWeight = FontWeight.SemiBold)
                val modes = listOf("system" to "跟随系统", "light" to "浅色", "dark" to "深色")
                SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                    modes.forEachIndexed { idx, (key, label) ->
                        SegmentedButton(
                            selected = settings.darkMode == key,
                            onClick = { onUpdateSettings(settings.copy(darkMode = key)) },
                            shape = SegmentedButtonDefaults.itemShape(index = idx, count = modes.size),
                        ) {
                            Text(label, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
                SettingSwitchRow(
                    title = "桌面版浏览器 UA（平板/大屏可选）",
                    checked = settings.desktopUserAgent,
                    onCheckedChange = { onUpdateSettings(settings.copy(desktopUserAgent = it)) },
                )

                HorizontalDivider()

                // 3. Local .musebackup interop
                Text("本地加密备份（与 Mac / Win 互通）", fontWeight = FontWeight.SemiBold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(onClick = onPickImportBackup, modifier = Modifier.weight(1f)) {
                        Text("导入 .musebackup")
                    }
                    OutlinedButton(onClick = onPickExportBackup, modifier = Modifier.weight(1f)) {
                        Text("导出 .musebackup")
                    }
                }

                HorizontalDivider()

                // 4. WebDAV Sync
                Text("WebDAV 云同步", fontWeight = FontWeight.SemiBold)
                OutlinedTextField(
                    value = davUrl,
                    onValueChange = { davUrl = it },
                    label = { Text("WebDAV 地址") },
                    placeholder = { Text("https://dav.jianguoyun.com/dav/muse/") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = davUser,
                        onValueChange = { davUser = it },
                        label = { Text("用户名") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = davPass,
                        onValueChange = { davPass = it },
                        label = { Text("应用密码") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                OutlinedTextField(
                    value = syncPassphrase,
                    onValueChange = { syncPassphrase = it },
                    label = { Text("同步加密口令（与电脑端一致）") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onTestWebDav(d)
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("测速") }
                    Button(
                        enabled = syncPassphrase.trim().length >= 4 && davUrl.isNotBlank(),
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onPullWebDav(d, syncPassphrase.trim())
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("拉取") }
                    OutlinedButton(
                        enabled = syncPassphrase.trim().length >= 4 && davUrl.isNotBlank(),
                        onClick = {
                            val d = currentDav()
                            onUpdateSettings(settings.copy(webDav = d))
                            onPushWebDav(d, syncPassphrase.trim())
                        },
                        modifier = Modifier.weight(1f),
                    ) { Text("上传") }
                }

                HorizontalDivider()

                // 5. About & Update
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text("Muse Switcher Android", fontWeight = FontWeight.SemiBold)
                        Text(
                            "版本 v${BuildConfig.VERSION_NAME}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    OutlinedButton(onClick = onCheckUpdate) { Text("检查更新") }
                }
                if (updateInfo != null) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = if (updateInfo.hasUpdate) {
                            "发现新版本 ${updateInfo.tagName}\n${updateInfo.releaseNotes}"
                        } else {
                            "当前已是最新版本（${updateInfo.tagName}）"
                        },
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (updateInfo.hasUpdate) {
                        Button(
                            onClick = { onOpenUrl(updateInfo.apkDownloadUrl ?: updateInfo.htmlUrl) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (updateInfo.apkDownloadUrl != null) "下载新版 APK" else "前往 GitHub Release")
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onUpdateSettings(settings.copy(webDav = currentDav()))
                    onDismiss()
                }
            ) { Text("完成") }
        },
    )
}

@Composable
private fun SettingSwitchRow(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(title, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(8.dp))
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
