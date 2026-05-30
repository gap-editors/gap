use tauri::State;

use crate::error::AppError;
use crate::ssh::sftp::{ContentSearchOptions, FileEntry, FileInfo, FileSearchResult, FileTypeInfo, OpenFileResult};
use crate::AppState;

#[tauri::command]
pub async fn list_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<FileEntry>, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::list_directory(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn read_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::read_file(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn write_file(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || {
        crate::ssh::sftp::write_file(&ssh, &path, content.as_bytes())
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn create_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::create_directory(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn delete_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::delete_file(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn delete_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::delete_directory(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn rename_path(
    state: State<'_, AppState>,
    old_path: String,
    new_path: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::rename(&ssh, &old_path, &new_path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

// Alias for backwards compatibility
#[tauri::command]
pub async fn rename_file(
    state: State<'_, AppState>,
    src: String,
    dst: String,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::rename(&ssh, &src, &dst))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn get_file_info(
    state: State<'_, AppState>,
    path: String,
) -> Result<FileInfo, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::stat(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn path_exists(
    state: State<'_, AppState>,
    path: String,
) -> Result<bool, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::exists(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

// Alias
#[tauri::command]
pub async fn file_exists(
    state: State<'_, AppState>,
    path: String,
) -> Result<bool, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::exists(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

/// Open a remote file with a single optimized call that combines
/// stat + binary detection + content read, avoiding 3 separate round-trips.
#[tauri::command]
pub async fn open_remote_file(
    state: State<'_, AppState>,
    path: String,
    max_size: Option<u64>,
) -> Result<OpenFileResult, AppError> {
    let ssh = state.ssh.clone();
    let max = max_size.unwrap_or(10 * 1024 * 1024); // Default 10 MB
    tokio::task::spawn_blocking(move || crate::ssh::sftp::open_file_optimized(&ssh, &path, max))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn detect_file_type(
    state: State<'_, AppState>,
    path: String,
) -> Result<FileTypeInfo, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::detect_file_type(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn read_link(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::sftp::read_link(&ssh, &path))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn search_files(
    state: State<'_, AppState>,
    root_path: String,
    query: String,
    case_sensitive: Option<bool>,
    whole_word: Option<bool>,
    use_regex: Option<bool>,
    include_pattern: Option<String>,
    exclude_pattern: Option<String>,
) -> Result<Vec<FileSearchResult>, AppError> {
    let ssh = state.ssh.clone();
    let options = ContentSearchOptions {
        case_sensitive: case_sensitive.unwrap_or(false),
        whole_word: whole_word.unwrap_or(false),
        use_regex: use_regex.unwrap_or(false),
        include_pattern,
        exclude_pattern,
        max_results_per_file: 100,
        max_files: 100,
    };

    tokio::task::spawn_blocking(move || {
        crate::ssh::sftp::search_file_contents(&ssh, &root_path, &query, options)
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}
