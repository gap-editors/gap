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

#[derive(Debug, Clone, Serialize)]
pub struct ScpProgress {
    pub transfer_id: String,
    pub current_file: String,
    pub files_completed: u32,
    pub total_files: u32,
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

// ============ SCP-based folder transfer ============

/// Download a file or folder from remote to local using scp
#[tauri::command]
pub async fn download_via_scp(
    app: AppHandle,
    state: State<'_, AppState>,
    remote_path: String,
    local_path: String,
    is_directory: bool,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    let transfer_id = Uuid::new_v4().to_string();
    let tid = transfer_id.clone();

    ssh.add_transfer(tid.clone())?;

    let tid_inner = transfer_id.clone();
    let tid_for_cleanup = transfer_id.clone();
    let app_inner = app.clone();
    let ssh_for_cleanup = ssh.clone();

    tokio::task::spawn_blocking(move || {
        let result = do_scp_download(&ssh, &app_inner, &remote_path, &local_path, is_directory, &tid_inner);
        // Clean up transfer
        let _ = ssh_for_cleanup.remove_transfer(&tid_for_cleanup);
        result
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))??;

    Ok(transfer_id)
}

fn do_scp_download(
    ssh: &Arc<SSHState>,
    app: &AppHandle,
    remote_path: &str,
    local_path: &str,
    is_directory: bool,
    transfer_id: &str,
) -> Result<(), AppError> {
    // Ensure local parent directory exists
    let local = Path::new(local_path);
    if let Some(parent) = local.parent() {
        std::fs::create_dir_all(parent)?;
    }

    // Emit progress at start
    let _ = app.emit(
        "scp-progress",
        ScpProgress {
            transfer_id: transfer_id.to_string(),
            current_file: remote_path.to_string(),
            files_completed: 0,
            total_files: 1,
        },
    );

    ssh.with_session(|session, _sftp| {
        if is_directory {
            download_directory_recursive(session, remote_path, local_path, app, transfer_id)
        } else {
            download_single_file_sftp(session, remote_path, local_path, app, transfer_id)
        }
    })
}

fn download_single_file_sftp(
    session: &ssh2::Session,
    remote_path: &str,
    local_path: &str,
    app: &AppHandle,
    transfer_id: &str,
) -> Result<(), AppError> {
    let sftp = session.sftp()?;
    let remote = Path::new(remote_path);
    let mut remote_file = sftp.open(remote)?;
    let mut local_file = File::create(local_path)?;

    let mut buf = vec![0u8; CHUNK_SIZE];
    loop {
        let n = remote_file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        local_file.write_all(&buf[..n])?;
    }

    local_file.flush()?;

    let _ = app.emit(
        "scp-progress",
        ScpProgress {
            transfer_id: transfer_id.to_string(),
            current_file: remote_path.to_string(),
            files_completed: 1,
            total_files: 1,
        },
    );

    Ok(())
}

fn download_directory_recursive(
    session: &ssh2::Session,
    remote_path: &str,
    local_path: &str,
    app: &AppHandle,
    transfer_id: &str,
) -> Result<(), AppError> {
    let sftp = session.sftp()?;
    let mut files_completed: u32 = 0;
    let mut total_files: u32 = 0;

    // First, count total files
    fn count_files(sftp: &ssh2::Sftp, path: &str) -> Result<u32, AppError> {
        let entries = sftp.readdir(Path::new(path))?;
        let mut count = 0u32;
        for (entry_path, stat) in entries {
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name == "." || name == ".." {
                continue;
            }
            if stat.is_dir() {
                count += count_files(sftp, &entry_path.to_string_lossy())?;
            } else {
                count += 1;
            }
        }
        Ok(count)
    }

    total_files = count_files(&sftp, remote_path).unwrap_or(1);

    // Create local directory
    std::fs::create_dir_all(local_path)?;

    // Recursive download function
    fn download_dir(
        sftp: &ssh2::Sftp,
        session: &ssh2::Session,
        remote_dir: &str,
        local_dir: &str,
        app: &AppHandle,
        transfer_id: &str,
        files_completed: &mut u32,
        total_files: u32,
    ) -> Result<(), AppError> {
        let entries = sftp.readdir(Path::new(remote_dir))?;
        std::fs::create_dir_all(local_dir)?;

        for (entry_path, stat) in entries {
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name == "." || name == ".." {
                continue;
            }

            let remote_entry = entry_path.to_string_lossy().to_string();
            let local_entry = format!("{}/{}", local_dir, name);

            if stat.is_dir() {
                download_dir(
                    sftp,
                    session,
                    &remote_entry,
                    &local_entry,
                    app,
                    transfer_id,
                    files_completed,
                    total_files,
                )?;
            } else {
                // Download file
                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: remote_entry.clone(),
                        files_completed: *files_completed,
                        total_files,
                    },
                );

                let mut remote_file = sftp.open(Path::new(&remote_entry))?;
                let mut local_file = File::create(&local_entry)?;

                let mut buf = vec![0u8; CHUNK_SIZE];
                loop {
                    let n = remote_file.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    local_file.write_all(&buf[..n])?;
                }
                local_file.flush()?;

                *files_completed += 1;

                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: remote_entry,
                        files_completed: *files_completed,
                        total_files,
                    },
                );
            }
        }

        Ok(())
    }

    download_dir(
        &sftp,
        session,
        remote_path,
        local_path,
        app,
        transfer_id,
        &mut files_completed,
        total_files,
    )?;

    Ok(())
}

