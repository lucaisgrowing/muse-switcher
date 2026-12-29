//! Localized text for native UI that never passes through the web renderer:
//! the system tray menu, Windows toast notifications and native folder pickers.
//!
//! The renderer reports its resolved UI language through `updateSettings({ nativeLanguage })`
//! (stored as `settings.native_language`), so the tray is already in the right language at the
//! next start. Unknown or empty values fall back to Simplified Chinese, the previous behavior.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NativeLang {
  ZhCn,
  ZhTw,
  En,
  Ko,
  Ru,
  Vi,
  Id,
}

impl NativeLang {
  pub fn from_pref(raw: &str) -> Self {
    match raw.trim() {
      "zh-TW" => Self::ZhTw,
      "en-US" => Self::En,
      "ko-KR" => Self::Ko,
      "ru-RU" => Self::Ru,
      "vi-VN" => Self::Vi,
      "id-ID" => Self::Id,
      _ => Self::ZhCn,
    }
  }

  /// Accepted values for `settings.native_language` (the renderer's resolved languages).
  pub fn is_valid_pref(raw: &str) -> bool {
    matches!(raw, "zh-CN" | "zh-TW" | "en-US" | "ko-KR" | "ru-RU" | "vi-VN" | "id-ID")
  }

  fn pick(self, zh_cn: &'static str, zh_tw: &'static str, en: &'static str, ko: &'static str, ru: &'static str, vi: &'static str, id: &'static str) -> &'static str {
    match self {
      Self::ZhCn => zh_cn,
      Self::ZhTw => zh_tw,
      Self::En => en,
      Self::Ko => ko,
      Self::Ru => ru,
      Self::Vi => vi,
      Self::Id => id,
    }
  }

  pub fn tray_toggle(self) -> &'static str {
    self.pick(
      "显示 / 隐藏 Muse Switcher",
      "顯示 / 隱藏 Muse Switcher",
      "Show / Hide Muse Switcher",
      "Muse Switcher 표시 / 숨기기",
      "Показать / скрыть Muse Switcher",
      "Hiện / Ẩn Muse Switcher",
      "Tampilkan / Sembunyikan Muse Switcher",
    )
  }

  pub fn tray_check_update(self) -> &'static str {
    self.pick(
      "检查更新…",
      "檢查更新…",
      "Check for Updates…",
      "업데이트 확인…",
      "Проверить обновления…",
      "Kiểm tra cập nhật…",
      "Periksa pembaruan…",
    )
  }

  pub fn tray_quit(self) -> &'static str {
    self.pick(
      "退出 Muse Switcher",
      "結束 Muse Switcher",
      "Quit Muse Switcher",
      "Muse Switcher 종료",
      "Выйти из Muse Switcher",
      "Thoát Muse Switcher",
      "Keluar dari Muse Switcher",
    )
  }

  /// Title and body of the toast shown when an account waits for a tool approval.
  pub fn notify_needs_auth(self, alias: &str) -> (String, String) {
    let title = self.pick(
      "Muse 等待授权确认",
      "Muse 等待授權確認",
      "Muse is waiting for approval",
      "Muse 승인 대기",
      "Muse ожидает подтверждения",
      "Muse đang chờ xác nhận cấp quyền",
      "Muse menunggu persetujuan",
    );
    let body = match self {
      Self::ZhCn => format!("{alias} 需要你前往页面点击确认"),
      Self::ZhTw => format!("{alias} 需要你前往頁面點選確認"),
      Self::En => format!("{alias} needs you to confirm on the page"),
      Self::Ko => format!("{alias}: 페이지에서 확인을 눌러 주세요"),
      Self::Ru => format!("{alias}: подтвердите действие на странице"),
      Self::Vi => format!("{alias} cần bạn mở trang để xác nhận"),
      Self::Id => format!("{alias} perlu dikonfirmasi di halaman"),
    };
    (title.to_string(), body)
  }

  /// Title and body of the toast shown when an account finished replying.
  pub fn notify_completed(self, alias: &str) -> (String, String) {
    let title = self.pick(
      "Muse 任务已完成",
      "Muse 任務已完成",
      "Muse task completed",
      "Muse 작업 완료",
      "Задача Muse выполнена",
      "Muse đã hoàn tất",
      "Tugas Muse selesai",
    );
    let body = match self {
      Self::ZhCn => format!("{alias} 已完成当前回复"),
      Self::ZhTw => format!("{alias} 已完成目前回覆"),
      Self::En => format!("{alias} has finished replying"),
      Self::Ko => format!("{alias}: 답변을 완료했습니다"),
      Self::Ru => format!("{alias}: ответ готов"),
      Self::Vi => format!("{alias} đã trả lời xong"),
      Self::Id => format!("{alias} selesai menjawab"),
    };
    (title.to_string(), body)
  }

  pub fn test_notification(self) -> (&'static str, &'static str) {
    (
      self.pick(
        "Muse Switcher 测试通知",
        "Muse Switcher 測試通知",
        "Muse Switcher test notification",
        "Muse Switcher 테스트 알림",
        "Тестовое уведомление Muse Switcher",
        "Thông báo thử của Muse Switcher",
        "Notifikasi uji Muse Switcher",
      ),
      self.pick(
        "Windows 系统桌面通知已正常工作，后台任务完成或等待授权时会在这里提醒你。",
        "Windows 系統桌面通知已正常工作，背景任務完成或等待授權時會在這裡提醒你。",
        "Windows desktop notifications are working. You'll be alerted here when a background task finishes or needs approval.",
        "Windows 데스크톱 알림이 정상 작동합니다. 백그라운드 작업이 끝나거나 승인이 필요하면 여기에서 알려 드립니다.",
        "Уведомления Windows работают. Здесь появится сообщение, когда фоновая задача завершится или потребует одобрения.",
        "Thông báo trên Windows đang hoạt động. Bạn sẽ được nhắc tại đây khi tác vụ nền hoàn tất hoặc cần cấp quyền.",
        "Notifikasi desktop Windows berfungsi. Anda akan diberi tahu di sini saat tugas latar belakang selesai atau membutuhkan persetujuan.",
      ),
    )
  }

  pub fn pick_shared_memory_dir(self) -> &'static str {
    self.pick(
      "选择共享记忆库同步目录",
      "選擇共享記憶庫同步資料夾",
      "Choose the shared memory sync folder",
      "공유 메모리 동기화 폴더 선택",
      "Выберите папку синхронизации общей памяти",
      "Chọn thư mục đồng bộ bộ nhớ dùng chung",
      "Pilih folder sinkronisasi memori bersama",
    )
  }

  pub fn pick_bridge_allowed_dir(self) -> &'static str {
    self.pick(
      "选择允许 Muse 本机电脑桥接访问的白名单目录",
      "選擇允許 Muse 本機電腦橋接存取的白名單資料夾",
      "Choose a folder Muse's local bridge is allowed to access",
      "Muse 로컬 브리지가 접근할 수 있는 허용 폴더 선택",
      "Выберите папку, к которой локальный мост Muse получит доступ",
      "Chọn thư mục cho phép cầu nối máy cục bộ của Muse truy cập",
      "Pilih folder yang diizinkan untuk diakses jembatan lokal Muse",
    )
  }
}

