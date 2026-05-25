use crate::error::AppError;
use crate::storage::config::{
    add_recent_item, clear_recent_items, clear_recent_items_for_connection,
    get_recent_items, get_recent_items_for_connection, RecentItem,
};
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn add_recent_file(
    state: State<AppState>,
    path: String,
    name: String,
    connection_id: String,
    connection_name: String,
    is_directory: bool,
) -> Result<(), AppError> {
    let item = RecentItem {
        path,
        name,
        connection_id,
        connection_name,
        is_directory,
        last_opened: chrono::Utc::now().to_rfc3339(),
    };
    add_recent_item(&state.storage, item)
}

#[tauri::command]
pub fn get_recent_files(state: State<AppState>) -> Result<Vec<RecentItem>, AppError> {
    get_recent_items(&state.storage)
}

#[tauri::command]
pub fn get_recent_files_for_connection(
    state: State<AppState>,
    connection_id: String,
) -> Result<Vec<RecentItem>, AppError> {
    get_recent_items_for_connection(&state.storage, &connection_id)
}

#[tauri::command]
pub fn clear_recent_files(state: State<AppState>) -> Result<(), AppError> {
    clear_recent_items(&state.storage)
}

#[tauri::command]
pub fn clear_recent_files_for_connection(
    state: State<AppState>,
    connection_id: String,
) -> Result<(), AppError> {
    clear_recent_items_for_connection(&state.storage, &connection_id)
}
