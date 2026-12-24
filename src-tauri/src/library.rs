//! Bibliothèque partagée dans l'application : parcourir les créations publiées (releases du
//! dépôt partagé, API publique de GitHub, sans compte) et les installer sans ligne de commande.
//!
//! Installation : archive téléchargée, chaque fichier extrait vérifié par son empreinte sha256
//! (inventaire winterlight-item.json), chemins limités à la scène, ses modèles, ses sapins et sa
//! boucle ; tout est écrit dans un dossier temporaire puis renommé (jamais d'installation à moitié).

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const SHARED_REPO: &str = "MP329COde/winterlight-library";
const MAX_ARCHIVE: u64 = 200 * 1024 * 1024;
const MARKER: &str = "<!-- winterlight-item";

pub fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("library");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 48 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !id.starts_with('-')
}

/// Métadonnées cachées dans les notes de la publication (voir tools/library.mjs › notesWithMeta).
pub fn parse_meta(body: &str) -> Option<Value> {
    let start = body.find(MARKER)? + MARKER.len();
    let end = body[start..].find("-->")? + start;
    let meta: Value = serde_json::from_str(body[start..end].trim()).ok()?;
    (meta.get("format")?.as_u64()? == 1 && safe_id(meta.get("id")?.as_str()?)).then_some(meta)
}

/// Type d'une création : « scene » (défaut), « tree » (modèle de sapin) ou « component » (décor).
pub fn kind_of(meta: &Value) -> &str {
    match meta["kind"].as_str() {
        Some("tree") => "tree",
        Some("component") => "component",
        _ => "scene",
    }
}

/// Fichier principal d'une création, sans lequel elle n'a pas de sens.
fn main_file(meta: &Value) -> Option<String> {
    let id = meta["id"].as_str()?;
    Some(match kind_of(meta) {
        "tree" => format!("content/trees/{id}.json"),
        "component" => {
            let family = meta["family"].as_str().filter(|f| !f.is_empty() && f.bytes().all(|b| b.is_ascii_alphabetic()))?;
            format!("content/components/{family}/{id}.json")
        }
        _ => format!("content/scenes/{id}.json"),
    })
}

/// Chemin autorisé dans une création (même règle que tools/library.mjs › allowedPath).
pub fn allowed_path(path: &str, meta: &Value) -> bool {
    if path.contains("..") || path.starts_with('/') || path.contains('\\') {
        return false;
    }
    let id = meta["id"].as_str().unwrap_or("");
    let variant = meta["variant"]["id"].as_str().unwrap_or("");
    let file = |prefix: &str| path.strip_prefix(prefix).is_some_and(|rest| {
        !rest.is_empty() && !rest.contains('/') && rest.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    });
    path == format!("content/scenes/{id}.json")
        || file("content/models/")
        || (file("content/trees/") && path.ends_with(".json"))
        || path.strip_prefix("content/components/").and_then(|rest| rest.split_once('/')).is_some_and(|(family, _)| {
            family.ends_with("Model") && family.bytes().all(|b| b.is_ascii_alphabetic())
                && file(&format!("content/components/{family}/")) && path.ends_with(".json")
        })
        || (safe_id(variant) && file(&format!("baked/{variant}/")))
}

fn client() -> Result<reqwest::Client, String> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder()
        .user_agent("Winterlight")
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())
}

async fn get_json(url: &str) -> Result<Value, String> {
    let response = client()?.get(url).header("Accept", "application/vnd.github+json").send().await
        .map_err(|_| "offline".to_string())?;
    match response.status().as_u16() {
        200 => response.json().await.map_err(|e| e.to_string()),
        404 => Err("no-library".into()),
        403 | 429 => Err("rate-limited".into()),
        code => Err(format!("http-{code}")),
    }
}

