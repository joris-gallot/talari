//! Talari's own Rust, imported from `talari-native`: what the TSX layer cannot reach on its own.

use keyring::{Entry, Error};
use nsh_core::{prelude::*, shader::Shader};

#[native_module("talari-native")]
fn native(registry: &mut Registry) {
    registry.module::<Secrets>();
    registry.module::<Wgsl>();
}

/// WGSL checked as a `Shader`, `ShaderEffect` or `ScreenEffect` compiles it, without drawing it: a skin's shaders,
/// whose mistakes the views only log.
#[module]
pub struct Wgsl;

#[module]
impl Wgsl {
    /// Why `source` does not compile, with its line and column (`19:24: no definition in scope for identifier: ...`);
    /// `null` when it does, or when it could not be checked.
    pub async fn check(source: String) -> Option<String> {
        // naga takes a while over a long shader: off the UI thread.
        blocking(move || compile_error(&source)).await.ok().flatten()
    }
}

fn compile_error(source: &str) -> Option<String> {
    Shader::compile(source).err().map(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::compile_error;

    #[test]
    fn an_effect_compiles_and_a_missing_name_is_placed() {
        let effect = |amount: &str| format!("fn shade(uv: vec2f) -> vec4f {{\n  let c = sample_content(uv);\n  return vec4f(c.rgb * {amount}, 1.0);\n}}");
        assert_eq!(compile_error(&effect("1.0")), None);
        let refused = compile_error(&effect("gust")).expect("refused");
        assert!(refused.starts_with("3:24: "), "{refused}");
        assert!(refused.contains("gust"), "{refused}");
    }

    // An example an agent copies must compile as it is.
    #[test]
    fn the_skin_skills_shaders_compile() {
        let skill = include_str!("../../../skills/talari-skins/SKILL.md");
        let blocks: Vec<&str> = skill.split("```wgsl\n").skip(1).map(|rest| rest.split("```").next().unwrap_or("")).collect();
        assert!(blocks.len() >= 4, "found {} blocks", blocks.len());
        for block in blocks {
            assert_eq!(compile_error(block), None, "{block}");
        }
    }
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
