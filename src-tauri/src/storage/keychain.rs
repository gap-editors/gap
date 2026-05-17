use crate::error::AppError;

const SERVICE_NAME: &str = "com.gap.ssh-editor";

/// Save a password for a connection to the system keychain.
pub fn save_password(connection_id: &str, password: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(SERVICE_NAME, connection_id)
        .map_err(|e| AppError::Keychain(format!("Failed to create keychain entry: {}", e)))?;
    entry
        .set_password(password)
        .map_err(|e| AppError::Keychain(format!("Failed to save password: {}", e)))?;
    Ok(())
}

/// Retrieve a password for a connection from the system keychain.
pub fn get_password(connection_id: &str) -> Result<Option<String>, AppError> {
    let entry = keyring::Entry::new(SERVICE_NAME, connection_id)
        .map_err(|e| AppError::Keychain(format!("Failed to create keychain entry: {}", e)))?;
    match entry.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(e) => {
            let msg = e.to_string();
            // NoEntry-type errors mean the password simply doesn't exist
            if msg.contains("No entry found") || msg.contains("not found") {
                Ok(None)
            } else {
                Err(AppError::Keychain(format!("Failed to get password: {}", e)))
            }
        }
    }
}

/// Delete a password for a connection from the system keychain.
pub fn delete_password(connection_id: &str) -> Result<(), AppError> {
    let entry = keyring::Entry::new(SERVICE_NAME, connection_id)
        .map_err(|e| AppError::Keychain(format!("Failed to create keychain entry: {}", e)))?;
    entry
        .delete_credential()
        .map_err(|e| AppError::Keychain(format!("Failed to delete password: {}", e)))?;
    Ok(())
}
