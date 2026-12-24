//! Talari's own Rust, imported from `talari-native`: what the TSX layer cannot reach on its own.

use keyring::{Entry, Error};
use nsh_core::prelude::*;

#[native_module("talari-native")]
fn native(registry: &mut Registry) {
    registry.module::<Secrets>();
}

/// Secrets kept in the system's credential store (the macOS Keychain, the Windows Credential Manager, the Secret
/// Service on Linux), each by a service and an account.
#[module]
pub struct Secrets;

#[module]
impl Secrets {
    /// The secret saved for `account` under `service`; `null` when there is none.
    pub async fn get(service: String, account: String) -> Result<Option<String>, String> {
        run(move || match Entry::new(&service, &account)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(error),
        })
        .await
    }

    /// Saves `secret` for `account` under `service`, in place of any saved before.
    pub async fn set(service: String, account: String, secret: String) -> Result<(), String> {
        run(move || Entry::new(&service, &account)?.set_password(&secret)).await
    }

    /// Forgets the secret saved for `account` under `service`; nothing to forget is not an error.
    pub async fn remove(service: String, account: String) -> Result<(), String> {
        run(move || match Entry::new(&service, &account)?.delete_credential() {
            Err(Error::NoEntry) => Ok(()),
            other => other,
        })
        .await
    }
}

// The store may block (a Keychain prompt, a D-Bus round trip): off the UI thread.
async fn run<R: Send + 'static>(f: impl FnOnce() -> keyring::Result<R> + Send + 'static) -> Result<R, String> {
    match blocking(f).await {
        Ok(result) => result.map_err(|error| error.to_string()),
        Err(_) => Err("The credential store stopped answering.".to_owned()),
    }
}