fn item_from_release(release: &Value) -> Option<Value> {
    if release["draft"].as_bool().unwrap_or(false) {
        return None;
    }
    let meta = parse_meta(release["body"].as_str()?)?;
    let owner = SHARED_REPO.split('/').next().unwrap_or("");
    // Créations « officielles » : publiées par la personne qui gère la bibliothèque, sans proposant.
    let official = meta["proposer"].as_str().is_none_or(|p| p.eq_ignore_ascii_case(owner));
    let asset = release["assets"].as_array()?.iter().find(|a| a["name"].as_str().is_some_and(|n| n.ends_with(".winterlight.tar.gz")))?;
    Some(json!({
        "tag": release["tag_name"], "id": meta["id"], "name": meta["name"], "author": meta["author"],
        "license": meta["license"], "date": meta["date"], "bytes": asset["size"],
        "url": asset["browser_download_url"], "notes": meta["notes"], "variant": meta["variant"]["id"],
        "files": meta["files"].as_array().map(|f| f.len()).unwrap_or(0),
        "kind": kind_of(&meta), "family": meta["family"], "official": official,
        "proposer": meta["proposer"], "description": meta["description"], "derivedFrom": meta["derivedFrom"],
        "page": release["html_url"]
    }))
}

/// Créations publiées dans la bibliothèque partagée.
#[tauri::command]
pub async fn library_list() -> Result<Value, String> {
    let releases = get_json(&format!("https://api.github.com/repos/{SHARED_REPO}/releases?per_page=100")).await?;
    let items: Vec<Value> = releases.as_array().map(|list| list.iter().filter_map(item_from_release).collect()).unwrap_or_default();
    Ok(json!({ "repo": SHARED_REPO, "items": items }))
}

fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// Extrait et vérifie une archive en mémoire vers `into` ; renvoie l'inventaire.
pub fn extract_verified(archive: &[u8], into: &Path, expected: Option<&Value>) -> Result<Value, String> {
    let mut entries: HashMap<String, Vec<u8>> = HashMap::new();
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(archive));
    let mut total: u64 = 0;
    for entry in tar.entries().map_err(|_| "Archive illisible.")? {
        let mut entry = entry.map_err(|_| "Archive illisible.")?;
        let kind = entry.header().entry_type();
        if kind.is_dir() {
            continue;
        }
        if !kind.is_file() {
            return Err("Archive refusée : lien ou fichier spécial.".into());
        }
        let path = entry.path().map_err(|_| "Chemin illisible.")?.to_string_lossy().trim_start_matches("./").to_string();
        total += entry.size();
        if total > MAX_ARCHIVE * 2 {
            return Err("Archive trop lourde.".into());
        }
        let mut data = Vec::with_capacity(entry.size() as usize);
        entry.read_to_end(&mut data).map_err(|_| "Archive tronquée.")?;
        entries.insert(path, data);
    }
    let meta: Value = serde_json::from_slice(entries.get("winterlight-item.json").ok_or("Inventaire absent.")?)
        .map_err(|_| "Inventaire illisible.")?;
    if meta["format"].as_u64() != Some(1) || !safe_id(meta["id"].as_str().unwrap_or("")) {
        return Err("Création au format inconnu.".into());
    }
    if let Some(expected) = expected {
        if expected["id"] != meta["id"] {
            return Err("L'archive ne correspond pas à la publication.".into());
        }
    }
    let files = meta["files"].as_array().ok_or("Inventaire vide.")?;
    if files.is_empty() {
        return Err("Inventaire vide.".into());
    }
    for file in files {
        let path = file["path"].as_str().ok_or("Inventaire invalide.")?;
        if !allowed_path(path, &meta) {
            return Err(format!("Fichier refusé : {path}"));
        }
        let data = entries.get(path).ok_or_else(|| format!("Fichier manquant : {path}"))?;
        if Some(sha256_hex(data).as_str()) != file["sha256"].as_str() {
            return Err(format!("Empreinte incorrecte : {path}"));
        }
        let target = into.join(path);
        fs::create_dir_all(target.parent().ok_or("Chemin invalide.")?).map_err(|e| e.to_string())?;
        fs::write(&target, data).map_err(|e| e.to_string())?;
    }
    if !main_file(&meta).is_some_and(|path| into.join(path).is_file()) {
        return Err("Contenu principal absent de l'archive.".into());
    }
    fs::write(into.join("winterlight-item.json"), serde_json::to_vec_pretty(&meta).unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(meta)
}

