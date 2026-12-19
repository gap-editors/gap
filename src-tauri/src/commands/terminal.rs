use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::RwLock;

use tauri::{AppHandle, Emitter, State};

use crate::error::AppError;
use crate::ssh::client::is_local_connection;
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

    // Local folder connections get a native PTY shell instead of an SSH channel.
    let local_cwd: Option<std::path::PathBuf> = if is_local_connection(&ssh)? {
        let raw = ssh
            .get_config()?
            .and_then(|c| c.local_path.or(c.workspace_path).or(c.default_path))
            .unwrap_or_default();
        Some(crate::local_fs::expand_tilde_path(&raw))
    } else {
        None
    };

    #[cfg(all(unix, not(target_os = "android")))]
    let sid_clone = sid.clone();
    tokio::task::spawn_blocking(move || -> Result<String, AppError> {
        if let Some(cwd) = local_cwd {
            // Android has no desktop shell/PTY; the mobile app only edits local
            // files through the filesystem commands.
            #[cfg(all(unix, not(target_os = "android")))]
            {
                let (write_tx, write_rx) = std::sync::mpsc::sync_channel::<TerminalMessage>(256);
                {
                    let mut shells = shell_manager
                        .shells
                        .write()
                        .map_err(|e| AppError::Connection(e.to_string()))?;
                    shells.insert(sid_clone.clone(), ShellSession { write_tx });
                }

                let out_app = app.clone();
                let close_app = app.clone();
                let out_sid = sid_clone.clone();
                let close_sid = sid_clone.clone();
                let cleanup_manager = shell_manager.clone();
                let cleanup_sid = sid_clone.clone();
                let spawn_result = spawn_local_pty(
                    cols,
                    rows,
                    cwd,
                    write_rx,
                    move |data| {
                        let _ = out_app.emit(
                            "shell-output",
                            serde_json::json!({
                                "shell_id": out_sid,
                                "data": base64::Engine::encode(
                                    &base64::engine::general_purpose::STANDARD,
                                    &data
                                ),
                            }),
                        );
                    },
                    move || {
                        let _ = close_app.emit(
                            "shell-closed",
                            serde_json::json!({ "shell_id": close_sid }),
                        );
                    },
                    move || {
                        if let Ok(mut shells) = cleanup_manager.shells.write() {
                            shells.remove(&cleanup_sid);
                        }
                    },
                );
                if let Err(e) = spawn_result {
                    if let Ok(mut shells) = shell_manager.shells.write() {
                        shells.remove(&sid_clone);
                    }
                    return Err(e);
                }
                return Ok(sid_clone);
            }

            #[cfg(any(not(unix), target_os = "android"))]
            {
                let _ = cwd;
                return Err(AppError::Connection(
                    "Local terminal is only supported on desktop Unix platforms".to_string(),
                ));
            }
        }

        // Create the shell channel
        let channel = ssh.with_session(|session, _sftp| {
            // 启用 SSH keepalive，每 30 秒发送一次心跳
            // 这防止服务器因为空闲而断开连接
            session.set_keepalive(true, 30);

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
            let mut fast_poll_counter = 0;
            let mut consecutive_errors = 0u32;
            const MAX_CONSECUTIVE_ERRORS: u32 = 10;

            log::info!("Shell {} started", read_sid);

            while running {
                // 1. 首先检查 session 是否仍然有效
                {
                    let guard = ssh_ref.session.lock().unwrap();
                    if guard.is_none() {
                        log::info!("Shell {}: Session closed, exiting", read_sid);
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        break;
                    }
                }

                // 2. 处理所有已到达的用户输入（非阻塞）
                while let Ok(msg) = write_rx.try_recv() {
                    // 获取锁并处理消息
                    let guard = ssh_ref.session.lock().unwrap();
                    if guard.is_none() {
                        log::info!("Shell {}: Session closed during message handling", read_sid);
                        drop(guard);
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        running = false;
                        break;
                    }

                    match msg {
                        TerminalMessage::Data(data) => {
                            if let Err(e) = channel.write_all(&data) {
                                log::warn!("Shell {}: Write error: {:?}", read_sid, e);
                            }
                            let _ = channel.flush();
                            // 打字时进入高频轮询模式
                            fast_poll_counter = 50;
                        }
                        TerminalMessage::Resize(cols, rows) => {
                            if let Err(e) = channel.request_pty_size(cols, rows, None, None) {
                                log::warn!("Shell {}: Resize error: {:?}", read_sid, e);
                            }
                        }
                        TerminalMessage::Close => {
                            log::info!("Shell {}: Close requested", read_sid);
                            let _ = channel.close();
                            running = false;
                            break;
                        }
                    }
                }

                if !running {
                    break;
                }

                // 3. 尝试从 SSH 远端读取数据（非阻塞机制）
                let read_result = {
                    let guard = ssh_ref.session.lock().unwrap();
                    if let Some(inner) = guard.as_ref() {
                        // 设为非阻塞模式
                        inner.session.set_blocking(false);
                        let result = channel.read(&mut buf);
                        // 切回阻塞模式
                        inner.session.set_blocking(true);
                        result
                    } else {
                        // Session 已关闭
                        log::info!("Shell {}: Session closed before read", read_sid);
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        break;
                    }
                };

                match read_result {
                    Ok(0) => {
                        // EOF - 远端关闭了连接
                        log::info!("Shell {}: EOF received, remote closed", read_sid);
                        let _ = read_app.emit("shell-closed", serde_json::json!({
                            "shell_id": read_sid,
                        }));
                        break;
                    }
                    Ok(n) => {
                        // 成功读取数据
                        consecutive_errors = 0; // 重置错误计数
                        let _ = read_app.emit("shell-output", serde_json::json!({
                            "shell_id": read_sid,
                            "data": base64::Engine::encode(
                                &base64::engine::general_purpose::STANDARD,
                                &buf[..n]
                            ),
                        }));
                        // 有输出时保持高频轮询
                        fast_poll_counter = 50;
                        continue;
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        // 无数据可读，这是正常情况
                        consecutive_errors = 0;

                        // 动态调整等待超时
                        let timeout = if fast_poll_counter > 0 {
                            fast_poll_counter -= 1;
                            1 // 高频模式：1ms
                        } else {
                            10 // 空闲模式：10ms
                        };

                        // 等待用户输入或超时
                        match write_rx.recv_timeout(std::time::Duration::from_millis(timeout)) {
                            Ok(msg) => {
                                // 有用户输入，立即处理
                                let guard = ssh_ref.session.lock().unwrap();
                                if guard.is_none() {
                                    log::info!("Shell {}: Session closed", read_sid);
                                    let _ = read_app.emit("shell-closed", serde_json::json!({
                                        "shell_id": read_sid,
                                    }));
                                    break;
                                }

                                match msg {
                                    TerminalMessage::Data(data) => {
                                        if let Err(e) = channel.write_all(&data) {
                                            log::warn!("Shell {}: Write error: {:?}", read_sid, e);
                                        }
                                        let _ = channel.flush();
                                        fast_poll_counter = 50;
                                    }
                                    TerminalMessage::Resize(cols, rows) => {
                                        let _ = channel.request_pty_size(cols, rows, None, None);
                                    }
                                    TerminalMessage::Close => {
                                        log::info!("Shell {}: Close requested", read_sid);
                                        let _ = channel.close();
                                        running = false;
                                    }
                                }
                            }
                            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                                // 超时正常，继续循环
                            }
                            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                                // 发送端已断开
                                log::info!("Shell {}: Channel disconnected", read_sid);
                                let _ = read_app.emit("shell-closed", serde_json::json!({
                                    "shell_id": read_sid,
                                }));
                                break;
                            }
                        }
                    }
                    Err(e) => {
                        // 其他错误
                        consecutive_errors += 1;
                        log::warn!(
                            "Shell {}: Read error ({} consecutive): {:?}",
                            read_sid,
                            consecutive_errors,
                            e
                        );

                        // 如果连续错误太多，认为连接已断开
                        if consecutive_errors >= MAX_CONSECUTIVE_ERRORS {
                            log::error!(
                                "Shell {}: Too many consecutive errors, closing",
                                read_sid
                            );
                            let _ = read_app.emit("shell-closed", serde_json::json!({
                                "shell_id": read_sid,
                            }));
                            break;
                        }

                        // 短暂等待后重试
                        std::thread::sleep(std::time::Duration::from_millis(50));
                    }
                }
            }

            // 清理
            log::info!("Shell {}: Cleaning up", read_sid);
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

/// Spawn an interactive shell attached to a fresh PTY (local folder mode).
/// Output is delivered through `on_output`; `on_closed` fires once when the
/// shell ends and `on_cleanup` removes the session from the manager.
#[cfg(all(unix, not(target_os = "android")))]
fn spawn_local_pty(
    cols: u32,
    rows: u32,
    cwd: std::path::PathBuf,
    write_rx: std::sync::mpsc::Receiver<TerminalMessage>,
    on_output: impl Fn(Vec<u8>) + Send + 'static,
    on_closed: impl Fn() + Send + 'static,
    on_cleanup: impl Fn() + Send + 'static,
) -> Result<(), AppError> {
    use std::fs::File;
    use std::os::unix::io::{AsRawFd, FromRawFd};
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};

    let default_shell = if cfg!(target_os = "macos") { "/bin/zsh" } else { "/bin/bash" };
    let shell = std::env::var("SHELL")
        .ok()
        .filter(|s| !s.trim().is_empty() && std::path::Path::new(s).exists())
        .unwrap_or_else(|| default_shell.to_string());

    let mut master_fd: libc::c_int = -1;
    let mut slave_fd: libc::c_int = -1;
    let mut winsize = libc::winsize {
        ws_row: rows.max(1) as u16,
        ws_col: cols.max(1) as u16,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    let rc = unsafe {
        libc::openpty(
            &mut master_fd,
            &mut slave_fd,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut winsize,
        )
    };
    if rc != 0 || master_fd < 0 || slave_fd < 0 {
        return Err(AppError::Io(std::io::Error::last_os_error()));
    }
    // Take ownership immediately so the descriptors cannot leak on early returns.
    let master_file = unsafe { File::from_raw_fd(master_fd) };
    let slave_file = unsafe { File::from_raw_fd(slave_fd) };
    let writer_file = master_file.try_clone().map_err(AppError::Io)?;

    let stdin = slave_file.try_clone().map_err(AppError::Io)?;
    let stdout = slave_file.try_clone().map_err(AppError::Io)?;
    let stderr = slave_file.try_clone().map_err(AppError::Io)?;

    let mut cmd = Command::new(&shell);
    cmd.arg("-l")
        .current_dir(&cwd)
        .stdin(Stdio::from(stdin))
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr))
        .env("TERM", "xterm-256color")
        .env("COLORTERM", "truecolor");

    // Start a new session and adopt the PTY as the controlling terminal.
    unsafe {
        cmd.pre_exec(|| {
            if libc::setsid() == -1 {
                return Err(std::io::Error::last_os_error());
            }
            let _ = libc::ioctl(0, libc::TIOCSCTTY as _, 0);
            Ok(())
        });
    }

    let mut child = cmd.spawn().map_err(AppError::Io)?;
    // The parent must not keep the slave side open, otherwise EOF never arrives.
    drop(slave_file);

    // Reader thread: PTY master -> shell-output events.
    let mut reader = master_file;
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => on_output(buf[..n].to_vec()),
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }
        on_closed();
        on_cleanup();
    });

    // Input thread: keyboard input / resize / close -> PTY master.
    std::thread::spawn(move || {
        let mut writer = writer_file;
        let fd = writer.as_raw_fd();
        loop {
            match write_rx.recv_timeout(std::time::Duration::from_millis(250)) {
                Ok(TerminalMessage::Data(data)) => {
                    if writer.write_all(&data).is_err() {
                        break;
                    }
                    let _ = writer.flush();
                }
                Ok(TerminalMessage::Resize(cols, rows)) => {
                    let ws = libc::winsize {
                        ws_row: rows.max(1) as u16,
                        ws_col: cols.max(1) as u16,
                        ws_xpixel: 0,
                        ws_ypixel: 0,
                    };
                    unsafe {
                        libc::ioctl(fd, libc::TIOCSWINSZ, &ws);
                    }
                }
                Ok(TerminalMessage::Close) => {
                    let _ = child.kill();
                    break;
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                    if let Ok(Some(_)) = child.try_wait() {
                        break;
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        let _ = child.wait();
        drop(writer);
    });

    Ok(())
}

#[cfg(all(test, unix, not(target_os = "android")))]
mod local_pty_tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc::{channel, sync_channel};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    fn wait_until(timeout: Duration, mut predicate: impl FnMut() -> bool) -> bool {
        let start = Instant::now();
        while start.elapsed() < timeout {
            if predicate() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        predicate()
    }

    #[test]
    fn local_pty_runs_commands_and_closes() {
        let output = Arc::new(Mutex::new(Vec::<u8>::new()));
        let closed = Arc::new(AtomicBool::new(false));
        let cleaned = Arc::new(AtomicBool::new(false));
        let (write_tx, write_rx) = sync_channel::<TerminalMessage>(16);

        let out_sink = output.clone();
        let closed_flag = closed.clone();
        let cleaned_flag = cleaned.clone();

        spawn_local_pty(
            80,
            24,
            std::env::temp_dir(),
            write_rx,
            move |data| out_sink.lock().unwrap().extend_from_slice(&data),
            move || closed_flag.store(true, Ordering::SeqCst),
            move || cleaned_flag.store(true, Ordering::SeqCst),
        )
        .expect("local pty should start");

        write_tx
            .try_send(TerminalMessage::Data(b"echo GAP_PTY_READY\n".to_vec()))
            .unwrap();

        let saw_marker = wait_until(Duration::from_secs(8), || {
            String::from_utf8_lossy(&output.lock().unwrap()).contains("GAP_PTY_READY")
        });
        assert!(saw_marker, "shell output: {:?}", String::from_utf8_lossy(&output.lock().unwrap()));

        // Resize must not crash or close the shell.
        write_tx.try_send(TerminalMessage::Resize(120, 40)).unwrap();
        write_tx
            .try_send(TerminalMessage::Data(b"echo GAP_AFTER_RESIZE\n".to_vec()))
            .unwrap();
        let after_resize = wait_until(Duration::from_secs(8), || {
            String::from_utf8_lossy(&output.lock().unwrap()).contains("GAP_AFTER_RESIZE")
        });
        assert!(after_resize);

        write_tx.try_send(TerminalMessage::Close).unwrap();
        let closed_ok = wait_until(Duration::from_secs(8), || closed.load(Ordering::SeqCst));
        assert!(closed_ok, "shell-closed should fire after close");
        let cleaned_ok = wait_until(Duration::from_secs(4), || cleaned.load(Ordering::SeqCst));
        assert!(cleaned_ok, "session cleanup should run");
        let _ = channel::<()>();
    }
}
