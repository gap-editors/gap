use std::sync::Arc;
use tauri::{AppHandle, State};

use crate::error::AppError;
use crate::lsp::LspManager;
use crate::AppState;

#[tauri::command]
pub async fn lsp_start(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    command: String,
    args: Vec<String>,
    cwd: Option<String>,
) -> Result<(), AppError> {
    let manager: Arc<LspManager> = state.lsp.clone();
    tokio::task::spawn_blocking(move || crate::lsp::start_lsp(app, manager, id, command, args, cwd))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub fn lsp_send(state: State<'_, AppState>, id: String, message: String) -> Result<(), AppError> {
    state.lsp.send(&id, &message)
}

#[tauri::command]
pub fn lsp_stop(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.lsp.stop(&id);
    Ok(())
}
