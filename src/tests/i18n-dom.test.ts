import assert from "node:assert/strict";
import test from "node:test";
import { EXACT_PHRASES, applyLocaleDomPass, translateZhToEn, translateZhToKo, translateZhToRu, translateZhToVi, translateZhToId, translateZhForLang } from "../renderer/i18n-dom";

test("translateZhToEn translates core Settings, Sidebar, and dynamic quota strings", () => {
  assert.equal(translateZhToEn("软件更新与自动升级"), "Software Updates");
  assert.equal(translateZhToEn("检查更新"), "Check for Updates");
  assert.equal(translateZhToEn("常规与保活"), "General & Memory");
  assert.equal(translateZhToEn("释放内存"), "Free RAM");
  assert.equal(translateZhToEn("剩余 77 天"), "77d left");
  assert.equal(translateZhToEn("已使用 100%"), "100% used");
  assert.equal(translateZhToEn("3 账号 · 2 已预热"), "3 accounts · 2 warm");
  assert.equal(translateZhToEn("已释放 2 个后台容器内存"), "Freed 2 background WebView(s)");
  assert.equal(translateZhToEn("Jenny"), "Jenny");
  assert.equal(translateZhToEn("Muse Switcher"), "Muse Switcher");
});

test("translateZhToKo translates core Settings, Sidebar, and dynamic quota strings", () => {
  assert.equal(translateZhToKo("软件更新与自动升级"), "소프트웨어 업데이트");
  assert.equal(translateZhToKo("检查更新"), "업데이트 확인");
  assert.equal(translateZhToKo("剩余 77 天"), "77일 남음");
  assert.equal(translateZhToKo("3 账号 · 2 已预热"), "3개 계정 · 2개 준비됨");
  assert.equal(translateZhToKo("前往收割 →"), "계정에서 확인하기 →");
});
test("Korean preserves user values and translates dynamic desktop labels", () => {
  assert.equal(translateZhToKo("已删除账号「今天$&」"), "계정 「今天$&」 삭제됨");
  assert.equal(translateZhToKo("完成 2/5 · 进行中 1"), "완료 2/5 · 진행 중 1");
  assert.equal(translateZhToKo("视频额度冷却中，剩余 2天3h"), "영상 생성 한도 대기 중, 2일 3시간 남음");
  assert.equal(translateZhToKo("周限额重置时间：12月16日"), "주간 한도 초기화: 12월 16일");
  assert.equal(translateZhToKo("未登录"), "미로그인");
  assert.equal(translateZhToKo("正文不变"), "正文不变");
});

