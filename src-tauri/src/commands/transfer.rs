use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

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
    pub bytes_transferred: u64,
    pub total_bytes: u64,
}

#[tauri::command]
pub async fn upload_file(
    app: AppHandle,
    state: State<'_, AppState>,
    local_path: String,
    remote_path: String,
    transfer_id: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();

    // Get local file size first
    let local = Path::new(&local_path).to_path_buf();
    let file_size = std::fs::metadata(&local)
        .map_err(AppError::Io)?
        .len();

    let tid = transfer_id.clone();
    ssh.add_transfer(tid.clone())?;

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
    transfer_id: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();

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

#[tauri::command]
pub async fn download_via_scp(
    app: AppHandle,
    state: State<'_, AppState>,
    remote_path: String,
    local_path: String,
    is_directory: bool,
    transfer_id: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();

    let tid = transfer_id.clone();
    ssh.add_transfer(tid.clone())?;

    let tid_inner = transfer_id.clone();
    let tid_for_cleanup = transfer_id.clone();
    let app_inner = app.clone();
    let ssh_for_cleanup = ssh.clone();

    tokio::task::spawn_blocking(move || {
        let result = do_scp_download(&ssh, &app_inner, &remote_path, &local_path, is_directory, &tid_inner);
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
            bytes_transferred: 0,
            total_bytes: 0,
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
    let file_size = sftp.stat(remote)?.size.unwrap_or(0);
    let mut remote_file = sftp.open(remote)?;
    let mut local_file = File::create(local_path)?;

    let mut transferred: u64 = 0;
    let mut buf = vec![0u8; CHUNK_SIZE];
    loop {
        let n = remote_file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        local_file.write_all(&buf[..n])?;
        transferred += n as u64;

        // Emit progress every 64KB
        if transferred % (64 * 1024) < CHUNK_SIZE as u64 {
            let _ = app.emit(
                "scp-progress",
                ScpProgress {
                    transfer_id: transfer_id.to_string(),
                    current_file: remote_path.to_string(),
                    files_completed: 0,
                    total_files: 1,
                    bytes_transferred: transferred,
                    total_bytes: file_size,
                },
            );
        }
    }

    local_file.flush()?;

    // Final progress with full byte count
    let _ = app.emit(
        "scp-progress",
        ScpProgress {
            transfer_id: transfer_id.to_string(),
            current_file: remote_path.to_string(),
            files_completed: 1,
            total_files: 1,
            bytes_transferred: transferred,
            total_bytes: file_size,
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

    fn count_files(sftp: &ssh2::Sftp, path: &str) -> Result<(u32, u64), AppError> {
        let entries = sftp.readdir(Path::new(path))?;
        let mut count = 0u32;
        let mut total_size = 0u64;
        for (entry_path, stat) in entries {
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name == "." || name == ".." {
                continue;
            }
            if stat.is_dir() {
                let (c, s) = count_files(sftp, &entry_path.to_string_lossy())?;
                count += c;
                total_size += s;
            } else {
                count += 1;
                total_size += stat.size.unwrap_or(0);
            }
        }
        Ok((count, total_size))
    }

    let (total_files, total_bytes) = count_files(&sftp, remote_path).unwrap_or((1, 0));

    std::fs::create_dir_all(local_path)?;

    let mut files_completed: u32 = 0;
    let mut bytes_transferred: u64 = 0;

    fn download_dir(
        sftp: &ssh2::Sftp,
        remote_dir: &str,
        local_dir: &str,
        app: &AppHandle,
        transfer_id: &str,
        files_completed: &mut u32,
        total_files: u32,
        bytes_transferred: &mut u64,
        total_bytes: u64,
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
                    &remote_entry,
                    &local_entry,
                    app,
                    transfer_id,
                    files_completed,
                    total_files,
                    bytes_transferred,
                    total_bytes,
                )?;
            } else {
                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: remote_entry.clone(),
                        files_completed: *files_completed,
                        total_files,
                        bytes_transferred: *bytes_transferred,
                        total_bytes,
                    },
                );

                let mut remote_file = sftp.open(Path::new(&remote_entry))?;
                let mut local_file = File::create(&local_entry)?;

                let mut buf = vec![0u8; CHUNK_SIZE];
                let mut file_bytes: u64 = 0;
                loop {
                    let n = remote_file.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    local_file.write_all(&buf[..n])?;
                    file_bytes += n as u64;
                }
                local_file.flush()?;

                *files_completed += 1;
                *bytes_transferred += file_bytes;

                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: remote_entry,
                        files_completed: *files_completed,
                        total_files,
                        bytes_transferred: *bytes_transferred,
                        total_bytes,
                    },
                );
            }
        }

        Ok(())
    }

    download_dir(
        &sftp,
        remote_path,
        local_path,
        app,
        transfer_id,
        &mut files_completed,
        total_files,
        &mut bytes_transferred,
        total_bytes,
    )?;

    Ok(())
}

