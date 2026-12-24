#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod host;
mod library;
mod packs;
mod screensaver;
mod studio;
mod still;
#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
mod smoke;
mod sync;
mod shortcuts;
mod tray;
mod updates;

use desktop::Desktop;
use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

pub use tray::{tray_action, TRAY_ID};

/// Argument ajouté par le lancement automatique : démarrer sans fenêtre.
pub const BACKGROUND_ARG: &str = "--background";

/// Appelle `window.__winterlightHost(event, payload)` dans la fenêtre principale.
pub fn notify_main(app: &AppHandle, event: &str, payload: &serde_json::Value) {
    if let Some(main) = app.get_webview_window("main") {
        let script = format!(
            "window.__winterlightHost?.({}, {payload})",
            serde_json::Value::String(event.into())
        );
        let _ = main.eval(script);
    }
}

pub fn show_main(app: &AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Fenêtre principale indisponible.")?;
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

/// Seule sortie volontaire : restaure le fond système puis quitte.
pub fn quit(app: &AppHandle) {
    desktop::close_all(app);
    app.exit(0);
}

fn require_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Commande réservée à la fenêtre principale.".into())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    platform: &'static str,
    backend: String,
    wallpaper_supported: bool,
    wallpaper_active: bool,
    reason: String,
    monitors: Vec<desktop::MonitorInfo>,
    selection: Vec<String>,
    autostart: bool,
    host: host::HostState,
    version: String,
    updater: bool,
    system_screensaver: bool,
}

fn capabilities(app: &AppHandle) -> Result<Capabilities, String> {
    let support = desktop::support(app);
    let monitors = desktop::snapshot(app)?;
    let (enabled, selection) = {
        let desktop = app.state::<Desktop>();
        let state = desktop.state.lock().map_err(|e| e.to_string())?;
        (state.enabled, state.selection.clone())
    };
    Ok(Capabilities {
        platform: support.platform,
        backend: support.backend,
        wallpaper_supported: support.supported,
        wallpaper_active: support.supported && enabled && monitors.iter().any(|m| m.active),
        reason: support.reason,
        monitors,
        selection,
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        host: host::current(app),
        version: app.package_info().version.to_string(),
        updater: updates::available(),
        system_screensaver: cfg!(target_os = "windows"),
    })
}

#[tauri::command]
async fn get_desktop_capabilities(window: tauri::WebviewWindow) -> Result<Capabilities, String> {
    require_main(&window)?;
    capabilities(window.app_handle())
}

fn clean_selection(monitors: Option<Vec<String>>) -> Option<Vec<String>> {
    monitors.map(|list| {
        list.into_iter()
            .filter(|id| !id.is_empty() && id.len() <= 128)
            .take(16)
            .collect()
    })
}

pub fn apply_wallpaper(
    app: &AppHandle,
    enabled: bool,
    monitors: Option<Vec<String>>,
) -> Result<Capabilities, String> {
    {
        let desktop = app.state::<Desktop>();
        let mut state = desktop.state.lock().map_err(|e| e.to_string())?;
        state.enabled = enabled;
        if let Some(selection) = clean_selection(monitors) {
            state.selection = selection;
        }
    }
    let result = desktop::reconcile(app);
    if result.is_err() {
        let desktop = app.state::<Desktop>();
        if let Ok(mut state) = desktop.state.lock() {
            state.enabled = false;
        }
        let _ = desktop::reconcile(app);
    }
    result?;
    let current = capabilities(app)?;
    tray::set_wallpaper_checked(app, current.wallpaper_active);
    Ok(current)
}

#[tauri::command]
async fn set_wallpaper(
    window: tauri::WebviewWindow,
    enabled: bool,
    monitors: Option<Vec<String>>,
) -> Result<Capabilities, String> {
    require_main(&window)?;
    apply_wallpaper(window.app_handle(), enabled, monitors)
}

#[tauri::command]
async fn set_autostart(window: tauri::WebviewWindow, enabled: bool) -> Result<bool, String> {
    require_main(&window)?;
    let launcher = window.app_handle().autolaunch();
    if enabled {
        launcher.enable().map_err(|e| e.to_string())?;
    } else {
        launcher.disable().map_err(|e| e.to_string())?;
    }
    let current = launcher.is_enabled().map_err(|e| e.to_string())?;
    tray::set_autostart_checked(window.app_handle(), current);
    Ok(current)
}

