package org.museswitcher.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.museswitcher.android.data.AccountRecord
import org.museswitcher.android.data.QuickPromptRecord
import org.museswitcher.android.data.ReleaseUpdateInfo
import org.museswitcher.android.data.localizedFor
import org.museswitcher.android.ui.theme.AtelierDanger
import java.util.UUID

private val COMMON_TIMEZONES_ZH = listOf(
    "" to "跟随系统时区（默认）",
    "America/Los_Angeles" to "美国西部 · 洛杉矶",
    "America/New_York" to "美国东部 · 纽约",
    "Europe/London" to "英国 · 伦敦",
    "Europe/Berlin" to "德国 · 柏林",
    "Asia/Singapore" to "新加坡",
    "Asia/Seoul" to "韩国 · 首尔",
    "Asia/Tokyo" to "日本 · 东京",
    "Asia/Hong_Kong" to "中国香港",
    "Asia/Taipei" to "中国台北",
    "Asia/Shanghai" to "中国上海",
    "Asia/Ho_Chi_Minh" to "越南 · 胡志明市",
    "UTC" to "UTC",
)

private val COMMON_TIMEZONES_ID = listOf(
    "" to "Ikuti Zona Waktu Sistem (Bawaan)",
    "America/Los_Angeles" to "AS Barat · Los Angeles",
    "America/New_York" to "AS Timur · New York",
    "Europe/London" to "Inggris · London",
    "Europe/Berlin" to "Jerman · Berlin",
    "Asia/Singapore" to "Singapura",
    "Asia/Seoul" to "Korea Selatan · Seoul",
    "Asia/Tokyo" to "Jepang · Tokyo",
    "Asia/Hong_Kong" to "Hong Kong",
    "Asia/Taipei" to "Taipei",
    "Asia/Shanghai" to "Shanghai",
    "Asia/Ho_Chi_Minh" to "Vietnam · Kota Ho Chi Minh",
    "UTC" to "UTC",
)

private val COMMON_TIMEZONES_EN = listOf(
    "" to "Follow System Timezone (Default)",
    "America/Los_Angeles" to "US West · Los Angeles",
    "America/New_York" to "US East · New York",
    "Europe/London" to "UK · London",
    "Europe/Berlin" to "Germany · Berlin",
    "Asia/Singapore" to "Singapore",
    "Asia/Seoul" to "South Korea · Seoul",
    "Asia/Tokyo" to "Japan · Tokyo",
    "Asia/Hong_Kong" to "Hong Kong",
    "Asia/Taipei" to "Taipei",
    "Asia/Shanghai" to "Shanghai",
    "Asia/Ho_Chi_Minh" to "Vietnam · Ho Chi Minh",
    "UTC" to "UTC",
)

private val COMMON_TIMEZONES_KO = listOf(
    "" to "시스템 시간대 따르기(기본값)",
    "America/Los_Angeles" to "미국 서부 · 로스앤젤레스",
    "America/New_York" to "미국 동부 · 뉴욕",
    "Europe/London" to "영국 · 런던",
    "Europe/Berlin" to "독일 · 베를린",
    "Asia/Singapore" to "싱가포르",
    "Asia/Seoul" to "대한민국 · 서울",
    "Asia/Tokyo" to "일본 · 도쿄",
    "Asia/Hong_Kong" to "홍콩",
    "Asia/Taipei" to "타이베이",
    "Asia/Shanghai" to "중국 · 상하이",
    "Asia/Ho_Chi_Minh" to "베트남 · 호찌민",
    "UTC" to "UTC",
)

