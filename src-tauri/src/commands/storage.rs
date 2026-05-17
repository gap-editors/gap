use tauri::State;

use crate::error::AppError;
use crate::ssh::client::ConnectionConfig;
use crate::storage::config::{AppSettings, LayoutState, Workspace};
use crate::AppState;

#[tauri::command]
pub async fn save_connection(
    state: State<'_, AppState>,
    config: ConnectionConfig,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::save_connection(&storage, &config))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn load_connections(
    state: State<'_, AppState>,
) -> Result<Vec<ConnectionConfig>, AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::load_connections(&storage))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn delete_connection(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::delete_connection(&storage, &id))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn get_connection(
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<ConnectionConfig>, AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::get_connection(&storage, &id))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

// ---- Workspace commands ----

#[tauri::command]
pub async fn save_workspace(
    state: State<'_, AppState>,
    workspace: Workspace,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::save_workspace(&storage, &workspace))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn load_workspaces(
    state: State<'_, AppState>,
) -> Result<Vec<Workspace>, AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::load_workspaces(&storage))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn delete_workspace(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::delete_workspace(&storage, &id))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

// ---- Layout commands ----

#[tauri::command]
pub async fn save_layout(
    state: State<'_, AppState>,
    layout: LayoutState,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::save_layout(&storage, &layout))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn load_layout(
    state: State<'_, AppState>,
) -> Result<LayoutState, AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::load_layout(&storage))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

// ---- Settings commands ----

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<(), AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::save_settings(&storage, &settings))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

#[tauri::command]
pub async fn load_settings(
    state: State<'_, AppState>,
) -> Result<AppSettings, AppError> {
    let storage = state.storage.clone();
    tokio::task::spawn_blocking(move || crate::storage::config::load_settings(&storage))
        .await
        .map_err(|e| AppError::Storage(e.to_string()))?
}

// ---- Keychain commands ----

#[tauri::command]
pub async fn save_password_to_keychain(
    connection_id: String,
    password: String,
) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || {
        crate::storage::keychain::save_password(&connection_id, &password)
    })
    .await
    .map_err(|e| AppError::Keychain(e.to_string()))?
}

#[tauri::command]
pub async fn load_password_from_keychain(
    connection_id: String,
) -> Result<Option<String>, AppError> {
    tokio::task::spawn_blocking(move || {
        crate::storage::keychain::get_password(&connection_id)
    })
    .await
    .map_err(|e| AppError::Keychain(e.to_string()))?
}

#[tauri::command]
pub async fn delete_password_from_keychain(
    connection_id: String,
) -> Result<(), AppError> {
    tokio::task::spawn_blocking(move || {
        crate::storage::keychain::delete_password(&connection_id)
    })
    .await
    .map_err(|e| AppError::Keychain(e.to_string()))?
}
