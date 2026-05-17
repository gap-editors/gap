use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, State};

use crate::error::AppError;
use crate::ssh::shell::CommandResult;
use crate::AppState;

struct ShellSession {
    channel: ssh2::Channel,
}

// SAFETY: ShellSession is only accessed through a Mutex, ensuring no concurrent access.
unsafe impl Send for ShellSession {}
unsafe impl Sync for ShellSession {}

pub struct ShellManager {
    shells: Mutex<HashMap<String, ShellSession>>,
}

impl ShellManager {
    pub fn new() -> Self {
        Self {
            shells: Mutex::new(HashMap::new()),
        }
    }
}

#[tauri::command]
pub async fn start_shell(
    app: AppHandle,
    state: State<'_, AppState>,
    cols: u32,
    rows: u32,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    let shell_manager = state.shell_manager.clone();
    let shell_id = uuid::Uuid::new_v4().to_string();
    let sid = shell_id.clone();

    tokio::task::spawn_blocking(move || -> Result<String, AppError> {
        let channel = ssh.with_session(|session, _sftp| {
            let mut ch = session.channel_session()?;
            ch.request_pty("xterm-256color", None, Some((cols, rows, 0, 0)))?;
            ch.shell()?;
            Ok(ch)
        })?;

        {
            let mut shells = shell_manager
                .shells
                .lock()
                .map_err(|e| AppError::Connection(e.to_string()))?;
            shells.insert(sid.clone(), ShellSession { channel });
        }

        // Spawn a reader thread that reads output and emits events
        let read_sid = sid.clone();
        let read_app = app.clone();
        let read_manager = shell_manager.clone();

        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                let data = {
                    let mut shells = match read_manager.shells.lock() {
                        Ok(s) => s,
                        Err(_) => break,
                    };
                    let handle = match shells.get_mut(&read_sid) {
                        Some(h) => h,
                        None => break,
                    };
                    match handle.channel.read(&mut buf) {
                        Ok(n) if n > 0 => Some(buf[..n].to_vec()),
                        Ok(_) => None, // EOF
                        Err(_) => {
                            // Would block or error; drop lock, sleep, retry
                            drop(shells);
                            std::thread::sleep(std::time::Duration::from_millis(10));
                            continue;
                        }
                    }
                };

                match data {
                    Some(bytes) => {
                        if let Ok(text) = String::from_utf8(bytes) {
                            let _ = read_app.emit("shell-output", serde_json::json!({
                                "shell_id": read_sid,
                                "data": text,
                            }));
                        }
                    }
                    None => {
                        // Channel closed
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        // Remove from manager
                        if let Ok(mut shells) = read_manager.shells.lock() {
                            shells.remove(&read_sid);
                        }
                        break;
                    }
                }
            }
        });

        Ok(sid)
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn resize_pty(
    state: State<'_, AppState>,
    shell_id: String,
    cols: u32,
    rows: u32,
) -> Result<(), AppError> {
    let shell_manager = state.shell_manager.clone();
    tokio::task::spawn_blocking(move || {
        let mut shells = shell_manager
            .shells
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(handle) = shells.get_mut(&shell_id) {
            // ssh2 0.9: request_pty_size(width, height, width_px, height_px)
            handle
                .channel
                .request_pty_size(cols, rows, None, None)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn write_stdin(
    state: State<'_, AppState>,
    shell_id: String,
    data: String,
) -> Result<(), AppError> {
    let shell_manager = state.shell_manager.clone();
    tokio::task::spawn_blocking(move || {
        let mut shells = shell_manager
            .shells
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(handle) = shells.get_mut(&shell_id) {
            handle.channel.write_all(data.as_bytes())?;
            handle.channel.flush()?;
        }
        Ok(())
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn close_shell(
    state: State<'_, AppState>,
    shell_id: String,
) -> Result<(), AppError> {
    let shell_manager = state.shell_manager.clone();
    tokio::task::spawn_blocking(move || {
        let mut shells = shell_manager
            .shells
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(mut handle) = shells.remove(&shell_id) {
            let _ = handle.channel.close();
        }
        Ok(())
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn execute_command(
    state: State<'_, AppState>,
    command: String,
) -> Result<CommandResult, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || crate::ssh::shell::execute_command(&ssh, &command))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn execute_command_in_dir(
    state: State<'_, AppState>,
    command: String,
    working_dir: String,
) -> Result<CommandResult, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || {
        crate::ssh::shell::execute_command_in_dir(&ssh, &command, &working_dir)
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))?
}

#[tauri::command]
pub async fn check_connection_alive(
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let ssh = state.ssh.clone();
    tokio::task::spawn_blocking(move || Ok(crate::ssh::shell::is_alive(&ssh)))
        .await
        .map_err(|e| AppError::Connection(e.to_string()))?
}