#[tauri::command]
pub async fn upload_via_sftp(
    app: AppHandle,
    state: State<'_, AppState>,
    local_path: String,
    remote_path: String,
    is_directory: bool,
    transfer_id: String,
) -> Result<String, AppError> {
    let ssh = state.ssh.clone();

    let tid = transfer_id.clone();
    ssh.add_transfer(tid.clone())?;

    let tid_inner = transfer_id.clone();
    let tid_for_cleanup = transfer_id.clone();
    let app_inner = app.clone();
    let ssh_for_cleanup = ssh.clone();

    tokio::task::spawn_blocking(move || {
        let result = do_sftp_upload(&ssh, &app_inner, &local_path, &remote_path, is_directory, &tid_inner);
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

        let _ = app.emit(
            "scp-progress",
            ScpProgress {
                transfer_id: transfer_id.to_string(),
                current_file: local_path.to_string(),
                files_completed: 0,
                total_files: 1,
                bytes_transferred: 0,
                total_bytes: 0,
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
    let file_size = std::fs::metadata(local_path).map(|m| m.len()).unwrap_or(0);
    let mut local_file = File::open(local_path)?;
    let remote_file = sftp.create(Path::new(remote_path))?;
    let mut writer = std::io::BufWriter::new(remote_file);

    let mut transferred: u64 = 0;
    let mut buf = vec![0u8; CHUNK_SIZE];
    loop {
        let n = local_file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        writer.write_all(&buf[..n])?;
        transferred += n as u64;

        // Emit progress every 64KB
        if transferred % (64 * 1024) < CHUNK_SIZE as u64 {
            let _ = app.emit(
                "scp-progress",
                ScpProgress {
                    transfer_id: transfer_id.to_string(),
                    current_file: local_path.to_string(),
                    files_completed: 0,
                    total_files: 1,
                    bytes_transferred: transferred,
                    total_bytes: file_size,
                },
            );
        }
    }

    writer.flush()?;

    // Final progress with full byte count
    let _ = app.emit(
        "scp-progress",
        ScpProgress {
            transfer_id: transfer_id.to_string(),
            current_file: local_path.to_string(),
            files_completed: 1,
            total_files: 1,
            bytes_transferred: transferred,
            total_bytes: file_size,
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
    fn count_local_files(path: &Path) -> (u32, u64) {
        if path.is_file() {
            let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
            return (1, size);
        }
        let mut count = 0u32;
        let mut total_size = 0u64;
        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                let (c, s) = count_local_files(&entry.path());
                count += c;
                total_size += s;
            }
        }
        (count, total_size)
    }

    let (total_files, total_bytes) = count_local_files(Path::new(local_path));

    sftp.mkdir(Path::new(remote_path), 0o755).ok();

    let mut files_completed: u32 = 0;
    let mut bytes_transferred: u64 = 0;

    fn upload_dir(
        sftp: &ssh2::Sftp,
        local_dir: &Path,
        remote_dir: &str,
        app: &AppHandle,
        transfer_id: &str,
        files_completed: &mut u32,
        total_files: u32,
        bytes_transferred: &mut u64,
        total_bytes: u64,
    ) -> Result<(), AppError> {
        let entries = std::fs::read_dir(local_dir)?;

        for entry in entries {
            let entry = entry?;
            let local_entry = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let remote_entry = format!("{}/{}", remote_dir, name);

            if local_entry.is_dir() {
                sftp.mkdir(Path::new(&remote_entry), 0o755).ok();
                upload_dir(
                    sftp,
                    &local_entry,
                    &remote_entry,
                    app,
                    transfer_id,
                    files_completed,
                    total_files,
                    bytes_transferred,
                    total_bytes,
                )?;
            } else {
                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: local_entry.to_string_lossy().to_string(),
                        files_completed: *files_completed,
                        total_files,
                        bytes_transferred: *bytes_transferred,
                        total_bytes,
                    },
                );

                let mut local_file = File::open(&local_entry)?;
                let remote_file = sftp.create(Path::new(&remote_entry))?;
                let mut writer = std::io::BufWriter::new(remote_file);

                let mut buf = vec![0u8; CHUNK_SIZE];
                let mut file_bytes: u64 = 0;
                loop {
                    let n = local_file.read(&mut buf)?;
                    if n == 0 {
                        break;
                    }
                    writer.write_all(&buf[..n])?;
                    file_bytes += n as u64;
                }
                writer.flush()?;

                *files_completed += 1;
                *bytes_transferred += file_bytes;

                let _ = app.emit(
                    "scp-progress",
                    ScpProgress {
                        transfer_id: transfer_id.to_string(),
                        current_file: local_entry.to_string_lossy().to_string(),
                        files_completed: *files_completed,
                        total_files,
                        bytes_transferred: *bytes_transferred,
                        total_bytes,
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
        &mut bytes_transferred,
        total_bytes,
    )?;

    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalPathInfo {
    pub path: String,
    pub is_dir: bool,
}

/// Check local paths to determine if each is a file or directory.
/// Used for drag-and-drop upload to correctly set isDirectory.
#[tauri::command]
pub fn check_local_paths(paths: Vec<String>) -> Vec<LocalPathInfo> {
    paths
        .into_iter()
        .map(|p| {
            let is_dir = Path::new(&p).is_dir();
            LocalPathInfo { path: p, is_dir }
        })
        .collect()
}
