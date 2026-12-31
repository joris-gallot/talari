//! Talari's own Rust, imported from `talari-native`: what the TSX layer cannot reach on its own.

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

    /// The picture in `bytes`, in any format the system reads (HEIC, AVIF, TIFF...), as a JPEG turned upright, its
    /// longer side at most `max_side` pixels. `null` when the system does not read it, or on a system that cannot.
    pub async fn jpeg(bytes: Vec<u8>, max_side: u32) -> Option<Vec<u8>> {
        blocking(move || jpeg::encode(&bytes, max_side)).await.ok().flatten()
    }
}

#[cfg(not(target_os = "macos"))]
mod jpeg {
    pub fn encode(_bytes: &[u8], _max_side: u32) -> Option<Vec<u8>> {
        None
    }
}

#[cfg(target_os = "macos")]
mod jpeg {
    use objc2_core_foundation::{CFBoolean, CFData, CFDictionary, CFMutableData, CFNumber, CFString, CFType};
    use objc2_image_io::{
        CGImageDestination, CGImageSource, kCGImageDestinationLossyCompressionQuality, kCGImageSourceCreateThumbnailFromImageAlways,
        kCGImageSourceCreateThumbnailWithTransform, kCGImageSourceThumbnailMaxPixelSize,
    };

    // What a photo is encoded at: hardly told from the original, about a tenth of its size.
    const QUALITY: f64 = 0.85;

    pub fn encode(bytes: &[u8], max_side: u32) -> Option<Vec<u8>> {
        let source = unsafe { CGImageSource::with_data(&CFData::from_bytes(bytes), None) }?;
        if unsafe { source.count() } == 0 {
            return None;
        }
        // A thumbnail drawn from the full picture, never from one the file embeds: scaled, and turned by its orientation.
        let side = CFNumber::new_i64(i64::from(max_side.max(1)));
        let yes = CFBoolean::new(true);
        let keys: [&CFString; 3] = unsafe { [kCGImageSourceCreateThumbnailFromImageAlways, kCGImageSourceCreateThumbnailWithTransform, kCGImageSourceThumbnailMaxPixelSize] };
        let values: [&CFType; 3] = [yes.as_ref(), yes.as_ref(), side.as_ref()];
        let options = CFDictionary::<CFString, CFType>::from_slices(&keys, &values);
        let picture = unsafe { source.thumbnail_at_index(0, Some(options.as_ref())) }?;
        let out = CFMutableData::new(None, 0)?;
        let destination = unsafe { CGImageDestination::with_data(&out, &CFString::from_static_str("public.jpeg"), 1, None) }?;
        let quality = CFNumber::new_f64(QUALITY);
        let properties = CFDictionary::<CFString, CFType>::from_slices(&[unsafe { kCGImageDestinationLossyCompressionQuality }], &[quality.as_ref()]);
        unsafe { destination.add_image(&picture, Some(properties.as_ref())) };
        if !unsafe { destination.finalize() } {
            return None;
        }
        let encoded = out.to_vec();
        (!encoded.is_empty()).then_some(encoded)
    }
}

// The browser keys no picture: its window keys a sprite as it draws it.
#[cfg(target_arch = "wasm32")]
fn keyed(_bytes: &[u8], _key: &str) -> Option<Vec<u8>> {
    None
}

// How far from the key, in RGB from 0 to 1, a color starts to show, and from where it shows whole.
#[cfg(not(target_arch = "wasm32"))]
const KEY_NEAR: f32 = 0.12;
#[cfg(not(target_arch = "wasm32"))]
const KEY_FAR: f32 = 0.3;
// How far an edge leans the key's way before it is taken back: a sprite's own colors lean a little.
#[cfg(not(target_arch = "wasm32"))]
const KEY_LEAN: f32 = 0.12;

#[cfg(not(target_arch = "wasm32"))]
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

