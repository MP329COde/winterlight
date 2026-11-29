//! macOS : fenêtre AppKit au niveau juste sous les icônes du Finder, présente
//! sur tous les Spaces et ignorée par Exposé / Cmd-Tab.

use super::Support;
use objc2::runtime::AnyObject;
use tauri::{AppHandle, Monitor, WebviewWindow};

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGWindowLevelForKey(key: i32) -> i32;
}

const DESKTOP_ICON_WINDOW_LEVEL_KEY: i32 = 18;
const CAN_JOIN_ALL_SPACES: usize = 1 << 0;
const STATIONARY: usize = 1 << 4;
const IGNORES_CYCLE: usize = 1 << 6;

pub fn desktop_level() -> isize {
    unsafe { CGWindowLevelForKey(DESKTOP_ICON_WINDOW_LEVEL_KEY) as isize - 1 }
}

pub fn support(_app: &AppHandle) -> Support {
    Support {
        platform: "macos",
        backend: "appkit".into(),
        supported: true,
        reason: "Fond animé macOS sous les icônes du Finder, sur chaque écran et chaque Space.".into(),
    }
}

/// Appelé sur le thread principal.
pub fn attach(window: &WebviewWindow, _monitor: &Monitor) -> Result<(), String> {
    window.set_ignore_cursor_events(true).map_err(|e| e.to_string())?;
    let pointer = window.ns_window().map_err(|e| e.to_string())? as *mut AnyObject;
    if pointer.is_null() {
        return Err("Fenêtre native indisponible.".into());
    }
    // La NSWindow appartient à la fenêtre Tauri vivante ; thread principal.
    unsafe {
        let _: () = objc2::msg_send![pointer, setLevel: desktop_level()];
        let behavior: usize = objc2::msg_send![pointer, collectionBehavior];
        let behavior = behavior | CAN_JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE;
        let _: () = objc2::msg_send![pointer, setCollectionBehavior: behavior];
        let _: () = objc2::msg_send![pointer, setHasShadow: false];
    }
    Ok(())
}

/// Coordonnées logiques (points) : correctes même entre écrans Retina et non Retina.
pub fn place(window: &WebviewWindow, monitor: &Monitor) -> Result<(), String> {
    let scale = monitor.scale_factor();
    window
        .set_size(monitor.size().to_logical::<f64>(scale))
        .map_err(|e| e.to_string())?;
    window
        .set_position(monitor.position().to_logical::<f64>(scale))
        .map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())
}

pub fn after_detach() {}

#[link(name = "IOKit", kind = "framework")]
unsafe extern "C" {
    fn IOPSCopyPowerSourcesInfo() -> *const std::ffi::c_void;
    fn IOPSGetProvidingPowerSourceType(blob: *const std::ffi::c_void) -> *const std::ffi::c_void;
}

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFRelease(value: *const std::ffi::c_void);
    fn CFStringGetCString(
        string: *const std::ffi::c_void,
        buffer: *mut std::ffi::c_char,
        size: isize,
        encoding: u32,
    ) -> bool;
}

/// `true` si l'alimentation provient de la batterie (IOKit).
pub fn on_battery() -> bool {
    unsafe {
        let blob = IOPSCopyPowerSourcesInfo();
        if blob.is_null() {
            return false;
        }
        let kind = IOPSGetProvidingPowerSourceType(blob);
        let mut buffer = [0 as std::ffi::c_char; 64];
        const UTF8: u32 = 0x0800_0100;
        let battery = !kind.is_null()
            && CFStringGetCString(kind, buffer.as_mut_ptr(), buffer.len() as isize, UTF8)
            && std::ffi::CStr::from_ptr(buffer.as_ptr()).to_bytes() == b"Battery Power";
        CFRelease(blob);
        battery
    }
}

/// WKWebView suspend déjà le rendu des fenêtres occultées par une app plein écran.
pub fn fullscreen_app(_app: &AppHandle) -> bool {
    false
}

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGEventSourceSecondsSinceLastEventType(state: i32, event: u32) -> f64;
}

/// Secondes depuis la dernière saisie (clavier, souris, trackpad).
pub fn idle_seconds() -> Option<f64> {
    Some(unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) })
}

/// État thermique public d'AppKit : 0 nominal, 1 correct, 2 sérieux, 3 critique.
pub fn thermal_state() -> Option<u8> {
    unsafe {
        let info: *mut AnyObject = objc2::msg_send![objc2::class!(NSProcessInfo), processInfo];
        if info.is_null() {
            return None;
        }
        let state: isize = objc2::msg_send![info, thermalState];
        Some(state.clamp(0, 3) as u8)
    }
}

/// Niveau « économiseur d'écran » : au-dessus des fenêtres et de la barre des menus.
pub fn cover_screen(window: &WebviewWindow) -> Result<(), String> {
    let pointer = window.ns_window().map_err(|e| e.to_string())? as *mut AnyObject;
    if pointer.is_null() {
        return Err("Fenêtre native indisponible.".into());
    }
    unsafe {
        const SCREENSAVER_WINDOW_LEVEL_KEY: i32 = 13;
        let level = CGWindowLevelForKey(SCREENSAVER_WINDOW_LEVEL_KEY) as isize;
        let _: () = objc2::msg_send![pointer, setLevel: level];
        let behavior: usize = objc2::msg_send![pointer, collectionBehavior];
        let _: () = objc2::msg_send![pointer, setCollectionBehavior: behavior | CAN_JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE];
    }
    Ok(())
}
