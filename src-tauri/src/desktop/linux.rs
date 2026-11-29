//! Linux : X11 via le type de fenêtre `_NET_WM_WINDOW_TYPE_DESKTOP` (GNOME,
//! KDE, Xfce, Cinnamon, MATE…), Wayland via wlr-layer-shell (KDE Plasma,
//! Sway, Hyprland, COSMIC…). GNOME Wayland ne fournit pas de calque d'arrière-plan.

use super::Support;
use gtk::prelude::*;
use tauri::{AppHandle, Monitor, WebviewWindow};

fn session() -> &'static str {
    let present = |name| std::env::var_os(name).is_some_and(|value| !value.is_empty());
    if present("WAYLAND_DISPLAY") {
        "wayland"
    } else if present("DISPLAY") {
        "x11"
    } else {
        "inconnu"
    }
}

/// Wayland : layer-shell détecté une fois sur le thread principal au démarrage.
static LAYER_SHELL: std::sync::OnceLock<bool> = std::sync::OnceLock::new();

/// À appeler depuis `setup` (thread principal, GTK initialisé).
pub fn probe() {
    #[cfg(feature = "wayland-layer-shell")]
    let supported = session() == "wayland" && gtk_layer_shell::is_supported();
    #[cfg(not(feature = "wayland-layer-shell"))]
    let supported = false;
    let _ = LAYER_SHELL.set(supported);
}

fn layer_shell() -> bool {
    LAYER_SHELL.get().copied().unwrap_or(false)
}

pub fn support(_app: &AppHandle) -> Support {
    let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    let (supported, reason) = match session() {
        "x11" => (true, format!("Fond animé X11 sous les icônes ({}).", if desktop.is_empty() { "bureau inconnu" } else { &desktop })),
        "wayland" if layer_shell() => (true, "Fond animé Wayland via wlr-layer-shell, sur chaque écran.".to_string()),
        "wayland" => (
            false,
            "Ce compositeur Wayland ne fournit pas wlr-layer-shell (GNOME). Ouvrez une session X11 ou utilisez KDE, Sway ou Hyprland.".to_string(),
        ),
        _ => (false, "Aucune session graphique Linux détectée.".to_string()),
    };
    Support { platform: "linux", backend: session().into(), supported, reason }
}

#[cfg(feature = "wayland-layer-shell")]
fn gdk_monitor(monitor: &Monitor) -> Option<gtk::gdk::Monitor> {
    let display = gtk::gdk::Display::default()?;
    let scale = monitor.scale_factor();
    let x = (monitor.position().x as f64 / scale).round() as i32;
    let y = (monitor.position().y as f64 / scale).round() as i32;
    (0..display.n_monitors())
        .filter_map(|index| display.monitor(index))
        .find(|candidate| {
            let geometry = candidate.geometry();
            (geometry.x() - x).abs() <= 1 && (geometry.y() - y).abs() <= 1
        })
}

pub fn attach(window: &WebviewWindow, monitor: &Monitor) -> Result<(), String> {
    let gtk_window = window.gtk_window().map_err(|e| e.to_string())?;
    gtk_window.set_accept_focus(false);
    gtk_window.set_focus_on_map(false);
    gtk_window.set_skip_pager_hint(true);
    gtk_window.set_skip_taskbar_hint(true);
    gtk_window.set_decorated(false);
    if session() == "wayland" {
        #[cfg(feature = "wayland-layer-shell")]
        {
            use gtk_layer_shell::{Edge, KeyboardMode, Layer, LayerShell};
            gtk_window.hide();
            if gtk_window.is_realized() {
                gtk_window.unrealize();
            }
            gtk_window.init_layer_shell();
            gtk_window.set_layer(Layer::Background);
            gtk_window.set_namespace("winterlight-wallpaper");
            gtk_window.set_keyboard_mode(KeyboardMode::None);
            gtk_window.set_exclusive_zone(-1);
            for edge in [Edge::Left, Edge::Right, Edge::Top, Edge::Bottom] {
                gtk_window.set_anchor(edge, true);
            }
            if let Some(target) = gdk_monitor(monitor) {
                gtk_window.set_monitor(&target);
            }
            return Ok(());
        }
        #[cfg(not(feature = "wayland-layer-shell"))]
        return Err("Compilé sans prise en charge de wlr-layer-shell.".into());
    }
    let _ = monitor;
    gtk_window.set_type_hint(gtk::gdk::WindowTypeHint::Desktop);
    gtk_window.set_keep_below(true);
    gtk_window.stick();
    Ok(())
}

