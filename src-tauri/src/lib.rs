mod cdp;
mod cloud;
mod commands;
mod gsi;
mod notes;
mod overlay;
mod player_info;
mod recent;
mod tags;
mod updater;
mod util;

use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub struct AppState {
    pub gsi: Arc<gsi::GsiState>,
    pub player_info: Arc<player_info::PlayerInfoService>,
    pub overlay: Arc<overlay::OverlayState>,
    pub notes: Arc<notes::NotesStore>,
    pub tags: Arc<tags::TagsStore>,
    pub cloud: Arc<cloud::CloudSync>,
    pub recent: Arc<recent::RecentStore>,
}

pub fn position_window_on_secondary_monitor(window: &tauri::WebviewWindow) {
    let monitors = match window.available_monitors() {
        Ok(list) if !list.is_empty() => list,
        _ => return,
    };
    let primary = match window.primary_monitor() {
        Ok(Some(primary)) => primary,
        _ => return,
    };
    let primary_pos = *primary.position();
    let monitor = match monitors.iter().find(|m| *m.position() != primary_pos) {
        Some(monitor) => monitor,
        None => return,
    };

    let monitor_pos = *monitor.position();
    let monitor_size = *monitor.size();
    let outer = window
        .outer_size()
        .unwrap_or(tauri::PhysicalSize::new(460, 760));
    let width = outer.width as i32;
    let height = outer.height as i32;
    let x = monitor_pos.x + ((monitor_size.width as i32 - width) / 2).max(0);
    let y = monitor_pos.y + ((monitor_size.height as i32 - height) / 2).max(0);
    let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition::new(x, y)));
    util::app_log(format!(
        "Main window placed on secondary monitor at ({x}, {y})"
    ));
}

pub fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.set_always_on_top(true);
    }
}

/// Shows the window on the secondary monitor without activating it, so the
/// in-game Steam overlay keeps keyboard/mouse focus while the tracker opens.
pub fn show_main_window_without_focus(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        position_window_on_secondary_monitor(&window);
        let _ = window.set_focusable(false);
        let _ = window.show();
        let _ = window.set_focusable(true);
        let _ = window.set_always_on_top(true);
    }
}

pub fn hide_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

pub fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = window.set_always_on_top(true);
        }
    }
}

fn autostart_marker_path() -> Option<std::path::PathBuf> {
    util::data_dir().map(|dir| dir.join("autostart_initialized"))
}

fn autostart_initialized() -> bool {
    autostart_marker_path()
        .map(|path| path.exists())
        .unwrap_or(false)
}

