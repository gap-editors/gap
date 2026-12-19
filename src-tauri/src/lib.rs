mod commands;
mod error;
mod local_fs;
mod lsp;
mod ssh;
mod storage;

use std::sync::Arc;

use tauri::Manager;
#[cfg(desktop)]
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Runtime,
};

use commands::terminal::ShellManager;
use lsp::LspManager;
use ssh::client::SSHState;
use storage::config::StorageState;

pub struct AppState {
    pub ssh: Arc<SSHState>,
    pub storage: Arc<StorageState>,
    pub shell_manager: Arc<ShellManager>,
    pub lsp: Arc<LspManager>,
}

// Menu item IDs (desktop only; mobile has no native menu bar)
#[cfg(desktop)]
const MENU_OPEN_FILE: &str = "open-file";
#[cfg(desktop)]
const MENU_OPEN_FOLDER: &str = "open-folder";
#[cfg(desktop)]
const MENU_NEW_FILE: &str = "new-file";
#[cfg(desktop)]
const MENU_CLEAR_RECENT: &str = "clear-recent";

#[cfg(desktop)]
fn create_app_menu<R: Runtime, M: Manager<R>>(manager: &M) -> Result<Menu<R>, tauri::Error> {
    // App menu (macOS standard)
    let app_menu = Submenu::with_items(
        manager,
        "",
        true,
        &[
            &PredefinedMenuItem::about(manager, None, None)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::services(manager, None)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::hide(manager, None)?,
            &PredefinedMenuItem::hide_others(manager, None)?,
            &PredefinedMenuItem::show_all(manager, None)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::quit(manager, None)?,
        ],
    )?;

    // File menu
    let open_file = MenuItem::with_id(manager, MENU_OPEN_FILE, "Open File...", true, Some("Cmd+O"))?;
    let open_folder = MenuItem::with_id(manager, MENU_OPEN_FOLDER, "Open Folder...", true, Some("Cmd+Shift+O"))?;
    let new_file = MenuItem::with_id(manager, MENU_NEW_FILE, "New File...", true, Some("Cmd+N"))?;
    let clear_recent = MenuItem::with_id(manager, MENU_CLEAR_RECENT, "Clear Menu", true, None::<&str>)?;

    let recent_submenu = Submenu::with_items(
        manager,
        "Open Recent",
        true,
        &[
            &clear_recent,
        ],
    )?;

    let file_menu = Submenu::with_items(
        manager,
        "File",
        true,
        &[
            &new_file,
            &PredefinedMenuItem::separator(manager)?,
            &open_file,
            &open_folder,
            &PredefinedMenuItem::separator(manager)?,
            &recent_submenu,
        ],
    )?;

    // Edit menu
    let edit_menu = Submenu::with_items(
        manager,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(manager, None)?,
            &PredefinedMenuItem::redo(manager, None)?,
            &PredefinedMenuItem::separator(manager)?,
            &PredefinedMenuItem::cut(manager, None)?,
            &PredefinedMenuItem::copy(manager, None)?,
            &PredefinedMenuItem::paste(manager, None)?,
            &PredefinedMenuItem::select_all(manager, None)?,
        ],
    )?;

    // Window menu
    let window_menu = Submenu::with_items(
        manager,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(manager, None)?,
            &PredefinedMenuItem::close_window(manager, None)?,
        ],
    )?;

    let menu = Menu::with_items(manager, &[&app_menu, &file_menu, &edit_menu, &window_menu])?;

    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            ssh: Arc::new(SSHState::new()),
            storage: Arc::new(StorageState::new()),
            shell_manager: Arc::new(ShellManager::new()),
            lsp: Arc::new(LspManager::new()),
        })
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");

            let state = app.state::<AppState>();
            state
                .storage
                .set_config_dir(app_data_dir)
                .expect("failed to set config dir");

            // Set up menu (desktop only; mobile has no native menu bar)
            #[cfg(desktop)]
            {
                let menu = create_app_menu(app)?;
                app.set_menu(menu)?;

                app.on_menu_event(move |app, event| {
                    handle_menu_event(app, event);
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Connection commands
            commands::connection::connect,
            commands::connection::disconnect,
            commands::connection::get_connection_status,
            commands::connection::cancel_connection,
            // File commands
            commands::files::list_directory,
            commands::files::read_file,
            commands::files::write_file,
            commands::files::create_directory,
            commands::files::delete_file,
            commands::files::delete_directory,
            commands::files::rename_path,
            commands::files::rename_file,
            commands::files::get_file_info,
            commands::files::path_exists,
            commands::files::file_exists,
            commands::files::detect_file_type,
            commands::files::read_link,
            commands::files::search_files,
            commands::files::open_remote_file,
            // Transfer commands
            commands::transfer::upload_file,
            commands::transfer::download_file,
            commands::transfer::cancel_transfer,
            commands::transfer::download_via_scp,
            commands::transfer::upload_via_sftp,
            commands::transfer::check_local_paths,
            // Terminal commands
            commands::terminal::start_shell,
            commands::terminal::resize_pty,
            commands::terminal::write_stdin,
            commands::terminal::close_shell,
            commands::terminal::execute_command,
            commands::terminal::execute_command_in_dir,
            commands::terminal::check_connection_alive,
            // Language Server commands
            commands::lsp::lsp_start,
            commands::lsp::lsp_send,
            commands::lsp::lsp_stop,
            // Storage commands
            commands::storage::save_connection,
            commands::storage::load_connections,
            commands::storage::delete_connection,
            commands::storage::get_connection,
            commands::storage::save_workspace,
            commands::storage::load_workspaces,
            commands::storage::delete_workspace,
            commands::storage::save_layout,
            commands::storage::load_layout,
            commands::storage::save_settings,
            commands::storage::load_settings,
            commands::storage::save_password_to_keychain,
            commands::storage::load_password_from_keychain,
            commands::storage::delete_password_from_keychain,
            // Menu commands
            commands::menu::add_recent_file,
            commands::menu::get_recent_files,
            commands::menu::get_recent_files_for_connection,
            commands::menu::clear_recent_files,
            commands::menu::clear_recent_files_for_connection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(desktop)]
fn handle_menu_event(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    match event.id.as_ref() {
        MENU_OPEN_FILE => {
            let _ = app.emit("menu-open-file", ());
        }
        MENU_OPEN_FOLDER => {
            let _ = app.emit("menu-open-folder", ());
        }
        MENU_NEW_FILE => {
            let _ = app.emit("menu-new-file", ());
        }
        MENU_CLEAR_RECENT => {
            let _ = app.emit("menu-clear-recent", ());
        }
        id if id.starts_with("recent-") => {
            let path = id.strip_prefix("recent-").unwrap_or("");
            let _ = app.emit("menu-open-recent", path.to_string());
        }
        _ => {}
    }
}
