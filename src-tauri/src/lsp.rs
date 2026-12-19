//! Optional external Language Server Protocol processes.
//!
//! Gap speaks JSON-RPC over stdio with a user-configured language server
//! (clangd, typescript-language-server, pyright, rust-analyzer, gopls, ...).
//! Processes are spawned for local folders only; the frontend bridges
//! diagnostics, hover, completion and go-to-definition into Monaco.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::error::AppError;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspMessageEvent {
    pub id: String,
    pub message: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspExitEvent {
    pub id: String,
}

struct LspProcess {
    stdin: Arc<Mutex<ChildStdin>>,
    child: Arc<Mutex<Child>>,
}

pub struct LspManager {
    processes: Mutex<HashMap<String, LspProcess>>,
}

impl LspManager {
    pub fn new() -> Self {
        Self {
            processes: Mutex::new(HashMap::new()),
        }
    }

    pub fn start(
        &self,
        id: String,
        command: &str,
        args: &[String],
        cwd: Option<String>,
        on_message: impl Fn(String) + Send + 'static,
        on_exit: impl Fn() + Send + 'static,
    ) -> Result<(), AppError> {
        let command = command.trim();
        if command.is_empty() {
            return Err(AppError::InvalidPath(
                "Language server command is empty".to_string(),
            ));
        }

        let mut cmd = Command::new(command);
        cmd.args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        if let Some(cwd) = cwd.filter(|c| !c.trim().is_empty()) {
            let path = crate::local_fs::expand_tilde_path(&cwd);
            if path.is_dir() {
                cmd.current_dir(path);
            }
        }

        let mut child = cmd.spawn().map_err(|e| {
            AppError::Connection(format!(
                "Failed to start language server '{}': {}",
                command, e
            ))
        })?;

        let stdin = child.stdin.take().ok_or_else(|| {
            AppError::Connection("Language server stdin unavailable".to_string())
        })?;
        let stdout = child.stdout.take().ok_or_else(|| {
            AppError::Connection("Language server stdout unavailable".to_string())
        })?;
        let stderr = child.stderr.take().ok_or_else(|| {
            AppError::Connection("Language server stderr unavailable".to_string())
        })?;

        // stdout reader: Content-Length framed JSON-RPC -> frontend events.
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                match read_lsp_message(&mut reader) {
                    Ok(Some(message)) => on_message(message),
                    Ok(None) => break,
                    Err(e) => {
                        log::debug!("LSP stdout closed: {}", e);
                        break;
                    }
                }
            }
            on_exit();
        });

        // Drain stderr so a chatty server can never block on a full pipe.
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut line = String::new();
            loop {
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        log::debug!("LSP stderr: {}", line.trim_end());
                        line.clear();
                    }
                }
            }
        });

        let mut processes = self
            .processes
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        if let Some(old) = processes.insert(
            id,
            LspProcess {
                stdin: Arc::new(Mutex::new(stdin)),
                child: Arc::new(Mutex::new(child)),
            },
        ) {
            if let Ok(mut old_child) = old.child.lock() {
                let _ = old_child.kill();
                let _ = old_child.wait();
            }
        }
        Ok(())
    }

    pub fn send(&self, id: &str, message: &str) -> Result<(), AppError> {
        let processes = self
            .processes
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        let process = processes
            .get(id)
            .ok_or_else(|| AppError::Connection("Language server is not running".to_string()))?;
        let mut stdin = process
            .stdin
            .lock()
            .map_err(|e| AppError::Connection(e.to_string()))?;
        write!(
            stdin,
            "Content-Length: {}\r\n\r\n{}",
            message.len(),
            message
        )
        .and_then(|_| stdin.flush())
        .map_err(|e| AppError::Connection(format!("Failed to write to language server: {}", e)))
    }

    pub fn stop(&self, id: &str) {
        let process = self
            .processes
            .lock()
            .ok()
            .and_then(|mut map| map.remove(id));
        if let Some(process) = process {
            if let Ok(mut child) = process.child.lock() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for LspManager {
    fn drop(&mut self) {
        if let Ok(mut processes) = self.processes.lock() {
            for (_, process) in processes.drain() {
                if let Ok(mut child) = process.child.lock() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        }
    }
}

fn read_lsp_message<R: BufRead>(reader: &mut R) -> std::io::Result<Option<String>> {
    let mut content_length: Option<usize> = None;
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            return Ok(None);
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some(rest) = trimmed.strip_prefix("Content-Length:") {
            content_length = rest.trim().parse::<usize>().ok();
        }
    }

    let len = content_length.ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::InvalidData, "Missing Content-Length")
    })?;
    if len > 64 * 1024 * 1024 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "LSP message too large",
        ));
    }
    let mut buf = vec![0u8; len];
    reader.read_exact(&mut buf)?;
    Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
}

