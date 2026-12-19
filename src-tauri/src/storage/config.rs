use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::ssh::client::ConnectionConfig;

const CONNECTIONS_FILE: &str = "connections.json";
const WORKSPACES_FILE: &str = "workspaces.json";
const LAYOUT_FILE: &str = "layout.json";
const SETTINGS_FILE: &str = "settings.json";
const RECENT_FILES_FILE: &str = "recent_files.json";

pub struct StorageState {
    config_dir: Mutex<Option<PathBuf>>,
}

impl StorageState {
    pub fn new() -> Self {
        Self {
            config_dir: Mutex::new(None),
        }
    }

    pub fn set_config_dir(&self, dir: PathBuf) -> Result<(), AppError> {
        let mut guard = self
            .config_dir
            .lock()
            .map_err(|e| AppError::Storage(e.to_string()))?;
        *guard = Some(dir);
        Ok(())
    }

    fn config_dir_path(&self) -> Result<PathBuf, AppError> {
        let guard = self
            .config_dir
            .lock()
            .map_err(|e| AppError::Storage(e.to_string()))?;
        guard
            .as_ref()
            .cloned()
            .ok_or_else(|| AppError::Storage("Config directory not initialized".to_string()))
    }

    fn file_path(&self, name: &str) -> Result<PathBuf, AppError> {
        Ok(self.config_dir_path()?.join(name))
    }

    fn ensure_dir(&self) -> Result<(), AppError> {
        let dir = self.config_dir_path()?;
        fs::create_dir_all(&dir)?;
        Ok(())
    }

    fn read_json<T: serde::de::DeserializeOwned>(&self, name: &str) -> Result<T, AppError> {
        let path = self.file_path(name)?;
        if !path.exists() {
            return Err(AppError::Storage(format!("File not found: {}", name)));
        }
        let content = fs::read_to_string(&path)?;
        let data: T = serde_json::from_str(&content)?;
        Ok(data)
    }

    fn read_json_or_default<T: serde::de::DeserializeOwned + Default>(&self, name: &str) -> Result<T, AppError> {
        match self.read_json(name) {
            Ok(data) => Ok(data),
            Err(_) => Ok(T::default()),
        }
    }

    fn write_json<T: serde::Serialize>(&self, name: &str, data: &T) -> Result<(), AppError> {
        self.ensure_dir()?;
        let path = self.file_path(name)?;
        let json = serde_json::to_string_pretty(data)?;
        // Atomic write: write to temp file then rename
        let tmp_path = path.with_extension("tmp");
        fs::write(&tmp_path, &json)?;
        fs::rename(&tmp_path, &path)?;
        Ok(())
    }
}

// ---- Connection operations ----

pub fn save_connection(
    state: &StorageState,
    config: &ConnectionConfig,
) -> Result<(), AppError> {
    let mut connections: Vec<ConnectionConfig> = state.read_json_or_default(CONNECTIONS_FILE)?;
    if let Some(existing) = connections.iter_mut().find(|c| c.id == config.id) {
        *existing = config.clone();
    } else {
        connections.push(config.clone());
    }
    state.write_json(CONNECTIONS_FILE, &connections)
}

pub fn load_connections(state: &StorageState) -> Result<Vec<ConnectionConfig>, AppError> {
    state.read_json_or_default(CONNECTIONS_FILE)
}

pub fn delete_connection(state: &StorageState, id: &str) -> Result<(), AppError> {
    let mut connections: Vec<ConnectionConfig> = state.read_json_or_default(CONNECTIONS_FILE)?;
    connections.retain(|c| c.id != id);
    state.write_json(CONNECTIONS_FILE, &connections)
}

pub fn get_connection(state: &StorageState, id: &str) -> Result<Option<ConnectionConfig>, AppError> {
    let connections: Vec<ConnectionConfig> = state.read_json_or_default(CONNECTIONS_FILE)?;
    Ok(connections.into_iter().find(|c| c.id == id))
}

// ---- Workspace operations ----

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub connection_id: Option<String>,
    pub root_path: Option<String>,
    pub recent_files: Vec<String>,
    #[serde(default)]
    pub settings: serde_json::Value,
    pub last_opened: Option<String>,
    pub created_at: Option<String>,
}

pub fn save_workspace(
    state: &StorageState,
    workspace: &Workspace,
) -> Result<(), AppError> {
    let mut workspaces: Vec<Workspace> = state.read_json_or_default(WORKSPACES_FILE)?;
    if let Some(existing) = workspaces.iter_mut().find(|w| w.id == workspace.id) {
        *existing = workspace.clone();
    } else {
        workspaces.push(workspace.clone());
    }
    state.write_json(WORKSPACES_FILE, &workspaces)
}

pub fn load_workspaces(state: &StorageState) -> Result<Vec<Workspace>, AppError> {
    state.read_json_or_default(WORKSPACES_FILE)
}

pub fn delete_workspace(state: &StorageState, id: &str) -> Result<(), AppError> {
    let mut workspaces: Vec<Workspace> = state.read_json_or_default(WORKSPACES_FILE)?;
    workspaces.retain(|w| w.id != id);
    state.write_json(WORKSPACES_FILE, &workspaces)
}