/// Dossier des boucles photographiques précalculées au build (ressources de l'installateur).
/// Le frontal les lit par le protocole « asset » (requêtes partielles pour la vidéo).
/// None si l'application a été construite sans précalcul.
#[tauri::command]
fn baked_dir(app: AppHandle) -> Option<String> {
    let dir = app.path().resource_dir().ok()?.join("baked");
    dir.join("index.json").is_file().then(|| plain_path(&dir.to_string_lossy()).to_owned())
}

/// Windows rend le dossier des ressources sous la forme « \\?\C:\… », où « / » n'est plus un
/// séparateur : le frontal n'y trouvait aucune boucle.
fn plain_path(path: &str) -> &str {
    match path.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => rest,
        _ => path,
    }
}

#[tauri::command]
fn set_tray_state(window: tauri::WebviewWindow, paused: bool, labels: Option<tray::Labels>) -> Result<(), String> {
    require_main(&window)?;
    tray::set_paused_checked(window.app_handle(), paused);
    if let Some(labels) = labels {
        tray::relabel(window.app_handle(), &labels);
    }
    Ok(())
}

#[tauri::command]
fn quit_app(window: tauri::WebviewWindow) -> Result<(), String> {
    require_main(&window)?;
    quit(window.app_handle());
    Ok(())
}

#[tauri::command]
fn hide_main(window: tauri::WebviewWindow) -> Result<(), String> {
    require_main(&window)?;
    window.hide().map_err(|e| e.to_string())
}

