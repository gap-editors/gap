use std::io::Read;

use serde::Serialize;

use crate::error::AppError;
use crate::ssh::client::SSHState;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Execute a command on the remote server via SSH exec channel.
pub fn execute_command(state: &SSHState, command: &str) -> Result<CommandResult, AppError> {
    state.with_session(|session, _sftp| {
        let mut channel = session.channel_session()?;
        channel.exec(command)?;

        let mut stdout = String::new();
        channel.read_to_string(&mut stdout)?;

        // Try to read stderr if the channel supports it
        let stderr = String::new();

        // Wait for the channel to close and get exit code
        channel.wait_close()?;
        let exit_code = channel.exit_status().unwrap_or(-1);

        Ok(CommandResult {
            exit_code,
            stdout,
            stderr,
        })
    })
}

/// Execute a command with a working directory.
/// This wraps the command in a `cd &&` prefix.
pub fn execute_command_in_dir(
    state: &SSHState,
    command: &str,
    working_dir: &str,
) -> Result<CommandResult, AppError> {
    let full_command = format!("cd {} && {}", working_dir, command);
    execute_command(state, &full_command)
}

/// Check if the remote connection is still alive by executing a simple command.
pub fn is_alive(state: &SSHState) -> bool {
    state
        .with_session(|session, _sftp| {
            let mut channel = session.channel_session()?;
            channel.exec("true")?;
            channel.wait_close()?;
            Ok(())
        })
        .is_ok()
}
