use std::io::{Read, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::ssh::client::SSHState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_file: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub permissions: Option<u32>,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_file: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub accessed: Option<u64>,
    pub permissions: Option<u32>,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
}

fn stat_to_file_entry(path: &Path, name: &str, stat: &ssh2::FileStat) -> FileEntry {
    let is_dir = stat.is_dir();
    let is_file = stat.is_file();
    // ssh2 doesn't expose a direct is_symlink; we approximate by checking
    // if the name differs from the last component, or mark false here.
    // A more robust check would require lstat comparison.
    let is_symlink = false;

    FileEntry {
        name: name.to_string(),
        path: path.to_string_lossy().to_string(),
        is_dir,
        is_file,
        is_symlink,
        size: stat.size.unwrap_or(0),
        modified: stat.mtime,
        permissions: stat.perm,
        uid: stat.uid,
        gid: stat.gid,
    }
}

pub fn list_directory(state: &SSHState, path: &str) -> Result<Vec<FileEntry>, AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        let entries = sftp.readdir(path)?;
        let mut result = Vec::with_capacity(entries.len());
        for (entry_path, stat) in entries {
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            // Skip . and ..
            if name == "." || name == ".." {
                continue;
            }
            result.push(stat_to_file_entry(&entry_path, &name, &stat));
        }
        // Sort: directories first, then alphabetically
        result.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        Ok(result)
    })
}

pub fn read_file(state: &SSHState, path: &str) -> Result<String, AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        let file = sftp.open(path)?;
        let mut contents = Vec::new();
        let mut reader = std::io::BufReader::new(file);
        reader.read_to_end(&mut contents)?;
        String::from_utf8(contents).map_err(|e| AppError::Storage(format!("Invalid UTF-8: {}", e)))
    })
}

pub fn read_file_bytes(state: &SSHState, path: &str) -> Result<Vec<u8>, AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        let file = sftp.open(path)?;
        let mut contents = Vec::new();
        let mut reader = std::io::BufReader::new(file);
        reader.read_to_end(&mut contents)?;
        Ok(contents)
    })
}

pub fn write_file(state: &SSHState, path: &str, content: &[u8]) -> Result<(), AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        let file = sftp.create(path)?;
        let mut writer = std::io::BufWriter::new(file);
        writer.write_all(content)?;
        writer.flush()?;
        Ok(())
    })
}

pub fn create_directory(state: &SSHState, path: &str) -> Result<(), AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        sftp.mkdir(path, 0o755)?;
        Ok(())
    })
}

pub fn delete_file(state: &SSHState, path: &str) -> Result<(), AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        sftp.unlink(path)?;
        Ok(())
    })
}

pub fn delete_directory(state: &SSHState, path: &str) -> Result<(), AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        sftp.rmdir(path)?;
        Ok(())
    })
}

pub fn rename(state: &SSHState, src: &str, dst: &str) -> Result<(), AppError> {
    let src = Path::new(src);
    let dst = Path::new(dst);
    state.with_session(|_session, sftp| {
        sftp.rename(src, dst, Some(ssh2::RenameFlags::OVERWRITE))?;
        Ok(())
    })
}

pub fn stat(state: &SSHState, path: &str) -> Result<FileInfo, AppError> {
    let path_buf = Path::new(path);
    state.with_session(|_session, sftp| {
        let stat = sftp.stat(path_buf)?;
        let name = path_buf
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        Ok(FileInfo {
            name,
            path: path.to_string(),
            is_dir: stat.is_dir(),
            is_file: stat.is_file(),
            is_symlink: false,
            size: stat.size.unwrap_or(0),
            modified: stat.mtime,
            accessed: stat.atime,
            permissions: stat.perm,
            uid: stat.uid,
            gid: stat.gid,
        })
    })
}

pub fn exists(state: &SSHState, path: &str) -> Result<bool, AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        match sftp.stat(path) {
            Ok(_) => Ok(true),
            Err(e) => {
                // ssh2 returns an error for non-existent paths
                let msg = e.to_string();
                if msg.contains("no such file") || msg.contains("does not exist") || msg.contains("SSH_FX_NO_SUCH_FILE") {
                    Ok(false)
                } else {
                    Err(AppError::Ssh(msg))
                }
            }
        }
    })
}

