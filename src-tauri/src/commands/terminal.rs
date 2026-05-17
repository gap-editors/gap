use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::RwLock;

use tauri::{AppHandle, Emitter, State};

use crate::error::AppError;
use crate::ssh::shell::CommandResult;
use crate::AppState;

enum TerminalMessage {
    Data(Vec<u8>),
    Resize(u32, u32),
    Close,
}

struct ShellSession {
    write_tx: std::sync::mpsc::SyncSender<TerminalMessage>,
}

unsafe impl Send for ShellSession {}
unsafe impl Sync for ShellSession {}

pub struct ShellManager {
    shells: RwLock<HashMap<String, ShellSession>>,
}

impl ShellManager {
    pub fn new() -> Self {
        Self {
            shells: RwLock::new(HashMap::new()),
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
        // Create the shell channel
        let channel = ssh.with_session(|session, _sftp| {
            let mut ch = session.channel_session()?;
            ch.request_pty("xterm-256color", None, Some((cols, rows, 0, 0)))?;
            ch.shell()?;
            Ok(ch)
        })?;

        // Create a bounded channel for write requests
        let (write_tx, write_rx) = std::sync::mpsc::sync_channel::<TerminalMessage>(256);

        // Store the session
        {
            let mut shells = shell_manager
                .shells
                .write()
                .map_err(|e| AppError::Connection(e.to_string()))?;
            shells.insert(sid.clone(), ShellSession { write_tx });
        }

        // Spawn reader thread
        let read_sid = sid.clone();
        let read_app = app;
        let read_manager = shell_manager;
        let ssh_ref = ssh.clone();

        std::thread::spawn(move || {
            let mut channel = channel;
            let mut buf = [0u8; 8192];
            let mut running = true;

            while running {
                // Check for pending messages (non-blocking)
                while let Ok(msg) = write_rx.try_recv() {
                    match msg {
                        TerminalMessage::Data(data) => {
                            if let Err(e) = channel.write_all(&data) {
                                log::debug!("Write error: {:?}", e);
                            }
                            let _ = channel.flush();
                        }
                        TerminalMessage::Resize(cols, rows) => {
                            let _ = channel.request_pty_size(cols, rows, None, None);
                        }
                        TerminalMessage::Close => {
                            let _ = channel.close();
                            running = false;
                            break;
                        }
                    }
                }

                if !running {
                    break;
                }

                // Hold session lock for the entire timeout + read operation
                // This prevents other operations from being affected by our short timeout
                let read_result = {
                    let guard = ssh_ref.session.lock().unwrap();
                    if let Some(inner) = guard.as_ref() {
                        // Set short timeout just for this read
                        inner.session.set_timeout(20);

                        // Read (may block for up to 20ms)
                        let result = channel.read(&mut buf);

                        // Reset timeout immediately
                        inner.session.set_timeout(0);

                        result
                    } else {
                        break; // Session closed
                    }
                };

                match read_result {
                    Ok(0) => {
                        // EOF
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        break;
                    }
                    Ok(n) => {
                        // Got data - emit as base64
                        let _ = read_app.emit("shell-output", serde_json::json!({
                            "shell_id": read_sid,
                            "data": base64::Engine::encode(
                                &base64::engine::general_purpose::STANDARD,
                                &buf[..n]
                            ),
                        }));
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::TimedOut
                               || e.kind() == std::io::ErrorKind::WouldBlock => {
                        // Timeout - continue to check for writes
                        continue;
                    }
                    Err(e) => {
                        log::debug!("Shell read error: {:?}", e);
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        break;
                    }
                }
            }

            // Cleanup
            if let Ok(mut shells) = read_manager.shells.write() {
                shells.remove(&read_sid);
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

    let shells = shell_manager
        .shells
        .read()
        .map_err(|e| AppError::Connection(e.to_string()))?;

    if let Some(session) = shells.get(&shell_id) {
        let _ = session.write_tx.try_send(TerminalMessage::Resize(cols, rows));
    }

    Ok(())
}

#[tauri::command]
pub async fn write_stdin(
    state: State<'_, AppState>,
    shell_id: String,
    data: String,
) -> Result<(), AppError> {
    let shell_manager = state.shell_manager.clone();

    let shells = shell_manager
        .shells
        .read()
        .map_err(|e| AppError::Connection(e.to_string()))?;

    if let Some(session) = shells.get(&shell_id) {
        session
            .write_tx
            .try_send(TerminalMessage::Data(data.into_bytes()))
            .map_err(|e| AppError::Connection(e.to_string()))?;
    }

    Ok(())
}

#[tauri::command]
pub async fn close_shell(
    state: State<'_, AppState>,
    shell_id: String,
) -> Result<(), AppError> {
    let shell_manager = state.shell_manager.clone();

    let shells = shell_manager
        .shells
        .read()
        .map_err(|e| AppError::Connection(e.to_string()))?;

    if let Some(session) = shells.get(&shell_id) {
        let _ = session.write_tx.try_send(TerminalMessage::Close);
    }

    Ok(())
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