#[cfg(test)]
mod tests {
  use super::NativeLang;

  const ALL: [NativeLang; 7] = [NativeLang::ZhCn, NativeLang::ZhTw, NativeLang::En, NativeLang::Ko, NativeLang::Ru, NativeLang::Vi, NativeLang::Id];

  #[test]
  fn parses_renderer_languages_and_falls_back_to_simplified() {
    assert_eq!(NativeLang::from_pref("zh-TW"), NativeLang::ZhTw);
    assert_eq!(NativeLang::from_pref("en-US"), NativeLang::En);
    assert_eq!(NativeLang::from_pref("ko-KR"), NativeLang::Ko);
    assert_eq!(NativeLang::from_pref("ru-RU"), NativeLang::Ru);
    assert_eq!(NativeLang::from_pref("vi-VN"), NativeLang::Vi);
    assert_eq!(NativeLang::from_pref("id-ID"), NativeLang::Id);
    assert_eq!(NativeLang::from_pref("zh-CN"), NativeLang::ZhCn);
    assert_eq!(NativeLang::from_pref(""), NativeLang::ZhCn);
    assert_eq!(NativeLang::from_pref("auto"), NativeLang::ZhCn);
    assert!(NativeLang::is_valid_pref("zh-TW"));
    assert!(NativeLang::is_valid_pref("id-ID"));
    assert!(!NativeLang::is_valid_pref("auto"));
    assert!(!NativeLang::is_valid_pref("ja-JP"));
  }

  #[test]
  fn simplified_text_is_unchanged_from_before() {
    let zh = NativeLang::ZhCn;
    assert_eq!(zh.tray_toggle(), "显示 / 隐藏 Muse Switcher");
    assert_eq!(zh.tray_check_update(), "检查更新…");
    assert_eq!(zh.tray_quit(), "退出 Muse Switcher");
    assert_eq!(zh.notify_needs_auth("主号"), ("Muse 等待授权确认".to_string(), "主号 需要你前往页面点击确认".to_string()));
    assert_eq!(zh.notify_completed("主号"), ("Muse 任务已完成".to_string(), "主号 已完成当前回复".to_string()));
    assert_eq!(zh.pick_shared_memory_dir(), "选择共享记忆库同步目录");
  }

  #[test]
  fn every_language_has_its_own_text_and_keeps_the_alias() {
    for lang in ALL {
      let texts = [
        lang.tray_toggle(),
        lang.tray_check_update(),
        lang.tray_quit(),
        lang.test_notification().0,
        lang.test_notification().1,
        lang.pick_shared_memory_dir(),
        lang.pick_bridge_allowed_dir(),
      ];
      assert!(texts.iter().all(|t| !t.trim().is_empty()), "{lang:?}");
      let (t1, b1) = lang.notify_needs_auth("Muse 1");
      let (t2, b2) = lang.notify_completed("Muse 1");
      assert!(b1.contains("Muse 1") && b2.contains("Muse 1"), "{lang:?}");
      assert!(!t1.is_empty() && !t2.is_empty(), "{lang:?}");
      if lang != NativeLang::ZhCn {
        assert_ne!(lang.tray_toggle(), NativeLang::ZhCn.tray_toggle(), "{lang:?}");
        assert_ne!(t2, NativeLang::ZhCn.notify_completed("Muse 1").0, "{lang:?}");
      }
    }
    assert_eq!(NativeLang::ZhTw.tray_quit(), "結束 Muse Switcher");
  }
}
