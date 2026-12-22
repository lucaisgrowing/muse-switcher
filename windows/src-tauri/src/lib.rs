mod crypto_backup;
mod group_engine;
mod group_thread;
mod local_bridge;
mod manager;
mod mcp_gateway;
mod models;
mod muse_code;
mod muse_code_proxy;
mod muse_scripts;
mod proxy_relay;
mod relay;
mod relay_vault;
mod updater;
mod usage;

use manager::AppManager;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, State};

static QUIT_REQUESTED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
async fn muse_dispatch(
  app: AppHandle,
  mgr: State<'_, Arc<AppManager>>,
  webview: tauri::Webview,
  method: String,
  args: Vec<Value>,
) -> Result<Value, String> {
  if webview.label() != "manager" {
    return Err("仅主管理视图可调用本地桥接".into());
  }
  mgr.dispatch(&app, &method, args).await
}

fn toggle_main_window(app: &AppHandle) {
  if let Some(win) = app.get_window("main") {
    if win.is_visible().unwrap_or(false) && win.is_focused().unwrap_or(false) {
      let _ = win.hide();
    } else {
      let _ = win.unminimize();
      let _ = win.show();
      let _ = win.set_focus();
    }
  }
}

pub fn run() {
  let app_version = env!("CARGO_PKG_VERSION").to_string();
  let mgr = Arc::new(AppManager::new(&app_version));

  tauri::Builder::default()
    .manage(Arc::clone(&mgr))
    .setup(move |app| {
      let show_item = MenuItemBuilder::with_id("tray_toggle", "显示 / 隐藏 Muse Switcher").build(app)?;
      let upd_item = MenuItemBuilder::with_id("tray_update", "检查更新…").build(app)?;
      let quit_item = MenuItemBuilder::with_id("tray_quit", "退出 Muse Switcher").build(app)?;
      let tray_menu = MenuBuilder::new(app)
        .item(&show_item)
        .item(&upd_item)
        .separator()
        .item(&quit_item)
        .build()?;

      let mgr_tray = Arc::clone(&mgr);
      let mut tray_builder = TrayIconBuilder::new()
        .tooltip("Muse Switcher")
        .menu(&tray_menu)
        .on_menu_event(move |app_handle, ev| match ev.id().as_ref() {
          "tray_toggle" => toggle_main_window(app_handle),
          "tray_update" => {
            let m = Arc::clone(&mgr_tray);
            let a = app_handle.clone();
            tauri::async_runtime::spawn(async move {
              let _ = m.perform_update_check(&a, false).await;
            });
          }
          "tray_quit" => {
            QUIT_REQUESTED.store(true, Ordering::SeqCst);
            app_handle.exit(0);
          }
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
          } = event
          {
            toggle_main_window(tray.app_handle());
          }
        });
      if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
      }
      let _ = tray_builder.build(app)?;

      let main_window = tauri::window::WindowBuilder::new(app, "main")
        .title("Muse Switcher")
        .inner_size(1360.0, 880.0)
        .min_inner_size(980.0, 640.0)
        .build()?;

      if let Some(saved) = mgr.saved_window_bounds_sync() {
        let w = saved.width.max(980);
        let h = saved.height.max(640);
        let visible_on_monitor = main_window
          .available_monitors()
          .ok()
          .map(|mons| {
            mons.iter().any(|mon| {
              let mp = mon.position();
              let ms = mon.size();
              let mx1 = mp.x;
              let my1 = mp.y;
              let mx2 = mp.x.saturating_add(ms.width as i32);
              let my2 = mp.y.saturating_add(ms.height as i32);
              let wx1 = saved.x;
              let wy1 = saved.y;
              let wx2 = saved.x.saturating_add(w as i32);
              let wy2 = saved.y.saturating_add(h as i32);
              let overlap_w = wx2.min(mx2) - wx1.max(mx1);
              let overlap_h = wy2.min(my2) - wy1.max(my1);
              overlap_w >= 120 && overlap_h >= 80
            })
          })
          .unwrap_or(false);
        let _ = main_window.set_size(tauri::PhysicalSize::new(w, h));
        if visible_on_monitor {
          let _ = main_window.set_position(tauri::PhysicalPosition::new(saved.x, saved.y));
        }
        if saved.maximized {
          let _ = main_window.maximize();
        }
      }

      let init_scale = main_window.scale_factor().unwrap_or(1.0);
      let init_phys = main_window
        .inner_size()
        .unwrap_or(tauri::PhysicalSize::new(1360, 880));
      let init_w = (init_phys.width as f64 / init_scale).max(980.0);
      let init_h = (init_phys.height as f64 / init_scale).max(640.0);

      let manager_builder =
        tauri::webview::WebviewBuilder::new("manager", tauri::WebviewUrl::App("index.html".into()))
          .disable_drag_drop_handler()
          .on_navigation(|url| {
            url.scheme() == "tauri"
              || url.domain() == Some("tauri.localhost")
              || (cfg!(dev) && url.host_str() == Some("localhost"))
          });

      let _manager_wv = main_window.add_child(
        manager_builder,
        LogicalPosition::new(0.0, 0.0),
        LogicalSize::new(init_w, init_h),
      )?;

      spawn_global_quick_send_hotkey(app.handle().clone());

      let app_for_ev = app.handle().clone();
      let mgr_for_ev = Arc::clone(&mgr);
      main_window.on_window_event(move |event| match event {
        tauri::WindowEvent::Resized(_)
        | tauri::WindowEvent::Moved(_)
        | tauri::WindowEvent::ScaleFactorChanged { .. } => {
          let a = app_for_ev.clone();
          let m = Arc::clone(&mgr_for_ev);
          tauri::async_runtime::spawn(async move {
            m.recompute_bounds(&a).await;
            m.save_window_bounds_from_window(&a, false).await;
          });
        }
        tauri::WindowEvent::CloseRequested { api, .. } => {
          let a = app_for_ev.clone();
          let m = Arc::clone(&mgr_for_ev);
          tauri::async_runtime::spawn(async move {
            m.save_window_bounds_from_window(&a, true).await;
          });
          if !QUIT_REQUESTED.load(Ordering::SeqCst) {
            let minimize = mgr_for_ev.minimize_to_tray_enabled_fast();
            if minimize {
              api.prevent_close();
              if let Some(win) = app_for_ev.get_window("main") {
                let _ = win.hide();
              }
            }
          }
        }
        _ => {}
      });

      let app_boot = app.handle().clone();
      let mgr_boot = Arc::clone(&mgr);
      tauri::async_runtime::spawn(async move {
        mgr_boot.run_startup_tasks(&app_boot).await;
      });

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![muse_dispatch])
    .build(tauri::generate_context!())
    .expect("error while building Muse Switcher Windows app")
    .run(|_, _| {});
}

