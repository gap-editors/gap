//! Local filesystem backend for "Local Folder" connections.
//!
//! Mirrors the remote SFTP helpers in `ssh::sftp` so the frontend can browse,
//! edit, search and manage files on the local machine without an SSH session.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::error::AppError;
use crate::ssh::sftp::{
    ContentSearchOptions, FileEntry, FileInfo, FileSearchResult, FileTypeInfo, OpenFileResult,
    SearchResult,
};

const MAX_SEARCH_FILE_SIZE: u64 = 2 * 1024 * 1024;
const MAX_SEARCH_FILES: usize = 5000;

const EXCLUDED_SEARCH_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    ".svn",
    ".hg",
    "__pycache__",
    ".cache",
    "dist",
    "build",
    ".next",
    "vendor",
];

pub fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}

/// Expand a leading `~` to the current user's home directory.
pub fn expand_tilde_path(input: &str) -> PathBuf {
    let trimmed = input.trim();
    if trimmed == "~" {
        return home_dir();
    }
    if let Some(rest) = trimmed
        .strip_prefix("~/")
        .or_else(|| trimmed.strip_prefix("~\\"))
    {
        return home_dir().join(rest);
    }
    PathBuf::from(trimmed)
}

/// Path string for the UI: forward slashes everywhere (frontend joins with `/`).
pub fn ui_path(path: &Path) -> String {
    let s = path.to_string_lossy();
    if cfg!(windows) {
        s.replace('\\', "/")
    } else {
        s.to_string()
    }
}

fn modified_secs(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
}

fn accessed_secs(meta: &fs::Metadata) -> Option<u64> {
    meta.accessed()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
}

#[cfg(unix)]
fn unix_meta(meta: &fs::Metadata) -> (Option<u32>, Option<u32>, Option<u32>) {
    use std::os::unix::fs::MetadataExt;
    (Some(meta.mode()), Some(meta.uid()), Some(meta.gid()))
}

#[cfg(not(unix))]
fn unix_meta(_meta: &fs::Metadata) -> (Option<u32>, Option<u32>, Option<u32>) {
    (None, None, None)
}

#[cfg(unix)]
fn is_executable(meta: &fs::Metadata) -> bool {
    use std::os::unix::fs::PermissionsExt;
    meta.permissions().mode() & 0o111 != 0
}

#[cfg(not(unix))]
fn is_executable(_meta: &fs::Metadata) -> bool {
    false
}

pub fn list_directory(path: &str) -> Result<Vec<FileEntry>, AppError> {
    let dir = expand_tilde_path(path);
    let entries = fs::read_dir(&dir)
        .map_err(|e| AppError::InvalidPath(format!("{}: {}", ui_path(&dir), e)))?;

    let mut result = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        // Finder metadata is noise in a code explorer.
        if name == ".DS_Store" {
            continue;
        }
        let entry_path = entry.path();
        let link_meta = match entry.metadata() {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        let is_symlink = link_meta.file_type().is_symlink();
        let meta = if is_symlink {
            fs::metadata(&entry_path).unwrap_or(link_meta)
        } else {
            link_meta
        };
        let (permissions, uid, gid) = unix_meta(&meta);
        result.push(FileEntry {
            name,
            path: ui_path(&entry_path),
            is_dir: meta.is_dir(),
            is_file: meta.is_file(),
            is_symlink,
            size: if meta.is_dir() { 0 } else { meta.len() },
            modified: modified_secs(&meta),
            permissions,
            uid,
            gid,
        });
    }

    result.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(result)
}

pub fn read_file(path: &str) -> Result<String, AppError> {
    let bytes = fs::read(expand_tilde_path(path))?;
    String::from_utf8(bytes).map_err(|e| AppError::Storage(format!("Invalid UTF-8: {}", e)))
}

pub fn write_file(path: &str, content: &[u8]) -> Result<(), AppError> {
    let target = expand_tilde_path(path);
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            return Err(AppError::InvalidPath(format!(
                "Parent folder does not exist: {}",
                ui_path(parent)
            )));
        }
    }
    fs::write(&target, content)?;
    Ok(())
}

pub fn create_directory(path: &str) -> Result<(), AppError> {
    fs::create_dir(expand_tilde_path(path))?;
    Ok(())
}

pub fn delete_file(path: &str) -> Result<(), AppError> {
    fs::remove_file(expand_tilde_path(path))?;
    Ok(())
}

