//! Optional external Language Server Protocol processes.
//!
//! Gap speaks JSON-RPC over stdio with a user-configured language server
//! (clangd, typescript-language-server, pyright, rust-analyzer, gopls, ...).
//! Processes are spawned for local folders only; the frontend bridges
//! diagnostics, hover, completion and go-to-definition into Monaco.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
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
    /// Temporary directory holding generated fallback compile_flags.txt (clangd only).
    fallback_dir: Option<PathBuf>,
}

fn terminate_process(process: LspProcess) {
    if let Ok(mut child) = process.child.lock() {
        let _ = child.kill();
        let _ = child.wait();
    }
    if let Some(dir) = process.fallback_dir {
        let _ = std::fs::remove_dir_all(dir);
    }
}

fn is_clangd_command(command: &str) -> bool {
    let name = Path::new(command)
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    name == "clangd" || name.starts_with("clangd-") || name.starts_with("clangd.")
}

fn has_existing_compilation_config(root: &Path) -> bool {
    root.ancestors().any(|dir| {
        dir.join("compile_commands.json").exists()
            || dir.join("compile_flags.txt").exists()
            || dir.join(".clangd").exists()
    })
}

/// Fallback flags for C/C++ projects without a compile_commands.json/.clangd.
/// Adds workspace include/root/src so quoted project headers resolve.
fn clangd_fallback_flags(root: &Path) -> Option<String> {
    let root_str = root.to_str()?;
    if root_str.contains(['\n', '\r']) {
        return None;
    }
    let push_flag = |flags: &mut String, path: &Path| {
        if let Some(path) = path.to_str() {
            if !path.contains(['\n', '\r']) {
                flags.push_str("-I\n");
                flags.push_str(path);
                flags.push('\n');
            }
        }
    };
    let mut flags = String::new();
    let include = root.join("include");
    if include.is_dir() {
        push_flag(&mut flags, &include);
    }
    push_flag(&mut flags, root);
    let src = root.join("src");
    if src.is_dir() {
        push_flag(&mut flags, &src);
    }
    Some(flags)
}

fn needs_clangd_fallback(command: &str, args: &[String], cwd: Option<&Path>) -> bool {
    let Some(root) = cwd else {
        return false;
    };
    if !is_clangd_command(command) || !root.is_dir() {
        return false;
    }
    if args.iter().any(|arg| {
        arg == "--compile-commands-dir"
            || arg.starts_with("--compile-commands-dir=")
            || arg == "--check"
            || arg.starts_with("--check=")
    }) {
        return false;
    }
    !has_existing_compilation_config(root)
}

fn create_clangd_fallback_dir(root: &Path) -> Option<PathBuf> {
    let flags = clangd_fallback_flags(root)?;
    let dir = std::env::temp_dir().join(format!("gap-clangd-{}", uuid::Uuid::new_v4()));
    if std::fs::create_dir(&dir).is_err() {
        return None;
    }
    if std::fs::write(dir.join("compile_flags.txt"), flags).is_err() {
        let _ = std::fs::remove_dir_all(&dir);
        return None;
    }
    Some(dir)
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

        let cwd_path = cwd
            .filter(|c| !c.trim().is_empty())
            .map(|c| crate::local_fs::expand_tilde_path(&c))
            .filter(|path| path.is_dir());

        let mut final_args = args.to_vec();
        let fallback_dir = if needs_clangd_fallback(command, &final_args, cwd_path.as_deref()) {
            cwd_path
                .as_deref()
                .and_then(create_clangd_fallback_dir)
                .map(|dir| {
                    final_args.push(format!("--compile-commands-dir={}", dir.display()));
                    dir
                })
        } else {
            None
        };

        let mut cmd = Command::new(command);
        cmd.args(&final_args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        if let Some(path) = &cwd_path {
            cmd.current_dir(path);
        }

        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(e) => {
                if let Some(dir) = fallback_dir {
                    let _ = std::fs::remove_dir_all(dir);
                }
                return Err(AppError::Connection(format!(
                    "Failed to start language server '{}': {}",
                    command, e
                )));
            }
        };

        let fail = |mut child: Child, fallback_dir: Option<PathBuf>, message: &str| -> Result<(), AppError> {
            let _ = child.kill();
            let _ = child.wait();
            if let Some(dir) = fallback_dir {
                let _ = std::fs::remove_dir_all(dir);
            }
            Err(AppError::Connection(message.to_string()))
        };

        let stdin = match child.stdin.take() {
            Some(stdin) => stdin,
            None => return fail(child, fallback_dir, "Language server stdin unavailable"),
        };
        let stdout = match child.stdout.take() {
            Some(stdout) => stdout,
            None => return fail(child, fallback_dir, "Language server stdout unavailable"),
        };
        let stderr = match child.stderr.take() {
            Some(stderr) => stderr,
            None => return fail(child, fallback_dir, "Language server stderr unavailable"),
        };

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
                fallback_dir,
            },
        ) {
            terminate_process(old);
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
            terminate_process(process);
        }
    }
}

impl Drop for LspManager {
    fn drop(&mut self) {
        if let Ok(mut processes) = self.processes.lock() {
            for (_, process) in processes.drain() {
                terminate_process(process);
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

    #[test]
    fn clangd_fallback_flags_cover_workspace_headers() {
        let root = std::env::temp_dir().join(format!("gap-clangd-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("include")).unwrap();
        std::fs::create_dir_all(root.join("src")).unwrap();

        let flags = clangd_fallback_flags(&root).expect("fallback flags");
        assert!(flags.contains(&format!("-I\n{}\n", root.join("include").display())));
        assert!(flags.contains(&format!("-I\n{}\n", root.join("src").display())));
        assert!(flags.contains(&format!("-I\n{}\n", root.display())));

        assert!(needs_clangd_fallback("clangd", &[], Some(&root)));
        assert!(needs_clangd_fallback("/usr/bin/clangd", &[], Some(&root)));
        assert!(!needs_clangd_fallback("typescript-language-server", &[], Some(&root)));
        assert!(!needs_clangd_fallback(
            "clangd",
            &["--compile-commands-dir=build".to_string()],
            Some(&root)
        ));

        std::fs::write(root.join("compile_commands.json"), "[]").unwrap();
        assert!(!needs_clangd_fallback("clangd", &[], Some(&root)));
        std::fs::remove_file(root.join("compile_commands.json")).unwrap();

        let fallback = create_clangd_fallback_dir(&root).expect("fallback dir");
        let written = std::fs::read_to_string(fallback.join("compile_flags.txt")).unwrap();
        assert_eq!(written, flags);
        std::fs::remove_dir_all(&fallback).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
    }
}
