//! Créations reçues d'une autre personne sous forme de fichier (<id>.winterlight.tar.gz), et fichiers
//! exportés depuis l'atelier. Aucune publication en ligne : le partage se fait de la main à la main.
//!
//! Importation : chaque fichier extrait est vérifié par son empreinte sha256 (inventaire
//! winterlight-item.json), chemins limités à la scène, ses modèles, ses sapins et sa boucle ; tout est
//! écrit dans un dossier temporaire puis renommé (jamais d'installation à moitié). Une création reçue
//! ne remplace jamais une autre : en cas d'identifiant déjà pris, elle est rangée sous un nouvel identifiant.

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const MAX_ARCHIVE: u64 = 200 * 1024 * 1024;

pub fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("library");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn safe_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 48 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !id.starts_with('-')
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

/// Chemins autorisés dans une création.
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

/// Empreintes des fichiers reçus ; une copie renommée garde celles d'origine.
fn fingerprint(meta: &Value) -> Vec<String> {
    let kept = meta["originalFingerprint"].as_array();
    let mut list: Vec<String> = match kept {
        Some(list) => list.iter().filter_map(|h| h.as_str().map(String::from)).collect(),
        None => meta["files"].as_array().into_iter().flatten().filter_map(|f| f["sha256"].as_str().map(String::from)).collect(),
    };
    list.sort();
    list
}

/// Même création (donc mise à jour) : même type et, soit les mêmes fichiers, soit le même auteur nommé.
fn same_creation(a: &Value, b: &Value) -> bool {
    kind_of(a) == kind_of(b) && a["family"] == b["family"]
        && (fingerprint(a) == fingerprint(b) || a["author"].as_str().is_some_and(|author| !author.is_empty() && b["author"] == a["author"]))
}

/// Identifiant sous lequel ranger une création reçue : celui de sa version déjà importée, sinon le sien
/// s'il est libre, sinon le premier « <id>-2 », « <id>-3 »… qui l'est.
fn destination(root: &Path, studio: Option<&Path>, meta: &Value) -> String {
    let id = meta["id"].as_str().unwrap_or("");
    for entry in fs::read_dir(root).into_iter().flatten().flatten() {
        // Le dossier temporaire en cours d'importation (« .<id>.tmp ») n'est pas une version existante.
        if !safe_id(&entry.file_name().to_string_lossy()) {
            continue;
        }
        let Some(old) = fs::read(entry.path().join("winterlight-item.json")).ok()
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok()) else { continue };
        let origin = old["originalId"].as_str().or(old["id"].as_str());
        if origin == Some(id) && same_creation(&old, meta) {
            return entry.file_name().to_string_lossy().to_string();
        }
    }
    // Les créations de l'atelier comptent aussi : une scène reçue ne doit pas masquer la sienne.
    let taken = |candidate: &str| {
        let mut named = meta.clone();
        named["id"] = json!(candidate);
        root.join(candidate).exists()
            || studio.zip(main_file(&named)).is_some_and(|(dir, file)| dir.join(file).exists())
    };
    if !taken(id) {
        return id.to_string();
    }
    let stem = id[..id.len().min(44)].trim_end_matches('-');
    (2..).map(|n| format!("{stem}-{n}")).find(|candidate| !taken(candidate)).unwrap_or_else(|| id.to_string())
}

