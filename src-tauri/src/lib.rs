pub mod commands;
pub mod config;
pub mod credentials;
pub mod minecraft;
pub mod restic;
pub mod scheduler;

use config::AppConfig;
use minecraft::watcher::is_world_locked;
use restic::models::SnapshotTrigger;
use scheduler::{perform_world_backup, start_background_loop, AppState};
use std::path::Path;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let loaded_config = AppConfig::load().unwrap_or_default();

    // If running elevated after one-time UAC setup, register the no-UAC launcher task now.
    if args.iter().any(|a| a == "--setup-elevated-task") && credentials::is_process_elevated() {
        let _ = credentials::register_auto_elevate_task();
    } else if !cfg!(debug_assertions)
        && !args.iter().any(|a| a == "--elevated-launch")
        && loaded_config.settings.remember_admin_for_vss
        && !credentials::is_process_elevated()
        && credentials::is_auto_elevate_task_registered()
    {
        // Only auto-relaunch in release builds (in `tauri dev`, exiting kills the Vite server
        // and leaves the elevated window showing a white screen).
        if credentials::relaunch_via_elevated_task().is_ok() {
            return;
        }
    }

    let app_state = AppState::new(loaded_config);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state.clone())
        .setup(move |app| {
            let open_item = MenuItem::with_id(app, "open", "Open BackMine", true, None::<&str>)?;
            let snap_item = MenuItem::with_id(
                app,
                "snapshot_active",
                "Snapshot Active World",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit BackMine", true, None::<&str>)?;

            let tray_menu = Menu::with_items(app, &[&open_item, &snap_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .tooltip("BackMine — Auto-backups active")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "snapshot_active" => {
                        let app_handle = app.clone();
                        let state = app.state::<AppState>().inner().clone();
                        tauri::async_runtime::spawn(async move {
                            let worlds: Vec<_> = {
                                let cfg = state.config.read().await;
                                cfg.worlds.values().cloned().collect()
                            };
                            let target = worlds
                                .iter()
                                .find(|w| is_world_locked(Path::new(&w.folder_path)))
                                .cloned()
                                .or_else(|| worlds.into_iter().next());

                            if let Some(world) = target {
                                let _ = perform_world_backup(
                                    &app_handle,
                                    &state,
                                    world,
                                    SnapshotTrigger::Manual,
                                    Some("Quick tray snapshot".to_string()),
                                )
                                .await;
                            }
                        });
                    }
                    "quit" => {
                        app.exit(0);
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
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder.build(app)?;

            start_background_loop(app.handle().clone(), app_state.clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let minimize = tauri::async_runtime::block_on(async {
                    state.config.read().await.settings.minimize_to_tray
                });
                if minimize {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_system_status,
            commands::install_restic,
            commands::set_custom_restic_path,
            commands::inspect_repository_path,
            commands::setup_repository,
            commands::get_repo_password_for_export,
            commands::scan_worlds,
            commands::discover_worlds,
            commands::add_world,
            commands::add_custom_world,
            commands::remove_world,
            commands::update_world_config,
            commands::update_app_settings,
            commands::create_snapshot,
            commands::list_world_snapshots,
            commands::compare_snapshots,
            commands::restore_world_snapshot,
            commands::prune_world_snapshots,
            commands::delete_snapshot,
            commands::get_repo_stats,
            commands::unlock_stale_repo,
            commands::get_activity_log,
            commands::clear_activity_log,
            commands::restart_as_admin,
            commands::enable_remembered_admin,
            commands::disable_remembered_admin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BackMine");
}
