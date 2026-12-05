//! Image fixe de la scène posée comme fond d'écran du système.
//!
//! La fenêtre du fond animé n'existe pas sur l'écran verrouillé (macOS y affiche le fond
//! du système) ni pendant le démarrage, la mise en veille ou après la fermeture : une image
//! de la scène y prend le relais. Le fond d'origine est mémorisé une fois et rétabli quand
//! l'option est désactivée.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

const MAX_BYTES: usize = 40 << 20;

#[derive(Default)]
pub struct StillState(Mutex<Option<String>>);

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("still");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn decode_base64(text: &str) -> Result<Vec<u8>, String> {
    fn value(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let (mut buffer, mut bits) = (0u32, 0u32);
    for &c in text.as_bytes() {
        if c == b'=' || c.is_ascii_whitespace() {
            continue;
        }
        buffer = (buffer << 6) | value(c).ok_or("Image invalide.")?;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

/// Décode une URL `data:image/jpeg;base64,…` produite par le canevas.
pub fn decode_data_url(url: &str) -> Result<Vec<u8>, String> {
    let payload = url
        .strip_prefix("data:image/jpeg;base64,")
        .or_else(|| url.strip_prefix("data:image/png;base64,"))
        .ok_or("Format d'image non pris en charge.")?;
    if payload.len() > MAX_BYTES * 4 / 3 {
        return Err("Image trop lourde.".into());
    }
    let bytes = decode_base64(payload)?;
    let jpeg = bytes.starts_with(&[0xFF, 0xD8, 0xFF]);
    let png = bytes.starts_with(&[0x89, b'P', b'N', b'G']);
    if !(jpeg || png) {
        return Err("Image invalide.".into());
    }
    Ok(bytes)
}

/// Pose l'image (fichier au nom changeant : macOS garde en cache un chemin déjà utilisé).
#[tauri::command]
pub async fn set_still_wallpaper(app: AppHandle, window: tauri::WebviewWindow, image: String, key: String) -> Result<(), String> {
    // Une seule source : la fenêtre du fond de l'écran principal.
    let primary = crate::desktop::primary_wallpaper(&app).map(|w| w.label().to_string());
    if primary.as_deref() != Some(window.label()) {
        return Ok(());
    }
    if key.len() > 4096 {
        return Err("Clé d'image invalide.".into());
    }
    let state = app.state::<StillState>();
    let mut last_key = state.0.lock().map_err(|e| e.to_string())?;
    if last_key.as_deref() == Some(&key) {
        return Ok(());
    }
    let bytes = decode_data_url(&image)?;
    let dir = folder(&app)?;
    let original = dir.join("original.txt");
    if !original.exists() {
        if let Some(current) = platform::current() {
            if !current.starts_with(&dir) {
                let _ = fs::write(&original, current.to_string_lossy().as_bytes());
            }
        }
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = dir.join(format!("winterlight-{stamp}.jpg"));
    fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    if let Err(error) = apply(&app, &path) {
        let _ = fs::remove_file(&path);
        return Err(error);
    }
    *last_key = Some(key);
    // Les anciennes images sont retirées une fois la nouvelle en place.
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let other = entry.path();
            if other != path && other.extension().is_some_and(|ext| ext == "jpg") {
                let _ = fs::remove_file(other);
            }
        }
    }
    Ok(())
}

/// Rétablit le fond d'écran d'avant Winterlight.
#[tauri::command]
pub async fn restore_still_wallpaper(app: AppHandle) -> Result<(), String> {
    let state = app.state::<StillState>();
    let mut last_key = state.0.lock().map_err(|e| e.to_string())?;
    *last_key = None;
    let dir = folder(&app)?;
    let original = dir.join("original.txt");
    let Ok(previous) = fs::read_to_string(&original) else {
        return Ok(());
    };
    let previous = PathBuf::from(previous.trim());
    if previous.exists() {
        apply(&app, &previous)?;
    }
    let _ = fs::remove_file(original);
    Ok(())
}

/// À la fermeture de Winterlight : rétablit le fond d'écran d'avant, pour ne laisser ni image figée ni
/// bande de mémoire graphique. Appelé depuis le fil principal (événement de sortie) : pas de relais
/// par `run_on_main_thread`, qui attendrait indéfiniment ce même fil.
pub fn restore_on_exit(app: &AppHandle) {
    let Ok(dir) = folder(app) else { return };
    let original = dir.join("original.txt");
    let Ok(previous) = fs::read_to_string(&original) else { return };
    let previous = PathBuf::from(previous.trim());
    if previous.exists() && platform::set(&previous).is_ok() {
        let _ = fs::remove_file(original);
    }
}

fn apply(app: &AppHandle, path: &Path) -> Result<(), String> {
    let path = path.to_path_buf();
    let (sender, receiver) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = sender.send(platform::set(&path));
    })
    .map_err(|e| e.to_string())?;
    receiver
        .recv_timeout(std::time::Duration::from_secs(10))
        .map_err(|_| "Le système n'a pas répondu.".to_string())?
}

