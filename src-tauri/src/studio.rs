//! Atelier : l'espace de travail de l'éditeur complet dans l'application (dossier « studio » des
//! données de l'application) et les échanges de créations.
//!
//! La logique (validation, catalogue) reste en JavaScript (src/studio/content-store.js) ; ici, seuls
//! des accès fichiers limités à une liste de chemins autorisés, l'export et l'import d'archives,
//! l'ouverture de l'éditeur et des tickets de la bibliothèque (proposition, signalement).

use crate::library;
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tauri::{ipc, AppHandle, Manager};

const MAX_FILE: usize = 96 * 1024 * 1024;
pub const STUDIO_LABEL: &str = "studio";

pub fn root(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("studio");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn require_ui(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" || window.label() == STUDIO_LABEL {
        Ok(())
    } else {
        Err("Commande réservée aux fenêtres de Winterlight.".into())
    }
}

/// Nom de fichier simple : ni chemin, ni fichier caché.
fn plain_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 90
        && !name.starts_with('.')
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

/// Dossiers listables de l'atelier.
fn listable(dir: &str) -> bool {
    match dir.split('/').collect::<Vec<_>>().as_slice() {
        ["content", "scenes" | "models" | "trees" | "recipes"] | ["baked"] => true,
        ["content", "components", family] => plain_name(family),
        ["baked", id] => plain_name(id),
        _ => false,
    }
}

/// Fichiers lisibles et modifiables de l'atelier.
pub fn workspace_path(path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').collect();
    if !parts.iter().all(|part| plain_name(part)) {
        return false;
    }
    match parts.as_slice() {
        ["content", "bake-catalog.json" | "credits.json"] => true,
        ["content", "scenes" | "trees" | "recipes", file] => file.ends_with(".json"),
        ["content", "components", _, file] => file.ends_with(".json"),
        ["content", "models", file] => [".glb", ".gltf", ".bin", ".png", ".jpg", ".jpeg", ".webp"]
            .iter()
            .any(|ext| file.to_ascii_lowercase().ends_with(ext)),
        ["baked", _, file] => [".json", ".mp4", ".webp"].iter().any(|ext| file.ends_with(ext)),
        _ => false,
    }
}

fn resolve(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    // « library/<id>/content/… » : lecture seule des créations installées (pour les copier et les remixer).
    if let Some((id, rest)) = path.strip_prefix("library/").and_then(|p| p.split_once('/')) {
        if plain_name(id) && workspace_path(rest) {
            let base = app.path().app_data_dir().map_err(|e| e.to_string())?;
            return Ok(base.join("library").join(id).join(rest));
        }
    }
    if workspace_path(path) {
        Ok(root(app)?.join(path))
    } else {
        Err(format!("Chemin refusé : {path}"))
    }
}

#[tauri::command]
pub fn studio_list(app: AppHandle, window: tauri::WebviewWindow, dir: String) -> Result<Value, String> {
    require_ui(&window)?;
    if !listable(&dir) {
        return Err("Dossier refusé.".into());
    }
    let mut items = Vec::new();
    for entry in fs::read_dir(root(&app)?.join(&dir)).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(meta) = entry.metadata() else { continue };
        if plain_name(&name) && !name.ends_with(".tmp") {
            items.push(json!({ "name": name, "bytes": meta.len(), "dir": meta.is_dir() }));
        }
    }
    items.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    Ok(json!(items))
}

/// Contenu d'un fichier (octets bruts), ou une erreur « absent ».
#[tauri::command]
pub fn studio_read(app: AppHandle, window: tauri::WebviewWindow, path: String) -> Result<ipc::Response, String> {
    require_ui(&window)?;
    match fs::read(resolve(&app, &path)?) {
        Ok(bytes) => Ok(ipc::Response::new(bytes)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Err("absent".into()),
        Err(error) => Err(error.to_string()),
    }
}

fn raw_body<'a>(request: &'a ipc::Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        ipc::InvokeBody::Raw(bytes) => Ok(bytes),
        ipc::InvokeBody::Json(_) => Err("Contenu binaire attendu.".into()),
    }
}

