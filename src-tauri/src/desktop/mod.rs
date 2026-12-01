//! Fond animé multi-écran : une fenêtre de rendu par écran sélectionné,
//! intégrée sous les icônes du bureau par le module propre à chaque système.

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "linux")]
use linux as platform;
#[cfg(target_os = "macos")]
use macos as platform;
#[cfg(target_os = "windows")]
use windows as platform;

use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Monitor, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const WALLPAPER_PREFIX: &str = "wallpaper-";
/// Arguments WebView2 partagés par toutes les fenêtres (WebView2 impose un
/// environnement identique) : les fenêtres placées sous les icônes ne doivent
/// pas être considérées comme masquées par le calcul d'occlusion de Chromium.
#[cfg(target_os = "windows")]
pub const WEBVIEW2_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --disable-background-timer-throttling --enable-gpu-rasterization";

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub id: String,
    pub name: String,
    pub index: usize,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale: f64,
    pub primary: bool,
    pub active: bool,
}

#[derive(Default)]
pub struct DesktopState {
    pub enabled: bool,
    /// Identifiants d'écrans choisis ; vide = tous les écrans.
    pub selection: Vec<String>,
    /// Écran → libellé de la fenêtre de rendu.
    windows: HashMap<String, String>,
    next_label: u64,
    last_signature: Vec<MonitorInfo>,
}

#[derive(Default)]
pub struct Desktop {
    pub state: Mutex<DesktopState>,
    /// Sérialise les réconciliations (commandes, zone de notification, surveillance).
    reconcile_lock: Mutex<()>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Support {
    pub platform: &'static str,
    pub backend: String,
    pub supported: bool,
    pub reason: String,
}

pub use platform::{cover_screen, fullscreen_app, idle_seconds, on_battery, thermal_state};
#[cfg(target_os = "windows")]
pub use platform::install_screensaver;
#[cfg(target_os = "linux")]
pub use platform::probe;
#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
pub use platform::desktop_level;

pub fn support(app: &AppHandle) -> Support {
    platform::support(app)
}

/// État courant des écrans sans rien modifier (hors thread principal).
pub fn snapshot(app: &AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let raw = app.available_monitors().map_err(|e| e.to_string())?;
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;
    let mut monitors = describe(&raw, primary.as_ref());
    let desktop = app.state::<Desktop>();
    let state = desktop.state.lock().map_err(|e| e.to_string())?;
    for monitor in &mut monitors {
        monitor.active = state
            .windows
            .get(&monitor.id)
            .is_some_and(|label| app.get_webview_window(label).is_some());
    }
    Ok(monitors)
}

/// Ferme immédiatement tous les fonds animés (avant de quitter).
pub fn close_all(app: &AppHandle) {
    let desktop = app.state::<Desktop>();
    if let Ok(mut state) = desktop.state.lock() {
        state.enabled = false;
        state.windows.clear();
    }
    let windows = wallpaper_windows(app);
    let any = !windows.is_empty();
    for window in windows {
        let _ = window.destroy();
    }
    if any {
        platform::after_detach();
    }
}

pub fn wallpaper_windows(app: &AppHandle) -> Vec<WebviewWindow> {
    app.webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with(WALLPAPER_PREFIX))
        .map(|(_, window)| window)
        .collect()
}

/// Fenêtre de bureau de l'écran principal (repli : la première trouvée).
#[allow(dead_code)]
pub fn primary_wallpaper(app: &AppHandle) -> Option<WebviewWindow> {
    let primary = snapshot(app).ok()?.into_iter().find(|m| m.primary)?;
    let label = app.state::<Desktop>().state.lock().ok()?.windows.get(&primary.id).cloned();
    label
        .and_then(|label| app.get_webview_window(&label))
        .or_else(|| wallpaper_windows(app).into_iter().next())
}

pub fn is_wallpaper(label: &str) -> bool {
    label.starts_with(WALLPAPER_PREFIX)
}