test("language selection honors explicit Korean and system locale, preserves other locales", async () => {
  const {loadLanguagePref, resolveLang, saveLanguagePref, t} = await import("../renderer/i18n");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved: string | null = null;
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: () => saved,
      setItem: (_key: string, value: string) => { saved = value; },
    } });
    for (const [locale, expected] of [["ko", "ko-KR"], ["ko-KR", "ko-KR"], ["zh-CN", "zh-CN"], ["en-US", "en-US"], ["fr-FR", "en-US"]]) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: locale } });
      assert.equal(resolveLang("auto"), expected);
    }
    saveLanguagePref("ko-KR");
    assert.equal(loadLanguagePref(), "ko-KR");
    assert.equal(resolveLang(), "ko-KR");
    assert.equal(t("addAccount"), "계정 추가");
    saveLanguagePref("zh-CN");
    assert.equal(t("addAccount"), "添加账号");
    saveLanguagePref("en-US");
    assert.equal(t("addAccount"), "Add Account");
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("Korean preserves release note locale sections with explicit English fallback", async () => {
  const {pickLocalizedReleaseNotes} = await import("../renderer/i18n-dom");
  const notes = "## 中文\n中文版本\n## English\nEnglish version\n## 한국어\n한국어 버전";
  assert.equal(pickLocalizedReleaseNotes(notes, "ko-KR"), "한국어 버전");
  assert.equal(pickLocalizedReleaseNotes(notes, "zh-CN"), "中文版本");
  assert.equal(pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version", "ko-KR"), "English version");
});

test("Korean quota and token units retain numeric precision and date semantics", () => {
  assert.equal(translateZhToKo("0.001 亿个词元"), "0.001억 토큰");
  assert.equal(translateZhToKo("120 万个词元"), "120만 토큰");
  assert.equal(translateZhToKo("3小时20分钟后重置"), "3시간 20분 후 초기화");
  assert.equal(translateZhToKo("已导出插件「安全$&」"), "플러그인 「安全$&」 내보냄");
});

test("Korean exact phrase catalog contains localized values and returns them unchanged", async () => {
  const {EXACT_PHRASES_KO} = await import("../renderer/i18n-dom-ko");
  for (const [source, translation] of Object.entries(EXACT_PHRASES_KO)) {
    assert.ok(translation.length > 0, source);
    assert.doesNotMatch(translation, /[\u4e00-\u9fff]/, source);
    assert.equal(translateZhToKo(source), translation, source);
  }
});

test("translateZhToRu translates core Settings, Sidebar, v1.9.9, and dynamic quota strings", () => {
  assert.equal(translateZhToRu("软件更新与自动升级"), "Обновления программы");
  assert.equal(translateZhToRu("检查更新"), "Проверить обновления");
  assert.equal(translateZhToRu("剩余 77 天"), "осталось 77 дн.");
  assert.equal(translateZhToRu("3 账号 · 2 已预热"), "Аккаунтов: 3 · Прогрето: 2");
  assert.equal(translateZhToRu("前往收割 →"), "Открыть в аккаунте →");
  assert.equal(translateZhToRu("极简模式（纯切号视图）"), "Минимальный режим (только переключение)");
  assert.equal(translateZhToRu("同出口 IP (3)"), "Общий IP (3)");
  assert.equal(translateZhForLang("检查更新", "ru-RU"), "Проверить обновления");
  assert.equal(translateZhToRu("展开 / 收起侧栏 (Ctrl+/)"), "Свернуть / развернуть боковую панель (Ctrl+/)");
  assert.equal(translateZhToRu("展开 / 收起侧栏 (Ctrl+\\)"), "Свернуть / развернуть боковую панель (Ctrl+\\)");
  assert.equal(translateZhToRu("展开 / 收起侧栏 (⌘\\)"), "Свернуть / развернуть боковую панель (⌘\\)");
  assert.equal(translateZhToRu("有 2 个账号等待确认，展开侧栏查看"), "Аккаунтов ждут подтверждения: 2 — разверните боковую панель");
});

test("Russian preserves user values and $& tokens while translating dynamic desktop labels", () => {
  assert.equal(translateZhToRu("已删除账号「今天$&」"), "Аккаунт «今天$&» удалён");
  assert.equal(translateZhToRu("已导出插件「安全$&」"), "Плагин «安全$&» экспортирован");
  assert.equal(translateZhToRu("完成 2/5 · 进行中 1"), "Готово 2/5 · В работе 1");
  assert.equal(translateZhToRu("视频额度冷却中，剩余 2天3h"), "Охлаждение лимита видео, осталось 2 дн. 3 ч");
  assert.equal(translateZhToRu("周限额重置时间：12月16日"), "Сброс недельного лимита: 16 декабря");
  assert.equal(translateZhToRu("未登录"), "Не выполнен вход");
  assert.equal(translateZhToRu("正文不变"), "正文不变");
});

test("language selection honors explicit Russian and system ru/ru-RU locale", async () => {
  const { loadLanguagePref, resolveLang, saveLanguagePref, t } = await import("../renderer/i18n");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved: string | null = null;
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => saved,
        setItem: (_key: string, value: string) => { saved = value; },
      },
    });
    for (const [locale, expected] of [
      ["ru", "ru-RU"],
      ["ru-RU", "ru-RU"],
      ["ru-KZ", "ru-RU"],
      ["ko-KR", "ko-KR"],
      ["zh-CN", "zh-CN"],
      ["en-US", "en-US"],
    ]) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: locale } });
      assert.equal(resolveLang("auto"), expected);
    }
    saveLanguagePref("ru-RU");
    assert.equal(loadLanguagePref(), "ru-RU");
    assert.equal(resolveLang(), "ru-RU");
    assert.equal(t("addAccount"), "Добавить аккаунт");
    assert.equal(t("settingsLangAuto"), "Авто (системный)");
    assert.match(t("cmdLang"), /RU/);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("Russian preserves release note locale sections with explicit English fallback", async () => {
  const { pickLocalizedReleaseNotes } = await import("../renderer/i18n-dom");
  const notesRu = "## 中文\n中文版本\n## English\nEnglish version\n## Русский\nРусская версия";
  assert.equal(pickLocalizedReleaseNotes(notesRu, "ru-RU"), "Русская версия");
  const notesRussian = "## 中文\n中文版本\n## Russian\nRussian heading version\n## English\nEnglish version";
  assert.equal(pickLocalizedReleaseNotes(notesRussian, "ru-RU"), "Russian heading version");
  assert.equal(pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version", "ru-RU"), "English version");
});

test("Russian quota, token, and date units format accurately", () => {
  assert.equal(translateZhToRu("265 亿个词元"), "26.5 млрд токенов");
  assert.equal(translateZhToRu("0.001 亿个词元"), "0.1 млн токенов");
  assert.equal(translateZhToRu("120 万个词元"), "1.2 млн токенов");
  assert.equal(translateZhToRu("500 个词元"), "500 токенов");
  assert.equal(translateZhToRu("3小时20分钟后重置"), "Сброс через 3 ч 20 мин");
  assert.equal(translateZhToRu("12月16日"), "16 декабря");
});

test("Russian exact phrase catalog covers 100% of EN & KO keys with zero CJK", async () => {
  const { EXACT_PHRASES_KO } = await import("../renderer/i18n-dom-ko");
  const { EXACT_PHRASES_RU } = await import("../renderer/i18n-dom-ru");
  for (const key of Object.keys(EXACT_PHRASES)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_RU, key), `Missing EN key in RU: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_KO)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_RU, key), `Missing KO key in RU: ${key}`);
  }
  for (const [source, translation] of Object.entries(EXACT_PHRASES_RU)) {
    assert.ok(translation.length > 0, source);
    assert.doesNotMatch(translation, /[\u4e00-\u9fff]/, source);
    assert.equal(translateZhToRu(source), translation, source);
  }
});

test("Russian translates 100% of BUILTIN_SKILL_PRESETS with zero CJK and Russian concise instruction", async () => {
  const { BUILTIN_SKILL_PRESETS } = await import("../shared/skills-plugins");
  assert.equal(BUILTIN_SKILL_PRESETS.length, 5);
  for (const preset of BUILTIN_SKILL_PRESETS) {
    for (const field of [preset.name, preset.category, preset.description, preset.content]) {
      const ru = translateZhToRu(field);
      assert.notEqual(ru, field, `Untranslated preset field: ${field}`);
      assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in preset RU: ${ru}`);
    }
  }
  const concise = BUILTIN_SKILL_PRESETS.find((p) => p.id === "preset-concise-zh");
  assert.ok(concise);
  const ruContent = translateZhToRu(concise.content);
  assert.match(ruContent, /русском языке/i);
  assert.doesNotMatch(ruContent, /китайск/i);
});

