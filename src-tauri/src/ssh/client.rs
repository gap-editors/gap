use std::net::TcpStream;
use std::os::unix::io::AsRawFd;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use ssh2::Session;
use tauri::AppHandle;
use tauri::Emitter;

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionKind {
    #[default]
    Ssh,
    Local,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfig {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: Option<String>,
    pub private_key_path: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub default_path: Option<String>,
    pub workspace_path: Option<String>,
    pub ssh_port: u16,
    pub connection_timeout: u32,
    pub use_agent: bool,
    pub save_password: bool,
    /// Defaults to SSH so connections saved by older versions keep working.
    #[serde(default)]
    pub kind: ConnectionKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub local_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionEvent {
    pub connection_id: String,
    pub status: String,
    pub error: Option<String>,
    pub connected_at: Option<String>,
    pub disconnected_at: Option<String>,
    pub current_path: Option<String>,
}

pub struct SSHSession {
    pub session: Session,
    pub sftp: ssh2::Sftp,
    _tcp: TcpStream,
    pub tcp_fd: i32, // Store the file descriptor for polling
}

// SAFETY: SSHSession is only ever accessed through a std::sync::Mutex,
// guaranteeing that the underlying libssh2 session is never used concurrently
// from multiple threads. libssh2 sessions are safe to use from different
// threads as long as they are not accessed simultaneously, which our Mutex
// ensures.
unsafe impl Send for SSHSession {}
unsafe impl Sync for SSHSession {}

pub struct SSHState {
    pub session: Mutex<Option<SSHSession>>,
    config: Mutex<Option<ConnectionConfig>>,
    cancel_token: AtomicBool,
    active_transfers: Mutex<Vec<String>>,
}

impl SSHState {
    pub fn new() -> Self {
        Self {
            session: Mutex::new(None),
            config: Mutex::new(None),
            cancel_token: AtomicBool::new(false),
            active_transfers: Mutex::new(Vec::new()),
        }
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancel_token.load(Ordering::Relaxed)
    }

    pub fn cancel(&self) {
        self.cancel_token.store(true, Ordering::Relaxed);
    }

    pub fn reset_cancel(&self) {
        self.cancel_token.store(false, Ordering::Relaxed);
    }

    pub fn with_session<F, R>(&self, f: F) -> Result<R, AppError>
    where
        F: FnOnce(&Session, &ssh2::Sftp) -> Result<R, AppError>,
    {
        let guard = self
            .session
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        let inner = guard.as_ref().ok_or(AppError::NotConnected)?;
        f(&inner.session, &inner.sftp)
    }

    pub fn get_config(&self) -> Result<Option<ConnectionConfig>, AppError> {
        let guard = self
            .config
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        Ok(guard.clone())
    }

    pub fn add_transfer(&self, id: String) -> Result<(), AppError> {
        let mut guard = self
            .active_transfers
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        guard.push(id);
        Ok(())
    }

    pub fn remove_transfer(&self, id: &str) -> Result<(), AppError> {
        let mut guard = self
            .active_transfers
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        guard.retain(|t| t != id);
        Ok(())
    }

    pub fn has_active_transfers(&self) -> Result<bool, AppError> {
        let guard = self
            .active_transfers
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        Ok(!guard.is_empty())
    }

    pub fn get_connection_info(&self) -> ConnectionInfo {
        if let Ok(guard) = self.config.lock() {
            if let Some(config) = guard.as_ref() {
                return ConnectionInfo {
                    host: config.host.clone(),
                    port: config.ssh_port,
                    username: config.username.clone(),
                };
            }
        }
        ConnectionInfo {
            host: String::new(),
            port: 22,
            username: String::new(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ConnectionInfo {
    pub host: String,
    pub port: u16,
    pub username: String,
}

fn emit_status(app: &AppHandle, event: ConnectionEvent) {
    let _ = app.emit("connection-status", event);
}

fn home_path(username: &str, default: Option<&str>) -> String {
    if let Some(p) = default {
        return p.to_string();
    }
    if username == "root" {
        "/root".to_string()
    } else {
        format!("/home/{}", username)
    }
}

fn now_timestamp() -> String {
    let dur = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    format!("{}", dur.as_secs())
}

/// True when the active connection is a local folder (no SSH session).
pub fn is_local_connection(state: &SSHState) -> Result<bool, AppError> {
    Ok(matches!(state.get_config()?, Some(c) if c.kind == ConnectionKind::Local))
}

/// Open a local folder connection: validates the folder, clears any previous
/// SSH session and reports a connected status so the whole UI switches to
/// local filesystem commands.
fn do_connect_local(
    app: &AppHandle,
    state: &SSHState,
    config: &ConnectionConfig,
) -> Result<(), AppError> {
    log::info!("Opening local folder connection {}", config.id);
    state.reset_cancel();

    // Drop any previous SSH session so file commands can never hit a stale server.
    {
        let mut guard = state
            .session
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(old) = guard.take() {
            drop(old.sftp);
            drop(old.session);
        }
    }

    emit_status(
        app,
        ConnectionEvent {
            connection_id: config.id.clone(),
            status: "connecting".to_string(),
            error: None,
            connected_at: None,
            disconnected_at: None,
            current_path: None,
        },
    );

    let raw = config
        .local_path
        .clone()
        .or_else(|| config.default_path.clone())
        .or_else(|| config.workspace_path.clone())
        .unwrap_or_else(|| crate::local_fs::ui_path(&crate::local_fs::home_dir()));
    let root = crate::local_fs::expand_tilde_path(&raw);

    if !root.is_dir() {
        let msg = format!("Folder not found: {}", raw);
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "error".to_string(),
                error: Some(msg.clone()),
                connected_at: None,
                disconnected_at: None,
                current_path: None,
            },
        );
        return Err(AppError::InvalidPath(msg));
    }

    let normalized = crate::local_fs::ui_path(&root);
    let mut stored = config.clone();
    stored.kind = ConnectionKind::Local;
    stored.local_path = Some(normalized.clone());
    stored.default_path = Some(normalized.clone());
    stored.workspace_path = Some(normalized.clone());
    if stored.host.is_empty() {
        stored.host = "localhost".to_string();
    }
    {
        let mut guard = state
            .config
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        *guard = Some(stored);
    }

    log::info!("Local folder ready: {}", normalized);
    emit_status(
        app,
        ConnectionEvent {
            connection_id: config.id.clone(),
            status: "connected".to_string(),
            error: None,
            connected_at: Some(now_timestamp()),
            disconnected_at: None,
            current_path: Some(normalized),
        },
    );
    Ok(())
}

pub fn do_connect(
    app: &AppHandle,
    state: &SSHState,
    config: &ConnectionConfig,
) -> Result<(), AppError> {
    if config.kind == ConnectionKind::Local {
        return do_connect_local(app, state, config);
    }

    log::info!("Starting connection to {}@{}:{}", config.username, config.host, config.ssh_port);
    state.reset_cancel();

    // Clean up previous session
    {
        let mut guard = state
            .session
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(old) = guard.take() {
            drop(old.sftp);
            drop(old.session);
        }
    }

    emit_status(
        app,
        ConnectionEvent {
            connection_id: config.id.clone(),
            status: "connecting".to_string(),
            error: None,
            connected_at: None,
            disconnected_at: None,
            current_path: None,
        },
    );

    if state.is_cancelled() {
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "disconnected".to_string(),
                error: None,
                connected_at: None,
                disconnected_at: Some(now_timestamp()),
                current_path: None,
            },
        );
        return Err(AppError::Cancelled);
    }

    let addr = format!("{}:{}", config.host, config.ssh_port);
    log::info!("Resolving address: {}", addr);
    let socket_addr: std::net::SocketAddr = addr.parse().map_err(|e: std::net::AddrParseError| {
        AppError::InvalidPath(format!("Invalid address: {}", e))
    })?;

    log::info!("Connecting to TCP socket...");
    let tcp = TcpStream::connect_timeout(&socket_addr, Duration::from_secs(config.connection_timeout as u64)).map_err(|e| {
        let msg = if e.kind() == std::io::ErrorKind::TimedOut {
            format!("Connection timed out: {} ({}s)", addr, config.connection_timeout)
        } else {
            format!("Network error: {}", e)
        };
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "error".to_string(),
                error: Some(msg.clone()),
                connected_at: None,
                disconnected_at: None,
                current_path: None,
            },
        );
        AppError::Connection(msg)
    })?;

    if state.is_cancelled() {
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "disconnected".to_string(),
                error: None,
                connected_at: None,
                disconnected_at: Some(now_timestamp()),
                current_path: None,
            },
        );
        return Err(AppError::Cancelled);
    }

    let tcp2 = tcp.try_clone().map_err(AppError::Io)?;
    let mut session = Session::new().map_err(|e| AppError::Ssh(e.to_string()))?;
    session.set_tcp_stream(tcp2);
    session.handshake().map_err(|e| {
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "error".to_string(),
                error: Some(format!("Handshake failed: {}", e)),
                connected_at: None,
                disconnected_at: None,
                current_path: None,
            },
        );
        AppError::Ssh(format!("Handshake failed: {}", e))
    })?;

    if state.is_cancelled() {
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "disconnected".to_string(),
                error: None,
                connected_at: None,
                disconnected_at: Some(now_timestamp()),
                current_path: None,
            },
        );
        return Err(AppError::Cancelled);
    }

    // Authenticate
    if let Some(ref pk_path) = config.private_key_path {
        let passphrase = config.private_key_passphrase.as_deref();
        session
            .userauth_pubkey_file(&config.username, None, Path::new(pk_path), passphrase)
            .map_err(|_| {
                emit_status(
                    app,
                    ConnectionEvent {
                        connection_id: config.id.clone(),
                        status: "error".to_string(),
                        error: Some("Authentication failed: check private key".to_string()),
                        connected_at: None,
                        disconnected_at: None,
                        current_path: None,
                    },
                );
                AppError::AuthFailed
            })?;
    } else if let Some(ref pwd) = config.password {
        session
            .userauth_password(&config.username, pwd)
            .map_err(|_| {
                emit_status(
                    app,
                    ConnectionEvent {
                        connection_id: config.id.clone(),
                        status: "error".to_string(),
                        error: Some("Authentication failed: check username and password".to_string()),
                        connected_at: None,
                        disconnected_at: None,
                        current_path: None,
                    },
                );
                AppError::AuthFailed
            })?;
    } else {
        return Err(AppError::Connection("No authentication method provided".to_string()));
    }

    if !session.authenticated() {
        return Err(AppError::AuthFailed);
    }

    if state.is_cancelled() {
        emit_status(
            app,
            ConnectionEvent {
                connection_id: config.id.clone(),
                status: "disconnected".to_string(),
                error: None,
                connected_at: None,
                disconnected_at: Some(now_timestamp()),
                current_path: None,
            },
        );
        return Err(AppError::Cancelled);
    }

    let sftp = session
        .sftp()
        .map_err(|e| AppError::Ssh(format!("SFTP init failed: {}", e)))?;

    // Get the TCP file descriptor for polling
    let tcp_fd = tcp.as_raw_fd();

    // Store session
    {
        let mut guard = state
            .session
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        *guard = Some(SSHSession {
            session,
            sftp,
            _tcp: tcp,
            tcp_fd,
        });
    }

    // Store config
    {
        let mut guard = state
            .config
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        *guard = Some(config.clone());
    }

    let hp = home_path(&config.username, config.default_path.as_deref());

    log::info!("Connection successful, emitting connected event");
    emit_status(
        app,
        ConnectionEvent {
            connection_id: config.id.clone(),
            status: "connected".to_string(),
            error: None,
            connected_at: Some(now_timestamp()),
            disconnected_at: None,
            current_path: Some(hp),
        },
    );

    Ok(())
}

