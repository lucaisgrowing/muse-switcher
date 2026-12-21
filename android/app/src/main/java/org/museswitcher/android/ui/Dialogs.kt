package org.museswitcher.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.QuickPromptRecord
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.ui.theme.AtelierDanger
import java.util.UUID

private val COMMON_TIMEZONES_ZH = listOf(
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

private val COMMON_TIMEZONES_EN = listOf(
    "" to "Follow System Timezone (Default)",
    "America/Los_Angeles" to "US West · Los Angeles",
    "America/New_York" to "US East · New York",
    "Europe/London" to "UK · London",
    "Europe/Berlin" to "Germany · Berlin",
    "Asia/Singapore" to "Singapore",
    "Asia/Tokyo" to "Japan · Tokyo",
    "Asia/Hong_Kong" to "Hong Kong",
    "Asia/Taipei" to "Taipei",
    "Asia/Shanghai" to "Shanghai",
    "Asia/Ho_Chi_Minh" to "Vietnam · Ho Chi Minh",
    "UTC" to "UTC",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountEditorSheet(
    editing: AccountRecord?,
    defaultAlias: String,
    isEn: Boolean,
    onDismiss: () -> Unit,
    onSave: (alias: String, note: String, timezone: String?, proxyUrl: String?, cookieText: String) -> Unit,
) {
    var alias by remember(editing) { mutableStateOf(editing?.alias ?: "") }
    var note by remember(editing) { mutableStateOf(editing?.note ?: "") }
    var timezone by remember(editing) { mutableStateOf(editing?.timezone ?: "") }
    var proxyUrl by remember(editing) { mutableStateOf(editing?.proxyUrl ?: "") }
    var cookieText by remember(editing) { mutableStateOf("") }
    var tzExpanded by remember { mutableStateOf(false) }

    val tzList = if (isEn) COMMON_TIMEZONES_EN else COMMON_TIMEZONES_ZH
    val selectedTzLabel = tzList.firstOrNull { it.first == timezone }?.second
        ?: timezone.ifBlank { tzList.first().second }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = if (editing == null) {
                    AppLang.bi(isEn, "新增 Muse 账号", "Add Muse Account")
                } else {
                    AppLang.bi(isEn, "编辑账号信息", "Edit Account")
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            OutlinedTextField(
                value = alias,
                onValueChange = { alias = it },
                label = { Text(AppLang.bi(isEn, "账号别名", "Account Alias")) },
                placeholder = { Text(defaultAlias) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text(AppLang.bi(isEn, "备注（选填）", "Note (optional)")) },
                placeholder = { Text(AppLang.bi(isEn, "如：Plus 主力 / 备用号", "e.g. Main / Backup")) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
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
                    label = { Text(AppLang.bi(isEn, "锁定时区（选填）", "Lock Timezone (optional)")) },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = tzExpanded) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .menuAnchor(MenuAnchorType.PrimaryNotEditable)
                        .fillMaxWidth(),
                )
                ExposedDropdownMenu(
                    expanded = tzExpanded,
                    onDismissRequest = { tzExpanded = false },
                ) {
                    tzList.forEach { (tzValue, label) ->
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
                value = proxyUrl,
                onValueChange = { proxyUrl = it },
                label = { Text(AppLang.bi(isEn, "单账号代理（选填）", "Account Proxy (optional)")) },
                placeholder = { Text(AppLang.bi(isEn, "http://127.0.0.1:7890 或 socks5://user:pass@host:port", "http://127.0.0.1:7890 or socks5://user:pass@host:port")) },
                supportingText = {
                    Text(
                        AppLang.bi(
                            isEn,
                            "支持 HTTP / HTTPS / SOCKS5（含账号密码），切换账号时自动切换代理；留空跟随系统网络。",
                            "Supports HTTP/HTTPS/SOCKS5 (with auth). Switches automatically when changing accounts; leave blank for system network.",
                        )
                    )
                },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                listOf(
                    AppLang.bi(isEn, "跟随系统", "Direct") to "",
                    "Clash 7890" to "http://127.0.0.1:7890",
                    "v2ray 10808" to "socks5://127.0.0.1:10808",
                ).forEach { (lbl, preset) ->
                    FilterChip(
                        selected = proxyUrl.trim() == preset,
                        onClick = { proxyUrl = preset },
                        label = { Text(lbl, style = MaterialTheme.typography.labelSmall) },
                    )
                }
            }
            OutlinedTextField(
                value = cookieText,
                onValueChange = { cookieText = it },
                label = { Text(AppLang.bi(isEn, "粘贴导入 Cookie（可选）", "Paste Cookies (optional)")) },
                placeholder = { Text(AppLang.bi(isEn, "支持 JSON / Netscape cookies.txt / Cookie Header", "JSON / Netscape cookies.txt / Cookie Header")) },
                minLines = 3,
                maxLines = 5,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f),
                ) { Text(AppLang.bi(isEn, "取消", "Cancel")) }
                Button(
                    onClick = {
                        val cleanAlias = alias.trim().ifEmpty { defaultAlias }
                        onSave(
                            cleanAlias,
                            note.trim(),
                            timezone.trim().ifEmpty { null },
                            proxyUrl.trim().ifEmpty { null },
                            cookieText.trim(),
                        )
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1.4f),
                ) {
                    Text(
                        if (editing == null) {
                            AppLang.bi(isEn, "创建并打开", "Create & Open")
                        } else {
                            AppLang.bi(isEn, "保存修改", "Save Changes")
                        }
                    )
                }
            }
            Spacer(Modifier.height(14.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickPromptsSheet(
    prompts: List<QuickPromptRecord>,
    isEn: Boolean,
    onDismiss: () -> Unit,
    onInsertPrompt: (QuickPromptRecord) -> Unit,
    onSavePrompts: (List<QuickPromptRecord>) -> Unit,
) {
    var adding by remember { mutableStateOf(false) }
    var newLabel by remember { mutableStateOf("") }
    var newText by remember { mutableStateOf("") }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = AppLang.bi(isEn, "快捷指令（点击填入输入框）", "Quick Prompts (tap to insert)"),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = AppLang.bi(isEn, "通过 .musebackup / WebDAV 与桌面端同步互通", "Synced with Desktop via .musebackup / WebDAV"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                OutlinedButton(
                    onClick = { adding = !adding },
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (adding) AppLang.bi(isEn, "收起", "Close") else AppLang.bi(isEn, "新增", "New"))
                }
            }

            if (adding) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = newLabel,
                        onValueChange = { newLabel = it },
                        label = { Text(AppLang.bi(isEn, "指令名称", "Prompt Name")) },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newText,
                        onValueChange = { newText = it },
                        label = { Text(AppLang.bi(isEn, "填入内容", "Prompt Text")) },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        enabled = newLabel.trim().isNotEmpty() && newText.trim().isNotEmpty(),
                        onClick = {
                            val item = QuickPromptRecord(
                                id = "qp_${UUID.randomUUID().toString().take(8)}",
                                label = newLabel.trim(),
                                content = newText.trim(),
                            )
                            onSavePrompts(prompts + item)
                            newLabel = ""
                            newText = ""
                            adding = false
                        },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(AppLang.bi(isEn, "保存快捷指令", "Save Prompt"))
                    }
                }
            }

            if (prompts.isEmpty()) {
                Text(
                    text = AppLang.bi(isEn, "暂无快捷指令，点击右上角「新增」创建常用提示词。", "No quick prompts yet. Tap New to add one."),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 12.dp),
                )
            } else {
                prompts.forEach { item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.background)
                            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp))
                            .clickable { onInsertPrompt(item) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.label,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = item.content,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        IconButton(
                            onClick = { onSavePrompts(prompts.filterNot { it.id == item.id }) },
                            modifier = Modifier.size(32.dp),
                        ) {
                            Icon(
                                Icons.Default.Delete,
                                contentDescription = AppLang.bi(isEn, "删除", "Delete"),
                                tint = AtelierDanger,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
        }
    }
}

