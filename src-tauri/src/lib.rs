mod commands;
mod error;
mod ssh;
mod storage;

use std::sync::Arc;

use tauri::Manager;

use commands::terminal::ShellManager;
use ssh::client::SSHState;
use storage::config::StorageState;

pub struct AppState {
    pub ssh: Arc<SSHState>,
    pub storage: Arc<StorageState>,
    pub shell_manager: Arc<ShellManager>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .manage(Arc::new(AppState {
            ssh: Arc::new(SSHState::new()),
            storage: Arc::new(StorageState::new()),
            shell_manager: Arc::new(ShellManager::new()),
        }))
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");

            let state = app.state::<Arc<AppState>>();
            state
                .storage
                .set_config_dir(app_data_dir)
                .expect("failed to set config dir");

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
            // Transfer commands
            commands::transfer::upload_file,
            commands::transfer::download_file,
            commands::transfer::cancel_transfer,
            // Terminal commands
            commands::terminal::start_shell,
            commands::terminal::resize_pty,
            commands::terminal::write_stdin,
            commands::terminal::close_shell,
            commands::terminal::execute_command,
            commands::terminal::execute_command_in_dir,
            commands::terminal::check_connection_alive,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