#[cfg(target_os = "windows")]
static HOTKEY_THREAD_ID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
#[cfg(target_os = "windows")]
static HOTKEY_PACKED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[cfg(target_os = "windows")]
pub fn parse_win32_hotkey(raw: &str) -> Option<(u32, u32)> {
  const MOD_ALT: u32 = 0x0001;
  const MOD_CONTROL: u32 = 0x0002;
  const MOD_SHIFT: u32 = 0x0004;
  const MOD_WIN: u32 = 0x0008;
  const MOD_NOREPEAT: u32 = 0x4000;
  let mut mods: u32 = MOD_NOREPEAT;
  let mut vk: Option<u32> = None;
  for part in raw.split('+').map(str::trim).filter(|s| !s.is_empty()) {
    match part.to_ascii_lowercase().as_str() {
      "ctrl" | "control" => mods |= MOD_CONTROL,
      "alt" | "option" | "opt" => mods |= MOD_ALT,
      "shift" => mods |= MOD_SHIFT,
      "meta" | "cmd" | "command" | "super" | "win" => mods |= MOD_WIN,
      "space" => vk = Some(0x20),
      other => {
        if other.len() == 1 {
          let b = other.as_bytes()[0].to_ascii_uppercase();
          if b.is_ascii_uppercase() || b.is_ascii_digit() {
            vk = Some(b as u32);
          } else {
            return None;
          }
        } else if let Some(num_s) = other.strip_prefix('f') {
          if let Ok(n) = num_s.parse::<u32>() {
            if (1..=12).contains(&n) {
              vk = Some(0x70 + (n - 1));
            } else {
              return None;
            }
          } else {
            return None;
          }
        } else {
          return None;
        }
      }
    }
  }
  let has_primary = (mods & (MOD_CONTROL | MOD_ALT | MOD_WIN)) != 0;
  if !has_primary {
    return None;
  }
  vk.map(|k| (mods, k))
}