test("Russian translates 100% of models.rs default_skills including multiline and CRLF content", () => {
  const defaultSkills = [
    {
      name: "深度调研简报",
      category: "调研分析",
      description: "先给结论，再按事实、数据来源、竞品对比、风险与建议分节输出。",
      content:
        "# 深度调研简报规范\n- 开篇先给出 3 句以内的核心结论。\n- 区分【已核实事实】与【合理推断】，关键结论标注来源或依据。\n- 至少列出 2 条反面观点或潜在风险。\n- 结尾附带可执行的下一步行动清单。",
    },
    {
      name: "严格代码评审",
      category: "研发工程",
      description: "按 P0/P1/P2 优先级定位安全漏洞、并发竞态与边界缺陷并给出最小修复补丁。",
      content:
        "# 严格代码评审清单\n- 按 P0（阻断/安全）、P1（逻辑缺陷/性能）、P2（可维护性）分级。\n- 重点核查空值边界、并发锁、鉴权越权、错误吞没与资源泄漏。\n- 每条问题给出具体代码位置与最小可行修复方案。",
    },
    {
      name: "精炼中文表达",
      category: "写作排版",
      description: "去除空话与客套，直击要点，优先使用短句与结构化列表。",
      content:
        "# 精炼表达约束\n- 禁止开场寒暄和复述问题。\n- 优先用编号列表与 Markdown 表格表达复杂信息。\n- 若问题存在关键前提缺失，先给最优默认答案，再补充 1~2 个澄清问题。",
    },
  ];
  for (const sk of defaultSkills) {
    for (const field of [sk.name, sk.category, sk.description, sk.content]) {
      const ru = translateZhToRu(field);
      assert.notEqual(ru, field, `Untranslated default skill field: ${field}`);
      assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in default skill RU: ${ru}`);
    }
    const crlfRu = translateZhToRu(sk.content.replace(/\n/g, "\r\n"));
    assert.equal(crlfRu, translateZhToRu(sk.content));
    assert.doesNotMatch(crlfRu, /[\u4e00-\u9fff]/);
    for (const line of sk.content.split("\n")) {
      const lineRu = translateZhToRu(line);
      assert.notEqual(lineRu, line, `Untranslated line: ${line}`);
      assert.doesNotMatch(lineRu, /[\u4e00-\u9fff]/);
    }
  }
});

test("Russian translates 100% of default built-in plugins (TS & Rust variants), slash commands, and validation strings", async () => {
  const { createDefaultBuiltinPlugins } = await import("../shared/skills-plugins");
  const tsPlugins = createDefaultBuiltinPlugins(0);
  assert.equal(tsPlugins.length, 5);
  for (const p of tsPlugins) {
    for (const field of [p.name, p.description, ...(p.customCss ? [p.customCss] : [])]) {
      const ru = translateZhToRu(field);
      assert.notEqual(ru, field, `Untranslated TS plugin field: ${field}`);
      assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in TS plugin RU: ${ru}`);
    }
    for (const sc of p.slashCommands || []) {
      for (const field of [sc.title, sc.description, sc.template]) {
        const ru = translateZhToRu(field);
        assert.notEqual(ru, field, `Untranslated slash command field: ${field}`);
        assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in slash command RU: ${ru}`);
      }
    }
  }

  const rustPluginVariants = [
    "Muse 自动授权确认守护",
    "监听 Muse 工具/网页操作授权弹窗，自动点击「单次允许」；遇到删除、支付、登出等高危操作自动跳过。",
    "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。",
    "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。",
    "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。",
  ];
  for (const s of rustPluginVariants) {
    const ru = translateZhToRu(s);
    assert.notEqual(ru, s, `Untranslated Rust plugin string: ${s}`);
    assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in Rust plugin RU: ${ru}`);
  }

  const validationAndToastStrings = [
    "未命名技能",
    "SKILL.md 内容为空",
    "插件清单必须是 JSON 对象",
    "插件缺少有效的 name 字段",
    "自定义插件至少需包含 customCss、slashCommands、webhooks 或 bundledSkills 之一",
    "已添加预设技能「Краткий русский стиль」",
    "已将「Аналитическая сводка」填入 Muse 输入框",
    "Выдели 3–5 ключевых выводов（点击填入，Shift+点击直接发送）",
    "技能「Demo」缺少指令正文",
    "插件 JSON 语法无效: Unexpected token",
    "Webhook「Notify」URL 格式无效",
    "Webhook「Notify」仅允许 https:// 或本机 http://localhost",
  ];
  for (const s of validationAndToastStrings) {
    const ru = translateZhToRu(s);
    assert.notEqual(ru, s, `Untranslated validation/toast string: ${s}`);
    assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in validation/toast RU: ${ru}`);
  }
});

test("Russian translates 100% of models.rs default_quick_prompts with zero CJK", () => {
  const quickPrompts = [
    { label: "总结要点", content: "请将上述内容提炼为 3~5 条核心结论，并列出下一步行动项：" },
    { label: "核查来源", content: "请逐条核查上述结论中的关键事实与数据来源，标出不确定项：" },
    { label: "转成表格", content: "请把上述信息整理为结构化 Markdown 对比表格，突出差异与结论：" },
    { label: "继续深入", content: "请顺着当前思路继续展开细节，补充可执行方案与潜在风险：" },
  ];
  for (const qp of quickPrompts) {
    for (const field of [qp.label, qp.content]) {
      const ru = translateZhToRu(field);
      assert.notEqual(ru, field, `Untranslated quick prompt field: ${field}`);
      assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in quick prompt RU: ${ru}`);
    }
  }
});

