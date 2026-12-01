//! Barre des menus macOS / zone de notification Windows et Linux.

use serde::Deserialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_autostart::ManagerExt;

pub const TRAY_ID: &str = "winterlight-tray";

struct TrayItems {
    show: MenuItem<Wry>,
    hide: MenuItem<Wry>,
    wallpaper: CheckMenuItem<Wry>,
    pause: CheckMenuItem<Wry>,
    autostart: CheckMenuItem<Wry>,
    quit: MenuItem<Wry>,
}

/// Libellés traduits envoyés par l'interface.
#[derive(Deserialize)]
pub struct Labels {
    show: String,
    hide: String,
    wallpaper: String,
    pause: String,
    autostart: String,
    quit: String,
}

pub fn tray_action(app: &AppHandle, action: &str) -> Result<(), String> {
    match action {
        "winterlight-show" => crate::show_main(app)?,
        "winterlight-hide" => {
            app.get_webview_window("main")
                .ok_or("Fenêtre principale indisponible.")?
                .hide()
                .map_err(|e| e.to_string())?;
        }
        "winterlight-wallpaper" => {
            let app = app.clone();
            std::thread::spawn(move || {
                let enabled = app
                    .state::<crate::desktop::Desktop>()
                    .state
                    .lock()
                    .map(|state| state.enabled)
                    .unwrap_or(false);
                match crate::apply_wallpaper(&app, !enabled, None) {
                    Ok(current) => crate::notify_main(&app, "wallpaper", &serde_json::to_value(current).unwrap_or_default()),
                    Err(error) => {
                        set_wallpaper_checked(&app, false);
                        crate::notify_main(&app, "wallpaper-error", &serde_json::Value::String(error));
                    }
                }
            });
        }
        "winterlight-pause" => crate::notify_main(app, "toggle-pause", &serde_json::Value::Null),
        "winterlight-autostart" => {
            let launcher = app.autolaunch();
            let enabled = launcher.is_enabled().unwrap_or(false);
            let result = if enabled { launcher.disable() } else { launcher.enable() };
            result.map_err(|e| e.to_string())?;
            let now = launcher.is_enabled().unwrap_or(!enabled);
            set_autostart_checked(app, now);
            crate::notify_main(app, "autostart", &serde_json::Value::Bool(now));
        }
        "winterlight-quit" => crate::quit(app),
        _ => {}
    }
    Ok(())
}

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(app, "winterlight-show", "Afficher Winterlight", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "winterlight-hide", "Masquer la fenêtre", true, None::<&str>)?;
    let supported = crate::desktop::support(app.handle()).supported;
    let wallpaper = CheckMenuItem::with_id(app, "winterlight-wallpaper", "Fond animé sur le bureau", supported, false, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "winterlight-pause", "Mettre le bureau en pause", supported, false, None::<&str>)?;
    let autostart_on = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart = CheckMenuItem::with_id(app, "winterlight-autostart", "Lancer à l’ouverture de session", true, autostart_on, None::<&str>)?;
    let quit = MenuItem::with_id(app, "winterlight-quit", "Quitter Winterlight", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &show,
            &hide,
            &PredefinedMenuItem::separator(app)?,
            &wallpaper,
            &pause,
            &autostart,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    // Sur macOS, icône monochrome « template » : le système la teinte comme les autres icônes de la barre.
    #[cfg(target_os = "macos")]
    let (icon, icon_as_template) = (
        tauri::image::Image::from_bytes(include_bytes!("../icons/tray-template.png"))?,
        true,
    );
    #[cfg(not(target_os = "macos"))]
    let (icon, icon_as_template) = (
        app.default_window_icon()
            .cloned()
            .ok_or("Icône de l'application indisponible.")?,
        false,
    );
    let builder = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .icon_as_template(icon_as_template)
        .tooltip("Winterlight")
        .menu(&menu)
        .on_menu_event(|app, event| {
            if let Err(error) = tray_action(app, event.id().as_ref()) {
                eprintln!("Action de la zone de notification impossible : {error}");
            }
        })
        .on_tray_icon_event(|tray, event| {
            // Windows / Linux : clic gauche = afficher, clic droit = menu.
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                let _ = crate::show_main(tray.app_handle());
            }
        });
    // macOS : le menu s'ouvre au clic gauche, conformément aux usages.
    #[cfg(not(target_os = "macos"))]
    let builder = builder.show_menu_on_left_click(false);
    builder.build(app)?;
    app.manage(TrayItems { show, hide, wallpaper, pause, autostart, quit });
    Ok(())
}

fn items(app: &AppHandle) -> Option<tauri::State<'_, TrayItems>> {
    app.try_state::<TrayItems>()
}

pub fn set_wallpaper_checked(app: &AppHandle, value: bool) {
    if let Some(items) = items(app) {
        let _ = items.wallpaper.set_checked(value);
    }
}

pub fn set_paused_checked(app: &AppHandle, value: bool) {
    if let Some(items) = items(app) {
        let _ = items.pause.set_checked(value);
    }
}

pub fn set_autostart_checked(app: &AppHandle, value: bool) {
    if let Some(items) = items(app) {
        let _ = items.autostart.set_checked(value);
    }
}

pub fn relabel(app: &AppHandle, labels: &Labels) {
    let clip = |text: &str| text.chars().take(64).collect::<String>();
    if let Some(items) = items(app) {
        let _ = items.show.set_text(clip(&labels.show));
        let _ = items.hide.set_text(clip(&labels.hide));
        let _ = items.wallpaper.set_text(clip(&labels.wallpaper));
        let _ = items.pause.set_text(clip(&labels.pause));
        let _ = items.autostart.set_text(clip(&labels.autostart));
        let _ = items.quit.set_text(clip(&labels.quit));
    }
}