/// Identifiants stables : nom système, rendu unique par l'index en cas de doublon.
fn describe(monitors: &[Monitor], primary: Option<&Monitor>) -> Vec<MonitorInfo> {
    let mut seen: HashMap<String, usize> = HashMap::new();
    monitors
        .iter()
        .enumerate()
        .map(|(index, monitor)| {
            let name = monitor
                .name()
                .cloned()
                .filter(|name| !name.trim().is_empty())
                .unwrap_or_else(|| format!("Écran {}", index + 1));
            let count = seen.entry(name.clone()).or_insert(0);
            *count += 1;
            let id = if *count == 1 { name.clone() } else { format!("{name}#{count}") };
            let position = monitor.position();
            let size = monitor.size();
            MonitorInfo {
                id,
                name,
                index,
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
                scale: monitor.scale_factor(),
                primary: primary.is_some_and(|p| p.position() == position && p.size() == size),
                active: false,
            }
        })
        .collect()
}

pub fn targets(monitors: &[MonitorInfo], enabled: bool, selection: &[String]) -> Vec<String> {
    if !enabled || monitors.is_empty() {
        return Vec::new();
    }
    if selection.is_empty() {
        return monitors.iter().map(|m| m.id.clone()).collect();
    }
    let chosen: Vec<String> = monitors
        .iter()
        .filter(|m| selection.contains(&m.id))
        .map(|m| m.id.clone())
        .collect();
    if !chosen.is_empty() {
        return chosen;
    }
    // Écrans choisis débranchés : repli sur l'écran principal.
    monitors
        .iter()
        .find(|m| m.primary)
        .or_else(|| monitors.first())
        .map(|m| vec![m.id.clone()])
        .unwrap_or_default()
}

/// Doit s'exécuter hors du thread principal (les réglages natifs y sont envoyés
/// et attendus de façon synchrone).
pub fn reconcile(app: &AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let desktop = app.state::<Desktop>();
    let _guard = desktop.reconcile_lock.lock().map_err(|e| e.to_string())?;
    let monitors_raw = app.available_monitors().map_err(|e| e.to_string())?;
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;
    let mut monitors = describe(&monitors_raw, primary.as_ref());
    let (enabled, selection) = {
        let state = desktop.state.lock().map_err(|e| e.to_string())?;
        (state.enabled, state.selection.clone())
    };
    let wanted = targets(&monitors, enabled, &selection);
    let supported = support(app).supported;
    if !supported && enabled {
        return Err(support(app).reason);
    }

    // Fermer les fenêtres devenues inutiles.
    let mut closed = false;
    let existing: Vec<(String, String)> = {
        let state = desktop.state.lock().map_err(|e| e.to_string())?;
        state.windows.iter().map(|(m, l)| (m.clone(), l.clone())).collect()
    };
    for (monitor_id, label) in existing {
        if !wanted.contains(&monitor_id) {
            if let Some(window) = app.get_webview_window(&label) {
                let _ = window.destroy();
                closed = true;
            }
            desktop.state.lock().map_err(|e| e.to_string())?.windows.remove(&monitor_id);
        }
    }
    if closed {
        platform::after_detach();
    }

    let mut errors = Vec::new();
    for monitor_id in &wanted {
        let info = monitors.iter().find(|m| &m.id == monitor_id).cloned().unwrap();
        let raw = &monitors_raw[info.index];
        let label = desktop
            .state
            .lock()
            .map_err(|e| e.to_string())?
            .windows
            .get(monitor_id)
            .cloned();
        let result = match label.and_then(|label| app.get_webview_window(&label)) {
            Some(window) => on_main(&window, {
                let raw = raw.clone();
                move |w| platform::place(w, &raw)
            }),
            None => create(app, &info, raw).map(|label| {
                if let Ok(mut state) = desktop.state.lock() {
                    state.windows.insert(monitor_id.clone(), label);
                }
            }),
        };
        if let Err(error) = result {
            errors.push(format!("{} : {error}", info.name));
        }
    }

    let state = desktop.state.lock().map_err(|e| e.to_string())?;
    for monitor in &mut monitors {
        monitor.active = state
            .windows
            .get(&monitor.id)
            .is_some_and(|label| app.get_webview_window(label).is_some());
    }
    drop(state);
    if !errors.is_empty() && !monitors.iter().any(|m| m.active) {
        return Err(errors.join(" ; "));
    }
    if !errors.is_empty() {
        eprintln!("Fond animé partiel : {}", errors.join(" ; "));
    }
    Ok(monitors)
}

