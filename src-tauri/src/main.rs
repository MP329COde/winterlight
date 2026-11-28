#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::Manager;

const TRAY_ID: &str = "winterlight-tray";

fn tray_action(app: &tauri::AppHandle, action: &str) -> Result<(), String> {
    match action {
        "winterlight-show" => {
            let window = app
                .get_webview_window("main")
                .ok_or("Fenêtre principale indisponible.")?;
            window.show().map_err(|error| error.to_string())?;
            window.unminimize().map_err(|error| error.to_string())?;
            window.set_focus().map_err(|error| error.to_string())?;
        }
        "winterlight-hide" => {
            app.get_webview_window("main")
                .ok_or("Fenêtre principale indisponible.")?
                .hide()
                .map_err(|error| error.to_string())?;
        }
        "winterlight-quit" => app.exit(0),
        _ => {}
    }
    Ok(())
}

fn setup_tray(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(
        app,
        "winterlight-show",
        "Afficher Winterlight",
        true,
        None::<&str>,
    )?;
    let hide = MenuItem::with_id(
        app,
        "winterlight-hide",
        "Masquer la fenêtre",
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(
        app,
        "winterlight-quit",
        "Quitter Winterlight",
        true,
        None::<&str>,
    )?;
    let menu = Menu::with_items(app, &[&show, &hide, &quit])?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("Icône de l'application indisponible.")?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Winterlight")
        .menu(&menu)
        .on_menu_event(|app, event| {
            if let Err(error) = tray_action(app, event.id().as_ref()) {
                eprintln!("Action de la zone d'état impossible : {error}");
            }
        })
        .build(app)?;
    Ok(())
}

#[derive(Default)]
struct SyncState {
    generation: u64,
    current: Option<(u64, String)>,
}

impl SyncState {
    fn begin(&mut self) -> Result<u64, &'static str> {
        self.generation = self
            .generation
            .checked_add(1)
            .ok_or("Session de synchronisation épuisée.")?;
        self.current = None;
        Ok(self.generation)
    }

    fn update(&mut self, generation: u64, revision: u64, settings: String) -> bool {
        if generation != self.generation
            || self
                .current
                .as_ref()
                .is_some_and(|(previous, _)| revision <= *previous)
        {
            return false;
        }
        self.current = Some((revision, settings));
        true
    }
}

#[derive(Default)]
struct WallpaperSettings(Mutex<SyncState>);

fn desktop_capabilities(os: &str, wayland: bool, x11: bool, active: bool) -> serde_json::Value {
    let (backend, supported, reason) = match os {
        "macos" => ("appkit", true, "Intégration macOS expérimentale."),
        "windows" => (
            "windows",
            false,
            "Le fond animé Windows n'est pas encore implémenté.",
        ),
        "linux" if wayland => (
            "wayland",
            false,
            "Le fond animé Wayland n'est pas encore implémenté et dépend du compositeur.",
        ),
        "linux" if x11 => (
            "x11",
            false,
            "Le fond animé X11 n'est pas encore implémenté.",
        ),
        "linux" => (
            "inconnu",
            false,
            "Aucune session graphique Linux prise en charge n'a été détectée.",
        ),
        _ => (
            "inconnu",
            false,
            "Cette plateforme n'est pas prise en charge.",
        ),
    };
    serde_json::json!({
        "platform": os,
        "backend": backend,
        "wallpaperSupported": supported,
        "wallpaperActive": supported && active,
        "reason": reason
    })
}

#[tauri::command]
fn get_desktop_capabilities(window: tauri::WebviewWindow) -> Result<serde_json::Value, String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    let present = |name| std::env::var_os(name).is_some_and(|value| !value.is_empty());
    Ok(desktop_capabilities(
        std::env::consts::OS,
        present("WAYLAND_DISPLAY"),
        present("DISPLAY"),
        window
            .app_handle()
            .get_webview_window("wallpaper")
            .is_some(),
    ))
}

#[tauri::command]
fn begin_wallpaper_sync(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, WallpaperSettings>,
) -> Result<u64, String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    let mut current = state.0.lock().map_err(|e| e.to_string())?;
    current.begin().map_err(str::to_string)
}