private val COMMON_TIMEZONES_RU = listOf(
    "" to "Системный часовой пояс (по умолчанию)",
    "America/Los_Angeles" to "США Запад · Лос-Анджелес",
    "America/New_York" to "США Восток · Нью-Йорк",
    "Europe/London" to "Великобритания · Лондон",
    "Europe/Berlin" to "Германия · Берлин",
    "Asia/Singapore" to "Сингапур",
    "Asia/Seoul" to "Южная Корея · Сеул",
    "Asia/Tokyo" to "Япония · Токио",
    "Asia/Hong_Kong" to "Гонконг",
    "Asia/Taipei" to "Тайбэй",
    "Asia/Shanghai" to "Китай · Шанхай",
    "Asia/Ho_Chi_Minh" to "Вьетнам · Хошимин",
    "UTC" to "UTC",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountEditorSheet(
    editing: AccountRecord?,
    defaultAlias: String,
    locale: UiLocale,
    onDismiss: () -> Unit,
    onSave: (alias: String, note: String, timezone: String?, proxyUrl: String?, cookieText: String) -> Unit,
) {
    var alias by remember(editing) { mutableStateOf(editing?.alias ?: "") }
    var note by remember(editing) { mutableStateOf(editing?.note ?: "") }
    var timezone by remember(editing) { mutableStateOf(editing?.timezone ?: "") }
    var proxyUrl by remember(editing) { mutableStateOf(editing?.proxyUrl ?: "") }
    var cookieText by remember(editing) { mutableStateOf("") }
    var tzExpanded by remember { mutableStateOf(false) }

    val tzList = when (locale) {
        UiLocale.CHINESE -> COMMON_TIMEZONES_ZH
        UiLocale.TRADITIONAL_CHINESE -> COMMON_TIMEZONES_ZH.map { (id, label) -> id to ZhTw.convert(label) }
        UiLocale.ENGLISH -> COMMON_TIMEZONES_EN
        UiLocale.KOREAN -> COMMON_TIMEZONES_KO
        UiLocale.RUSSIAN -> COMMON_TIMEZONES_RU
        UiLocale.INDONESIAN -> COMMON_TIMEZONES_ID
    }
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
                    AppLang.tr(locale, "新增 Muse 账号", "Add Muse Account", "Muse 계정 추가", "Добавить аккаунт Muse")
                } else {
                    AppLang.tr(locale, "编辑账号信息", "Edit Account", "계정 편집", "Редактировать аккаунт")
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            OutlinedTextField(
                value = alias,
                onValueChange = { alias = it },
                label = { Text(AppLang.tr(locale, "账号别名", "Account Alias", "계정 별칭", "Имя аккаунта")) },
                placeholder = { Text(defaultAlias) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text(AppLang.tr(locale, "备注（选填）", "Note (optional)", "메모(선택 사항)", "Заметка (необязательно)")) },
                placeholder = { Text(AppLang.tr(locale, "如：Plus 主力 / 备用号", "e.g. Main / Backup", "예: 주 계정 / 예비 계정", "Напр.: Основной / Резервный")) },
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
                    label = { Text(AppLang.tr(locale, "锁定时区（选填）", "Lock Timezone (optional)", "시간대 고정(선택 사항)", "Фиксированный часовой пояс (необязательно)")) },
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
                label = { Text(AppLang.tr(locale, "单账号代理（选填）", "Account Proxy (optional)", "계정별 프록시(선택 사항)", "Прокси аккаунта (необязательно)")) },
                placeholder = { Text(AppLang.tr(locale, "http://127.0.0.1:7890 或 socks5://user:pass@host:port", "http://127.0.0.1:7890 or socks5://user:pass@host:port", "http://127.0.0.1:7890 또는 socks5://user:pass@host:port", "http://127.0.0.1:7890 или socks5://user:pass@host:port")) },
                supportingText = {
                    Text(
                        AppLang.tr(
                            locale,
                            "支持 HTTP / HTTPS / SOCKS5（含账号密码），切换账号时自动切换代理；留空跟随系统网络。",
                            "Supports HTTP/HTTPS/SOCKS5 (with auth). Switches automatically when changing accounts; leave blank for system network.",
                            "HTTP/HTTPS/SOCKS5(인증 포함)를 지원합니다. 계정 전환 시 프록시도 자동으로 전환됩니다. 비워 두면 시스템 네트워크를 사용합니다.",
                            "Поддерживает HTTP/HTTPS/SOCKS5 (с авторизацией). Переключается автоматически при смене аккаунта; пусто — системная сеть.",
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
                    AppLang.tr(locale, "跟随系统", "Direct", "시스템 네트워크", "Системная сеть") to "",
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
                label = { Text(AppLang.tr(locale, "粘贴导入 Cookie（可选）", "Paste Cookies (optional)", "쿠키 붙여넣기(선택 사항)", "Вставить Cookie (необязательно)")) },
                placeholder = { Text(AppLang.tr(locale, "支持 JSON / Netscape cookies.txt / Cookie Header", "JSON / Netscape cookies.txt / Cookie Header", "JSON / Netscape cookies.txt / Cookie Header", "JSON / Netscape cookies.txt / заголовок Cookie")) },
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
                ) { Text(AppLang.tr(locale, "取消", "Cancel", "취소", "Отмена")) }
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
                            AppLang.tr(locale, "创建并打开", "Create & Open", "만들고 열기", "Создать и открыть")
                        } else {
                            AppLang.tr(locale, "保存修改", "Save Changes", "변경 사항 저장", "Сохранить изменения")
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
    locale: UiLocale,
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
                        text = AppLang.tr(locale, "快捷指令（点击填入输入框）", "Quick Prompts (tap to insert)", "바로가기 프롬프트(눌러서 입력)", "Быстрые промпты (нажмите для вставки)"),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = AppLang.tr(locale, "通过 .musebackup / WebDAV 与桌面端同步互通", "Synced with Desktop via .musebackup / WebDAV", ".musebackup / WebDAV를 통해 데스크톱과 동기화됩니다", "Синхронизируется с ПК через .musebackup / WebDAV"),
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
                    Text(if (adding) AppLang.tr(locale, "收起", "Close", "접기", "Свернуть") else AppLang.tr(locale, "新增", "New", "추가", "Новый"))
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
                        label = { Text(AppLang.tr(locale, "指令名称", "Prompt Name", "프롬프트 이름", "Название промпта")) },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newText,
                        onValueChange = { newText = it },
                        label = { Text(AppLang.tr(locale, "填入内容", "Prompt Text", "프롬프트 내용", "Текст промпта")) },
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
                        Text(AppLang.tr(locale, "保存快捷指令", "Save Prompt", "프롬프트 저장", "Сохранить промпт"))
                    }
                }
            }

            if (prompts.isEmpty()) {
                Text(
                    text = AppLang.tr(locale, "暂无快捷指令，点击右上角「新增」创建常用提示词。", "No quick prompts yet. Tap New to add one.", "바로가기 프롬프트가 없습니다. 상단의 「추가」를 눌러 만드세요.", "Быстрых промптов пока нет. Нажмите «Новый», чтобы добавить."),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 12.dp),
                )
            } else {
                prompts.forEach { item ->
                    val localized = item.localizedFor(locale)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.background)
                            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(12.dp))
                            .clickable { onInsertPrompt(localized) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = localized.label,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = localized.content,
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
                                contentDescription = AppLang.tr(locale, "删除", "Delete", "삭제", "Удалить"),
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
    locale: UiLocale,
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
                text = AppLang.tr(locale, "发现新版本 ${info.tagName}", "Update Available: ${info.tagName}", "새 버전 사용 가능: ${info.tagName}", "Доступно обновление: ${info.tagName}"),
                fontWeight = FontWeight.Bold,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val notes = info.notesFor(locale)
                if (notes.isNotBlank()) {
                    ReleaseNotesCard(notes = notes)
                }
                if (downloadProgress != null) {
                    HorizontalDivider(thickness = 0.5.dp)
                    val pct = (downloadProgress * 100f).toInt().coerceIn(0, 100)
                    Text(
                        text = AppLang.tr(
                            locale,
                            "正在下载并校验 SHA-256（$pct%）…",
                            "Downloading & verifying SHA-256 ($pct%)…",
                            "다운로드 및 SHA-256 검증 중($pct%)…",
                            "Загрузка и проверка SHA-256 ($pct%)…",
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
                        AppLang.tr(locale, "立即更新", "Update Now", "지금 업데이트", "Обновить сейчас")
                    } else {
                        AppLang.tr(locale, "前往下载", "Open Release", "릴리스 페이지 열기", "Открыть релиз")
                    }
                )
            }
        },
        dismissButton = {
            TextButton(
                enabled = !isDownloading,
                onClick = onDismiss,
            ) {
                Text(AppLang.tr(locale, "稍后", "Later", "나중에", "Позже"))
            }
        },
    )
}