/// Spawn a language server and forward its messages/exit through Tauri events.
pub fn start_lsp(
    app: AppHandle,
    manager: Arc<LspManager>,
    id: String,
    command: String,
    args: Vec<String>,
    cwd: Option<String>,
) -> Result<(), AppError> {
    manager.stop(&id);
    let message_app = app.clone();
    let exit_app = app;
    let message_id = id.clone();
    let exit_id = id.clone();
    manager.start(
        id,
        &command,
        &args,
        cwd,
        move |message| {
            let _ = message_app.emit(
                "lsp-message",
                LspMessageEvent {
                    id: message_id.clone(),
                    message,
                },
            );
        },
        move || {
            let _ = exit_app.emit("lsp-exit", LspExitEvent { id: exit_id.clone() });
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    #[test]
    fn spawns_lsp_process_and_exchanges_framed_messages() {
        // The mock server is a tiny Node script; skip when node is unavailable.
        if Command::new("node").arg("--version").output().is_err() {
            return;
        }

        let dir = std::env::temp_dir().join(format!(
            "gap-lsp-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let script = dir.join("mock-lsp.cjs");
        std::fs::write(
            &script,
            r#"
let buffer = Buffer.alloc(0);
function send(obj) {
  const json = JSON.stringify(obj);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(json) + '\r\n\r\n' + json);
}
function handle(msg) {
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { capabilities: { hoverProvider: true } } });
  } else if (msg.method === 'textDocument/hover') {
    send({ jsonrpc: '2.0', id: msg.id, result: { contents: { kind: 'markdown', value: 'Mock hover' } } });
  } else if (msg.id !== undefined) {
    send({ jsonrpc: '2.0', id: msg.id, result: null });
  }
}
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) break;
    const header = buffer.slice(0, headerEnd).toString();
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) { buffer = buffer.slice(headerEnd + 4); continue; }
    const len = Number(match[1]);
    if (buffer.length < headerEnd + 4 + len) break;
    const body = buffer.slice(headerEnd + 4, headerEnd + 4 + len).toString();
    buffer = buffer.slice(headerEnd + 4 + len);
    handle(JSON.parse(body));
  }
});
process.stdin.on('end', () => process.exit(0));
"#,
        )
        .unwrap();

        let manager = LspManager::new();
        assert!(
            manager
                .start(
                    "bad".into(),
                    "/definitely/not/a/real-lsp-binary",
                    &[],
                    None,
                    |_| {},
                    || {},
                )
                .is_err(),
            "missing binary should surface a spawn error"
        );

        let (msg_tx, msg_rx) = mpsc::channel::<String>();
        let (exit_tx, exit_rx) = mpsc::channel::<()>();

        manager
            .start(
                "test".into(),
                "node",
                &[script.to_string_lossy().to_string()],
                Some(dir.to_string_lossy().to_string()),
                move |message| {
                    let _ = msg_tx.send(message);
                },
                move || {
                    let _ = exit_tx.send(());
                },
            )
            .expect("spawn mock lsp");

        manager
            .send(
                "test",
                r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#,
            )
            .unwrap();
        let response = msg_rx.recv_timeout(Duration::from_secs(8)).expect("initialize response");
        assert!(response.contains("\"capabilities\""), "response: {}", response);

        manager
            .send(
                "test",
                r#"{"jsonrpc":"2.0","id":2,"method":"textDocument/hover","params":{"textDocument":{"uri":"file:///x"},"position":{"line":0,"character":0}}}"#,
            )
            .unwrap();
        let hover = msg_rx.recv_timeout(Duration::from_secs(8)).expect("hover response");
        assert!(hover.contains("Mock hover"), "hover: {}", hover);

        manager.stop("test");
        let exited = exit_rx.recv_timeout(Duration::from_secs(4));
        assert!(exited.is_ok(), "lsp exit callback should fire after stop");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