pub fn delete_directory(path: &str) -> Result<(), AppError> {
    // The UI confirmation states that a folder is removed with all its contents.
    fs::remove_dir_all(expand_tilde_path(path))?;
    Ok(())
}

pub fn rename(src: &str, dst: &str) -> Result<(), AppError> {
    let src_path = expand_tilde_path(src);
    let dst_path = expand_tilde_path(dst);
    fs::rename(&src_path, &dst_path)?;
    Ok(())
}

pub fn stat(path: &str) -> Result<FileInfo, AppError> {
    let path_buf = expand_tilde_path(path);
    let link_meta = fs::symlink_metadata(&path_buf)?;
    let is_symlink = link_meta.file_type().is_symlink();
    let meta = if is_symlink {
        fs::metadata(&path_buf).unwrap_or(link_meta)
    } else {
        link_meta
    };
    let name = path_buf
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| ui_path(&path_buf));
    let (permissions, uid, gid) = unix_meta(&meta);
    Ok(FileInfo {
        name,
        path: ui_path(&path_buf),
        is_dir: meta.is_dir(),
        is_file: meta.is_file(),
        is_symlink,
        size: if meta.is_dir() { 0 } else { meta.len() },
        modified: modified_secs(&meta),
        accessed: accessed_secs(&meta),
        permissions,
        uid,
        gid,
    })
}

pub fn exists(path: &str) -> Result<bool, AppError> {
    Ok(expand_tilde_path(path).exists())
}

pub fn read_link(path: &str) -> Result<String, AppError> {
    let target = fs::read_link(expand_tilde_path(path))?;
    Ok(ui_path(&target))
}

pub fn open_file_optimized(path: &str, max_size: u64) -> Result<OpenFileResult, AppError> {
    let path_buf = expand_tilde_path(path);
    let meta = fs::metadata(&path_buf)?;
    if meta.is_dir() {
        return Err(AppError::InvalidPath(format!(
            "Path is a directory: {}",
            ui_path(&path_buf)
        )));
    }
    let size = meta.len();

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

    let contents = fs::read(&path_buf)?;
    let size = contents.len() as u64;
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
}

pub fn detect_file_type(path: &str) -> Result<FileTypeInfo, AppError> {
    let path_buf = expand_tilde_path(path);
    let meta = fs::metadata(&path_buf)?;

    if meta.is_dir() {
        return Ok(FileTypeInfo {
            mime_type: "inode/directory".to_string(),
            description: "directory".to_string(),
            is_text: false,
            is_binary: false,
            is_executable: false,
            can_open: false,
        });
    }

    let size = meta.len();
    let is_empty = size == 0;
    let mut is_binary = false;
    if size > 0 {
        let mut file = fs::File::open(&path_buf)?;
        let mut buf = vec![0u8; std::cmp::min(size as usize, 8192)];
        let read = file.read(&mut buf).unwrap_or(0);
        buf.truncate(read);
        is_binary = buf.iter().any(|&b| b == 0);
        if !is_binary && read < 8192 {
            is_binary = std::str::from_utf8(&buf).is_err();
        }
    }

    let ext = path_buf
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();
    let mime_type = match ext.as_str() {
        "json" => "application/json",
        "md" | "markdown" => "text/markdown",
        "html" | "htm" => "text/html",
        "css" => "text/css",
        "js" | "mjs" | "cjs" => "text/javascript",
        "ts" | "tsx" => "text/typescript",
        "xml" => "application/xml",
        "yaml" | "yml" => "application/x-yaml",
        "c" | "h" | "cc" | "cpp" | "cxx" | "hpp" | "rs" | "go" | "py" | "java" | "sh" => "text/plain",
        _ => {
            if is_binary {
                "application/octet-stream"
            } else {
                "text/plain"
            }
        }
    };

    let is_text = !is_binary;
    Ok(FileTypeInfo {
        mime_type: mime_type.to_string(),
        description: if is_empty {
            "empty".to_string()
        } else if is_binary {
            "binary".to_string()
        } else {
            "text".to_string()
        },
        is_text,
        is_binary,
        is_executable: is_executable(&meta),
        can_open: is_text || is_empty,
    })
}

// ============ Local content search ============

fn is_excluded_search_file(name: &str) -> bool {
    matches!(
        name,
        "package-lock.json" | "yarn.lock" | "pnpm-lock.yaml" | "Cargo.lock" | ".DS_Store"
    ) || name.ends_with(".min.js")
        || name.ends_with(".min.css")
        || name.ends_with(".map")
        || name.ends_with(".lock")
}