#[cfg(not(target_arch = "wasm32"))]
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

    #[cfg(target_os = "macos")]
    #[test]
    fn a_picture_the_system_reads_becomes_a_jpeg_no_larger_than_asked() {
        use super::jpeg;

        // A TIFF stands in for a HEIC: the image crate here writes neither, and ImageIO reads both.
        let mut tiff = Vec::new();
        let picture = image::RgbImage::from_pixel(400, 100, image::Rgb([214, 112, 46]));
        picture.write_to(&mut std::io::Cursor::new(&mut tiff), image::ImageFormat::Tiff).unwrap();
        let encoded = jpeg::encode(&tiff, 200).expect("encoded");
        assert_eq!(&encoded[..3], &[0xff, 0xd8, 0xff]);
        let decoded = image::load_from_memory_with_format(&encoded, image::ImageFormat::Jpeg).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (200, 50));
        assert_eq!(jpeg::encode(b"not a picture", 200), None);
    }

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

    // The shaders of the skins Talari ships (their `/* wgsl */` literals), Talari's own in skins/wgsl.ts, and the web demo's skin.
    #[test]
    fn the_shipped_skins_shaders_compile() {
        let literals = |ts: &str| -> Vec<String> {
            ts.split("/* wgsl */ `").skip(1).map(|rest| rest.split('`').next().unwrap_or("").to_owned()).collect()
        };
        let modules = [
            include_str!("../../../skins/wgsl.ts"),
            include_str!("../../../skins/plume/index.ts"),
            include_str!("../../../skins/rivage/index.ts"),
            include_str!("../../../demo/horizon.ts"),
        ];
        let shaders: Vec<String> = modules.iter().flat_map(|ts| literals(ts)).collect();
        assert!(shaders.len() >= 4, "found {} shaders", shaders.len());
        for source in shaders {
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
        run(move || store::get(&service, &account)).await
    }

    /// Saves `secret` for `account` under `service`, in place of any saved before.
    pub async fn set(service: String, account: String, secret: String) -> Result<(), String> {
        run(move || store::set(&service, &account, &secret)).await
    }

    /// Forgets the secret saved for `account` under `service`; nothing to forget is not an error.
    pub async fn remove(service: String, account: String) -> Result<(), String> {
        run(move || store::remove(&service, &account)).await
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod store {
    use keyring::{Entry, Error, Result};

    pub fn get(service: &str, account: &str) -> Result<Option<String>> {
        match Entry::new(service, account)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(Error::NoEntry) => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub fn set(service: &str, account: &str, secret: &str) -> Result<()> {
        Entry::new(service, account)?.set_password(secret)
    }

    pub fn remove(service: &str, account: &str) -> Result<()> {
        match Entry::new(service, account)?.delete_credential() {
            Err(Error::NoEntry) => Ok(()),
            other => other,
        }
    }
}

// A browser has no credential store: every call says so.
#[cfg(target_arch = "wasm32")]
mod store {
    const NONE: &str = "This browser has no credential store.";

    pub fn get(_service: &str, _account: &str) -> Result<Option<String>, &'static str> {
        Err(NONE)
    }

    pub fn set(_service: &str, _account: &str, _secret: &str) -> Result<(), &'static str> {
        Err(NONE)
    }

    pub fn remove(_service: &str, _account: &str) -> Result<(), &'static str> {
        Err(NONE)
    }
}

// The web has no thread to block: the work runs in place.
#[cfg(target_arch = "wasm32")]
async fn blocking<R>(f: impl FnOnce() -> R) -> Result<R, ()> {
    Ok(f())
}

// The store may block (a Keychain prompt, a D-Bus round trip): off the UI thread.
async fn run<R: Send + 'static, E: std::fmt::Display + Send + 'static>(f: impl FnOnce() -> Result<R, E> + Send + 'static) -> Result<R, String> {
    match blocking(f).await {
        Ok(result) => result.map_err(|error| error.to_string()),
        Err(_) => Err("The credential store stopped answering.".to_owned()),
    }
}
