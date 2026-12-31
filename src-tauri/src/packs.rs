//! Fonds de base à la demande (tools/loops.mjs). L'installateur léger n'embarque que
//! quelques boucles et `baked/packs.json` (adresse, taille et empreinte sha256 de chaque
//! paquet) ; l'installateur complet les embarque toutes.
//!
//! Tout est rangé dans <données>/loops/<id>/ : les mises à jour (légères) ne l'effacent pas.
//! Les boucles livrées y sont liées en dur au premier lancement (copiées si impossible).

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_PACK: u64 = 100 * 1024 * 1024;

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 41 && !id.starts_with('-')
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn safe_file(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.') && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("loops");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn resources(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().resource_dir().ok()?.join("baked"))
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// Sous-dossiers de `dir` contenant un manifest.json : (id, manifeste).
fn loops_in(dir: &Path) -> Vec<(String, Value)> {
    fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|entry| {
        let id = entry.file_name().to_string_lossy().into_owned();
        let manifest = read_json(&entry.path().join("manifest.json"))?;
        safe_id(&id).then_some((id, manifest))
    }).collect()
}

/// Range les boucles livrées avec l'application dans le dossier de données.
fn adopt(source: &Path, store: &Path) {
    for (id, manifest) in loops_in(source) {
        let target = store.join(&id);
        if read_json(&target.join("manifest.json")).as_ref() == Some(&manifest) {
            continue;
        }
        let staging = store.join(format!(".{id}.tmp"));
        let _ = fs::remove_dir_all(&staging);
        let copied = fs::create_dir_all(&staging).is_ok()
            && fs::read_dir(source.join(&id)).into_iter().flatten().flatten().all(|file| {
                let to = staging.join(file.file_name());
                fs::hard_link(file.path(), &to).is_ok() || fs::copy(file.path(), &to).is_ok()
            });
        if copied {
            let _ = fs::remove_dir_all(&target);
            let _ = fs::rename(&staging, &target);
        } else {
            let _ = fs::remove_dir_all(&staging);
        }
    }
}

fn shipped(app: &AppHandle, id: &str) -> bool {
    resources(app).is_some_and(|dir| dir.join(id).join("manifest.json").is_file())
}

/// Libère la place d'un fond téléchargé ; il reste proposé au téléchargement.
#[tauri::command]
pub fn packs_remove(app: AppHandle, id: String) -> Result<(), String> {
    if !safe_id(&id) || shipped(&app, &id) {
        return Err("Fond non supprimable.".into());
    }
    fs::remove_dir_all(store(&app)?.join(&id)).map_err(|e| e.to_string())
}

/// Catalogue des paquets, avec leur état. Vide si l'application n'en publie pas.
#[tauri::command]
pub fn packs_list(app: AppHandle) -> Result<Value, String> {
    let store = store(&app)?;
    let catalog = resources(&app).and_then(|dir| read_json(&dir.join("packs.json"))).unwrap_or(Value::Null);
    let packs: Vec<Value> = catalog["packs"].as_array().into_iter().flatten().filter_map(|pack| {
        let id = pack["id"].as_str().filter(|id| safe_id(id))?;
        // Installé seulement si c'est la boucle de cette version : après une mise à jour qui l'a
        // refaite, l'ancienne est reproposée au téléchargement.
        let installed = read_json(&store.join(id).join("manifest.json")).is_some_and(|manifest| manifest["key"] == pack["key"]);
        // Un fond livré avec l'application y revient au lancement suivant : il ne se supprime pas.
        let removable = installed && !shipped(&app, id);
        Some(json!({ "id": id, "label": pack["label"], "scene": pack["scene"], "bytes": pack["bytes"], "installed": installed, "removable": removable }))
    }).collect();
    Ok(json!(packs))
}

/// Boucles présentes dans le dossier de données (après rangement de celles livrées).
#[tauri::command]
pub async fn packs_installed(app: AppHandle) -> Result<Value, String> {
    let store = store(&app)?;
    let source = resources(&app);
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(source) = source {
            adopt(&source, &store);
        }
        let loops: Vec<Value> = loops_in(&store).into_iter().map(|(id, manifest)| json!({ "id": id, "manifest": manifest })).collect();
        Ok(json!({ "dir": store.to_string_lossy(), "loops": loops }))
    }).await.map_err(|e| e.to_string())?
}

/// Extrait un paquet vérifié : uniquement des fichiers « <id>/<nom> », puis renommage.
pub fn install_pack(store: &Path, id: &str, archive: &[u8]) -> Result<(), String> {
    let staging = store.join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let extract = || -> Result<(), String> {
        let mut tar = tar::Archive::new(archive);
        for entry in tar.entries().map_err(|_| "Archive illisible.")? {
            let mut entry = entry.map_err(|_| "Archive illisible.")?;
            if !entry.header().entry_type().is_file() {
                return Err("Archive refusée : lien ou fichier spécial.".into());
            }
            let path = entry.path().map_err(|_| "Chemin illisible.")?.into_owned();
            let parts: Vec<_> = path.components().collect();
            let name = match parts.as_slice() {
                [Component::Normal(dir), Component::Normal(name)] if *dir == std::ffi::OsStr::new(id) => name.to_str(),
                _ => None,
            }.filter(|name| safe_file(name)).ok_or("Archive refusée : chemin inattendu.")?;
            let mut data = Vec::new();
            entry.read_to_end(&mut data).map_err(|_| "Archive tronquée.")?;
            fs::write(staging.join(name), data).map_err(|e| e.to_string())?;
        }
        if !staging.join("manifest.json").is_file() {
            return Err("Manifeste absent du paquet.".into());
        }
        Ok(())
    };
    if let Err(error) = extract() {
        let _ = fs::remove_dir_all(&staging);
        return Err(error);
    }
    let target = store.join(id);
    let _ = fs::remove_dir_all(&target);
    fs::rename(&staging, &target).map_err(|e| e.to_string())
}

