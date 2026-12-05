//! Windows : la fenêtre de rendu devient enfant du calque WorkerW créé par
//! Explorer derrière les icônes (Windows 10, Windows 11 et 11 24H2+).

use super::Support;
use std::ptr::null_mut;
use tauri::{AppHandle, Monitor, WebviewWindow};
use windows_sys::Win32::Foundation::{GetLastError, SetLastError, HWND, LPARAM, POINT, TRUE};
use windows_sys::Win32::Graphics::Gdi::ScreenToClient;
use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows_sys::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, FindWindowExW, FindWindowW, GetParent, GetWindowLongPtrW, SendMessageTimeoutW, SetParent,
    SetWindowLongPtrW, SetWindowPos, SystemParametersInfoW, GWL_EXSTYLE, GWL_STYLE, SMTO_NORMAL,
    SPI_GETDESKWALLPAPER, SPI_SETDESKWALLPAPER, SWP_NOACTIVATE, SWP_NOZORDER, SWP_SHOWWINDOW,
    WS_CAPTION, WS_CHILD, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
    WS_THICKFRAME,
};

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn support(_app: &AppHandle) -> Support {
    Support {
        platform: "windows",
        backend: "workerw".into(),
        supported: true,
        reason: "Fond animé Windows sous les icônes du bureau, sur chaque écran.".into(),
    }
}

unsafe extern "system" fn find_legacy_workerw(top: HWND, result: LPARAM) -> i32 {
    let defview = FindWindowExW(top, null_mut(), wide("SHELLDLL_DefView").as_ptr(), std::ptr::null());
    if !defview.is_null() {
        let worker = FindWindowExW(null_mut(), top, wide("WorkerW").as_ptr(), std::ptr::null());
        if !worker.is_null() {
            *(result as *mut HWND) = worker;
        }
    }
    TRUE
}

/// Demande à Progman de créer le calque WorkerW puis le retrouve.
fn desktop_layer() -> Result<HWND, String> {
    unsafe {
        let progman = FindWindowW(wide("Progman").as_ptr(), std::ptr::null());
        if progman.is_null() {
            return Err("Explorer (Progman) est introuvable.".into());
        }
        let mut answer = 0usize;
        SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, SMTO_NORMAL, 1000, &mut answer);
        SendMessageTimeoutW(progman, 0x052C, 0, 0, SMTO_NORMAL, 1000, &mut answer);
        // Windows 11 24H2+ : WorkerW est un enfant de Progman, sous SHELLDLL_DefView.
        let child = FindWindowExW(progman, null_mut(), wide("WorkerW").as_ptr(), std::ptr::null());
        if !child.is_null() {
            return Ok(child);
        }
        // Windows 10 / 11 antérieurs : WorkerW de premier niveau après celui des icônes.
        let mut worker: HWND = null_mut();
        EnumWindows(Some(find_legacy_workerw), &mut worker as *mut HWND as LPARAM);
        if !worker.is_null() {
            return Ok(worker);
        }
        Err("Calque du bureau WorkerW introuvable.".into())
    }
}

fn hwnd(window: &WebviewWindow) -> Result<HWND, String> {
    Ok(window.hwnd().map_err(|e| e.to_string())?.0 as HWND)
}

pub fn attach(window: &WebviewWindow, _monitor: &Monitor) -> Result<(), String> {
    let handle = hwnd(window)?;
    let layer = desktop_layer()?;
    unsafe {
        let style = GetWindowLongPtrW(handle, GWL_STYLE) as u32;
        let style = (style & !(WS_POPUP | WS_CAPTION | WS_THICKFRAME)) | WS_CHILD;
        SetWindowLongPtrW(handle, GWL_STYLE, style as isize);
        let ex = GetWindowLongPtrW(handle, GWL_EXSTYLE) as u32;
        let ex = (ex & !WS_EX_APPWINDOW) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
        SetWindowLongPtrW(handle, GWL_EXSTYLE, ex as isize);
        SetLastError(0);
        if SetParent(handle, layer).is_null() && GetLastError() != 0 {
            return Err("Impossible d’attacher la fenêtre au bureau.".into());
        }
    }
    Ok(())
}

/// Coordonnées physiques converties dans le repère du calque parent.
pub fn place(window: &WebviewWindow, monitor: &Monitor) -> Result<(), String> {
    let handle = hwnd(window)?;
    let parent = unsafe { GetParent(handle) };
    if parent.is_null() {
        return Err("La fenêtre n'est plus attachée au bureau.".into());
    }
    let mut origin = POINT { x: monitor.position().x, y: monitor.position().y };
    unsafe {
        ScreenToClient(parent, &mut origin);
        if SetWindowPos(
            handle,
            null_mut(),
            origin.x,
            origin.y,
            monitor.size().width as i32,
            monitor.size().height as i32,
            SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW,
        ) == 0
        {
            return Err("Impossible de positionner le fond animé.".into());
        }
    }
    Ok(())
}

/// Réapplique le fond d'écran système pour effacer la dernière image rendue.
pub fn after_detach() {
    unsafe {
        let mut path = [0u16; 260];
        if SystemParametersInfoW(SPI_GETDESKWALLPAPER, path.len() as u32, path.as_mut_ptr().cast(), 0) != 0 {
            SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, path.as_mut_ptr().cast(), 0);
        }
    }
}

pub fn on_battery() -> bool {
    let mut status: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return false;
    }
    // Sur secteur débranché, ou économiseur de batterie actif.
    status.ACLineStatus == 0 || status.SystemStatusFlag == 1
}

/// Jeu, vidéo plein écran ou présentation en cours.
pub fn fullscreen_app(_app: &AppHandle) -> bool {
    let mut state = 0;
    if unsafe { SHQueryUserNotificationState(&mut state) } != 0 {
        return false;
    }
    matches!(state, QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE)
}

pub fn idle_seconds() -> Option<f64> {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    if unsafe { GetLastInputInfo(&mut info) } == 0 {
        return None;
    }
    Some(unsafe { GetTickCount() }.wrapping_sub(info.dwTime) as f64 / 1000.0)
}

pub fn thermal_state() -> Option<u8> {
    None
}

pub fn cover_screen(window: &WebviewWindow) -> Result<(), String> {
    window.set_always_on_top(true).map_err(|e| e.to_string())
}

/// Enregistre une copie de l'exécutable comme écran de veille Windows (.scr)
/// pour la session courante (HKCU), sans droits administrateur.
pub fn install_screensaver() -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let base = std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA indisponible.")?;
    let folder = std::path::Path::new(&base).join("Winterlight");
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let target = folder.join("Winterlight.scr");
    std::fs::copy(&exe, &target).map_err(|e| e.to_string())?;
    let path = target.to_string_lossy().to_string();
    for (name, value) in [("SCRNSAVE.EXE", path.as_str()), ("ScreenSaveActive", "1")] {
        let status = std::process::Command::new("reg")
            .args(["add", r"HKCU\Control Panel\Desktop", "/v", name, "/t", "REG_SZ", "/d", value, "/f"])
            .creation_flags(NO_WINDOW)
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err("Écriture du registre refusée.".into());
        }
    }
    Ok(path)
}