test("Russian translates 100% of GROUP_SCENARIO_TEMPLATES roles and principles with zero CJK", async () => {
  const { GROUP_SCENARIO_TEMPLATES } = await import("../shared/group-templates");
  assert.equal(GROUP_SCENARIO_TEMPLATES.length, 4);
  let checkedCount = 0;
  for (const tpl of GROUP_SCENARIO_TEMPLATES) {
    const fields = [tpl.nameZh, tpl.badgeZh, tpl.descZh, tpl.sharedContext, ...tpl.roles];
    for (const field of fields) {
      const ru = translateZhToRu(field);
      assert.notEqual(ru, field, `Untranslated group template field: ${field}`);
      assert.doesNotMatch(ru, /[\u4e00-\u9fff]/, `CJK leaked in group template RU: ${ru}`);
      checkedCount++;
    }
  }
  assert.equal(checkedCount, 28);
});

test("Vietnamese translates core UI, dynamic labels, release notes, and resolves vi locale", async () => {
  assert.equal(translateZhToVi("软件更新与自动升级"), "Cập nhật phần mềm & Tự nâng cấp");
  assert.equal(translateZhToVi("检查更新"), "Kiểm tra cập nhật");
  assert.equal(translateZhToVi("剩余 77 天"), "Còn 77 ngày");
  assert.equal(translateZhToVi("3 账号 · 2 已预热"), "3 nick · 2 đã nóng");
  assert.equal(translateZhToVi("已删除账号「今天$&」"), "Đã xóa tài khoản 「今天$&」");
  assert.equal(translateZhToVi("完成 2/5 · 进行中 1"), "Xong 2/5 · Đang chạy 1");
  assert.equal(translateZhToVi("视频额度冷却中，剩余 2天3h"), "Quota video đang nghỉ, còn 2 ngày 3 giờ");
  assert.equal(translateZhToVi("周限额重置时间：12月16日"), "Đặt lại hạn mức tuần: 16/12");
  assert.equal(translateZhToVi("正文不变"), "正文不变");
  assert.equal(translateZhForLang("检查更新", "vi-VN"), "Kiểm tra cập nhật");

  const { loadLanguagePref, resolveLang, saveLanguagePref, t } = await import("../renderer/i18n");
  const { pickLocalizedReleaseNotes } = await import("../renderer/i18n-dom");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved: string | null = null;
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: () => saved,
      setItem: (_key: string, value: string) => { saved = value; },
    } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "vi-VN" } });
    assert.equal(resolveLang("auto"), "vi-VN");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "vi" } });
    assert.equal(resolveLang("auto"), "vi-VN");
    saveLanguagePref("vi-VN");
    assert.equal(loadLanguagePref(), "vi-VN");
    assert.equal(t("addAccount"), "Thêm tài khoản");
    assert.equal(t("settingsLangAuto"), "Theo hệ thống");
    assert.match(t("cmdLang"), /VI/);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
  assert.equal(
    pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version\n## Tiếng Việt\nBản tiếng Việt", "vi-VN"),
    "Bản tiếng Việt",
  );
  assert.equal(
    pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version", "vi-VN"),
    "English version",
  );
});

test("Vietnamese exact phrase catalog covers 100% of EN, KO & RU keys with zero CJK, Hangul, or Cyrillic", async () => {
  const { EXACT_PHRASES_KO } = await import("../renderer/i18n-dom-ko");
  const { EXACT_PHRASES_RU } = await import("../renderer/i18n-dom-ru");
  const { EXACT_PHRASES_VI } = await import("../renderer/i18n-dom-vi");
  for (const key of Object.keys(EXACT_PHRASES)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_VI, key), `Missing EN key in VI: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_KO)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_VI, key), `Missing KO key in VI: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_RU)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_VI, key), `Missing RU key in VI: ${key}`);
  }
  for (const [source, translation] of Object.entries(EXACT_PHRASES_VI)) {
    assert.ok(translation.length > 0, source);
    assert.doesNotMatch(translation, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, source);
    assert.equal(translateZhToVi(source), translation, source);
  }
});