@Composable
fun UpdateAvailableDialog(
    info: ReleaseUpdateInfo,
    downloadProgress: Float?,
    isEn: Boolean,
    onDismiss: () -> Unit,
    onInstallNow: () -> Unit,
    onOpenInBrowser: () -> Unit,
) {
    val isDownloading = downloadProgress != null
    AlertDialog(
        onDismissRequest = { if (!isDownloading) onDismiss() },
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(20.dp),
        icon = {
            Icon(
                Icons.Default.SystemUpdate,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
            )
        },
        title = {
            Text(
                text = AppLang.bi(isEn, "发现新版本 ${info.tagName}", "Update Available: ${info.tagName}"),
                fontWeight = FontWeight.Bold,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val notes = info.notesFor(isEn)
                if (notes.isNotBlank()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 260.dp)
                            .verticalScroll(rememberScrollState()),
                    ) {
                        Text(
                            text = notes,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                if (downloadProgress != null) {
                    HorizontalDivider(thickness = 0.5.dp)
                    val pct = (downloadProgress * 100f).toInt().coerceIn(0, 100)
                    Text(
                        text = AppLang.bi(
                            isEn,
                            "正在下载并校验 SHA-256（$pct%）…",
                            "Downloading & verifying SHA-256 ($pct%)…",
                        ),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    LinearProgressIndicator(
                        progress = { downloadProgress.coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !isDownloading,
                shape = RoundedCornerShape(10.dp),
                onClick = {
                    if (info.apkDownloadUrl != null) onInstallNow() else onOpenInBrowser()
                },
            ) {
                Text(
                    if (info.apkDownloadUrl != null) {
                        AppLang.bi(isEn, "立即更新", "Update Now")
                    } else {
                        AppLang.bi(isEn, "前往下载", "Open Release")
                    }
                )
            }
        },
        dismissButton = {
            TextButton(
                enabled = !isDownloading,
                onClick = onDismiss,
            ) {
                Text(AppLang.bi(isEn, "稍后", "Later"))
            }
        },
    )
}

@Composable
fun PassphraseDialog(
    title: String,
    subtitle: String,
    confirmLabel: String,
    isEn: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var pass by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(20.dp),
        title = { Text(title, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = pass,
                    onValueChange = { pass = it },
                    label = { Text(AppLang.bi(isEn, "备份加密口令（至少 4 位）", "Backup Passphrase (min 4 chars)")) },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = pass.trim().length >= 4,
                shape = RoundedCornerShape(10.dp),
                onClick = { onConfirm(pass.trim()) },
            ) {
                Text(confirmLabel)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(AppLang.bi(isEn, "取消", "Cancel")) }
        },
    )
}