private enum class ReleaseNoteTagKind { NEW, IMPROVE, FIX }

private sealed class ReleaseNoteRow {
    data class Heading(val text: String) : ReleaseNoteRow()
    data class Tagged(val kind: ReleaseNoteTagKind, val label: String, val text: String) : ReleaseNoteRow()
    data class Bullet(val text: String) : ReleaseNoteRow()
    data class Paragraph(val text: String) : ReleaseNoteRow()
}

private val ANDROID_TAGGED_BULLET_RE = Regex(
    """^(?:\[\s*|\*\*\s*)?(新增|新功能|改进|优化|修复|改進|最佳化|優化|修復|New|Added|Feat|Improved|Perf|Fixed|Fix|신규|개선|수정|Новое|Улучшено|Исправлено)(?:\s*]|\s*\*\*)?(?:\s*[:：\-—]\s*|\s+)(.+)$""",
    RegexOption.IGNORE_CASE,
)

private fun cleanInlineMarkdownForAndroid(raw: String): String = raw
    .replace(Regex("""\[([^\]]+)]\((https?://[^\s)]+)\)"""), "$1")
    .replace(Regex("""\*\*([^*\n]+)\*\*"""), "$1")
    .replace(Regex("""__([^_\n]+)__"""), "$1")
    .replace(Regex("""`([^`\n]+)`"""), "$1")
    .trim()