pub fn do_disconnect(app: &AppHandle, state: &SSHState) -> Result<(), AppError> {
    state.cancel();

    let config_id;
    {
        let mut guard = state
            .session
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(old) = guard.take() {
            drop(old.sftp);
            drop(old.session);
        }
        let mut cfg = state
            .config
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        config_id = cfg.as_ref().map(|c| c.id.clone()).unwrap_or_default();
        // Forget the active connection so file commands fail with NotConnected
        // (local connections would otherwise keep serving the old folder).
        *cfg = None;
    }

    emit_status(
        app,
        ConnectionEvent {
            connection_id: config_id,
            status: "disconnected".to_string(),
            error: None,
            connected_at: None,
            disconnected_at: Some(now_timestamp()),
            current_path: None,
        },
    );

    state.reset_cancel();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_connection_json_defaults_to_ssh() {
        let json = r#"{"id":"c1","name":"Old","host":"h","port":0,"username":"u","password":null,"privateKeyPath":null,"privateKeyPassphrase":null,"defaultPath":null,"workspacePath":null,"sshPort":22,"connectionTimeout":30000,"useAgent":false,"savePassword":false}"#;
        let cfg: ConnectionConfig = serde_json::from_str(json).unwrap();
        assert_eq!(cfg.kind, ConnectionKind::Ssh);
        assert!(cfg.local_path.is_none());
    }

    #[test]
    fn local_connection_roundtrip_and_active_detection() {
        let cfg = ConnectionConfig {
            id: "l1".into(),
            name: "Folder".into(),
            host: "localhost".into(),
            port: 0,
            username: String::new(),
            password: None,
            private_key_path: None,
            private_key_passphrase: None,
            default_path: Some("/tmp".into()),
            workspace_path: Some("/tmp".into()),
            ssh_port: 22,
            connection_timeout: 30000,
            use_agent: false,
            save_password: false,
            kind: ConnectionKind::Local,
            local_path: Some("/tmp".into()),
        };
        let json = serde_json::to_string(&cfg).unwrap();
        assert!(json.contains("\"kind\":\"local\""));
        assert!(json.contains("\"localPath\":\"/tmp\""));
        let back: ConnectionConfig = serde_json::from_str(&json).unwrap();
        assert_eq!(back.kind, ConnectionKind::Local);

        let state = SSHState::new();
        assert!(!is_local_connection(&state).unwrap());
        *state.config.lock().unwrap() = Some(back);
        assert!(is_local_connection(&state).unwrap());
        // do_disconnect clears the config, so a disconnected local session is not active.
        *state.config.lock().unwrap() = None;
        assert!(!is_local_connection(&state).unwrap());
    }
}