/// Find `query` in a line and return character (not byte) offsets so the
/// frontend can slice JavaScript strings safely, including non-ASCII text.
fn find_match(
    line: &str,
    query: &str,
    case_sensitive: bool,
    whole_word: bool,
) -> Option<(usize, usize)> {
    let hay: Vec<char> = if case_sensitive {
        line.chars().collect()
    } else {
        line.to_lowercase().chars().collect()
    };
    let needle: Vec<char> = if case_sensitive {
        query.chars().collect()
    } else {
        query.to_lowercase().chars().collect()
    };
    if needle.is_empty() || needle.len() > hay.len() {
        return None;
    }
    let is_word = |c: char| c.is_alphanumeric() || c == '_';
    let mut start = 0;
    while start + needle.len() <= hay.len() {
        if hay[start..start + needle.len()] == needle[..] {
            let prev_ok = !whole_word || start == 0 || !is_word(hay[start - 1]);
            let next_ok = !whole_word
                || start + needle.len() == hay.len()
                || !is_word(hay[start + needle.len()]);
            if prev_ok && next_ok {
                return Some((start, start + needle.len()));
            }
        }
        start += 1;
    }
    None
}

fn walk_search(
    dir: &Path,
    query: &str,
    options: &ContentSearchOptions,
    results: &mut Vec<FileSearchResult>,
    scanned: &mut usize,
) {
    if results.len() >= options.max_files as usize || *scanned >= MAX_SEARCH_FILES {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    paths.sort();

    for path in paths {
        if results.len() >= options.max_files as usize || *scanned >= MAX_SEARCH_FILES {
            return;
        }
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();

        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            if !EXCLUDED_SEARCH_DIRS.contains(&name.as_str()) {
                walk_search(&path, query, options, results, scanned);
            }
            continue;
        }
        if !meta.is_file() || is_excluded_search_file(&name) || meta.len() > MAX_SEARCH_FILE_SIZE {
            continue;
        }

        *scanned += 1;
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(_) => continue,
        };
        let probe_len = std::cmp::min(bytes.len(), 8192);
        if bytes[..probe_len].iter().any(|&b| b == 0) {
            continue;
        }
        let text = match String::from_utf8(bytes) {
            Ok(text) => text,
            Err(_) => continue,
        };

        let mut matches = Vec::new();
        for (idx, line) in text.lines().enumerate() {
            if let Some((start, end)) =
                find_match(line, query, options.case_sensitive, options.whole_word)
            {
                matches.push(SearchResult {
                    path: ui_path(&path),
                    line_number: (idx + 1) as u32,
                    line_content: line.to_string(),
                    match_start: start as u32,
                    match_end: end as u32,
                });
                if matches.len() >= options.max_results_per_file as usize {
                    break;
                }
            }
        }

        if !matches.is_empty() {
            results.push(FileSearchResult {
                path: ui_path(&path),
                file_name: name,
                matches,
            });
        }
    }
}

