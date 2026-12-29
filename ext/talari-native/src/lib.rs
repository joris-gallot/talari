//! Talari's own Rust, imported from `talari-native`: what the TSX layer cannot reach on its own.

use keyring::{Entry, Error};
use nsh_core::{prelude::*, shader::Shader};

#[native_module("talari-native")]
fn native(registry: &mut Registry) {
    registry.module::<Secrets>();
    registry.module::<Wgsl>();
    registry.module::<Picture>();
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

/// A skin's pictures, changed before Talari keeps them.
#[module]
pub struct Picture;

#[module]
impl Picture {
    /// The picture in `bytes` (PNG, JPEG, WebP or GIF) with `key`, a `#rrggbb` color, made clear, as a PNG: a sprite
    /// generated on a flat background. `null` when it is not a picture this reads, or `key` not such a color.
    pub async fn key(bytes: Vec<u8>, key: String) -> Option<Vec<u8>> {
        blocking(move || keyed(&bytes, &key)).await.ok().flatten()
    }
}

// How far from the key, in RGB from 0 to 1, a color starts to show, and from where it shows whole.
const KEY_NEAR: f32 = 0.12;
const KEY_FAR: f32 = 0.3;
// How far an edge leans the key's way before it is taken back: a sprite's own colors lean a little.
const KEY_LEAN: f32 = 0.12;

fn keyed(bytes: &[u8], key: &str) -> Option<Vec<u8>> {
    let key = hex_color(key)?;
    let mut picture = image::load_from_memory(bytes).ok()?.to_rgba8();
    let (width, height) = picture.dimensions();
    let shown: Vec<f32> = picture
        .pixels()
        .map(|pixel| {
            let distance = (0..3).map(|i| (f32::from(pixel.0[i]) / 255.0 - key[i]).powi(2)).sum::<f32>().sqrt();
            let t = ((distance - KEY_NEAR) / (KEY_FAR - KEY_NEAR)).clamp(0.0, 1.0);
            t * t * (3.0 - 2.0 * t)
        })
        .collect();
    let at = |x: i64, y: i64| (x >= 0 && y >= 0 && x < i64::from(width) && y < i64::from(height)).then(|| shown[(y * i64::from(width) + x) as usize]);
    // The key's hue, without its lightness: what an edge mixed with it leans toward.
    let key_gray = (key[0] + key[1] + key[2]) / 3.0;
    let lean = key.map(|k| k - key_gray);
    let lean_length = lean.iter().map(|v| v * v).sum::<f32>().sqrt();
    for (index, pixel) in picture.pixels_mut().enumerate() {
        let alpha = shown[index];
        let (x, y) = ((index as u32 % width) as i64, (index as u32 / width) as i64);
        let edge = alpha < 1.0 || (-1..=1).any(|dy| (-1..=1).any(|dx| at(x + dx, y + dy).is_some_and(|near| near < 0.5)));
        if !edge {
            continue;
        }
        let mut color = [0, 1, 2].map(|i| f32::from(pixel.0[i]) / 255.0);
        // An edge mixed with the key keeps none of its hue: what of it leans the key's way is taken out.
        if lean_length > 0.05 {
            let gray = (color[0] + color[1] + color[2]) / 3.0;
            let toward = (0..3).map(|i| (color[i] - gray) * lean[i]).sum::<f32>() / lean_length - KEY_LEAN;
            if toward > 0.0 {
                color = [0, 1, 2].map(|i| color[i] - toward * lean[i] / lean_length);
            }
        }
        let channel = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
        pixel.0 = [channel(color[0]), channel(color[1]), channel(color[2]), (f32::from(pixel.0[3]) * alpha).round() as u8];
    }
    let mut png = Vec::new();
    picture.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).ok()?;
    Some(png)
}