/// Installe (ou met à jour) une création publiée.
#[tauri::command]
pub async fn library_install(app: AppHandle, tag: String) -> Result<Value, String> {
    if tag.is_empty() || tag.len() > 120 || !tag.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)) {
        return Err("Étiquette invalide.".into());
    }
    let release = get_json(&format!("https://api.github.com/repos/{SHARED_REPO}/releases/tags/{tag}")).await?;
    let item = item_from_release(&release).ok_or("Cette publication n'est pas une création Winterlight.")?;
    if item["bytes"].as_u64().unwrap_or(0) > MAX_ARCHIVE {
        return Err("Archive trop lourde.".into());
    }
    let url = item["url"].as_str().ok_or("Archive introuvable.")?;
    if !url.starts_with("https://github.com/") {
        return Err("Adresse de téléchargement inattendue.".into());
    }
    let response = client()?.get(url).send().await.map_err(|_| "offline".to_string())?;
    if !response.status().is_success() {
        return Err(format!("http-{}", response.status().as_u16()));
    }
    let bytes = response.bytes().await.map_err(|_| "offline".to_string())?;
    if bytes.len() as u64 > MAX_ARCHIVE {
        return Err("Archive trop lourde.".into());
    }
    let root = folder(&app)?;
    let id = item["id"].as_str().unwrap_or("").to_string();
    let expected = id.clone();
    let meta = tauri::async_runtime::spawn_blocking(move || install_archive(&root, &bytes, Some(&expected)))
        .await.map_err(|e| e.to_string())??;
    Ok(json!({ "id": id, "name": meta["name"], "tag": tag }))
}

/// Identifiant annoncé par l'inventaire d'une archive (avant extraction).
fn archive_id(archive: &[u8]) -> Result<String, String> {
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(archive));
    for entry in tar.entries().map_err(|_| "Archive illisible.")? {
        let mut entry = entry.map_err(|_| "Archive illisible.")?;
        let is_meta = entry.path().is_ok_and(|p| p.to_string_lossy().trim_start_matches("./") == "winterlight-item.json");
        if !is_meta || entry.size() > 1024 * 1024 {
            continue;
        }
        let mut data = Vec::new();
        entry.read_to_end(&mut data).map_err(|_| "Archive tronquée.")?;
        let meta: Value = serde_json::from_slice(&data).map_err(|_| "Inventaire illisible.")?;
        return meta["id"].as_str().filter(|id| safe_id(id)).map(String::from).ok_or_else(|| "Identifiant invalide.".into());
    }
    Err("Inventaire absent.".into())
}

/// Vérifie puis installe une archive dans `root/<id>` (dossier temporaire puis renommage).
pub fn install_archive(root: &Path, bytes: &[u8], expected: Option<&str>) -> Result<Value, String> {
    if bytes.len() as u64 > MAX_ARCHIVE {
        return Err("Archive trop lourde.".into());
    }
    let id = match expected {
        Some(id) => id.to_string(),
        None => archive_id(bytes)?,
    };
    if !safe_id(&id) {
        return Err("Identifiant invalide.".into());
    }
    let staging = root.join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let meta = match extract_verified(bytes, &staging, Some(&json!({ "id": id }))) {
        Ok(meta) => meta,
        Err(error) => {
            let _ = fs::remove_dir_all(&staging);
            return Err(error);
        }
    };
    let target = root.join(&id);
    let _ = fs::remove_dir_all(&target);
    fs::rename(&staging, &target).map_err(|e| e.to_string())?;
    Ok(meta)
}