/// Persist that the user has seen/changed the autostart setting, so the
/// release build does not re-enable autostart behind their back.
pub fn mark_autostart_initialized() {
    if let Some(path) = autostart_marker_path() {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&path, b"1");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let gsi_port: u16 = std::env::var("GSI_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(3000);
    let gsi_token = std::env::var("GSI_AUTH_TOKEN")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "CS2_CHECKER_TOKEN".to_string());

    let player_info = Arc::new(player_info::PlayerInfoService::new());
    let notes_store = Arc::new(notes::NotesStore::new());
    let tags_store = Arc::new(tags::TagsStore::new());
    let cloud_store = Arc::new(cloud::CloudSync::new());
    let recent_store = Arc::new(recent::RecentStore::new());
    let gsi_state = Arc::new(gsi::GsiState::new(
        gsi_token,
        player_info.clone(),
        notes_store.clone(),
        recent_store.clone(),
    ));
    let overlay_state = Arc::new(overlay::OverlayState::default());

    let gsi_for_setup = gsi_state.clone();
    let overlay_for_setup = overlay_state.clone();
    let notes_for_setup = notes_store.clone();
    let tags_for_setup = tags_store.clone();
    let player_info_for_setup = player_info.clone();
    let cloud_for_setup = cloud_store.clone();
    let notes_for_cloud = notes_store.clone();
    let tags_for_cloud = tags_store.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if matches!(event.state(), ShortcutState::Pressed) {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::UpdateState::default())
        .manage(AppState {
            gsi: gsi_state,
            player_info,
            overlay: overlay_state,
            notes: notes_store,
            tags: tags_store,
            cloud: cloud_store,
            recent: recent_store,
        })
        .setup(move |app| {
            gsi::spawn_server(gsi_for_setup.clone(), gsi_port);
            overlay::start_monitor(
                app.handle().clone(),
                overlay_for_setup.clone(),
                notes_for_setup.clone(),
                tags_for_setup.clone(),
                player_info_for_setup.clone(),
            );
            cloud::spawn_auto_sync(
                cloud_for_setup.clone(),
                notes_for_cloud.clone(),
                tags_for_cloud.clone(),
            );

            let toggle_item =
                MenuItem::with_id(app, "toggle", "Показать / скрыть", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("CS2 Profile Checker")
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => toggle_main_window(app),
                    "quit" => app.exit(0),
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
            tray_builder.build(app)?;

            let mut registered_hotkey = None;
            for candidate in ["Ctrl+Shift+F8", "Ctrl+Alt+F8", "F9"] {
                match app.global_shortcut().register(candidate) {
                    Ok(()) => {
                        registered_hotkey = Some(candidate);
                        break;
                    }
                    Err(err) => util::app_log(format!("Hotkey {candidate} not registered: {err}")),
                }
            }
            match registered_hotkey {
                Some(shortcut) => util::app_log(format!("Global hotkey registered: {shortcut}")),
                None => util::app_log("No global hotkey could be registered"),
            }

            let skip_autostart = std::env::args().any(|arg| arg == "--no-autostart");
            if !skip_autostart && !cfg!(debug_assertions) {
                use tauri_plugin_autostart::ManagerExt;
                let launcher = app.autolaunch();
                if !autostart_initialized() {
                    match launcher.enable() {
                        Ok(()) => mark_autostart_initialized(),
                        Err(err) => util::app_log(format!("autostart enable failed: {err}")),
                    }
                } else if launcher.is_enabled().unwrap_or(false) {
                    // After an update/install the exe may live in a new folder;
                    // keep the existing HKCU Run entry pointing at this build.
                    if let Err(err) = launcher.enable() {
                        util::app_log(format!("autostart refresh failed: {err}"));
                    }
                }
            }

            let started_hidden = std::env::args().any(|arg| arg == "--hidden");
            if !started_hidden {
                if let Some(window) = app.get_webview_window("main") {
                    position_window_on_secondary_monitor(&window);
                }
                show_main_window(app.handle());
            } else if let Some(window) = app.get_webview_window("main") {
                position_window_on_secondary_monitor(&window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_status,
            commands::get_autostart,
            commands::set_autostart,
            commands::notes_get_all,
            commands::notes_set,
            commands::notes_remove,
            commands::notes_set_many,
            commands::notes_record_view,
            commands::notes_restore_backup,
            commands::secure_get_key,
            commands::secure_set_key,
            commands::recent_players_clear,
            commands::overlay_diagnostics,
            commands::read_app_log_tail,
            commands::get_custom_tags,
            commands::set_custom_tags,
            commands::check_api_key,
            commands::cloud_get_config,
            commands::cloud_set_config,
            commands::cloud_check_token,
            commands::cloud_sync_now,
            commands::recent_players_get,
            commands::get_player_info,
            commands::resolve_steam_id,
            commands::get_steam_nickname,
            commands::open_tracker,
            commands::open_trackers_overlay,
            commands::open_external,
            commands::read_clipboard,
            commands::write_clipboard,
            commands::get_overlay_profile,
            commands::show_window,
            commands::hide_window,
            commands::toggle_window,
            commands::save_text_file,
            commands::load_text_file,
            commands::save_gsi_config,
            updater::get_app_version,
            updater::update_check,
            updater::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