test("Vietnamese translates 100% of BUILTIN_SKILL_PRESETS, default skills, built-in plugins, quick prompts, and group templates", async () => {
  const { BUILTIN_SKILL_PRESETS, createDefaultBuiltinPlugins } = await import("../shared/skills-plugins");
  for (const preset of BUILTIN_SKILL_PRESETS) {
    for (const field of [preset.name, preset.category, preset.description, preset.content]) {
      const vi = translateZhToVi(field);
      assert.notEqual(vi, field, `Untranslated VI preset field: ${field}`);
      assert.doesNotMatch(vi, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, `Foreign script leaked in VI preset: ${vi}`);
    }
  }
  const defaultSkills = [
    {
      name: "深度调研简报",
      category: "调研分析",
      description: "先给结论，再按事实、数据来源、竞品对比、风险与建议分节输出。",
      content:
        "# 深度调研简报规范\n- 开篇先给出 3 句以内的核心结论。\n- 区分【已核实事实】与【合理推断】，关键结论标注来源或依据。\n- 至少列出 2 条反面观点或潜在风险。\n- 结尾附带可执行的下一步行动清单。",
    },
    {
      name: "严格代码评审",
      category: "研发工程",
      description: "按 P0/P1/P2 优先级定位安全漏洞、并发竞态与边界缺陷并给出最小修复补丁。",
      content:
        "# 严格代码评审清单\n- 按 P0（阻断/安全）、P1（逻辑缺陷/性能）、P2（可维护性）分级。\n- 重点核查空值边界、并发锁、鉴权越权、错误吞没与资源泄漏。\n- 每条问题给出具体代码位置与最小可行修复方案。",
    },
    {
      name: "精炼中文表达",
      category: "写作排版",
      description: "去除空话与客套，直击要点，优先使用短句与结构化列表。",
      content:
        "# 精炼表达约束\n- 禁止开场寒暄和复述问题。\n- 优先用编号列表与 Markdown 表格表达复杂信息。\n- 若问题存在关键前提缺失，先给最优默认答案，再补充 1~2 个澄清问题。",
    },
  ];
  for (const sk of defaultSkills) {
    for (const field of [sk.name, sk.category, sk.description, sk.content]) {
      const vi = translateZhToVi(field);
      assert.notEqual(vi, field, `Untranslated VI default skill field: ${field}`);
      assert.doesNotMatch(vi, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, `Foreign script leaked in VI default skill: ${vi}`);
    }
    assert.equal(translateZhToVi(sk.content.replace(/\n/g, "\r\n")), translateZhToVi(sk.content));
    for (const line of sk.content.split("\n")) {
      const lineVi = translateZhToVi(line);
      assert.notEqual(lineVi, line, `Untranslated VI line: ${line}`);
      assert.doesNotMatch(lineVi, /[\u4e00-\u9fff]/);
    }
  }
  const tsPlugins = createDefaultBuiltinPlugins(0);
  for (const p of tsPlugins) {
    for (const field of [p.name, p.description, ...(p.customCss ? [p.customCss] : [])]) {
      const vi = translateZhToVi(field);
      assert.notEqual(vi, field, `Untranslated VI TS plugin field: ${field}`);
      assert.doesNotMatch(vi, /[\u4e00-\u9fff]/, `CJK leaked in VI TS plugin: ${vi}`);
    }
    for (const sc of p.slashCommands || []) {
      for (const field of [sc.title, sc.description, sc.template]) {
        const vi = translateZhToVi(field);
        assert.notEqual(vi, field, `Untranslated VI slash command field: ${field}`);
        assert.doesNotMatch(vi, /[\u4e00-\u9fff]/, `CJK leaked in VI slash command: ${vi}`);
      }
    }
  }
  const rustPluginVariants = [
    "Muse 自动授权确认守护",
    "监听 Muse 工具/网页操作授权弹窗，自动点击「单次允许」；遇到删除、支付、登出等高危操作自动跳过。",
    "在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。",
    "一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。",
    "定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。",
    "未命名技能",
    "SKILL.md 内容为空",
    "插件清单必须是 JSON 对象",
    "插件缺少有效的 name 字段",
    "自定义插件至少需包含 customCss、slashCommands、webhooks 或 bundledSkills 之一",
    "已添加预设技能「Phong cách súc tích」",
    "已将「Bản tóm tắt nghiên cứu」填入 Muse 输入框",
    "Tóm tắt 3–5 ý chính（点击填入，Shift+点击直接发送）",
    "技能「Demo」缺少指令正文",
    "插件 JSON 语法无效: Unexpected token",
    "Webhook「Notify」URL 格式无效",
    "Webhook「Notify」仅允许 https:// 或本机 http://localhost",
  ];
  for (const s of rustPluginVariants) {
    const vi = translateZhToVi(s);
    assert.notEqual(vi, s, `Untranslated VI plugin/validation string: ${s}`);
    assert.doesNotMatch(vi, /[\u4e00-\u9fff]/, `CJK leaked in VI plugin/validation: ${vi}`);
  }
  const quickPrompts = [
    { label: "总结要点", content: "请将上述内容提炼为 3~5 条核心结论，并列出下一步行动项：" },
    { label: "核查来源", content: "请逐条核查上述结论中的关键事实与数据来源，标出不确定项：" },
    { label: "转成表格", content: "请把上述信息整理为结构化 Markdown 对比表格，突出差异与结论：" },
    { label: "继续深入", content: "请顺着当前思路继续展开细节，补充可执行方案与潜在风险：" },
  ];
  for (const qp of quickPrompts) {
    for (const field of [qp.label, qp.content]) {
      const vi = translateZhToVi(field);
      assert.notEqual(vi, field, `Untranslated VI quick prompt field: ${field}`);
      assert.doesNotMatch(vi, /[\u4e00-\u9fff]/, `CJK leaked in VI quick prompt: ${vi}`);
    }
  }
  const { GROUP_SCENARIO_TEMPLATES } = await import("../shared/group-templates");
  for (const tpl of GROUP_SCENARIO_TEMPLATES) {
    for (const field of [tpl.nameZh, tpl.badgeZh, tpl.descZh, tpl.sharedContext, ...tpl.roles]) {
      const vi = translateZhToVi(field);
      assert.notEqual(vi, field, `Untranslated VI group template field: ${field}`);
      assert.doesNotMatch(vi, /[\u4e00-\u9fff]/, `CJK leaked in VI group template: ${vi}`);
    }
  }
});