fn hex_color(text: &str) -> Option<[f32; 3]> {
    let digits = text.strip_prefix('#')?;
    if digits.len() != 6 || !digits.is_ascii() {
        return None;
    }
    let channel = |i: usize| u8::from_str_radix(&digits[i..i + 2], 16).ok().map(|v| f32::from(v) / 255.0);
    Some([channel(0)?, channel(2)?, channel(4)?])
}

#[cfg(test)]
mod tests {
    use super::{compile_error, keyed};

    #[test]
    fn an_effect_compiles_and_a_missing_name_is_placed() {
        let effect = |amount: &str| format!("fn shade(uv: vec2f) -> vec4f {{\n  let c = sample_content(uv);\n  return vec4f(c.rgb * {amount}, 1.0);\n}}");
        assert_eq!(compile_error(&effect("1.0")), None);
        let refused = compile_error(&effect("gust")).expect("refused");
        assert!(refused.starts_with("3:24: "), "{refused}");
        assert!(refused.contains("gust"), "{refused}");
    }

    #[test]
    fn a_keyed_picture_is_clear_where_its_key_was() {
        let mut picture = image::RgbaImage::from_pixel(3, 1, image::Rgba([255, 0, 255, 255]));
        // Half the sprite's orange, half the key's magenta: an edge; then the orange itself.
        picture.put_pixel(1, 0, image::Rgba([235, 56, 150, 255]));
        picture.put_pixel(2, 0, image::Rgba([214, 112, 46, 255]));
        let mut png = Vec::new();
        picture.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        let out = image::load_from_memory(&keyed(&png, "#ff00ff").expect("keyed")).unwrap().to_rgba8();
        assert_eq!(out.get_pixel(0, 0).0[3], 0);
        assert_eq!(out.get_pixel(2, 0).0, [214, 112, 46, 255]);
        let edge = out.get_pixel(1, 0).0;
        assert_eq!(edge[3], 255);
        assert!(edge[1] > 120 && edge[2] < 120, "no magenta left in it: {edge:?}");
        assert_eq!(keyed(&png, "magenta"), None);

        // A sprite's own color against the key, with no mix between them, stays as it is.
        let mut sharp = image::RgbaImage::from_pixel(2, 1, image::Rgba([255, 0, 255, 255]));
        sharp.put_pixel(1, 0, image::Rgba([214, 112, 46, 255]));
        let mut png = Vec::new();
        sharp.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        let out = image::load_from_memory(&keyed(&png, "#ff00ff").expect("keyed")).unwrap().to_rgba8();
        assert_eq!(out.get_pixel(1, 0).0, [214, 112, 46, 255]);
        assert_eq!(keyed(b"not a picture", "#ff00ff"), None);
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

    // The shaders of the skins Talari ships (their `/* wgsl */` literals, with skins/wgsl.ts's pieces put in), and Talari's own.
    #[test]
    fn the_shipped_skins_shaders_compile() {
        let literals = |ts: &str| -> Vec<String> {
            ts.split("/* wgsl */ `").skip(1).map(|rest| rest.split('`').next().unwrap_or("").to_owned()).collect()
        };
        let shared = literals(include_str!("../../../skins/wgsl.ts"));
        let modules = [
            include_str!("../../../skins/drift.ts"),
            include_str!("../../../skins/rivage/index.ts"),
            include_str!("../../../skins/cabane/index.ts"),
            include_str!("../../../skins/atelier/index.ts"),
        ];
        // Talari's own, which draws a background as dots, with them.
        let own = shared.iter().filter(|wgsl| wgsl.contains("fn shade(")).cloned();
        let shaders: Vec<String> = modules.iter().flat_map(|ts| literals(ts)).chain(own).collect();
        assert!(shaders.len() >= 3, "found {} shaders", shaders.len());
        for shader in shaders {
            let source = shader.replace("${uniforms}", &shared[0]).replace("${noise}", &shared[1]);
            assert!(!source.contains("${"), "{source}");
            assert_eq!(compile_error(&source), None, "{source}");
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