/// Upload a file or folder from local to remote using sftp
#[tauri::command]
pub async fn upload_via_sftp(
    app: AppHandle,
    state: State<'_, AppState>,
    local_path: String,
    remote_path: String,
    is_directory: bool,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();
    let transfer_id = Uuid::new_v4().to_string();
    let tid = transfer_id.clone();

    ssh.add_transfer(tid.clone())?;

    let tid_inner = transfer_id.clone();
    let tid_for_cleanup = transfer_id.clone();
    let app_inner = app.clone();
    let ssh_for_cleanup = ssh.clone();

    tokio::task::spawn_blocking(move || {
        let result = do_sftp_upload(&ssh, &app_inner, &local_path, &remote_path, is_directory, &tid_inner);
        // Clean up transfer
        let _ = ssh_for_cleanup.remove_transfer(&tid_for_cleanup);
        result
    })
    .await
    .map_err(|e| AppError::Connection(e.to_string()))??;

    Ok(transfer_id)
}

fn do_sftp_upload(
    ssh: &Arc<SSHState>,
    app: &AppHandle,
    local_path: &str,
    remote_path: &str,
    is_directory: bool,
    transfer_id: &str,
) -> Result<(), AppError> {
    ssh.with_session(|session, _sftp| {
        let sftp = session.sftp()?;

        // Emit progress at start
        let _ = app.emit(
            "scp-progress",
            ScpProgress {
                transfer_id: transfer_id.to_string(),
                current_file: local_path.to_string(),
                files_completed: 0,
                total_files: 1,
            },
        );

        if is_directory {
            upload_directory_recursive(&sftp, local_path, remote_path, app, transfer_id)
        } else {
            upload_single_file(&sftp, local_path, remote_path, app, transfer_id)
        }
    })
}

fn upload_single_file(
    sftp: &ssh2::Sftp,
    local_path: &str,
    remote_path: &str,
    app: &AppHandle,
    transfer_id: &str,
) -> Result<(), AppError> {
    let mut local_file = File::open(local_path)?;
    let remote_file = sftp.create(Path::new(remote_path))?;
    let mut writer = std::io::BufWriter::new(remote_file);

    let mut buf = vec![0u8; CHUNK_SIZE];
    loop {
        let n = local_file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        writer.write_all(&buf[..n])?;
    }

    writer.flush()?;

    let _ = app.emit(
        "scp-progress",
        ScpProgress {
            transfer_id: transfer_id.to_string(),
            current_file: local_path.to_string(),
            files_completed: 1,
            total_files: 1,
        },
    );

    Ok(())
}

fn upload_directory_recursive(
    sftp: &ssh2::Sftp,
    local_path: &str,
    remote_path: &str,
    app: &AppHandle,
    transfer_id: &str,
) -> Result<(), AppError> {
    let mut files_completed: u32 = 0;
    let mut total_files: u32 = 0;

    // Count total files
    fn count_local_files(path: &Path) -> u32 {
        if path.is_file() {
            return 1;
        }
        let mut count = 0u32;
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                count += count_local_files(&entry.path());
            }
        }
        count
    }

    total_files = count_local_files(Path::new(local_path));

    // Create remote directory
    sftp.mkdir(Path::new(remote_path), 0o755).ok();

    // Recursive upload function
    fn upload_dir(
        sftp: &ssh2::Sftp,
        local_dir: &Path,
        remote_dir: &str,
        app: &AppHandle,
        transfer_id: &str,
        files_completed: &mut u32,
        total_files: u32,
    ) -> Result<(), AppError> {
        let entries = std::fs::read_dir(local_dir)?;

        for entry in entries {
            let entry = entry?;
            let local_entry = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let remote_entry = format!("{}/{}", remote_dir, name);

            if local_entry.is_dir() {
                // Create remote directory
                sftp.mkdir(Path::new(&remote_entry), 0o755).ok();
                upload_dir(
                    sftp,
                    &local_entry,
                    &remote_entry,
                    app,
                    transfer_id,
                    files_completed,
                    total_files,
                )?;
            } else {
                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: local_entry.to_string_lossy().to_string(),
                        files_completed: *files_completed,
                        total_files,
                    },
                );

                // Upload file
                let mut local_file = File::open(&local_entry)?;
                let remote_file = sftp.create(Path::new(&remote_entry))?;
                let mut writer = std::io::BufWriter::new(remote_file);

                let mut buf = vec![0u8; CHUNK_SIZE];
                loop {
                    let n = local_file.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    writer.write_all(&buf[..n])?;
                }
                writer.flush()?;

                *files_completed += 1;

                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: local_entry.to_string_lossy().to_string(),
                        files_completed: *files_completed,
                        total_files,
                    },
                );
            }
        }

        Ok(())
    }

    upload_dir(
        sftp,
        Path::new(local_path),
        remote_path,
        app,
        transfer_id,
        &mut files_completed,
        total_files,
    )?;

    Ok(())
}