test("Vietnamese translates v1.9.9 and v1.9.10 compact UI, hygiene audit, same-IP alerts, slim rail, and restriction notices", () => {
  assert.equal(translateZhToVi("极简模式（纯切号视图）"), "Chế độ tối giản (Chỉ chuyển nick)");
  assert.equal(translateZhToVi("同出口 IP (3)"), "Trùng IP (3)");
  assert.equal(translateZhToVi("同代理 (2)"), "Trùng Proxy (2)");
  assert.equal(translateZhToVi("v1.9.9 新功能指引"), "Có gì mới trong v1.9.9");
  assert.equal(translateZhToVi("v1.9.10 新功能指引"), "Có gì mới trong v1.9.10");
  assert.equal(translateZhToVi("固定展开宽栏"), "Ghim thanh bên rộng");
  assert.equal(translateZhToVi("展开 / 收起侧栏 (Ctrl+\\)"), "Thu gọn / mở rộng thanh bên (Ctrl+\\)");
  assert.equal(
    translateZhToVi("检测到官方账号受限/停用提示 · 仅作提醒，不影响正常使用，点击可清除"),
    "Phát hiện thông báo giới hạn/tạm ngưng tài khoản · Chỉ nhắc nhở, không ảnh hưởng sử dụng, bấm để xóa",
  );
  assert.equal(
    translateZhToVi("2 个账号代理地区与时区不一致"),
    "2 tài khoản có khu vực Proxy không khớp múi giờ",
  );
  assert.equal(
    translateZhToVi("提示：账号「Muse 1」与当前代理出口 IP（1.2.3.4）相同（可在设置调整同出口 IP 告警级别）"),
    "Lưu ý: Tài khoản 「Muse 1」 có cùng IP đầu ra (1.2.3.4) với proxy hiện tại (có thể chỉnh mức cảnh báo trùng IP trong Cài đặt)",
  );
  assert.equal(
    translateZhToVi("账号「Muse 1」与当前代理出口 IP（1.2.3.4）相同；账号「Muse 2」已配置相同代理。多号同出口可能增加风控风险，确定继续保存吗？"),
    "Tài khoản 「Muse 1」 có cùng IP đầu ra (1.2.3.4) với proxy hiện tại; tài khoản 「Muse 2」 đã cấu hình cùng Proxy. Dùng chung IP cho nhiều nick có thể tăng rủi ro kiểm duyệt, bạn vẫn muốn lưu chứ?",
  );
});

test("Indonesian translates core UI, dynamic labels, release notes, DOM pass, and resolves id locale", async () => {
  for (const [src, requiredTokens] of [
    ["软件更新与自动升级", []],
    ["检查更新", []],
    ["剩余 77 天", ["77"]],
    ["3 账号 · 2 已预热", ["3", "2"]],
    ["完成 2/5 · 进行中 1", ["2/5", "1"]],
    ["视频额度冷却中，剩余 2天3h", ["2", "3"]],
    ["周限额重置时间：12月16日", ["12", "16"]],
  ] as Array<[string, string[]]>) {
    const out = translateZhToId(src);
    assert.ok(out.length > 0, `Empty ID translation for ${src}`);
    assert.notEqual(out, src, `Untranslated ID string: ${src}`);
    assert.doesNotMatch(out, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, `Script leak for ${src}: ${out}`);
    for (const tok of requiredTokens) {
      assert.ok(out.includes(tok), `Missing token "${tok}" in "${out}"`);
    }
  }
  assert.equal(translateZhToId("已删除账号「今天$&」"), "Akun 「今天$&」 telah dihapus");
  assert.equal(translateZhToId("正文不变"), "正文不变");
  assert.equal(translateZhForLang("检查更新", "id-ID"), translateZhToId("检查更新"));

  const { loadLanguagePref, resolveLang, saveLanguagePref, t } = await import("../renderer/i18n");
  const { pickLocalizedReleaseNotes } = await import("../renderer/i18n-dom");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let saved: string | null = null;
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => saved,
        setItem: (_key: string, value: string) => { saved = value; },
      },
    });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "id-ID" } });
    assert.equal(resolveLang("auto"), "id-ID");
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "id" } });
    assert.equal(resolveLang("auto"), "id-ID");
    saveLanguagePref("id-ID");
    assert.equal(loadLanguagePref(), "id-ID");
    assert.equal(resolveLang(), "id-ID");
    assert.ok(t("addAccount").length > 0);
    assert.ok(t("settingsLangAuto").length > 0);
    assert.match(t("cmdLang"), /ID/);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
  assert.equal(
    pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version\n## Bahasa Indonesia\nVersi Bahasa Indonesia", "id-ID"),
    "Versi Bahasa Indonesia",
  );
  assert.equal(
    pickLocalizedReleaseNotes("## 中文\n中文版本\n## English\nEnglish version", "id-ID"),
    "English version",
  );

  // Exercise applyLocaleDomPass with a minimal DOM stub in Node
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalNodeFilter = Object.getOwnPropertyDescriptor(globalThis, "NodeFilter");
  try {
    const textNode = {
      nodeValue: "检查更新",
      parentElement: { tagName: "BUTTON", closest: () => null },
    };
    const attrMap = new Map<string, string>([["title", "检查更新"]]);
    const attrEl = {
      closest: () => null,
      getAttribute: (k: string) => attrMap.get(k) ?? null,
      setAttribute: (k: string, v: string) => { attrMap.set(k, v); },
    };
    let walked = false;
    Object.defineProperty(globalThis, "NodeFilter", { configurable: true, value: { SHOW_TEXT: 4 } });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createTreeWalker: () => ({
          nextNode: () => {
            if (walked) return null;
            walked = true;
            return textNode;
          },
        }),
      },
    });
    const fakeRoot = { querySelectorAll: () => [attrEl] } as unknown as HTMLElement;
    applyLocaleDomPass(fakeRoot, "id-ID");
    assert.notEqual(textNode.nodeValue, "检查更新");
    assert.doesNotMatch(textNode.nodeValue, /[\u4e00-\u9fff]/);
    assert.notEqual(attrMap.get("title"), "检查更新");
    assert.doesNotMatch(attrMap.get("title") || "", /[\u4e00-\u9fff]/);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else Reflect.deleteProperty(globalThis, "document");
    if (originalNodeFilter) Object.defineProperty(globalThis, "NodeFilter", originalNodeFilter);
    else Reflect.deleteProperty(globalThis, "NodeFilter");
  }
});