#[cfg(target_os = "macos")]
mod platform {
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use std::ffi::CString;
    use std::path::{Path, PathBuf};

    unsafe fn ns_string(text: &str) -> *mut AnyObject {
        let c = CString::new(text).unwrap_or_default();
        unsafe { msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()] }
    }

    pub fn current() -> Option<PathBuf> {
        unsafe {
            let workspace: *mut AnyObject = msg_send![class!(NSWorkspace), sharedWorkspace];
            let screen: *mut AnyObject = msg_send![class!(NSScreen), mainScreen];
            if workspace.is_null() || screen.is_null() {
                return None;
            }
            let url: *mut AnyObject = msg_send![workspace, desktopImageURLForScreen: screen];
            if url.is_null() {
                return None;
            }
            let path: *mut AnyObject = msg_send![url, path];
            if path.is_null() {
                return None;
            }
            let utf8: *const std::ffi::c_char = msg_send![path, UTF8String];
            (!utf8.is_null()).then(|| PathBuf::from(std::ffi::CStr::from_ptr(utf8).to_string_lossy().into_owned()))
        }
    }

    /// Thread principal. Chaque écran reçoit l'image (remplissage, comme un fond photo).
    pub fn set(path: &Path) -> Result<(), String> {
        unsafe {
            let workspace: *mut AnyObject = msg_send![class!(NSWorkspace), sharedWorkspace];
            let url: *mut AnyObject = msg_send![class!(NSURL), fileURLWithPath: ns_string(&path.to_string_lossy())];
            let options: *mut AnyObject = msg_send![class!(NSDictionary), dictionary];
            let screens: *mut AnyObject = msg_send![class!(NSScreen), screens];
            if workspace.is_null() || url.is_null() || screens.is_null() {
                return Err("Fond d'écran du système inaccessible.".into());
            }
            let count: usize = msg_send![screens, count];
            let mut ok = false;
            for i in 0..count {
                let screen: *mut AnyObject = msg_send![screens, objectAtIndex: i];
                let error: *mut *mut AnyObject = std::ptr::null_mut();
                let done: bool = msg_send![workspace, setDesktopImageURL: url, forScreen: screen, options: options, error: error];
                ok |= done;
            }
            if ok { Ok(()) } else { Err("Le système a refusé le fond d'écran.".into()) }
        }
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_GETDESKWALLPAPER, SPI_SETDESKWALLPAPER,
    };

    pub fn current() -> Option<PathBuf> {
        let mut buffer = [0u16; 1024];
        let ok = unsafe { SystemParametersInfoW(SPI_GETDESKWALLPAPER, buffer.len() as u32, buffer.as_mut_ptr().cast(), 0) };
        let len = buffer.iter().position(|&c| c == 0).unwrap_or(0);
        (ok != 0 && len > 0).then(|| PathBuf::from(String::from_utf16_lossy(&buffer[..len])))
    }

    pub fn set(path: &Path) -> Result<(), String> {
        let mut wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let ok = unsafe {
            SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, wide.as_mut_ptr().cast(), SPIF_UPDATEINIFILE | SPIF_SENDCHANGE)
        };
        if ok != 0 { Ok(()) } else { Err("Le système a refusé le fond d'écran.".into()) }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use std::path::{Path, PathBuf};
    use std::process::Command;

    pub fn current() -> Option<PathBuf> {
        let output = Command::new("gsettings").args(["get", "org.gnome.desktop.background", "picture-uri"]).output().ok()?;
        let text = String::from_utf8_lossy(&output.stdout).trim().trim_matches('\'').to_string();
        text.strip_prefix("file://").map(PathBuf::from)
    }

    pub fn set(path: &Path) -> Result<(), String> {
        let uri = format!("file://{}", path.to_string_lossy());
        let mut ok = false;
        for key in ["picture-uri", "picture-uri-dark"] {
            ok |= Command::new("gsettings")
                .args(["set", "org.gnome.desktop.background", key, &uri])
                .status()
                .is_ok_and(|s| s.success());
        }
        if ok { Ok(()) } else { Err("gsettings indisponible : fond d'écran du système inchangé.".into()) }
    }
}

#[cfg(test)]
mod tests {
    use super::decode_data_url;

    #[test]
    fn decodes_jpeg_data_urls_only() {
        // FF D8 FF E0 en base64.
        assert_eq!(decode_data_url("data:image/jpeg;base64,/9j/4A==").unwrap(), vec![0xFF, 0xD8, 0xFF, 0xE0]);
        assert!(decode_data_url("data:image/jpeg;base64,AAAA").is_err());
        assert!(decode_data_url("data:text/html;base64,/9j/4A==").is_err());
        assert!(decode_data_url("data:image/jpeg;base64,/9j/4A=!").is_err());
    }
}