/// Écriture atomique ; le chemin voyage dans l'en-tête « x-path », le contenu dans le corps.
#[tauri::command]
pub fn studio_write(app: AppHandle, window: tauri::WebviewWindow, request: ipc::Request<'_>) -> Result<(), String> {
    require_ui(&window)?;
    let path = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("Chemin manquant.")?.to_string();
    if !workspace_path(&path) {
        return Err(format!("Chemin refusé : {path}"));
    }
    let bytes = raw_body(&request)?;
    if bytes.len() > MAX_FILE {
        return Err("Fichier trop lourd.".into());
    }
    let target = root(&app)?.join(&path);
    fs::create_dir_all(target.parent().ok_or("Chemin invalide.")?).map_err(|e| e.to_string())?;
    let temporary = target.with_extension("tmp");
    fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    fs::rename(&temporary, &target).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn studio_remove(app: AppHandle, window: tauri::WebviewWindow, path: String) -> Result<bool, String> {
    require_ui(&window)?;
    if !workspace_path(&path) {
        return Err("Chemin refusé.".into());
    }
    let target = root(&app)?.join(&path);
    if !target.is_file() {
        return Ok(false);
    }
    fs::remove_file(target).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Dossier absolu de l'atelier (lecture des modèles et des boucles par le protocole asset).
#[tauri::command]
pub fn studio_dir(app: AppHandle, window: tauri::WebviewWindow) -> Result<String, String> {
    require_ui(&window)?;
    Ok(root(&app)?.to_string_lossy().to_string())
}

/// Crée l'archive partageable d'une création dans le dossier des téléchargements.
/// `meta` : inventaire sans la liste des fichiers (src/studio/packaging.js) ; `files` : chemins de l'atelier.
#[tauri::command]
pub async fn studio_export(app: AppHandle, window: tauri::WebviewWindow, meta: Value, files: Vec<String>) -> Result<Value, String> {
    require_ui(&window)?;
    let source = root(&app)?;
    let out = app.path().download_dir().map_err(|e| e.to_string())?;
    let (path, bytes) = tauri::async_runtime::spawn_blocking(move || library::pack(&source, meta, &files, &out))
        .await
        .map_err(|e| e.to_string())??;
    Ok(json!({ "path": path.to_string_lossy(), "bytes": bytes }))
}

/// Installe une archive reçue d'une autre personne (même vérification que la bibliothèque).
#[tauri::command]
pub async fn studio_import(app: AppHandle, window: tauri::WebviewWindow, request: ipc::Request<'_>) -> Result<Value, String> {
    require_ui(&window)?;
    let bytes = raw_body(&request)?.to_vec();
    let folder = library::folder(&app)?;
    let meta = tauri::async_runtime::spawn_blocking(move || library::install_archive(&folder, &bytes, None))
        .await
        .map_err(|e| e.to_string())??;
    Ok(json!({ "id": meta["id"], "name": meta["name"], "kind": library::kind_of(&meta) }))
}

/// Ouvre (ou ramène devant) la fenêtre de l'éditeur complet.
#[tauri::command]
pub async fn open_studio(app: AppHandle, window: tauri::WebviewWindow, query: Option<String>) -> Result<(), String> {
    require_ui(&window)?;
    let query = query.unwrap_or_default();
    if !query.bytes().all(|b| b.is_ascii_alphanumeric() || b"=&-".contains(&b)) || query.len() > 200 {
        return Err("Paramètres refusés.".into());
    }
    let page = if query.is_empty() { "editor.html".to_string() } else { format!("editor.html?{query}") };
    if let Some(existing) = app.get_webview_window(STUDIO_LABEL) {
        if !query.is_empty() {
            existing.eval(&format!("location.replace('{page}')")).map_err(|e| e.to_string())?;
        }
        let _ = existing.unminimize();
        let _ = existing.show();
        return existing.set_focus().map_err(|e| e.to_string());
    }
    let builder = tauri::WebviewWindowBuilder::new(&app, STUDIO_LABEL, tauri::WebviewUrl::App(page.into()));
    // WebView2 refuse une fenêtre dont les options diffèrent de celles de la fenêtre principale.
    #[cfg(windows)]
    let builder = builder.additional_browser_args(crate::desktop::WEBVIEW2_ARGS);
    builder
        .title("Winterlight · Éditeur")
        .inner_size(1440.0, 900.0)
        .min_inner_size(1024.0, 680.0)
        .center()
        // Sans le gestionnaire natif, le glisser-déposer des modèles atteint la page.
        .disable_drag_drop_handler()
        .build()
        // Sans demande explicite, GNOME (Wayland) ouvre la nouvelle fenêtre derrière la principale.
        .map(|studio| { let _ = studio.set_focus(); })
        .map_err(|e| e.to_string())
}

/// Ticket pré-rempli dans la bibliothèque partagée (proposition ou signalement). Rien n'est envoyé
/// automatiquement : la personne relit, joint son archive et valide elle-même sur GitHub.
#[tauri::command]
pub fn open_library_issue(window: tauri::WebviewWindow, title: String, body: String) -> Result<(), String> {
    require_ui(&window)?;
    let title: String = title.chars().take(160).collect();
    let body: String = body.chars().take(5000).collect();
    let url = format!(
        "https://github.com/{}/issues/new?title={}&body={}",
        library::SHARED_REPO,
        crate::updates::percent_encode(&title),
        crate::updates::percent_encode(&body)
    );
    crate::updates::open_url(&url)
}

/// Ancien emplacement des créations faites dans l'application (library/<id>, « local ») : déplacées
/// dans l'atelier pour que la page Créer et l'éditeur complet travaillent sur les mêmes fichiers.
pub fn migrate_local(app: &AppHandle) {
    let (Ok(folder), Ok(studio)) = (library::folder(app), root(app)) else { return };
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let dir = entry.path();
        let id = entry.file_name().to_string_lossy().to_string();
        let local = fs::read(dir.join("winterlight-item.json"))
            .ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .is_some_and(|meta| meta["local"].as_bool() == Some(true));
        let scene = dir.join(format!("content/scenes/{id}.json"));
        let target = studio.join(format!("content/scenes/{id}.json"));
        if !local || !scene.is_file() || target.exists() {
            continue;
        }
        let moved = target.parent().is_some_and(|parent| fs::create_dir_all(parent).is_ok())
            && fs::copy(&scene, &target).is_ok();
        if moved {
            let _ = fs::remove_dir_all(&dir);
        } else {
            let _ = writeln!(std::io::stderr(), "Création « {id} » non migrée.");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn workspace_is_confined() {
        for ok in ["content/scenes/a.json", "content/models/renne.glb", "content/trees/x.json",
            "content/components/fireModel/x.json", "content/bake-catalog.json", "baked/a/loop.mp4"] {
            assert!(workspace_path(ok), "{ok}");
        }
        for bad in ["content/scenes/../a.json", "/etc/passwd", "content/scenes/.a.json", "content/models/a.exe",
            "content/scenes/a/b.json", "baked/a/b.sh", "library/x/content/scenes/x.json", "content\\scenes\\a.json"] {
            assert!(!workspace_path(bad), "{bad}");
        }
    }
}
