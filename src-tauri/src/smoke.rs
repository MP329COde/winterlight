//! Test natif de bout en bout (macOS, `npm run test:native`).

use crate::{tray_action, TRAY_ID};
use tauri::Manager;

#[tauri::command]
pub async fn smoke_result(window: tauri::WebviewWindow, status: String) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    let Some(wallpaper) = crate::desktop::primary_wallpaper(app) else {
        eprintln!("NATIVE_SMOKE_FAILED: {status}");
        app.exit(1);
        return;
    };
    if status != "active" && status != "paused" {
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
        let expected = crate::desktop::desktop_level();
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

#[tauri::command]
pub async fn smoke_render(
    window: tauri::WebviewWindow,
    width: u32,
    height: u32,
    fps: u32,
    reduced: bool,
    paused: bool,
    visibility: String,
    detail: String,
) {
    if crate::desktop::is_wallpaper(window.label())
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

#[tauri::command]
pub async fn smoke_sync(window: tauri::WebviewWindow, target: String, original: String) {
    if window.label() != "main"
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&target.as_str())
        || !["forest", "fireplace", "tree", "night", "photo", "cabin"].contains(&original.as_str())
        || target == original
    {
        eprintln!("NATIVE_SMOKE_FAILED: invalid scene change");
        window.app_handle().exit(1);
        return;
    }
    let Some(wallpaper) = crate::desktop::primary_wallpaper(window.app_handle()) else {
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

#[tauri::command]
pub async fn smoke_synced(
    window: tauri::WebviewWindow,
    target: String,
    original: String,
    observed: String,
    detail: String,
) {
    if !crate::desktop::is_wallpaper(window.label())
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

#[tauri::command]
pub async fn smoke_pause_begin(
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
    let Some(wallpaper) = crate::desktop::primary_wallpaper(window.app_handle()) else {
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

#[tauri::command]
pub async fn smoke_paused(
    window: tauri::WebviewWindow,
    target: bool,
    original: String,
    restoring: bool,
    observed: String,
    detail: String,
) {
    let expected = if target { "false" } else { "true" };
    if !crate::desktop::is_wallpaper(window.label())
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
            format!("document.querySelector('[data-scene=\"{original}\"]').click(); document.getElementById('wallpaper').click(); const start = Date.now(); const timer = setInterval(() => {{ const state = document.getElementById('wallpaper-status').dataset.state; if (state === 'off' || Date.now() - start > 10000) {{ clearInterval(timer); window.__TAURI_INTERNALS__.invoke('smoke_finish', {{status: state}}); }} }}, 300)")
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

#[tauri::command]
pub fn smoke_tray(window: tauri::WebviewWindow) {
    let app = window.app_handle();
    if let Err(error) = check_tray(&window) {
        eprintln!("NATIVE_SMOKE_FAILED: menu de zone d'état : {error}");
        app.exit(1);
        return;
    }
    println!("NATIVE_TRAY_OK: masquer, afficher et quitter");
    let _ = tray_action(app, "winterlight-quit");
}

#[tauri::command]
pub async fn smoke_finish(window: tauri::WebviewWindow, status: String) {
    if window.label() == "main"
        && status == "off"
        && crate::desktop::wallpaper_windows(window.app_handle()).is_empty()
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