test("Indonesian exact phrase catalog covers 100% of EN, KO, RU & VI keys with zero CJK, Hangul, or Cyrillic", async () => {
  const { EXACT_PHRASES_KO } = await import("../renderer/i18n-dom-ko");
  const { EXACT_PHRASES_RU } = await import("../renderer/i18n-dom-ru");
  const { EXACT_PHRASES_VI } = await import("../renderer/i18n-dom-vi");
  const { EXACT_PHRASES_ID } = await import("../renderer/i18n-dom-id");
  for (const key of Object.keys(EXACT_PHRASES)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_ID, key), `Missing EN key in ID: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_KO)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_ID, key), `Missing KO key in ID: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_RU)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_ID, key), `Missing RU key in ID: ${key}`);
  }
  for (const key of Object.keys(EXACT_PHRASES_VI)) {
    assert.ok(Object.prototype.hasOwnProperty.call(EXACT_PHRASES_ID, key), `Missing VI key in ID: ${key}`);
  }
  for (const [source, translation] of Object.entries(EXACT_PHRASES_ID)) {
    assert.ok(translation.length > 0, source);
    assert.doesNotMatch(translation, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, source);
    assert.equal(translateZhToId(source), translation, source);
  }
});

test("Indonesian translates 100% of BUILTIN_SKILL_PRESETS, default skills, built-in plugins, quick prompts, and group templates", async () => {
  const { BUILTIN_SKILL_PRESETS, createDefaultBuiltinPlugins } = await import("../shared/skills-plugins");
  for (const preset of BUILTIN_SKILL_PRESETS) {
    for (const field of [preset.name, preset.category, preset.description, preset.content]) {
      const id = translateZhToId(field);
      assert.notEqual(id, field, `Untranslated ID preset field: ${field}`);
      assert.doesNotMatch(id, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, `Foreign script leaked in ID preset: ${id}`);
    }
  }
  const defaultSkills = [
    {
      name: "深度调研简报",
      category: "调研分析",
      description: "先给结论，再按事实、数据来源、竞品对比、风险与建议分节输出。",
      content:
        "# 深度调研简报规范\n- 开篇先给出 3 句以内的核心结论。\n- 区分【已核实事实】与【合理推断】，关键结论标注来源或依据。\n- 至少列出 2 条反面观点或潜在风险。\n- 结尾附带可执行的下一步行动清单。",
    },
    {
      name: "严格代码评审",
      category: "研发工程",
      description: "按 P0/P1/P2 优先级定位安全漏洞、并发竞态与边界缺陷并给出最小修复补丁。",
      content:
        "# 严格代码评审清单\n- 按 P0（阻断/安全）、P1（逻辑缺陷/性能）、P2（可维护性）分级。\n- 重点核查空值边界、并发锁、鉴权越权、错误吞没与资源泄漏。\n- 每条问题给出具体代码位置与最小可行修复方案。",
    },
    {
      name: "精炼中文表达",
      category: "写作排版",
      description: "去除空话与客套，直击要点，优先使用短句与结构化列表。",
      content:
        "# 精炼表达约束\n- 禁止开场寒暄和复述问题。\n- 优先用编号列表与 Markdown 表格表达复杂信息。\n- 若问题存在关键前提缺失，先给最优默认答案，再补充 1~2 个澄清问题。",
    },
  ];
  for (const sk of defaultSkills) {
    for (const field of [sk.name, sk.category, sk.description, sk.content]) {
      const id = translateZhToId(field);
      assert.notEqual(id, field, `Untranslated ID default skill field: ${field}`);
      assert.doesNotMatch(id, /[\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/, `Foreign script leaked in ID default skill: ${id}`);
    }
    assert.equal(translateZhToId(sk.content.replace(/\n/g, "\r\n")), translateZhToId(sk.content));
    for (const line of sk.content.split("\n")) {
      const lineId = translateZhToId(line);
      assert.notEqual(lineId, line, `Untranslated ID line: ${line}`);
      assert.doesNotMatch(lineId, /[\u4e00-\u9fff]/);
    }
  }
  const tsPlugins = createDefaultBuiltinPlugins(0);
  for (const p of tsPlugins) {
    for (const field of [p.name, p.description, ...(p.customCss ? [p.customCss] : [])]) {
      const id = translateZhToId(field);
      assert.notEqual(id, field, `Untranslated ID TS plugin field: ${field}`);
      assert.doesNotMatch(id, /[\u4e00-\u9fff]/, `CJK leaked in ID TS plugin: ${id}`);
    }
    for (const sc of p.slashCommands || []) {
      for (const field of [sc.title, sc.description, sc.template]) {
        const id = translateZhToId(field);
        assert.notEqual(id, field, `Untranslated ID slash command field: ${field}`);
        assert.doesNotMatch(id, /[\u4e00-\u9fff]/, `CJK leaked in ID slash command: ${id}`);
      }
    }
  }
  const rustPluginVariants = [
    ["Muse 自动授权确认守护", []],
    ["监听 Muse 工具/网页操作授权弹窗，自动点击「单次允许」；遇到删除、支付、登出等高危操作自动跳过。", []],
    ["在 Muse 对话框中输入 / 触发全局 Skill 与插件快捷指令补全，一键展开技能模板，并支持顶栏快捷注入。", []],
    ["一键提取当前 Muse 会话的完整消息记录，导出为结构化 Markdown 文件。", []],
    ["定时检测已登录 Muse 账号的会话有效性与订阅/额外额度，支持后台预热秒切与可选同代理隔离。", []],
    ["未命名技能", []],
    ["SKILL.md 内容为空", []],
    ["插件清单必须是 JSON 对象", []],
    ["插件缺少有效的 name 字段", []],
    ["自定义插件至少需包含 customCss、slashCommands、webhooks 或 bundledSkills 之一", []],
    ["已添加预设技能「Ringkas & Padat」", ["「Ringkas & Padat」"]],
    ["已将「Ringkasan Riset」填入 Muse 输入框", ["「Ringkasan Riset」"]],
    ["Ringkas 3–5 poin utama（点击填入，Shift+点击直接发送）", ["Ringkas 3–5 poin utama"]],
    ["技能「Demo」缺少指令正文", ["「Demo」"]],
    ["插件 JSON 语法无效: Unexpected token", ["Unexpected token"]],
    ["Webhook「Notify」URL 格式无效", ["「Notify」"]],
    ["Webhook「Notify」仅允许 https:// 或本机 http://localhost", ["「Notify」", "https://", "http://localhost"]],
  ] as Array<[string, string[]]>;
  for (const [s, tokens] of rustPluginVariants) {
    const id = translateZhToId(s);
    assert.notEqual(id, s, `Untranslated ID plugin/validation string: ${s}`);
    assert.doesNotMatch(id, /[\u4e00-\u9fff]/, `CJK leaked in ID plugin/validation: ${id}`);
    for (const tok of tokens) {
      assert.ok(id.includes(tok), `Missing token "${tok}" in "${id}"`);
    }
  }
  const quickPrompts = [
    { label: "总结要点", content: "请将上述内容提炼为 3~5 条核心结论，并列出下一步行动项：" },
    { label: "核查来源", content: "请逐条核查上述结论中的关键事实与数据来源，标出不确定项：" },
    { label: "转成表格", content: "请把上述信息整理为结构化 Markdown 对比表格，突出差异与结论：" },
    { label: "继续深入", content: "请顺着当前思路继续展开细节，补充可执行方案与潜在风险：" },
  ];
  for (const qp of quickPrompts) {
    for (const field of [qp.label, qp.content]) {
      const id = translateZhToId(field);
      assert.notEqual(id, field, `Untranslated ID quick prompt field: ${field}`);
      assert.doesNotMatch(id, /[\u4e00-\u9fff]/, `CJK leaked in ID quick prompt: ${id}`);
    }
  }
  const { GROUP_SCENARIO_TEMPLATES } = await import("../shared/group-templates");
  for (const tpl of GROUP_SCENARIO_TEMPLATES) {
    for (const field of [tpl.nameZh, tpl.badgeZh, tpl.descZh, tpl.sharedContext, ...tpl.roles]) {
      const id = translateZhToId(field);
      assert.notEqual(id, field, `Untranslated ID group template field: ${field}`);
      assert.doesNotMatch(id, /[\u4e00-\u9fff]/, `CJK leaked in ID group template: ${id}`);
    }
  }
});

test("Indonesian translates v1.9.9 and v1.9.10 compact UI, hygiene audit, same-IP alerts, slim rail, and restriction notices", () => {
  for (const [src, tokens] of [
    ["极简模式（纯切号视图）", []],
    ["同出口 IP (3)", ["3"]],
    ["同代理 (2)", ["2"]],
    ["v1.9.9 新功能指引", ["v1.9.9"]],
    ["v1.9.10 新功能指引", ["v1.9.10"]],
    ["固定展开宽栏", []],
    ["展开 / 收起侧栏 (Ctrl+\\)", ["Ctrl+\\"]],
    ["检测到官方账号受限/停用提示 · 仅作提醒，不影响正常使用，点击可清除", []],
    ["2 个账号代理地区与时区不一致", ["2"]],
    ["提示：账号「Muse 1」与当前代理出口 IP（1.2.3.4）相同（可在设置调整同出口 IP 告警级别）", ["「Muse 1」", "1.2.3.4"]],
    ["账号「Muse 1」与当前代理出口 IP（1.2.3.4）相同；账号「Muse 2」已配置相同代理。多号同出口可能增加风控风险，确定继续保存吗？", ["「Muse 1」", "1.2.3.4", "「Muse 2」"]],
  ] as Array<[string, string[]]>) {
    const out = translateZhToId(src);
    assert.ok(out.length > 0, `Empty ID translation for ${src}`);
    assert.notEqual(out, src, `Untranslated ID string: ${src}`);
    assert.doesNotMatch(out, /[\u4e00-\u9fff]/, `CJK leaked in ID string: ${out}`);
    for (const tok of tokens) {
      assert.ok(out.includes(tok), `Missing token "${tok}" in "${out}"`);
    }
  }
});