private fun parseReleaseNotesForAndroid(raw: String): List<ReleaseNoteRow> {
    val rows = mutableListOf<ReleaseNoteRow>()
    for (line in raw.replace("\r\n", "\n").split("\n")) {
        val trimmed = line.trim()
        if (trimmed.isEmpty() || trimmed.matches(Regex("""^(?:-{3,}|\*{3,}|_{3,})$"""))) continue
        val heading = Regex("""^#{1,4}\s+(.+)$""").matchEntire(trimmed)
        if (heading != null) {
            rows.add(ReleaseNoteRow.Heading(cleanInlineMarkdownForAndroid(heading.groupValues[1])))
            continue
        }
        val bullet = Regex("""^[-*•]\s+(.+)$""").matchEntire(trimmed)
        if (bullet != null) {
            val itemBody = bullet.groupValues[1].trim()
            val tagged = ANDROID_TAGGED_BULLET_RE.matchEntire(itemBody)
            if (tagged != null) {
                val label = tagged.groupValues[1].trim()
                val text = cleanInlineMarkdownForAndroid(tagged.groupValues[2])
                val lower = label.lowercase()
                val kind = when {
                    lower in setOf("新增", "新功能", "new", "added", "feat", "신규", "новое", "baru", "ditambahkan", "fitur baru") -> ReleaseNoteTagKind.NEW
                    lower in setOf("修复", "修復", "fixed", "fix", "수정", "исправлено", "perbaikan", "diperbaiki") -> ReleaseNoteTagKind.FIX
                    else -> ReleaseNoteTagKind.IMPROVE
                }
                rows.add(ReleaseNoteRow.Tagged(kind, label, text))
            } else {
                rows.add(ReleaseNoteRow.Bullet(cleanInlineMarkdownForAndroid(itemBody)))
            }
            continue
        }
        rows.add(ReleaseNoteRow.Paragraph(cleanInlineMarkdownForAndroid(trimmed.removePrefix(">").trim())))
    }
    return rows
}

@Composable
private fun ReleaseNotesCard(notes: String) {
    val rows = remember(notes) { parseReleaseNotesForAndroid(notes) }
    val isDark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    Column(
        verticalArrangement = Arrangement.spacedBy(7.dp),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 280.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
            .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
            .padding(12.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        rows.forEach { row ->
            when (row) {
                is ReleaseNoteRow.Heading -> {
                    Text(
                        text = row.text,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
                is ReleaseNoteRow.Tagged -> {
                    val (fg, bg, bd) = when (row.kind) {
                        ReleaseNoteTagKind.NEW -> if (isDark) {
                            Triple(Color(0xFF93C5FD), Color(0x293B82F6), Color(0x4760A5FA))
                        } else {
                            Triple(Color(0xFF1D4ED8), Color(0x1A2563EB), Color(0x382563EB))
                        }
                        ReleaseNoteTagKind.IMPROVE -> if (isDark) {
                            Triple(Color(0xFF6EE7B7), Color(0x2910B981), Color(0x4734D399))
                        } else {
                            Triple(Color(0xFF0F766E), Color(0x1C10B981), Color(0x3D10B981))
                        }
                        ReleaseNoteTagKind.FIX -> if (isDark) {
                            Triple(Color(0xFFFCD34D), Color(0x29F59E0B), Color(0x47FBBF24))
                        } else {
                            Triple(Color(0xFFB45309), Color(0x1CD97706), Color(0x3DD97706))
                        }
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.Top,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .padding(top = 1.dp)
                                .widthIn(min = 38.dp)
                                .clip(RoundedCornerShape(99.dp))
                                .background(bg)
                                .border(0.75.dp, bd, RoundedCornerShape(99.dp))
                                .padding(horizontal = 7.dp, vertical = 1.5.dp),
                        ) {
                            Text(
                                text = row.label,
                                fontSize = 10.5.sp,
                                lineHeight = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = fg,
                                maxLines = 1,
                            )
                        }
                        Text(
                            text = row.text,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                is ReleaseNoteRow.Bullet -> {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.Top,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = "•",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = row.text,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                is ReleaseNoteRow.Paragraph -> {
                    Text(
                        text = row.text,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
fun PassphraseDialog(
    title: String,
    subtitle: String,
    confirmLabel: String,
    locale: UiLocale,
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
                    label = { Text(AppLang.tr(locale, "备份加密口令（至少 4 位）", "Backup Passphrase (min 4 chars)", "백업 암호(최소 4자)", "Пароль бэкапа (мин. 4 символа)")) },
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
            TextButton(onClick = onDismiss) { Text(AppLang.tr(locale, "取消", "Cancel", "취소", "Отмена")) }
        },
    )
}
