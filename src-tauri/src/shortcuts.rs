//! Raccourcis clavier globaux, facultatifs : pause, scène suivante, son coupé. L'action est confiée à
//! l'interface, qui connaît la scène et l'état du son.

use std::collections::HashMap;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const ACTIONS: [&str; 3] = ["pause", "next", "mute"];

/// Remplace les raccourcis enregistrés (aucun si la table est vide). En cas de refus (combinaison déjà
/// prise, session Wayland), rien ne reste enregistré.
#[tauri::command]
pub fn set_global_shortcuts(window: tauri::WebviewWindow, shortcuts: HashMap<String, String>) -> Result<(), String> {
    crate::require_main(&window)?;
    let app = tauri::Manager::app_handle(&window);
    let manager = app.global_shortcut();
    manager.unregister_all().map_err(|e| e.to_string())?;
    for action in ACTIONS {
        let Some(accelerator) = shortcuts.get(action) else { continue };
        let registered = manager.on_shortcut(accelerator.as_str(), move |app, _, event| {
            if event.state() == ShortcutState::Pressed {
                crate::notify_main(app, "shortcut", &serde_json::Value::String(action.to_owned()));
            }
        });
        if let Err(error) = registered {
            let _ = manager.unregister_all();
            return Err(format!("{accelerator} : {error}"));
        }
    }
    Ok(())
}