/// WebKitGTK : le moteur DMA-BUF provoque des fenêtres vides avec les pilotes
/// NVIDIA propriétaires ; le repli reste accéléré par le GPU.
#[cfg(target_os = "linux")]
fn linux_environment() {
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
        && std::path::Path::new("/proc/driver/nvidia").exists()
    {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    linux_environment();

    let saver_arg = screensaver::parse_args(std::env::args());
    // Aperçu miniature du panneau Windows : non pris en charge, quitter proprement.
    if saver_arg == Some(screensaver::SaverArg::Preview) {
        return;
    }
    let standalone_saver = saver_arg == Some(screensaver::SaverArg::Start);
    let background = standalone_saver || std::env::args().any(|arg| arg == BACKGROUND_ARG);
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            match screensaver::parse_args(args) {
                Some(screensaver::SaverArg::Start) => {
                    let app = app.clone();
                    std::thread::spawn(move || {
                        if let Err(error) = screensaver::begin(&app, false) {
                            eprintln!("Écran de veille impossible : {error}");
                        }
                    });
                }
                Some(screensaver::SaverArg::Preview) => {}
                _ => {
                    if let Err(error) = show_main(app) {
                        eprintln!("Réaffichage impossible : {error}");
                    }
                }
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![BACKGROUND_ARG]),
        ))
        .plugin(updates::plugin())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Desktop::default())
        .manage(sync::WallpaperSettings::default())
        .manage(still::StillState::default())
        .manage(updates::Pending::default())
        .manage(screensaver::Screensaver::default())
        .setup(move |app| {
            #[cfg(target_os = "linux")]
            desktop::probe();
            if let Err(error) = tray::setup(app) {
                eprintln!("Zone de notification indisponible : {error}");
            }
            if let Some(main) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    // Bordures et coins Windows 11 assortis au thème sombre.
                    let _ = main.set_theme(Some(tauri::Theme::Dark));
                }
                if !background {
                    let _ = main.show();
                    let _ = main.set_focus();
                }
            }
            studio::migrate_local(app.handle());
            desktop::spawn_monitor_watch(app.handle().clone());
            host::spawn_watch(app.handle().clone());
            if standalone_saver {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    if let Err(error) = screensaver::begin(&handle, true) {
                        eprintln!("Écran de veille impossible : {error}");
                        handle.exit(1);
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Fermer la fenêtre la masque : seul « Quitter » arrête Winterlight.
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                    notify_main(window.app_handle(), "hidden", &serde_json::Value::Null);
                }
            }
        });

    #[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
    let builder = builder
        .invoke_handler(tauri::generate_handler![
            set_wallpaper, get_desktop_capabilities, shortcuts::set_global_shortcuts, set_autostart, set_tray_state, quit_app, hide_main, baked_dir,
            sync::begin_wallpaper_sync, sync::sync_wallpaper_settings, sync::get_wallpaper_settings,
            host::get_host_state, updates::check_update, updates::install_update, updates::open_download_page, updates::open_report_page,
            screensaver::configure_screensaver, screensaver::preview_screensaver, screensaver::stop_screensaver, screensaver::install_system_screensaver,
            still::set_still_wallpaper, still::restore_still_wallpaper,
            library::library_list, library::library_install, library::library_installed, library::library_remove, library::creation_save,
            packs::packs_list, packs::packs_installed, packs::packs_install, packs::packs_refresh,
            studio::studio_list, studio::studio_read, studio::studio_write, studio::studio_remove, studio::studio_dir,
            studio::studio_export, studio::studio_import, studio::open_studio, studio::open_library_issue,
            smoke::smoke_result, smoke::smoke_render, smoke::smoke_sync, smoke::smoke_synced,
            smoke::smoke_pause_begin, smoke::smoke_paused, smoke::smoke_finish, smoke::smoke_tray
        ])
        .on_page_load(|webview, payload| {
            if webview.label() == "main" && payload.event() == tauri::webview::PageLoadEvent::Finished {
                let script = if std::env::var_os("WINTERLIGHT_TRAY_SMOKE").is_some() {
                    "setTimeout(() => window.__TAURI_INTERNALS__.invoke('smoke_tray'), 1500)"
                } else {
                    "(() => { const start = Date.now(); let clicked = false; const timer = setInterval(() => { document.querySelector('.onboarding')?.remove(); const button = document.getElementById('wallpaper'); const state = document.getElementById('wallpaper-status')?.dataset.state || 'missing'; if (!clicked && button && !button.hidden) { clicked = true; button.click(); } if ((clicked && (state === 'active' || state === 'paused')) || Date.now() - start > 20000) { clearInterval(timer); window.__TAURI_INTERNALS__.invoke('smoke_result', { status: state }); } }, 300); })()"
                };
                let _ = webview.eval(script);
            }
        });
    #[cfg(not(all(debug_assertions, feature = "native-smoke-test", target_os = "macos")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_wallpaper,
        get_desktop_capabilities,
        set_autostart,
        set_tray_state,
        shortcuts::set_global_shortcuts,
        quit_app,
        hide_main,
        baked_dir,
        sync::begin_wallpaper_sync,
        sync::sync_wallpaper_settings,
        sync::get_wallpaper_settings,
        host::get_host_state,
        updates::check_update,
        updates::install_update,
        updates::open_download_page,
        updates::open_report_page,
        screensaver::configure_screensaver,
        screensaver::preview_screensaver,
        screensaver::stop_screensaver,
        screensaver::install_system_screensaver,
        still::set_still_wallpaper,
        still::restore_still_wallpaper,
        library::library_list,
        library::library_install,
        library::library_installed,
        library::library_remove,
        library::creation_save,
        packs::packs_list,
        packs::packs_installed,
        packs::packs_install,
        packs::packs_refresh,
        studio::studio_list,
        studio::studio_read,
        studio::studio_write,
        studio::studio_remove,
        studio::studio_dir,
        studio::studio_export,
        studio::studio_import,
        studio::open_studio,
        studio::open_library_issue
    ]);

    builder
        .build(tauri::generate_context!())
        .expect("Impossible de démarrer Winterlight")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => {
                if let Err(error) = show_main(app) {
                    eprintln!("Réouverture depuis le Dock impossible : {error}");
                }
            }
            tauri::RunEvent::Exit => {
                desktop::close_all(app);
                still::restore_on_exit(app);
            }
            _ => {}
        });
}

#[cfg(test)]
mod path_tests {
    use super::plain_path;

    #[test]
    fn le_prefixe_verbatim_disparait_devant_une_lettre_de_lecteur() {
        assert_eq!(plain_path(r"\\?\C:\App\baked"), r"C:\App\baked");
        assert_eq!(plain_path(r"\\?\UNC\serveur\partage"), r"\\?\UNC\serveur\partage");
        assert_eq!(plain_path("/usr/lib/Winterlight/baked"), "/usr/lib/Winterlight/baked");
    }
}