pub fn read_link(state: &SSHState, path: &str) -> Result<String, AppError> {
    let path = Path::new(path);
    state.with_session(|_session, sftp| {
        let target = sftp.readlink(path)?;
        Ok(target.to_string_lossy().to_string())
    })
}

pub fn create_symlink(state: &SSHState, src: &str, dst: &str) -> Result<(), AppError> {
    let src = Path::new(src);
    let dst = Path::new(dst);
    state.with_session(|_session, sftp| {
        sftp.symlink(src, dst)?;
        Ok(())
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTypeInfo {
    pub mime_type: String,
    pub description: String,
    pub is_text: bool,
    pub is_binary: bool,
    pub is_executable: bool,
    pub can_open: bool,
}

/// Result of opening a file — combines stat, binary detection, and content read
/// into a single SSH session, avoiding multiple round-trips.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenFileResult {
    pub content: Option<String>,
    pub size: u64,
    pub is_text: bool,
    pub is_binary: bool,
    pub is_empty: bool,
    pub too_large: bool,
    pub mime_type: Option<String>,
}

/// Open a remote file efficiently: stat → size check → read → binary detect,
/// all within a single SFTP session (one SSH round-trip for stat + one for read,
/// instead of 3+ separate Tauri command calls).
///
/// Binary detection uses the same heuristic as git: check the first 8 KB for
/// null bytes. This avoids running the `file` command on the remote server
/// (which requires two additional SSH exec channels).
pub fn open_file_optimized(
    state: &SSHState,
    path: &str,
    max_size: u64,
) -> Result<OpenFileResult, AppError> {
    let path_buf = Path::new(path);
    state.with_session(|_session, sftp| {
        // Step 1: stat to get file size
        let stat = sftp.stat(path_buf)?;
        let size = stat.size.unwrap_or(0);

        // Step 2: empty file — open directly as text
        if size == 0 {
            return Ok(OpenFileResult {
                content: Some(String::new()),
                size: 0,
                is_text: true,
                is_binary: false,
                is_empty: true,
                too_large: false,
                mime_type: Some("inode/x-empty".to_string()),
            });
        }

        // Step 3: check size limit
        if size > max_size {
            return Ok(OpenFileResult {
                content: None,
                size,
                is_text: false,
                is_binary: false,
                is_empty: false,
                too_large: true,
                mime_type: None,
            });
        }

        // Step 4: read file content
        let file = sftp.open(path_buf)?;
        let mut contents = Vec::with_capacity(std::cmp::min(size as usize, 8192));
        let mut reader = std::io::BufReader::new(file);
        reader.read_to_end(&mut contents)?;

        // Step 5: binary detection — check first 8 KB for null bytes (same heuristic as git)
        let check_len = std::cmp::min(contents.len(), 8192);
        let is_binary = contents[..check_len].iter().any(|&b| b == 0);

        if is_binary {
            return Ok(OpenFileResult {
                content: None,
                size,
                is_text: false,
                is_binary: true,
                is_empty: false,
                too_large: false,
                mime_type: Some("application/octet-stream".to_string()),
            });
        }

        // Step 6: convert to UTF-8 string
        match String::from_utf8(contents) {
            Ok(text) => Ok(OpenFileResult {
                content: Some(text),
                size,
                is_text: true,
                is_binary: false,
                is_empty: false,
                too_large: false,
                mime_type: Some("text/plain".to_string()),
            }),
            Err(_) => Ok(OpenFileResult {
                content: None,
                size,
                is_text: false,
                is_binary: true,
                is_empty: false,
                too_large: false,
                mime_type: Some("application/octet-stream".to_string()),
            }),
        }
    })
}

pub fn detect_file_type(state: &SSHState, path: &str) -> Result<FileTypeInfo, AppError> {
    state.with_session(|session, _sftp| {
        // Use `file` command to detect file type
        let mime_output = {
            let mut ch = session.channel_session()?;
            ch.exec(&format!("file -b --mime-type {:?} 2>/dev/null || echo unknown", path))?;
            let mut output = String::new();
            ch.read_to_string(&mut output)?;
            ch.wait_close().ok();
            output.trim().to_string()
        };

        let desc_output = {
            let mut ch = session.channel_session()?;
            ch.exec(&format!("file -b {:?} 2>/dev/null || echo unknown", path))?;
            let mut output = String::new();
            ch.read_to_string(&mut output)?;
            ch.wait_close().ok();
            output.trim().to_string()
        };

        let is_text = mime_output.starts_with("text/")
            || mime_output == "application/json"
            || mime_output == "application/xml"
            || mime_output == "application/javascript"
            || mime_output == "application/x-sh"
            || mime_output == "application/x-shellscript"
            || mime_output == "application/x-yaml"
            || mime_output == "application/x-empty"
            || mime_output == "inode/x-empty"
            || desc_output.to_lowercase().contains("text")
            || desc_output.to_lowercase().contains("script")
            || desc_output.to_lowercase().contains("empty");

        let is_executable = mime_output == "application/x-executable"
            || mime_output == "application/x-pie-executable"
            || mime_output == "application/x-mach-binary"
            || desc_output.to_lowercase().contains("executable");

        let is_empty = mime_output == "application/x-empty"
            || mime_output == "inode/x-empty"
            || desc_output.to_lowercase().contains("empty");

        Ok(FileTypeInfo {
            mime_type: mime_output.clone(),
            description: desc_output,
            is_text,
            is_binary: !is_text && !is_empty && !mime_output.starts_with("inode/"),
            is_executable,
            can_open: is_text || is_empty,
        })
    })
}

// ============ File Content Search ============

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub path: String,
    pub line_number: u32,
    pub line_content: String,
    pub match_start: u32,
    pub match_end: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchResult {
    pub path: String,
    pub file_name: String,
    pub matches: Vec<SearchResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchOptions {
    pub case_sensitive: bool,
    pub whole_word: bool,
    pub use_regex: bool,
    pub include_pattern: Option<String>,
    pub exclude_pattern: Option<String>,
    pub max_results_per_file: u32,
    pub max_files: u32,
}

impl Default for ContentSearchOptions {
    fn default() -> Self {
        Self {
            case_sensitive: false,
            whole_word: false,
            use_regex: false,
            include_pattern: None,
            exclude_pattern: None,
            max_results_per_file: 100,
            max_files: 100,
        }
    }
}

/// Escape special regex characters for literal string matching
fn escape_regex_chars(s: &str) -> String {
    let mut result = String::with_capacity(s.len() * 2);
    for c in s.chars() {
        match c {
            '\\' | '.' | '^' | '$' | '|' | '?' | '*' | '+' | '(' | ')' | '[' | ']' | '{' | '}' => {
                result.push('\\');
                result.push(c);
            }
            '\'' => {
                result.push_str("'\\''");
            }
            _ => {
                result.push(c);
            }
        }
    }
    result
}

/// Search for text content within files using grep.
/// This is efficient as it runs grep on the remote server.
pub fn search_file_contents(
    state: &SSHState,
    root_path: &str,
    query: &str,
    options: ContentSearchOptions,
) -> Result<Vec<FileSearchResult>, AppError> {
    if query.is_empty() {
        return Ok(Vec::new());
    }

    state.with_session(|session, _sftp| {
        // Build grep command
        // Use grep with:
        // -r: recursive
        // -n: show line numbers
        // -H: show filename
        // --binary-files=without-match: skip binary files
        // -I: skip binary files (alternative)
        // --color=never: no color codes in output
        let mut grep_args: Vec<String> = Vec::new();

        // Base flags
        grep_args.push("-rnH".to_string());
        grep_args.push("--binary-files=without-match".to_string());
        grep_args.push("--color=never".to_string());

        // Case sensitivity
        if !options.case_sensitive {
            grep_args.push("-i".to_string());
        }

        // Whole word matching
        if options.whole_word {
            grep_args.push("-w".to_string());
        }

        // Extended regex (always use -E for consistency)
        if options.use_regex {
            grep_args.push("-E".to_string());
        }

        // Include pattern
        if let Some(ref include) = options.include_pattern {
            grep_args.push(format!("--include={}", include));
        }

        // Exclude pattern
        if let Some(ref exclude) = options.exclude_pattern {
            grep_args.push(format!("--exclude={}", exclude));
        }

        // Exclude common binary and cache directories
        grep_args.push("--exclude-dir=.git".to_string());
        grep_args.push("--exclude-dir=node_modules".to_string());
        grep_args.push("--exclude-dir=target".to_string());
        grep_args.push("--exclude-dir=.svn".to_string());
        grep_args.push("--exclude-dir=.hg".to_string());
        grep_args.push("--exclude-dir=__pycache__".to_string());
        grep_args.push("--exclude-dir=.cache".to_string());
        grep_args.push("--exclude-dir=dist".to_string());
        grep_args.push("--exclude-dir=build".to_string());
        grep_args.push("--exclude-dir=.next".to_string());
        grep_args.push("--exclude-dir=vendor".to_string());

        // Exclude common binary files
        grep_args.push("--exclude=*.min.js".to_string());
        grep_args.push("--exclude=*.min.css".to_string());
        grep_args.push("--exclude=*.map".to_string());
        grep_args.push("--exclude=*.lock".to_string());
        grep_args.push("--exclude=package-lock.json".to_string());
        grep_args.push("--exclude=yarn.lock".to_string());
        grep_args.push("--exclude=pnpm-lock.yaml".to_string());
        grep_args.push("--exclude=Cargo.lock".to_string());

        // Max count per file to limit results
        grep_args.push(format!("-m {}", options.max_results_per_file));

        // Query (escape single quotes for shell safety)
        let escaped_query = if options.use_regex {
            query.replace('\'', "'\\''")
        } else {
            // Escape special regex characters for literal search
            escape_regex_chars(query)
        };
        grep_args.push(format!("'{}'", escaped_query));

        // Root path (escape for shell)
        let escaped_path = root_path.replace('\'', "'\\''");
        grep_args.push(escaped_path);

        // Build command
        let cmd = format!("grep {}", grep_args.join(" "));

        // Execute grep
        let mut channel = session.channel_session()?;
        channel.exec(&cmd)?;

        let mut output = String::new();
        channel.read_to_string(&mut output)?;
        channel.wait_close().ok();

        // Parse grep output
        // Format: filename:line_number:line_content
        let mut file_results: std::collections::HashMap<String, FileSearchResult> =
            std::collections::HashMap::new();

        for line in output.lines() {
            // Parse grep output: file:line:content
            let parts: Vec<&str> = line.splitn(3, ':').collect();
            if parts.len() < 3 {
                continue;
            }

            let path = parts[0].to_string();
            let line_number: u32 = match parts[1].parse() {
                Ok(n) => n,
                Err(_) => continue,
            };
            let line_content = parts[2].to_string();

            // Find match position in line
            let query_lower = query.to_lowercase();
            let content_lower = line_content.to_lowercase();
            let match_start = if options.case_sensitive {
                line_content.find(query).unwrap_or(0) as u32
            } else {
                content_lower.find(&query_lower).unwrap_or(0) as u32
            };
            let match_end = match_start + query.len() as u32;

            let search_result = SearchResult {
                path: path.clone(),
                line_number,
                line_content,
                match_start,
                match_end,
            };

            let file_name = Path::new(&path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            let entry = file_results.entry(path.clone()).or_insert(FileSearchResult {
                path,
                file_name,
                matches: Vec::new(),
            });

            entry.matches.push(search_result);

            // Limit files
            if file_results.len() >= options.max_files as usize {
                break;
            }
        }

        // Convert to sorted vector
        let mut results: Vec<FileSearchResult> = file_results.into_values().collect();

        // Sort by path for consistent ordering
        results.sort_by(|a, b| a.path.cmp(&b.path));

        Ok(results)
    })
}