#[cfg(target_os = "windows")]
const HOTKEY_REQ_PENDING: u8 = 0;
#[cfg(target_os = "windows")]
const HOTKEY_REQ_COMMITTED: u8 = 1;
#[cfg(target_os = "windows")]
const HOTKEY_REQ_CANCELLED: u8 = 2;

#[cfg(target_os = "windows")]
struct HotkeyRebindReq {
  id: u64,
  mods: u32,
  vk: u32,
  state: std::sync::Arc<std::sync::atomic::AtomicU8>,
  reply: std::sync::mpsc::Sender<bool>,
}

#[cfg(target_os = "windows")]
static HOTKEY_REQ_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

#[cfg(target_os = "windows")]
static HOTKEY_PENDING_REQ: std::sync::OnceLock<std::sync::Mutex<Option<HotkeyRebindReq>>> =
  std::sync::OnceLock::new();

#[cfg(target_os = "windows")]
pub fn update_global_quick_send_hotkey(raw: &str) -> Result<(), String> {
  let (mods, vk) = parse_win32_hotkey(raw).ok_or_else(|| format!("无效的快捷键组合: {raw}"))?;
  let packed = ((mods as u64) << 32) | (vk as u64);
  let tid = HOTKEY_THREAD_ID.load(Ordering::SeqCst);
  if tid == 0 {
    HOTKEY_PACKED.store(packed, Ordering::SeqCst);
    return Ok(());
  }
  let req_id = HOTKEY_REQ_SEQ.fetch_add(1, Ordering::SeqCst);
  let state = std::sync::Arc::new(std::sync::atomic::AtomicU8::new(HOTKEY_REQ_PENDING));
  let (tx, rx) = std::sync::mpsc::channel::<bool>();
  let lock = HOTKEY_PENDING_REQ.get_or_init(|| std::sync::Mutex::new(None));
  if let Ok(mut guard) = lock.lock() {
    if let Some(old) = guard.take() {
      let _ = old.state.compare_exchange(
        HOTKEY_REQ_PENDING,
        HOTKEY_REQ_CANCELLED,
        Ordering::SeqCst,
        Ordering::SeqCst,
      );
    }
    *guard = Some(HotkeyRebindReq {
      id: req_id,
      mods,
      vk,
      state: std::sync::Arc::clone(&state),
      reply: tx,
    });
  }
  #[link(name = "user32")]
  extern "system" {
    fn PostThreadMessageW(id_thread: u32, msg: u32, wparam: usize, lparam: isize) -> i32;
  }
  const WM_APP_REBIND: u32 = 0x8001;
  let posted = unsafe { PostThreadMessageW(tid, WM_APP_REBIND, 0, 0) != 0 };
  if !posted {
    let _ = state.compare_exchange(
      HOTKEY_REQ_PENDING,
      HOTKEY_REQ_CANCELLED,
      Ordering::SeqCst,
      Ordering::SeqCst,
    );
    if let Ok(mut guard) = lock.lock() {
      if guard.as_ref().map(|r| r.id) == Some(req_id) {
        let _ = guard.take();
      }
    }
    return Err("热键线程暂不可用，请重试".into());
  }
  match rx.recv_timeout(std::time::Duration::from_millis(1200)) {
    Ok(true) => Ok(()),
    Ok(false) => Err(format!("全局快捷键 {raw} 已被系统或其他应用占用，已恢复原绑定")),
    Err(_) => {
      // Single atomic CAS arbitrates timeout vs commit: only one side can win.
      match state.compare_exchange(
        HOTKEY_REQ_PENDING,
        HOTKEY_REQ_CANCELLED,
        Ordering::SeqCst,
        Ordering::SeqCst,
      ) {
        Ok(_) => {
          if let Ok(mut guard) = lock.lock() {
            if guard.as_ref().map(|r| r.id) == Some(req_id) {
              let _ = guard.take();
            }
          }
          Err("等待系统热键注册超时，已保留原绑定".into())
        }
        Err(HOTKEY_REQ_COMMITTED) => Ok(()),
        Err(_) => Err("等待系统热键注册超时，已保留原绑定".into()),
      }
    }
  }
}