#[tauri::command]
fn sync_wallpaper_settings(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, WallpaperSettings>,
    generation: u64,
    revision: u64,
    settings: String,
) -> Result<(), String> {
    if window.label() != "main" || settings.len() > 65536 {
        return Err("Synchronisation refusée.".into());
    }
    let value: serde_json::Value = serde_json::from_str(&settings).map_err(|e| e.to_string())?;
    if !value.is_object() {
        return Err("Réglages invalides.".into());
    }
    let mut current = state.0.lock().map_err(|e| e.to_string())?;
    if !current.update(generation, revision, settings.clone()) {
        return Ok(());
    }
    if let Some(wallpaper) = window.app_handle().get_webview_window("wallpaper") {
        let payload = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
        wallpaper
            .eval(&format!(
                "window.__winterlightApplySettings?.({generation}, {revision}, {payload})"
            ))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_wallpaper_settings(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, WallpaperSettings>,
) -> Result<Option<(u64, u64, String)>, String> {
    if window.label() != "wallpaper" {
        return Err("Commande réservée au bureau.".into());
    }
    let current = state.0.lock().map_err(|e| e.to_string())?;
    Ok(current
        .current
        .as_ref()
        .map(|(revision, settings)| (current.generation, *revision, settings.clone())))
}

#[cfg(test)]
mod tests {
    use super::{desktop_capabilities, SyncState};

    #[test]
    fn synchronization_rejects_stale_revisions_and_previous_sessions() {
        let mut state = SyncState::default();
        let first = state.begin().unwrap();
        assert!(state.update(first, 2, "new".into()));
        assert!(!state.update(first, 1, "old".into()));
        assert_eq!(state.current.as_ref().unwrap().1, "new");
        let second = state.begin().unwrap();
        assert!(!state.update(first, 3, "late".into()));
        assert!(state.update(second, 1, "restored".into()));
        assert_eq!(state.current.unwrap().1, "restored");
    }

    #[test]
    fn desktop_status_distinguishes_supported_and_unsupported_sessions() {
        let mac = desktop_capabilities("macos", false, false, true);
        assert_eq!(mac["wallpaperSupported"], true);
        assert_eq!(mac["wallpaperActive"], true);
        let windows = desktop_capabilities("windows", false, false, true);
        assert_eq!(windows["wallpaperSupported"], false);
        assert_eq!(windows["wallpaperActive"], false);
        assert_eq!(
            desktop_capabilities("linux", true, true, false)["backend"],
            "wayland"
        );
        assert_eq!(
            desktop_capabilities("linux", false, true, false)["backend"],
            "x11"
        );
        assert_eq!(
            desktop_capabilities("linux", false, false, false)["backend"],
            "inconnu"
        );
    }
}

#[tauri::command]
async fn set_wallpaper(window: tauri::WebviewWindow, enabled: bool) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    #[cfg(target_os = "macos")]
    {
        let app = window.app_handle();
        if !enabled {
            if let Some(wallpaper) = app.get_webview_window("wallpaper") {
                wallpaper.close().map_err(|error| error.to_string())?;
            }
            return Ok(false);
        }
        if app.get_webview_window("wallpaper").is_some() {
            return Ok(true);
        }
        let monitor = window
            .primary_monitor()
            .map_err(|error| error.to_string())?
            .ok_or("Aucun écran principal disponible.")?;
        let wallpaper = tauri::WebviewWindowBuilder::new(
            app,
            "wallpaper",
            tauri::WebviewUrl::App("index.html?wallpaper=1".into()),
        )
        .title("Winterlight — fond d’écran")
        .decorations(false)
        .visible(false)
        .focused(false)
        .resizable(false)
        .skip_taskbar(true)
        .build()
        .map_err(|error| error.to_string())?;
        let setup = (|| -> Result<(), String> {
            wallpaper
                .set_size(*monitor.size())
                .map_err(|error| error.to_string())?;
            wallpaper
                .set_position(*monitor.position())
                .map_err(|error| error.to_string())?;
            wallpaper
                .set_ignore_cursor_events(true)
                .map_err(|error| error.to_string())?;
            wallpaper
                .set_visible_on_all_workspaces(true)
                .map_err(|error| error.to_string())?;
            let wallpaper_on_main = wallpaper.clone();
            let (send, receive) = std::sync::mpsc::channel();
            wallpaper
                .run_on_main_thread(move || {
                    let result = configure_desktop_window(&wallpaper_on_main)
                        .and_then(|_| wallpaper_on_main.show().map_err(|error| error.to_string()));
                    let _ = send.send(result);
                })
                .map_err(|error| error.to_string())?;
            receive.recv().map_err(|error| error.to_string())?
        })();
        if let Err(error) = setup {
            let _ = wallpaper.close();
            return Err(error);
        }
        Ok(true)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = enabled;
        Err("Fond d’écran non pris en charge sur cette plateforme.".into())
    }
}

#[cfg(target_os = "macos")]
fn configure_desktop_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    use objc2::runtime::AnyObject;
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGWindowLevelForKey(key: i32) -> i32;
    }
    let pointer = window.ns_window().map_err(|error| error.to_string())? as *mut AnyObject;
    if pointer.is_null() {
        return Err("Fenêtre native indisponible.".into());
    }
    // Called on the main thread; the NSWindow is owned by the live Tauri window.
    unsafe {
        const DESKTOP_ICON_WINDOW_LEVEL_KEY: i32 = 18;
        let level = CGWindowLevelForKey(DESKTOP_ICON_WINDOW_LEVEL_KEY) as isize - 1;
        let _: () = objc2::msg_send![pointer, setLevel: level];
    }
    Ok(())
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_result(window: tauri::WebviewWindow, status: String) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    let Some(wallpaper) = app.get_webview_window("wallpaper") else {
        eprintln!("NATIVE_SMOKE_FAILED: {status}");
        app.exit(1);
        return;
    };
    if !status.starts_with("Actif") && !status.starts_with("En pause") {
        eprintln!("NATIVE_SMOKE_FAILED: {status}");
        app.exit(1);
        return;
    }
    let app = app.clone();
    let check_window = wallpaper.clone();
    let _ = wallpaper.run_on_main_thread(move || {
        use objc2::runtime::AnyObject;
        let pointer = check_window.ns_window().unwrap_or(std::ptr::null_mut()) as *mut AnyObject;
        if pointer.is_null() {
            eprintln!("NATIVE_SMOKE_FAILED: missing NSWindow");
            app.exit(1);
            return;
        }
        let (level, ignores): (isize, bool) = unsafe {
            (objc2::msg_send![pointer, level], objc2::msg_send![pointer, ignoresMouseEvents])
        };
        #[link(name = "CoreGraphics", kind = "framework")]
        unsafe extern "C" {
            fn CGWindowLevelForKey(key: i32) -> i32;
        }
        let expected = unsafe { CGWindowLevelForKey(18) as isize - 1 };
        if level != expected || !ignores {
            eprintln!("NATIVE_SMOKE_FAILED: level={level}, ignores={ignores}");
            app.exit(1);
            return;
        }
        let script = "(() => { const started = Date.now(); const timer = setInterval(() => { const canvas = document.querySelector('canvas'); const fps = Number(canvas?.dataset.fps || 0); const reduced = canvas?.dataset.reducedMotion === 'true'; const paused = canvas?.dataset.running === 'false'; if (fps || paused || canvas?.dataset.error || Date.now() - started > 18000) { clearInterval(timer); window.__TAURI_INTERNALS__.invoke('smoke_render', { width: canvas?.width || 0, height: canvas?.height || 0, fps, reduced, paused, visibility: document.visibilityState, detail: canvas?.dataset.error || '' }); } }, 500); })()";
        if let Err(error) = check_window.eval(script) {
            eprintln!("NATIVE_SMOKE_FAILED: {error}");
            app.exit(1);
        }
    });
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_render(
    window: tauri::WebviewWindow,
    width: u32,
    height: u32,
    fps: u32,
    reduced: bool,
    paused: bool,
    visibility: String,
    detail: String,
) {
    if window.label() == "wallpaper"
        && width > 0
        && height > 0
        && (fps > 0 || paused)
        && detail.is_empty()
    {
        if let Some(main) = window.app_handle().get_webview_window("main") {
            let script = "(() => { const original = document.querySelector('[data-scene][aria-pressed=\"true\"]')?.dataset.scene; const target = original === 'cabin' ? 'forest' : 'cabin'; if (!original) return; document.querySelector(`[data-scene=\"${target}\"]`).click(); window.__TAURI_INTERNALS__.invoke('smoke_sync', { target, original }); })()";
            if main.eval(script).is_ok() {
                return;
            }
        }
        eprintln!("NATIVE_SMOKE_FAILED: cannot change scene");
        window.app_handle().exit(1);
    } else {
        eprintln!(
            "NATIVE_SMOKE_FAILED: canvas {width}x{height}, {fps} fps, reduced={reduced}, paused={paused}, {visibility}, {detail}"
        );
        window.app_handle().exit(1);
    }
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_sync(window: tauri::WebviewWindow, target: String, original: String) {
    if window.label() != "main"
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&target.as_str())
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&original.as_str())
        || target == original
    {
        eprintln!("NATIVE_SMOKE_FAILED: invalid scene change");
        window.app_handle().exit(1);
        return;
    }
    let Some(wallpaper) = window.app_handle().get_webview_window("wallpaper") else {
        eprintln!("NATIVE_SMOKE_FAILED: wallpaper missing during scene change");
        window.app_handle().exit(1);
        return;
    };
    let script = format!(
        "(() => {{ const start = Date.now(); const timer = setInterval(() => {{ const canvas = document.querySelector('canvas'); if (canvas?.dataset.scene === '{target}' || canvas?.dataset.error || Date.now()-start > 8000) {{ clearInterval(timer); window.__TAURI_INTERNALS__.invoke('smoke_synced', {{ target: '{target}', original: '{original}', observed: canvas?.dataset.scene || '', detail: canvas?.dataset.error || '' }}); }} }}, 200); }})()"
    );
    if let Err(error) = wallpaper.eval(&script) {
        eprintln!("NATIVE_SMOKE_FAILED: cannot inspect scene: {error}");
        window.app_handle().exit(1);
    }
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_synced(
    window: tauri::WebviewWindow,
    target: String,
    original: String,
    observed: String,
    detail: String,
) {
    if window.label() != "wallpaper"
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&target.as_str())
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&original.as_str())
        || target == original
        || observed != target
        || !detail.is_empty()
    {
        eprintln!(
            "NATIVE_SMOKE_FAILED: scene expected={target}, observed={observed}, detail={detail}"
        );
        window.app_handle().exit(1);
        return;
    }
    if let Some(main) = window.app_handle().get_webview_window("main") {
        let script = format!(
            "(() => {{ const button = document.getElementById('wallpaper-pause'); const restoring = button.disabled; const target = restoring ? true : button.getAttribute('aria-pressed') !== 'true'; if (!restoring) button.click(); window.__TAURI_INTERNALS__.invoke('smoke_pause_begin', {{target, original: '{original}', restoring}}); }})()"
        );
        if main.eval(&script).is_ok() {
            return;
        }
    }
    eprintln!("NATIVE_SMOKE_FAILED: cannot test wallpaper pause");
    window.app_handle().exit(1);
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_pause_begin(
    window: tauri::WebviewWindow,
    target: bool,
    original: String,
    restoring: bool,
) {
    if window.label() != "main"
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&original.as_str())
    {
        eprintln!("NATIVE_SMOKE_FAILED: invalid pause request");
        window.app_handle().exit(1);
        return;
    }
    let Some(wallpaper) = window.app_handle().get_webview_window("wallpaper") else {
        eprintln!("NATIVE_SMOKE_FAILED: wallpaper missing during pause");
        window.app_handle().exit(1);
        return;
    };
    let expected = if target { "false" } else { "true" };
    let script = format!(
        "(() => {{ const start = Date.now(); const timer = setInterval(() => {{ const canvas = document.querySelector('canvas'); if (canvas?.dataset.running === '{expected}' || canvas?.dataset.error || Date.now()-start > 8000) {{ clearInterval(timer); window.__TAURI_INTERNALS__.invoke('smoke_paused', {{target: {target}, original: '{original}', restoring: {restoring}, observed: canvas?.dataset.running || '', detail: canvas?.dataset.error || ''}}); }} }}, 200); }})()"
    );
    if let Err(error) = wallpaper.eval(&script) {
        eprintln!("NATIVE_SMOKE_FAILED: cannot inspect pause: {error}");
        window.app_handle().exit(1);
    }
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_paused(
    window: tauri::WebviewWindow,
    target: bool,
    original: String,
    restoring: bool,
    observed: String,
    detail: String,
) {
    let expected = if target { "false" } else { "true" };
    if window.label() != "wallpaper"
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&original.as_str())
        || observed != expected
        || !detail.is_empty()
    {
        eprintln!(
            "NATIVE_SMOKE_FAILED: pause expected={expected}, observed={observed}, detail={detail}"
        );
        window.app_handle().exit(1);
        return;
    }
    if let Some(main) = window.app_handle().get_webview_window("main") {
        let script = if restoring {
            format!("document.querySelector('[data-scene=\"{original}\"]').click(); document.getElementById('wallpaper').click(); setTimeout(() => window.__TAURI_INTERNALS__.invoke('smoke_finish', {{status: document.getElementById('wallpaper-status').textContent}}), 1500)")
        } else {
            format!("document.getElementById('wallpaper-pause').click(); window.__TAURI_INTERNALS__.invoke('smoke_pause_begin', {{target: {}, original: '{original}', restoring: true}})", !target)
        };
        if main.eval(&script).is_ok() {
            return;
        }
    }
    eprintln!("NATIVE_SMOKE_FAILED: cannot restore wallpaper state");
    window.app_handle().exit(1);
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
fn check_tray(window: &tauri::WebviewWindow) -> Result<(), String> {
    let app = window.app_handle();
    if window.label() != "main" || app.tray_by_id(TRAY_ID).is_none() {
        return Err("Icône de la zone d'état absente.".into());
    }
    tray_action(app, "winterlight-hide")?;
    if window.is_visible().map_err(|error| error.to_string())? {
        return Err("La fenêtre est encore visible.".into());
    }
    tray_action(app, "winterlight-show")?;
    if !window.is_visible().map_err(|error| error.to_string())? {
        return Err("La fenêtre n'a pas été réaffichée.".into());
    }
    Ok(())
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_tray(window: tauri::WebviewWindow) {
    let app = window.app_handle();
    if let Err(error) = check_tray(&window) {
        eprintln!("NATIVE_SMOKE_FAILED: menu de zone d'état : {error}");
        app.exit(1);
        return;
    }
    println!("NATIVE_TRAY_OK: masquer, afficher et quitter");
    let _ = tray_action(app, "winterlight-quit");
}

#[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
#[tauri::command]
fn smoke_finish(window: tauri::WebviewWindow, status: String) {
    if window.label() == "main"
        && status.starts_with("Désactivé")
        && window
            .app_handle()
            .get_webview_window("wallpaper")
            .is_none()
    {
        let app = window.app_handle();
        if let Err(error) = check_tray(&window) {
            eprintln!("NATIVE_SMOKE_FAILED: menu de zone d'état : {error}");
            app.exit(1);
            return;
        }
        println!("NATIVE_SMOKE_OK: activation, synchronisation, pause et menu de zone d'état");
        let _ = tray_action(app, "winterlight-quit");
    } else {
        eprintln!("NATIVE_SMOKE_FAILED: disable status {status}");
        window.app_handle().exit(1);
    }
}

fn main() {
    let builder = tauri::Builder::default()
        .manage(WallpaperSettings::default())
        .setup(|app| {
            if let Err(error) = setup_tray(app) {
                eprintln!("Zone d'état indisponible : {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main"
                && matches!(event, tauri::WindowEvent::CloseRequested { .. })
            {
                if let Some(wallpaper) = window.app_handle().get_webview_window("wallpaper") {
                    let _ = wallpaper.close();
                }
            }
        });
    #[cfg(all(debug_assertions, feature = "native-smoke-test", target_os = "macos"))]
    let builder = builder
        .invoke_handler(tauri::generate_handler![set_wallpaper, get_desktop_capabilities, begin_wallpaper_sync, sync_wallpaper_settings, get_wallpaper_settings, smoke_result, smoke_render, smoke_sync, smoke_synced, smoke_pause_begin, smoke_paused, smoke_finish, smoke_tray])
        .on_page_load(|webview, payload| {
            if webview.label() == "main" && payload.event() == tauri::webview::PageLoadEvent::Finished {
                let script = if std::env::var_os("WINTERLIGHT_TRAY_SMOKE").is_some() {
                    "setTimeout(() => window.__TAURI_INTERNALS__.invoke('smoke_tray'), 1500)"
                } else {
                    "setTimeout(() => { const button = document.getElementById('wallpaper'); if (button && !button.hidden) button.click(); setTimeout(() => window.__TAURI_INTERNALS__.invoke('smoke_result', {status: document.getElementById('wallpaper-status')?.textContent || 'missing'}), 2500); }, 1500)"
                };
                let _ = webview.eval(script);
            }
        });
    #[cfg(not(all(debug_assertions, feature = "native-smoke-test", target_os = "macos")))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        set_wallpaper,
        get_desktop_capabilities,
        begin_wallpaper_sync,
        sync_wallpaper_settings,
        get_wallpaper_settings
    ]);
    builder
        .build(tauri::generate_context!())
        .expect("Impossible de démarrer Winterlight")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if matches!(_event, tauri::RunEvent::Reopen { .. }) {
                if let Err(error) = tray_action(_app, "winterlight-show") {
                    eprintln!("Réouverture depuis le Dock impossible : {error}");
                }
            }
        });
}
