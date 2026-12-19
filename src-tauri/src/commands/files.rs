use std::sync::Arc;
use tauri::State;

use crate::error::AppError;
use crate::local_fs;
use crate::ssh::client::{is_local_connection, SSHState};
use crate::ssh::sftp::{
    ContentSearchOptions, FileEntry, FileInfo, FileSearchResult, FileTypeInfo, OpenFileResult,
};
use crate::AppState;

/// Runs a blocking filesystem operation, dispatching between the local
/// filesystem (for "Local Folder" connections) and the active SSH session.
async fn run_fs<F, T>(ssh: Arc<SSHState>, f: F) -> Result<T, AppError>
where
    F: FnOnce(&Arc<SSHState>) -> Result<T, AppError> + Send + 'static,
    T: Send + 'static,
{
    tokio::task::spawn_blocking(move || f(&ssh))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn list_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<FileEntry>, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::list_directory(&path)
        } else {
            crate::ssh::sftp::list_directory(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn read_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::read_file(&path)
        } else {
            crate::ssh::sftp::read_file(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn write_file(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::write_file(&path, content.as_bytes())
        } else {
            crate::ssh::sftp::write_file(ssh, &path, content.as_bytes())
        }
    })
    .await
}

#[tauri::command]
pub async fn create_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::create_directory(&path)
        } else {
            crate::ssh::sftp::create_directory(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn delete_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::delete_file(&path)
        } else {
            crate::ssh::sftp::delete_file(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn delete_directory(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::delete_directory(&path)
        } else {
            crate::ssh::sftp::delete_directory(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn rename_path(
    state: State<'_, AppState>,
    old_path: String,
    new_path: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::rename(&old_path, &new_path)
        } else {
            crate::ssh::sftp::rename(ssh, &old_path, &new_path)
        }
    })
    .await
}

// Alias for backwards compatibility
#[tauri::command]
pub async fn rename_file(
    state: State<'_, AppState>,
    src: String,
    dst: String,
) -> Result<(), AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::rename(&src, &dst)
        } else {
            crate::ssh::sftp::rename(ssh, &src, &dst)
        }
    })
    .await
}

#[tauri::command]
pub async fn get_file_info(
    state: State<'_, AppState>,
    path: String,
) -> Result<FileInfo, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::stat(&path)
        } else {
            crate::ssh::sftp::stat(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn path_exists(
    state: State<'_, AppState>,
    path: String,
) -> Result<bool, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::exists(&path)
        } else {
            crate::ssh::sftp::exists(ssh, &path)
        }
    })
    .await
}

// Alias
#[tauri::command]
pub async fn file_exists(
    state: State<'_, AppState>,
    path: String,
) -> Result<bool, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::exists(&path)
        } else {
            crate::ssh::sftp::exists(ssh, &path)
        }
    })
    .await
}

/// Open a remote or local file with a single optimized call that combines
/// stat + binary detection + content read, avoiding 3 separate round-trips.
#[tauri::command]
pub async fn open_remote_file(
    state: State<'_, AppState>,
    path: String,
    max_size: Option<u64>,
) -> Result<OpenFileResult, AppError> {
    let max = max_size.unwrap_or(10 * 1024 * 1024); // Default 10 MB
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::open_file_optimized(&path, max)
        } else {
            crate::ssh::sftp::open_file_optimized(ssh, &path, max)
        }
    })
    .await
}

#[tauri::command]
pub async fn detect_file_type(
    state: State<'_, AppState>,
    path: String,
) -> Result<FileTypeInfo, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::detect_file_type(&path)
        } else {
            crate::ssh::sftp::detect_file_type(ssh, &path)
        }
    })
    .await
}

#[tauri::command]
pub async fn read_link(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, AppError> {
    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::read_link(&path)
        } else {
            crate::ssh::sftp::read_link(ssh, &path)
        }
    })
    .await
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
    let options = ContentSearchOptions {
        case_sensitive: case_sensitive.unwrap_or(false),
        whole_word: whole_word.unwrap_or(false),
        use_regex: use_regex.unwrap_or(false),
        include_pattern,
        exclude_pattern,
        max_results_per_file: 100,
        max_files: 100,
    };

    run_fs(state.ssh.clone(), move |ssh| {
        if is_local_connection(ssh)? {
            local_fs::search_file_contents(&root_path, &query, options)
        } else {
            crate::ssh::sftp::search_file_contents(ssh, &root_path, &query, options)
        }
    })
    .await
}