/// Renomme une création extraite. La boucle précalculée dépend de l'identifiant de la scène : elle est
/// écartée, la copie s'affiche en temps réel.
fn rename_creation(dir: &Path, meta: &mut Value, new_id: &str) -> Result<(), String> {
    let old_path = main_file(meta).ok_or("Contenu principal absent de l'archive.")?;
    let old_id = meta["id"].clone();
    meta["originalId"] = old_id;
    meta["originalFingerprint"] = json!(fingerprint(meta));
    meta["id"] = json!(new_id);
    let new_path = main_file(meta).ok_or("Identifiant invalide.")?;
    let mut data: Value = serde_json::from_slice(&fs::read(dir.join(&old_path)).map_err(|e| e.to_string())?)
        .map_err(|_| "Contenu principal illisible.")?;
    if data.get("id").is_some() {
        data["id"] = json!(new_id);
    }
    let bytes = serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())?;
    fs::write(dir.join(&new_path), &bytes).map_err(|e| e.to_string())?;
    fs::remove_file(dir.join(&old_path)).map_err(|e| e.to_string())?;
    let _ = fs::remove_dir_all(dir.join("baked"));
    if let Some(object) = meta.as_object_mut() {
        object.remove("variant");
    }
    if let Some(files) = meta["files"].as_array_mut() {
        files.retain(|f| !f["path"].as_str().is_some_and(|p| p.starts_with("baked/")));
        for file in files.iter_mut().filter(|f| f["path"].as_str() == Some(old_path.as_str())) {
            *file = json!({ "path": new_path, "bytes": bytes.len(), "sha256": sha256_hex(&bytes) });
        }
    }
    fs::write(dir.join("winterlight-item.json"), serde_json::to_vec_pretty(meta).unwrap_or_default()).map_err(|e| e.to_string())
}

/// Vérifie puis installe une archive dans `root/<id>` (dossier temporaire puis renommage).
/// `studio` : dossier de l'atelier, pour ne pas masquer une création personnelle de même identifiant.
pub fn install_archive(root: &Path, bytes: &[u8], studio: Option<&Path>) -> Result<Value, String> {
    if bytes.len() as u64 > MAX_ARCHIVE {
        return Err("Archive trop lourde.".into());
    }
    let id = archive_id(bytes)?;
    let staging = root.join(format!(".{id}.tmp"));
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let installed = extract_verified(bytes, &staging, Some(&json!({ "id": id }))).and_then(|mut meta| {
        let target = destination(root, studio, &meta);
        if target != id {
            rename_creation(&staging, &mut meta, &target)?;
        }
        let path = root.join(&target);
        let _ = fs::remove_dir_all(&path);
        fs::rename(&staging, &path).map_err(|e| e.to_string())?;
        Ok(meta)
    });
    if installed.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    installed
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
    fn never_replaces_another_creation() {
        let base = std::env::temp_dir().join(format!("wl-same-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("studio/content/scenes")).unwrap();
        let import = |author: &str, label: &str| {
            let scene = format!(r#"{{"format":1,"id":"veillee","label":"{label}"}}"#).into_bytes();
            let meta = json!({ "format": 1, "id": "veillee", "author": author, "variant": { "id": "veillee" },
                "files": [{ "path": "content/scenes/veillee.json", "sha256": sha256_hex(&scene) }] });
            let meta_bytes = serde_json::to_vec(&meta).unwrap();
            let data = archive(&[("winterlight-item.json", &meta_bytes), ("content/scenes/veillee.json", &scene)]);
            install_archive(&base.join("library"), &data, Some(&base.join("studio"))).unwrap()["id"].as_str().unwrap().to_string()
        };
        assert_eq!(import("Ana", "a"), "veillee");
        assert_eq!(import("Ana", "a2"), "veillee"); // mise à jour du même auteur
        assert_eq!(import("Bo", "b"), "veillee-2");
        assert_eq!(import("Bo", "b2"), "veillee-2");
        assert_eq!(import("", "c"), "veillee-3");
        assert_eq!(import("", "d"), "veillee-4"); // sans auteur, on ne devine pas : rien n'est perdu
        assert_eq!(import("", "d"), "veillee-4");
        let copy = fs::read_to_string(base.join("library/veillee-2/content/scenes/veillee-2.json")).unwrap();
        assert!(copy.contains("veillee-2") && copy.contains("b2"));
        let _ = fs::remove_dir_all(base.join("library"));
        fs::write(base.join("studio/content/scenes/veillee.json"), b"{}").unwrap();
        assert_eq!(import("Ana", "a"), "veillee-2");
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
    }
}