/// Empaquette une création de l'atelier : inventaire avec empreintes, puis <id>.winterlight.tar.gz.
pub fn pack(source: &Path, mut meta: Value, files: &[String], out: &Path) -> Result<(PathBuf, u64), String> {
    let id = meta["id"].as_str().filter(|id| safe_id(id)).ok_or("Identifiant invalide.")?.to_string();
    meta["format"] = json!(1);
    if files.is_empty() || files.len() > 200 {
        return Err("Liste de fichiers invalide.".into());
    }
    let mut entries = Vec::new();
    let mut list = Vec::new();
    for path in files {
        if !allowed_path(path, &meta) {
            return Err(format!("Fichier refusé : {path}"));
        }
        let data = fs::read(source.join(path)).map_err(|_| format!("Fichier manquant : {path}"))?;
        list.push(json!({ "path": path, "bytes": data.len(), "sha256": sha256_hex(&data) }));
        entries.push((path.as_str(), data));
    }
    if !main_file(&meta).is_some_and(|main| files.contains(&main)) {
        return Err("Contenu principal absent.".into());
    }
    meta["files"] = json!(list);
    entries.push(("winterlight-item.json", serde_json::to_vec_pretty(&meta).map_err(|e| e.to_string())?));
    fs::create_dir_all(out).map_err(|e| e.to_string())?;
    let target = out.join(format!("{id}.winterlight.tar.gz"));
    let file = fs::File::create(&target).map_err(|e| e.to_string())?;
    let mut builder = tar::Builder::new(flate2::write::GzEncoder::new(file, flate2::Compression::default()));
    for (path, data) in &entries {
        let mut header = tar::Header::new_gnu();
        header.set_size(data.len() as u64);
        header.set_mode(0o644);
        header.set_cksum();
        builder.append_data(&mut header, path, data.as_slice()).map_err(|e| e.to_string())?;
    }
    builder.into_inner().and_then(|encoder| encoder.finish()).map_err(|e| e.to_string())?;
    let bytes = fs::metadata(&target).map_err(|e| e.to_string())?.len();
    Ok((target, bytes))
}