// ---- Layout operations ----

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutState {
    #[serde(default = "default_sidebar_width")]
    pub sidebar_width: f64,
    #[serde(default = "default_true")]
    pub sidebar_visible: bool,
    #[serde(default = "default_terminal_height")]
    pub terminal_height: f64,
    #[serde(default = "default_true")]
    pub terminal_visible: bool,
    #[serde(default = "default_48")]
    pub activity_bar_width: f64,
    #[serde(default = "default_true")]
    pub activity_bar_visible: bool,
    #[serde(default = "default_200")]
    pub panel_height: f64,
    #[serde(default)]
    pub panel_visible: bool,
    #[serde(default)]
    pub active_panel: u32,
    #[serde(default = "default_true")]
    pub outline_visible: bool,
    #[serde(default = "default_outline_width")]
    pub outline_width: f64,
    /// Active tab in the bottom panel: "terminal" or "problems".
    #[serde(default = "default_bottom_panel_tab")]
    pub bottom_panel_tab: String,
}

fn default_sidebar_width() -> f64 { 250.0 }
fn default_terminal_height() -> f64 { 200.0 }
fn default_48() -> f64 { 48.0 }
fn default_200() -> f64 { 200.0 }
fn default_outline_width() -> f64 { 270.0 }
fn default_bottom_panel_tab() -> String { "terminal".to_string() }
fn default_true() -> bool { true }

impl Default for LayoutState {
    fn default() -> Self {
        Self {
            sidebar_width: 250.0,
            sidebar_visible: true,
            terminal_height: 200.0,
            terminal_visible: true,
            activity_bar_width: 48.0,
            activity_bar_visible: true,
            panel_height: 200.0,
            panel_visible: false,
            active_panel: 0,
            outline_visible: true,
            outline_width: 270.0,
            bottom_panel_tab: "terminal".to_string(),
        }
    }
}

pub fn save_layout(state: &StorageState, layout: &LayoutState) -> Result<(), AppError> {
    state.write_json(LAYOUT_FILE, layout)
}

pub fn load_layout(state: &StorageState) -> Result<LayoutState, AppError> {
    state.read_json_or_default(LAYOUT_FILE)
}

// ---- Settings operations ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings(pub serde_json::Value);

impl Default for AppSettings {
    fn default() -> Self {
        AppSettings(serde_json::json!({
            "editor": {
                "showLineNumbers": true,
                "wordWrap": false,
                "fontSize": 14,
                "fontFamily": "'Geist Mono Variable', 'JetBrains Mono', Menlo, Monaco, 'Courier New', monospace",
                "fontWeight": 400,
                "tabSize": 2,
                "useSpaces": true,
                "autoSave": true,
                "autoSaveInterval": 30,
                "autoCompleteBrackets": true,
                "autoCompleteQuotes": true,
                "autoIndent": true,
                "enableSyntaxHighlighting": true,
                "showMinimap": true
            },
            "theme": {
                "themeMode": "dark",
                "accentColor": "blue",
                "useSystemTheme": false
            },
            "keyboard": {
                "enableShortcuts": true,
                "openSettingsShortcut": "cmd+,"
            },
            "showStatusBar": true,
            "languageServer": {
                "enabled": false,
                "preset": "clangd",
                "command": "clangd",
                "args": ""
            }
        }))
    }
}

pub fn save_settings(state: &StorageState, settings: &AppSettings) -> Result<(), AppError> {
    state.write_json(SETTINGS_FILE, settings)
}

pub fn load_settings(state: &StorageState) -> Result<AppSettings, AppError> {
    state.read_json_or_default(SETTINGS_FILE)
}

// ---- Recent files operations ----

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentItem {
    pub path: String,
    pub name: String,
    pub connection_id: String,
    pub connection_name: String,
    pub is_directory: bool,
    pub last_opened: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RecentFilesData {
    pub items: Vec<RecentItem>,
}

const MAX_RECENT_ITEMS: usize = 50;
const MAX_RECENT_PER_CONNECTION: usize = 20;

pub fn add_recent_item(
    state: &StorageState,
    item: RecentItem,
) -> Result<(), AppError> {
    let mut data: RecentFilesData = state.read_json_or_default(RECENT_FILES_FILE)?;

    // Remove existing entry with same path and connection
    data.items.retain(|i| !(i.path == item.path && i.connection_id == item.connection_id));

    // Add new entry at the beginning
    data.items.insert(0, item);

    // Keep only MAX_RECENT_ITEMS total
    if data.items.len() > MAX_RECENT_ITEMS {
        data.items.truncate(MAX_RECENT_ITEMS);
    }

    state.write_json(RECENT_FILES_FILE, &data)
}

pub fn get_recent_items(state: &StorageState) -> Result<Vec<RecentItem>, AppError> {
    let data: RecentFilesData = state.read_json_or_default(RECENT_FILES_FILE)?;
    Ok(data.items)
}

pub fn get_recent_items_for_connection(
    state: &StorageState,
    connection_id: &str,
) -> Result<Vec<RecentItem>, AppError> {
    let data: RecentFilesData = state.read_json_or_default(RECENT_FILES_FILE)?;
    let mut items: Vec<RecentItem> = data.items
        .into_iter()
        .filter(|i| i.connection_id == connection_id)
        .take(MAX_RECENT_PER_CONNECTION)
        .collect();
    items.sort_by(|a, b| b.last_opened.cmp(&a.last_opened));
    Ok(items)
}

pub fn clear_recent_items(state: &StorageState) -> Result<(), AppError> {
    state.write_json(RECENT_FILES_FILE, &RecentFilesData::default())
}

pub fn clear_recent_items_for_connection(
    state: &StorageState,
    connection_id: &str,
) -> Result<(), AppError> {
    let mut data: RecentFilesData = state.read_json_or_default(RECENT_FILES_FILE)?;
    data.items.retain(|i| i.connection_id != connection_id);
    state.write_json(RECENT_FILES_FILE, &data)
}
