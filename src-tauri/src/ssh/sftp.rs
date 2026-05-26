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