/// Créations installées : inventaire, scène et dossier (les fichiers sont lus par le protocole asset).
#[tauri::command]
pub fn library_installed(app: AppHandle) -> Result<Value, String> {
    let root = folder(&app)?;
    let mut items = Vec::new();
    for entry in fs::read_dir(&root).map_err(|e| e.to_string())?.flatten() {
        let dir = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if !dir.is_dir() || !safe_id(&name) {
            continue;
        }
        let Ok(meta) = fs::read(dir.join("winterlight-item.json")).map_err(|_| ()).and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|_| ())) else { continue };
        if meta["id"].as_str() != Some(name.as_str()) {
            continue;
        }
        let read = |path: PathBuf| fs::read(path).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok());
        let scene = read(dir.join(format!("content/scenes/{name}.json"))).unwrap_or(Value::Null);
        if kind_of(&meta) == "scene" && scene.is_null() {
            continue;
        }
        // [famille, id, modèle] pour chaque décor personnalisé de la création.
        let components: Vec<Value> = fs::read_dir(dir.join("content/components")).into_iter().flatten().flatten()
            .flat_map(|family| {
                let label = family.file_name().to_string_lossy().to_string();
                fs::read_dir(family.path()).into_iter().flatten().flatten()
                    .filter_map(|file| {
                        let id = file.path().file_stem()?.to_string_lossy().to_string();
                        Some(json!([label, id, read(file.path())?]))
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
        let trees: Vec<Value> = fs::read_dir(dir.join("content/trees")).into_iter().flatten().flatten()
            .filter_map(|t| fs::read(t.path()).ok().and_then(|b| serde_json::from_slice(&b).ok()))
            .collect();
        items.push(json!({ "id": name, "dir": dir.to_string_lossy(), "meta": meta, "scene": scene, "trees": trees, "components": components }));
    }
    Ok(json!(items))
}

/// Enregistre une création faite dans l'application (page « Créer ») : même dossier et même format qu'une
/// création installée, donc rechargée au démarrage et supprimable depuis la Bibliothèque.
#[tauri::command]
pub fn creation_save(app: AppHandle, id: String, name: String, scene: Value) -> Result<(), String> {
    if !safe_id(&id) {
        return Err("Identifiant invalide.".into());
    }
    if scene["id"].as_str() != Some(id.as_str()) {
        return Err("La scène ne correspond pas à l'identifiant.".into());
    }
    let text = serde_json::to_vec_pretty(&scene).map_err(|e| e.to_string())?;
    if text.len() > 512 * 1024 {
        return Err("Création trop volumineuse.".into());
    }
    let dir = crate::studio::root(&app)?.join("content/scenes");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let _ = name;
    fs::write(dir.join(format!("{id}.json")), text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn library_remove(app: AppHandle, id: String) -> Result<(), String> {
    if !safe_id(&id) {
        return Err("Identifiant invalide.".into());
    }
    let dir = folder(&app)?.join(&id);
    if dir.exists() {
        fs::remove_dir_all(dir).map_err(|e| e.to_string())?;
        return Ok(());
    }
    // Sinon c'est une création de l'atelier (page Créer).
    let scene = crate::studio::root(&app)?.join(format!("content/scenes/{id}.json"));
    if scene.is_file() {
        fs::remove_file(scene).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn archive(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut builder = tar::Builder::new(flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast()));
        for (path, data) in files {
            let mut header = tar::Header::new_gnu();
            header.set_size(data.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            builder.append_data(&mut header, path, *data).unwrap();
        }
        builder.into_inner().unwrap().finish().unwrap()
    }

    #[test]
    fn verifies_hashes_and_paths() {
        let scene = br#"{"format":1,"id":"veillee"}"#;
        let meta = json!({ "format": 1, "id": "veillee", "variant": { "id": "veillee" },
            "files": [{ "path": "content/scenes/veillee.json", "sha256": sha256_hex(scene) }] });
        let meta_bytes = serde_json::to_vec(&meta).unwrap();
        let dir = std::env::temp_dir().join(format!("wl-lib-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let good = archive(&[("winterlight-item.json", &meta_bytes), ("content/scenes/veillee.json", scene)]);
        assert!(extract_verified(&good, &dir, None).is_ok());
        let bad = archive(&[("winterlight-item.json", &meta_bytes), ("content/scenes/veillee.json", b"{}")]);
        assert!(extract_verified(&bad, &dir.join("b"), None).unwrap_err().contains("Empreinte"));
        let _ = fs::remove_dir_all(&dir);
        let mut sink = Vec::new();
        sink.write_all(b"x").unwrap();
    }

    #[test]
    fn packs_and_reinstalls_a_tree() {
        let base = std::env::temp_dir().join(format!("wl-pack-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("src/content/trees")).unwrap();
        fs::write(base.join("src/content/trees/bleu.json"), b"{}").unwrap();
        let files = vec!["content/trees/bleu.json".to_string()];
        let (archive, _) = pack(&base.join("src"), json!({ "id": "bleu", "kind": "tree" }), &files, &base.join("out")).unwrap();
        let meta = install_archive(&base.join("library"), &fs::read(archive).unwrap(), None).unwrap();
        assert_eq!(kind_of(&meta), "tree");
        assert!(base.join("library/bleu/content/trees/bleu.json").is_file());
        assert!(pack(&base.join("src"), json!({ "id": "bleu" }), &files, &base.join("out")).is_err());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn restricts_paths() {
        let meta = json!({ "id": "veillee", "variant": { "id": "veillee" } });
        assert!(allowed_path("content/scenes/veillee.json", &meta));
        assert!(allowed_path("content/models/renne.glb", &meta));
        assert!(allowed_path("baked/veillee/loop.mp4", &meta));
        assert!(!allowed_path("content/scenes/autre.json", &meta));
        assert!(!allowed_path("../etc/passwd", &meta));
        assert!(!allowed_path("content/models/a/b.glb", &meta));
        assert!(parse_meta("x <!-- winterlight-item\n{\"format\":1,\"id\":\"veillee\"}\n-->").is_some());
        assert!(parse_meta("rien").is_none());
    }
}
