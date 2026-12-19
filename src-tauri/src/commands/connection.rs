use tauri::{AppHandle, State};

use crate::error::AppError;
use crate::ssh::client::{ConnectionConfig, ConnectionEvent, ConnectionKind};
use crate::AppState;

#[tauri::command]
pub async fn connect(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ConnectionConfig,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    let app_clone = app.clone();
    tokio::task::spawn_blocking(move || crate::ssh::client::do_connect(&app_clone, &ssh, &config))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn disconnect(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    let app_clone = app.clone();
    tokio::task::spawn_blocking(move || crate::ssh::client::do_disconnect(&app_clone, &ssh))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn get_connection_status(
    state: State<'_, AppState>,
) -> Result<ConnectionEvent, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || {
        let config = ssh.get_config()?;
        match config {
            Some(cfg) => {
                let current_path = if cfg.kind == ConnectionKind::Local {
                    cfg.local_path.clone().or(cfg.default_path)
                } else {
                    cfg.default_path
                };
                Ok(ConnectionEvent {
                    connection_id: cfg.id,
                    status: "connected".to_string(),
                    error: None,
                    connected_at: None,
                    disconnected_at: None,
                    current_path,
                })
            }
            None => Ok(ConnectionEvent {
                connection_id: String::new(),
                status: "disconnected".to_string(),
                error: None,
                connected_at: None,
                disconnected_at: None,
                current_path: None,
            }),
        }
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn cancel_connection(
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || {
        ssh.cancel();
        Ok(())
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}