pub fn place(window: &WebviewWindow, monitor: &Monitor) -> Result<(), String> {
    let gtk_window = window.gtk_window().map_err(|e| e.to_string())?;
    if session() == "wayland" {
        // Ancré aux quatre bords : le compositeur impose la taille de l'écran.
        #[cfg(feature = "wayland-layer-shell")]
        if let Some(target) = gdk_monitor(monitor) {
            use gtk_layer_shell::LayerShell;
            gtk_window.set_monitor(&target);
        }
        gtk_window.show_all();
        return Ok(());
    }
    let scale = monitor.scale_factor();
    window
        .set_size(monitor.size().to_logical::<f64>(scale))
        .map_err(|e| e.to_string())?;
    window
        .set_position(monitor.position().to_logical::<f64>(scale))
        .map_err(|e| e.to_string())?;
    gtk_window.show_all();
    // Certains gestionnaires replacent les fenêtres « bureau » à l'affichage.
    window
        .set_position(monitor.position().to_logical::<f64>(scale))
        .map_err(|e| e.to_string())?;
    window.set_ignore_cursor_events(true).map_err(|e| e.to_string())
}

pub fn after_detach() {}

/// Lecture de /sys : batterie présente et secteur débranché.
pub fn on_battery() -> bool {
    let Ok(entries) = std::fs::read_dir("/sys/class/power_supply") else { return false };
    let mut mains_online = None;
    let mut battery_discharging = false;
    for entry in entries.flatten() {
        let path = entry.path();
        let read = |name: &str| std::fs::read_to_string(path.join(name)).unwrap_or_default();
        match read("type").trim() {
            "Mains" => mains_online = Some(mains_online.unwrap_or(false) || read("online").trim() == "1"),
            "Battery" => battery_discharging |= read("status").trim() == "Discharging",
            _ => {}
        }
    }
    mains_online == Some(false) || (mains_online.is_none() && battery_discharging)
}

/// X11 uniquement : fenêtre active en plein écran (via xprop, si installé).
pub fn fullscreen_app(_app: &AppHandle) -> bool {
    if session() != "x11" {
        return false;
    }
    let Some(active) = command_output("xprop", &["-root", "_NET_ACTIVE_WINDOW"]) else { return false };
    let Some(id) = active.split_whitespace().last().filter(|id| id.starts_with("0x") && *id != "0x0") else { return false };
    command_output("xprop", &["-id", id, "_NET_WM_STATE"])
        .is_some_and(|state| state.contains("_NET_WM_STATE_FULLSCREEN"))
}

fn command_output(program: &str, args: &[&str]) -> Option<String> {
    let output = std::process::Command::new(program).args(args).output().ok()?;
    output.status.success().then(|| String::from_utf8_lossy(&output.stdout).into_owned())
}

/// GNOME (Mutter), puis KDE / freedesktop, puis xprintidle (X11).
pub fn idle_seconds() -> Option<f64> {
    let digits = |text: String| -> Option<f64> {
        text.split(|c: char| !c.is_ascii_digit()).filter(|s| !s.is_empty()).last()?.parse::<f64>().ok()
    };
    if let Some(ms) = command_output("gdbus", &["call", "--session", "--dest", "org.gnome.Mutter.IdleMonitor", "--object-path", "/org/gnome/Mutter/IdleMonitor/Core", "--method", "org.gnome.Mutter.IdleMonitor.GetIdletime"]).and_then(digits) {
        return Some(ms / 1000.0);
    }
    if let Some(ms) = command_output("gdbus", &["call", "--session", "--dest", "org.freedesktop.ScreenSaver", "--object-path", "/org/freedesktop/ScreenSaver", "--method", "org.freedesktop.ScreenSaver.GetSessionIdleTime"]).and_then(digits) {
        return Some(ms / 1000.0);
    }
    command_output("xprintidle", &[]).and_then(digits).map(|ms| ms / 1000.0)
}

pub fn thermal_state() -> Option<u8> {
    None
}

pub fn cover_screen(window: &WebviewWindow) -> Result<(), String> {
    window.set_always_on_top(true).map_err(|e| e.to_string())?;
    window.set_fullscreen(true).map_err(|e| e.to_string())
}