#[cfg(not(target_os = "windows"))]
pub fn update_global_quick_send_hotkey(_raw: &str) -> Result<(), String> {
  Ok(())
}

#[cfg(target_os = "windows")]
fn spawn_global_quick_send_hotkey(app: AppHandle) {
  #[repr(C)]
  struct Point {
    x: i32,
    y: i32,
  }
  #[repr(C)]
  struct Msg {
    hwnd: *mut std::ffi::c_void,
    message: u32,
    wparam: usize,
    lparam: isize,
    time: u32,
    pt: Point,
    lprivate: u32,
  }
  #[link(name = "user32")]
  extern "system" {
    fn RegisterHotKey(hwnd: *mut std::ffi::c_void, id: i32, fs_modifiers: u32, vk: u32) -> i32;
    fn UnregisterHotKey(hwnd: *mut std::ffi::c_void, id: i32) -> i32;
    fn GetMessageW(lp_msg: *mut Msg, hwnd: *mut std::ffi::c_void, min: u32, max: u32) -> i32;
    fn PeekMessageW(lp_msg: *mut Msg, hwnd: *mut std::ffi::c_void, min: u32, max: u32, remove: u32) -> i32;
  }
  #[link(name = "kernel32")]
  extern "system" {
    fn GetCurrentThreadId() -> u32;
  }
  const WM_HOTKEY: u32 = 0x0312;
  const WM_APP_REBIND: u32 = 0x8001;

  std::thread::spawn(move || unsafe {
    let mut msg = std::mem::zeroed::<Msg>();
    // Force Win32 to create this thread's message queue BEFORE publishing thread ID
    let _ = PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, 0);
    let tid = GetCurrentThreadId();
    HOTKEY_THREAD_ID.store(tid, Ordering::SeqCst);
    let initial = HOTKEY_PACKED.load(Ordering::SeqCst);
    let (mut cur_mods, mut cur_vk) = if initial != 0 {
      ((initial >> 32) as u32, (initial & 0xFFFF_FFFF) as u32)
    } else {
      (0x4005, 0x4D)
    };
    let _ = RegisterHotKey(std::ptr::null_mut(), 1, cur_mods, cur_vk);
    while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
      if msg.message == WM_APP_REBIND {
        let req_opt = HOTKEY_PENDING_REQ
          .get()
          .and_then(|lock| lock.lock().ok())
          .and_then(|mut guard| guard.take());
        let Some(req) = req_opt else {
          continue;
        };
        if req.state.load(Ordering::SeqCst) != HOTKEY_REQ_PENDING {
          continue;
        }
        let _ = UnregisterHotKey(std::ptr::null_mut(), 1);
        let ok = if req.vk != 0 {
          RegisterHotKey(std::ptr::null_mut(), 1, req.mods, req.vk) != 0
        } else {
          false
        };
        let committed = ok
          && req
            .state
            .compare_exchange(
              HOTKEY_REQ_PENDING,
              HOTKEY_REQ_COMMITTED,
              Ordering::SeqCst,
              Ordering::SeqCst,
            )
            .is_ok();
        if committed {
          cur_mods = req.mods;
          cur_vk = req.vk;
          let next_packed = ((cur_mods as u64) << 32) | (cur_vk as u64);
          HOTKEY_PACKED.store(next_packed, Ordering::SeqCst);
          let _ = req.reply.send(true);
        } else {
          if ok {
            let _ = UnregisterHotKey(std::ptr::null_mut(), 1);
          }
          let _ = RegisterHotKey(std::ptr::null_mut(), 1, cur_mods, cur_vk);
          if !ok {
            let _ = req.state.compare_exchange(
              HOTKEY_REQ_PENDING,
              HOTKEY_REQ_CANCELLED,
              Ordering::SeqCst,
              Ordering::SeqCst,
            );
            let _ = req.reply.send(false);
          }
        }
      } else if msg.message == WM_HOTKEY && msg.wparam == 1 {
        if let Some(win) = app.get_window("main") {
          let _ = win.unminimize();
          let _ = win.show();
          let _ = win.set_focus();
        }
        if let Some(wv) = app.get_webview("manager") {
          let _ = wv.eval("window.__museOpenQuickSend && window.__museOpenQuickSend();");
        }
      }
    }
  });
}

#[cfg(not(target_os = "windows"))]
fn spawn_global_quick_send_hotkey(_app: AppHandle) {}
