//! Diffusion des réglages de la fenêtre principale vers tous les fonds animés.

use std::sync::Mutex;
use tauri::Manager;

#[derive(Default)]
pub struct SyncState {
    generation: u64,
    pub current: Option<(u64, String)>,
}

impl SyncState {
    pub fn begin(&mut self) -> Result<u64, &'static str> {
        self.generation = self
            .generation
            .checked_add(1)
            .ok_or("Session de synchronisation épuisée.")?;
        self.current = None;
        Ok(self.generation)
    }

    pub fn update(&mut self, generation: u64, revision: u64, settings: String) -> bool {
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
pub struct WallpaperSettings(pub Mutex<SyncState>);

#[tauri::command]
pub fn begin_wallpaper_sync(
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
pub fn sync_wallpaper_settings(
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
    drop(current);
    let payload = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    let script = format!("window.__winterlightApplySettings?.({generation}, {revision}, {payload})");
    for wallpaper in crate::desktop::wallpaper_windows(window.app_handle()) {
        // Une fenêtre en cours de chargement récupérera l'état elle-même.
        let _ = wallpaper.eval(&script);
    }
    Ok(())
}

#[tauri::command]
pub fn get_wallpaper_settings(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, WallpaperSettings>,
) -> Result<Option<(u64, u64, String)>, String> {
    if !crate::desktop::is_wallpaper(window.label()) {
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
    use super::SyncState;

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
}
