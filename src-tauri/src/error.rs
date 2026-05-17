use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("SSH error: {0}")]
    Ssh(String),
    #[error("Connection error: {0}")]
    Connection(String),
    #[error("Authentication failed")]
    AuthFailed,
    #[error("Not connected")]
    NotConnected,
    #[error("File not found: {0}")]
    FileNotFound(String),
    #[error("Operation cancelled")]
    Cancelled,
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Storage error: {0}")]
    Storage(String),
    #[error("Keychain error: {0}")]
    Keychain(String),
    #[error("Invalid path: {0}")]
    InvalidPath(String),
    #[error("Serialization error: {0}")]
    Serialization(String),
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        AppError::Serialization(e.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        use serde::ser::SerializeStruct;
        let kind = match self {
            AppError::Ssh(_) => "ssh",
            AppError::Connection(_) => "connection",
            AppError::AuthFailed => "auth_failed",
            AppError::NotConnected => "not_connected",
            AppError::FileNotFound(_) => "file_not_found",
            AppError::Cancelled => "cancelled",
            AppError::Io(_) => "io",
            AppError::Storage(_) => "storage",
            AppError::Keychain(_) => "keychain",
            AppError::InvalidPath(_) => "invalid_path",
            AppError::Serialization(_) => "serialization",
        };
        let mut state = serializer.serialize_struct("AppError", 2)?;
        state.serialize_field("kind", kind)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

impl From<ssh2::Error> for AppError {
    fn from(e: ssh2::Error) -> Self {
        AppError::Ssh(e.to_string())
    }
}