pub fn search_file_contents(
    root_path: &str,
    query: &str,
    options: ContentSearchOptions,
) -> Result<Vec<FileSearchResult>, AppError> {
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let root = expand_tilde_path(root_path);
    if !root.is_dir() {
        return Err(AppError::InvalidPath(format!(
            "Folder not found: {}",
            ui_path(&root)
        )));
    }
    let mut results = Vec::new();
    let mut scanned = 0usize;
    walk_search(&root, query, &options, &mut results, &mut scanned);
    results.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_workspace(tag: &str) -> PathBuf {
        let mut path = std::env::temp_dir();
        path.push(format!(
            "gap-local-fs-test-{}-{}-{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn s(p: &Path) -> String {
        ui_path(p)
    }

    #[test]
    fn browse_edit_and_search_local_folder() {
        let root = temp_workspace("browse");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join("docs")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::write(root.join("src/main.rs"), "fn main() {\n    println!(\"hello\");\n}\n").unwrap();
        fs::write(root.join("README.md"), "Hello world\nhello again\n").unwrap();
        fs::write(root.join("docs/guide.md"), "hello guide\n").unwrap();
        fs::write(root.join("node_modules/pkg/index.js"), "hello dependency\n").unwrap();
        fs::write(root.join(".DS_Store"), [0u8, 1, 2, 3]).unwrap();

        // list_directory: dirs first, sorted, Finder noise skipped
        let entries = list_directory(&s(&root)).unwrap();
        let names: Vec<&str> = entries.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["docs", "node_modules", "src", "README.md"]);
        assert!(entries[0].is_dir);
        assert_eq!(entries[3].path, format!("{}/README.md", s(&root)));

        // open_file_optimized
        let opened = open_file_optimized(&format!("{}/src/main.rs", s(&root)), 1024 * 1024).unwrap();
        assert!(opened.is_text && !opened.is_binary);
        assert!(opened.content.unwrap().contains("println!"));

        // too large
        let large = open_file_optimized(&format!("{}/README.md", s(&root)), 4).unwrap();
        assert!(large.too_large && large.content.is_none());

        // binary detection
        fs::write(root.join("blob.bin"), [0u8, 1, 2, 3, 4]).unwrap();
        let bin = open_file_optimized(&format!("{}/blob.bin", s(&root)), 1024).unwrap();
        assert!(bin.is_binary && !bin.is_text && bin.content.is_none());

        // write / read / exists / stat
        write_file(&format!("{}/src/new.txt", s(&root)), b"hello new").unwrap();
        assert!(exists(&format!("{}/src/new.txt", s(&root))).unwrap());
        assert_eq!(read_file(&format!("{}/src/new.txt", s(&root))).unwrap(), "hello new");
        let info = stat(&format!("{}/src/new.txt", s(&root))).unwrap();
        assert!(info.is_file && !info.is_dir && info.size == 9);

        // create / rename / delete (directory delete is recursive)
        create_directory(&format!("{}/src/tmp", s(&root))).unwrap();
        write_file(&format!("{}/src/tmp/deep.txt", s(&root)), b"deep").unwrap();
        rename(
            &format!("{}/src/tmp/deep.txt", s(&root)),
            &format!("{}/src/tmp/renamed.txt", s(&root)),
        )
        .unwrap();
        assert!(exists(&format!("{}/src/tmp/renamed.txt", s(&root))).unwrap());
        delete_file(&format!("{}/src/tmp/renamed.txt", s(&root))).unwrap();
        assert!(!exists(&format!("{}/src/tmp/renamed.txt", s(&root))).unwrap());
        delete_directory(&format!("{}/src/tmp", s(&root))).unwrap();
        assert!(!exists(&format!("{}/src/tmp", s(&root))).unwrap());

        // search: case-insensitive by default, excluded dirs are skipped
        let options = ContentSearchOptions {
            max_files: 50,
            max_results_per_file: 50,
            ..Default::default()
        };
        let results = search_file_contents(&s(&root), "hello", options.clone()).unwrap();
        let paths: Vec<String> = results.iter().map(|r| r.path.clone()).collect();
        assert!(paths.iter().any(|p| p.ends_with("README.md")));
        assert!(paths.iter().any(|p| p.ends_with("docs/guide.md")));
        assert!(paths.iter().any(|p| p.ends_with("src/main.rs")));
        assert!(paths.iter().any(|p| p.ends_with("src/new.txt")));
        assert!(!paths.iter().any(|p| p.contains("node_modules")));

        let readme = results.iter().find(|r| r.file_name == "README.md").unwrap();
        assert_eq!(readme.matches.len(), 2);
        assert_eq!(readme.matches[0].line_number, 1);
        assert_eq!(readme.matches[0].match_start, 0);
        assert_eq!(readme.matches[0].match_end, 5);

        // whole word: "hell" must not match "hello"
        let whole_options = ContentSearchOptions {
            whole_word: true,
            ..options.clone()
        };
        assert!(search_file_contents(&s(&root), "hell", whole_options).unwrap().is_empty());

        // case sensitive: lower-case query only hits matching casing
        let case_options = ContentSearchOptions {
            case_sensitive: true,
            ..options
        };
        let cs = search_file_contents(&s(&root), "Hello", case_options).unwrap();
        let readme_cs = cs.iter().find(|r| r.file_name == "README.md").unwrap();
        assert_eq!(readme_cs.matches.len(), 1);
        assert_eq!(readme_cs.matches[0].line_number, 1);

        // tilde expansion
        assert!(expand_tilde_path("~").starts_with(home_dir()));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn reports_helpful_errors_for_missing_paths() {
        let root = temp_workspace("errors");
        let missing = format!("{}/does-not-exist", s(&root));
        assert!(list_directory(&missing).is_err());
        assert!(open_file_optimized(&missing, 1024).is_err());
        assert!(write_file(&format!("{}/no-parent/file.txt", s(&root)), b"x").is_err());
        // directories cannot be opened as editor files
        assert!(open_file_optimized(&s(&root), 1024).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