const ATTEMPTS: u32 = 5;

/// Télécharge un fichier de taille connue, avec reprise (en-tête Range) après une coupure.
async fn download(client: &reqwest::Client, url: &str, expected: u64) -> Result<Vec<u8>, String> {
    let mut data: Vec<u8> = Vec::new();
    let mut error = "offline".to_string();
    for attempt in 0..ATTEMPTS {
        if attempt > 0 {
            let wait = std::time::Duration::from_secs(u64::from(attempt) * 2);
            tauri::async_runtime::spawn_blocking(move || std::thread::sleep(wait)).await.map_err(|e| e.to_string())?;
        }
        let mut request = client.get(url);
        if !data.is_empty() {
            request = request.header("Range", format!("bytes={}-", data.len()));
        }
        let Ok(mut response) = request.send().await else { continue };
        let status = response.status();
        if !status.is_success() {
            error = format!("http-{}", status.as_u16());
            // Fichier absent ou refusé : réessayer n'y changerait rien.
            if status.is_client_error() { break; }
            continue;
        }
        // Serveur qui ignore la reprise (réponse complète) : on repart de zéro.
        if status.as_u16() != 206 { data.clear(); }
        while let Ok(Some(chunk)) = response.chunk().await {
            data.extend_from_slice(&chunk);
            if data.len() as u64 > expected { return Err("Empreinte incorrecte.".into()); }
        }
        if data.len() as u64 == expected { return Ok(data); }
        error = "offline".into();
    }
    Err(error)
}

/// Télécharge et installe un paquet du catalogue livré avec l'application.
#[tauri::command]
pub async fn packs_install(app: AppHandle, id: String) -> Result<(), String> {
    let catalog = resources(&app).and_then(|dir| read_json(&dir.join("packs.json"))).ok_or("no-catalog")?;
    let pack = catalog["packs"].as_array().into_iter().flatten().find(|p| p["id"].as_str() == Some(id.as_str()))
        .filter(|_| safe_id(&id)).ok_or("Paquet inconnu.")?.clone();
    let base = catalog["url"].as_str().filter(|url| url.starts_with("https://github.com/")).ok_or("no-catalog")?;
    let file = pack["file"].as_str().filter(|name| safe_file(name)).ok_or("no-catalog")?;
    let expected = pack["bytes"].as_u64().filter(|bytes| *bytes <= MAX_PACK).ok_or("no-catalog")?;
    let _ = rustls::crypto::ring::default_provider().install_default();
    // Pas de limite sur la durée totale (une connexion lente doit pouvoir finir), mais une coupure
    // est détectée après 30 s sans données, et le téléchargement reprend où il en était.
    let client = reqwest::Client::builder().user_agent("Winterlight")
        .connect_timeout(std::time::Duration::from_secs(20))
        .read_timeout(std::time::Duration::from_secs(30)).build().map_err(|e| e.to_string())?;
    let bytes = download(&client, &format!("{base}/{file}"), expected).await?;
    let digest: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    if bytes.len() as u64 != expected || pack["sha256"].as_str() != Some(digest.as_str()) {
        return Err("Empreinte incorrecte.".into());
    }
    let store = store(&app)?;
    tauri::async_runtime::spawn_blocking(move || install_pack(&store, &id, &bytes)).await.map_err(|e| e.to_string())?
}

/// Recharge les fenêtres de fond et d'écran de veille, qui lisent les boucles à leur démarrage.
#[tauri::command]
pub fn packs_refresh(app: AppHandle) {
    for (label, window) in app.webview_windows() {
        if label != "main" {
            let _ = window.eval("location.reload()");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn archive(path: &str) -> Vec<u8> {
        let mut builder = tar::Builder::new(Vec::new());
        for name in [path, "night/manifest.json"] {
            let mut header = tar::Header::new_gnu();
            header.set_size(2);
            header.set_mode(0o644);
            header.set_cksum();
            builder.append_data(&mut header, name, b"{}".as_slice()).unwrap();
        }
        builder.into_inner().unwrap()
    }

    #[test]
    fn installs_only_files_of_its_own_folder() {
        let store = std::env::temp_dir().join(format!("winterlight-packs-{}", std::process::id()));
        fs::create_dir_all(&store).unwrap();
        assert!(install_pack(&store, "night", &archive("night/loop.mp4")).is_ok());
        assert!(store.join("night/loop.mp4").is_file());
        assert!(install_pack(&store, "night", &archive("other/loop.mp4")).is_err());
        assert!(store.join("night/loop.mp4").is_file(), "un paquet refusé ne touche pas l'installation");
        let _ = fs::remove_dir_all(&store);
    }
}
