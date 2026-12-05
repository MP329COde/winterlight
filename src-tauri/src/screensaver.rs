//! Écran de veille Winterlight : après le délai d'inactivité choisi (ou lancé
//! par Windows comme `.scr /s`), une fenêtre plein écran par moniteur affiche
//! la scène ; toute saisie la ferme.

use std::sync::Mutex;
use std::time::Instant;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const PREFIX: &str = "screensaver-";

#[derive(Default)]
struct SaverState {
    /// 0 = désactivé.
    idle_minutes: u32,
    active: bool,
    started: Option<Instant>,
    /// Lancé par Windows (`/s`) : quitter à la fin.
    standalone: bool,
    next_label: u64,
}

#[derive(Default)]
pub struct Screensaver(Mutex<SaverState>);

pub fn windows(app: &AppHandle) -> Vec<WebviewWindow> {
    app.webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with(PREFIX))
        .map(|(_, window)| window)
        .collect()
}

pub fn is_screensaver(label: &str) -> bool {
    label.starts_with(PREFIX)
}

pub fn needs_idle(app: &AppHandle) -> bool {
    app.try_state::<Screensaver>()
        .and_then(|s| s.0.lock().ok().map(|s| s.idle_minutes > 0 || s.active))
        .unwrap_or(false)
}

pub fn on_host_state(app: &AppHandle, host: &crate::host::HostState) {
    let Some(saver) = app.try_state::<Screensaver>() else { return };
    let Some(idle) = host.idle_seconds else { return };
    let (start, stop) = {
        let Ok(state) = saver.0.lock() else { return };
        let start = !state.active
            && state.idle_minutes > 0
            && idle >= f64::from(state.idle_minutes) * 60.0
            && !host.fullscreen;
        // Une saisie récente après le démarrage met fin à l'écran de veille.
        let stop = state.active
            && !state.standalone
            && idle < 2.5
            && state.started.is_some_and(|t| t.elapsed().as_secs_f64() > idle + 1.0);
        (start, stop)
    };
    if start {
        if let Err(error) = begin(app, false) {
            eprintln!("Écran de veille impossible : {error}");
        }
    } else if stop {
        end(app);
    }
}

/// Hors thread principal.
pub fn begin(app: &AppHandle, standalone: bool) -> Result<(), String> {
    let saver = app.state::<Screensaver>();
    {
        let mut state = saver.0.lock().map_err(|e| e.to_string())?;
        if state.active {
            return Ok(());
        }
        state.active = true;
        state.standalone |= standalone;
        state.started = Some(Instant::now());
    }
    for wallpaper in crate::desktop::wallpaper_windows(app) {
        let _ = wallpaper.eval("window.__winterlightSuspend?.(true)");
    }
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    for (index, monitor) in monitors.iter().enumerate() {
        let label = {
            let mut state = saver.0.lock().map_err(|e| e.to_string())?;
            state.next_label += 1;
            format!("{PREFIX}{}", state.next_label)
        };
        let scale = monitor.scale_factor();
        let position = monitor.position().to_logical::<f64>(scale);
        let size = monitor.size().to_logical::<f64>(scale);
        let url = format!("index.html?screensaver=1&platform={}", std::env::consts::OS);
        let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
            .title("Winterlight")
            .decorations(false)
            .resizable(false)
            .skip_taskbar(true)
            .shadow(false)
            .always_on_top(true)
            .visible(false)
            .focused(index == 0)
            .position(position.x, position.y)
            .inner_size(size.width, size.height)
            .background_color(tauri::window::Color(7, 9, 12, 255));
        #[cfg(target_os = "windows")]
        let builder = builder.additional_browser_args(crate::desktop::WEBVIEW2_ARGS);
        let window = builder.build().map_err(|e| e.to_string())?;
        crate::desktop::on_main(&window, move |w| {
            crate::desktop::cover_screen(w)?;
            w.show().map_err(|e| e.to_string())?;
            if index == 0 {
                let _ = w.set_focus();
            }
            Ok(())
        })?;
    }
    Ok(())
}

pub fn end(app: &AppHandle) {
    let standalone = {
        let saver = app.state::<Screensaver>();
        let Ok(mut state) = saver.0.lock() else { return };
        if !state.active {
            return;
        }
        state.active = false;
        state.started = None;
        std::mem::take(&mut state.standalone)
    };
    for window in windows(app) {
        let _ = window.destroy();
    }
    for wallpaper in crate::desktop::wallpaper_windows(app) {
        let _ = wallpaper.eval("window.__winterlightSuspend?.(false)");
    }
    if standalone && crate::desktop::wallpaper_windows(app).is_empty() {
        crate::quit(app);
    }
}

#[tauri::command]
pub fn configure_screensaver(window: WebviewWindow, idle_minutes: u32) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    let saver = window.state::<Screensaver>();
    saver.0.lock().map_err(|e| e.to_string())?.idle_minutes = idle_minutes.min(240);
    Ok(())
}

#[tauri::command]
pub async fn preview_screensaver(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    begin(window.app_handle(), false)
}

#[tauri::command]
pub fn stop_screensaver(window: WebviewWindow) -> Result<(), String> {
    if !is_screensaver(window.label()) && window.label() != "main" {
        return Err("Commande refusée.".into());
    }
    let app = window.app_handle().clone();
    std::thread::spawn(move || end(&app));
    Ok(())
}

#[tauri::command]
pub async fn install_system_screensaver(window: WebviewWindow) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    #[cfg(target_os = "windows")]
    {
        crate::desktop::install_screensaver()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("unsupported".into())
    }
}

/// Arguments Windows d'un écran de veille : `/s` lancer, `/p` aperçu, `/c` réglages.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum SaverArg {
    Start,
    Preview,
    Configure,
}

pub fn parse_args<I: IntoIterator<Item = String>>(args: I) -> Option<SaverArg> {
    args.into_iter().skip(1).find_map(|arg| {
        let arg = arg.to_ascii_lowercase();
        let flag = arg.trim_start_matches(['/', '-']).chars().next()?;
        if !(arg.starts_with('/') || arg.starts_with('-')) || arg.len() > 2 && !arg[2..].starts_with(':') {
            return None;
        }
        match flag {
            's' => Some(SaverArg::Start),
            'p' => Some(SaverArg::Preview),
            'c' => Some(SaverArg::Configure),
            _ => None,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::{parse_args, SaverArg};

    fn args(list: &[&str]) -> Vec<String> {
        std::iter::once("winterlight.scr").chain(list.iter().copied()).map(String::from).collect()
    }

    #[test]
    fn windows_screensaver_arguments() {
        assert_eq!(parse_args(args(&["/s"])), Some(SaverArg::Start));
        assert_eq!(parse_args(args(&["/S"])), Some(SaverArg::Start));
        assert_eq!(parse_args(args(&["/p", "1234"])), Some(SaverArg::Preview));
        assert_eq!(parse_args(args(&["/c:4567"])), Some(SaverArg::Configure));
        assert_eq!(parse_args(args(&["--background"])), None);
        assert_eq!(parse_args(args(&[])), None);
    }
}