/// Encodage pour un paramètre d'URL (identifiant d'écran : nom libre, peut contenir « # » ou des accents).
fn percent_encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

fn create(app: &AppHandle, info: &MonitorInfo, raw: &Monitor) -> Result<String, String> {
    let label = {
        let desktop = app.state::<Desktop>();
        let mut state = desktop.state.lock().map_err(|e| e.to_string())?;
        state.next_label += 1;
        format!("{WALLPAPER_PREFIX}{}", state.next_label)
    };
    let url = format!(
        "index.html?wallpaper=1&monitor={}&screen={}",
        info.index,
        percent_encode(&info.id)
    );
    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
        .title("Winterlight — fond d’écran")
        .decorations(false)
        .visible(false)
        .focused(false)
        .resizable(false)
        .skip_taskbar(true)
        .shadow(false)
        .background_color(tauri::window::Color(16, 29, 32, 255));
    #[cfg(target_os = "windows")]
    let builder = builder.additional_browser_args(WEBVIEW2_ARGS);
    let window = builder.build().map_err(|e| e.to_string())?;
    let raw = raw.clone();
    if let Err(error) = on_main(&window, move |w| {
        platform::attach(w, &raw)?;
        platform::place(w, &raw)
    }) {
        let _ = window.destroy();
        return Err(error);
    }
    Ok(label)
}

/// Exécute une opération native sur le thread principal et attend son résultat.
pub fn on_main<F>(window: &WebviewWindow, operation: F) -> Result<(), String>
where
    F: FnOnce(&WebviewWindow) -> Result<(), String> + Send + 'static,
{
    let target = window.clone();
    let (send, receive) = std::sync::mpsc::channel();
    window
        .run_on_main_thread(move || {
            let _ = send.send(operation(&target));
        })
        .map_err(|e| e.to_string())?;
    receive
        .recv_timeout(std::time::Duration::from_secs(10))
        .map_err(|e| e.to_string())?
}

/// Surveillance légère : branchement d'écran, changement de résolution ou
/// redémarrage du shell (Explorer) déclenchent une nouvelle réconciliation.
pub fn spawn_monitor_watch(app: AppHandle) {
    std::thread::Builder::new()
        .name("winterlight-ecrans".into())
        .spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_secs(2));
            let Ok(raw) = app.available_monitors() else { continue };
            let primary = app.primary_monitor().ok().flatten();
            let signature = describe(&raw, primary.as_ref());
            let desktop = app.state::<Desktop>();
            let (changed, missing) = {
                let Ok(mut state) = desktop.state.lock() else { continue };
                let changed = state.last_signature != signature;
                state.last_signature = signature;
                let missing = state.enabled
                    && state.windows.values().any(|label| app.get_webview_window(label).is_none());
                (changed, missing)
            };
            if changed || missing {
                match reconcile(&app) {
                    Ok(monitors) => crate::notify_main(&app, "monitors", &serde_json::json!(monitors)),
                    Err(error) => eprintln!("Réconciliation des écrans impossible : {error}"),
                }
            }
        })
        .expect("Thread de surveillance des écrans");
}

#[cfg(test)]
mod tests {
    use super::{targets, MonitorInfo};

    fn monitor(id: &str, primary: bool) -> MonitorInfo {
        MonitorInfo {
            id: id.into(),
            name: id.into(),
            index: 0,
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            scale: 1.0,
            primary,
            active: false,
        }
    }

    #[test]
    fn selection_targets_all_chosen_or_primary_fallback() {
        let monitors = vec![monitor("A", false), monitor("B", true)];
        assert!(targets(&monitors, false, &[]).is_empty());
        assert_eq!(targets(&monitors, true, &[]), vec!["A", "B"]);
        assert_eq!(targets(&monitors, true, &["A".into()]), vec!["A"]);
        assert_eq!(targets(&monitors, true, &["absent".into()]), vec!["B"]);
    }
}
