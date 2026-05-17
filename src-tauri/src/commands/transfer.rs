use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::error::AppError;
use crate::ssh::client::SSHState;
use crate::AppState;

const CHUNK_SIZE: usize = 32 * 1024; // 32KB chunks for transfer

#[derive(Debug, Clone, Serialize)]
pub struct TransferProgress {
    pub transfer_id: String,
    pub bytes_transferred: u64,
    pub total_bytes: u64,
}

#[tauri::command]
pub async fn upload_file(
    app: AppHandle,
    state: State<'_, AppState>,
    local_path: String,
    remote_path: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    let transfer_id = Uuid::new_v4().to_string();

    // Get local file size first
    let local = Path::new(&local_path).to_path_buf();
    let file_size = std::fs::metadata(&local)
        .map_err(AppError::Io)?
        .len();

    let tid = transfer_id.clone();
    ssh.add_transfer(tid.clone())?;

    // Clone values that will be moved into spawn_blocking
    let ssh_inner = ssh.clone();
    let tid_inner = transfer_id.clone();
    let remote_path_inner = remote_path.clone();

    tokio::task::spawn_blocking(move || {
        do_upload(&ssh_inner, &app, &local, &remote_path_inner, &tid_inner, file_size)
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))??;

    ssh.remove_transfer(&tid)?;
    Ok(transfer_id)
}

fn do_upload(
    ssh: &Arc<SSHState>,
    app: &AppHandle,
    local: &Path,
    remote_path: &str,
    transfer_id: &str,
    total: u64,
) -> Result<(), AppError> {
    let mut local_file = File::open(local)?;
    let mut transferred: u64 = 0;

    ssh.with_session(|_session, sftp| {
        let remote = Path::new(remote_path);
        let remote_file = sftp.create(remote)?;
        let mut writer = std::io::BufWriter::new(remote_file);

        let mut buf = vec![0u8; CHUNK_SIZE];
        loop {
            if ssh.is_cancelled() {
                return Err(AppError::Cancelled);
            }

            let n = local_file.read(&mut buf)?;
            if n == 0 {
                break;
            }
            writer.write_all(&buf[..n])?;
            transferred += n as u64;

            // Emit progress every 64KB or at completion
            if transferred % (64 * 1024) < CHUNK_SIZE as u64 || transferred >= total {
                let _ = app.emit(
                    "transfer-progress",
                    TransferProgress {
                        transfer_id: transfer_id.to_string(),
                        bytes_transferred: transferred,
                        total_bytes: total,
                    },
                );
            }
        }

        writer.flush()?;
        Ok(())
    })
}

#[tauri::command]
pub async fn download_file(
    app: AppHandle,
    state: State<'_, AppState>,
    remote_path: String,
    local_path: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    let transfer_id = Uuid::new_v4().to_string();

    let tid = transfer_id.clone();
    ssh.add_transfer(tid.clone())?;

    // Get remote file size first
    let ssh_for_size = ssh.clone();
    let remote_path_for_size = remote_path.clone();
    let file_size = tokio::task::spawn_blocking(move || {
        ssh_for_size.with_session(|_session, sftp| {
            let remote = Path::new(&remote_path_for_size);
            let stat = sftp.stat(remote)?;
            Ok(stat.size.unwrap_or(0))
        })
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))??;

    // Clone values that will be moved into spawn_blocking
    let ssh_inner = ssh.clone();
    let tid_inner = transfer_id.clone();
    let remote_path_inner = remote_path.clone();
    let local_path_inner = local_path.clone();

    tokio::task::spawn_blocking(move || {
        do_download(&ssh_inner, &app, &remote_path_inner, &local_path_inner, &tid_inner, file_size)
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))??;

    ssh.remove_transfer(&tid)?;
    Ok(transfer_id)
}

fn do_download(
    ssh: &Arc<SSHState>,
    app: &AppHandle,
    remote_path: &str,
    local_path: &str,
    transfer_id: &str,
    total: u64,
) -> Result<(), AppError> {
    let mut transferred: u64 = 0;

    ssh.with_session(|_session, sftp| {
        let remote = Path::new(remote_path);
        let remote_file = sftp.open(remote)?;
        let mut reader = std::io::BufReader::new(remote_file);

        let local = Path::new(local_path);
        // Ensure parent directory exists
        if let Some(parent) = local.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let mut local_file = File::create(local)?;
        let mut buf = vec![0u8; CHUNK_SIZE];

        loop {
            if ssh.is_cancelled() {
                return Err(AppError::Cancelled);
            }

            let n = reader.read(&mut buf)?;
            if n == 0 {
                break;
            }
            local_file.write_all(&buf[..n])?;
            transferred += n as u64;

            // Emit progress every 64KB or at completion
            if transferred % (64 * 1024) < CHUNK_SIZE as u64 || transferred >= total {
                let _ = app.emit(
                    "transfer-progress",
                    TransferProgress {
                        transfer_id: transfer_id.to_string(),
                        bytes_transferred: transferred,
                        total_bytes: total,
                    },
                );
            }
        }

        local_file.flush()?;
        Ok(())
    })
}

#[tauri::command]
pub async fn cancel_transfer(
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
