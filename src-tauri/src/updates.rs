//! Mises à jour signées publiées dans les Releases GitHub du dépôt
//! (`latest.json` produit par `.github/workflows/release.yml`).
//!
//! Les erreurs sont renvoyées à l'interface sous forme de codes stables
//! (`no-release`, `offline`, `signature`…) qu'elle traduit ; le détail
//! technique part dans le journal du processus.

use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime, Url};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Page publique des installateurs (paquets Linux non mis à jour automatiquement).
pub const DOWNLOAD_PAGE: &str = "https://github.com/MP329COde/winterlight-releases/releases/latest";

/// Manifeste du canal bêta, publié dans la Release « beta » du dépôt du code.
pub const BETA_ENDPOINT: &str = "https://github.com/MP329COde/winterlight/releases/download/beta/latest.json";

/// Point de terminaison à utiliser pour un canal : `None` garde celui de la configuration (canal stable).
pub fn endpoint_for(channel: Option<&str>) -> Option<&'static str> {
    match channel {
        Some("beta") => Some(BETA_ENDPOINT),
        _ => None,
    }
}

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    version: String,
    current_version: String,
    notes: Option<String>,
    date: Option<String>,
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R, tauri_plugin_updater::Config> {
    tauri_plugin_updater::Builder::new().build()
}

/// Windows : vrai si l'application tourne dans un paquet MSIX (Microsoft Store). Le Store gère alors
/// seul les mises à jour, et le dossier d'installation est en lecture seule.
#[cfg(windows)]
fn packaged() -> bool {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentPackageFullName(length: *mut u32, name: *mut u16) -> i32;
    }
    // APPMODEL_ERROR_NO_PACKAGE (15700) : processus sans identité de paquet, c'est-à-dire installé classiquement.
    let mut length: u32 = 0;
    unsafe { GetCurrentPackageFullName(&mut length, std::ptr::null_mut()) != 15700 }
}

#[cfg(not(windows))]
fn packaged() -> bool {
    false
}

/// Linux : seules les AppImage peuvent se remplacer elles-mêmes. Version du Microsoft Store : mise à jour par le Store.
pub fn available() -> bool {
    if packaged() {
        return false;
    }
    !cfg!(target_os = "linux") || std::env::var_os("APPIMAGE").is_some()
}

/// Code d'erreur stable pour l'interface.
fn code(error: &Error) -> &'static str {
    match error {
        // Aucun point de terminaison n'a renvoyé de latest.json (404 : aucune Release publiée).
        Error::ReleaseNotFound => "no-release",
        // Release publiée sans installateur pour ce système ou cette architecture.
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => "no-release",
        Error::Reqwest(_) | Error::Network(_) => "offline",
        Error::Minisign(_) | Error::Base64(_) | Error::SignatureUtf8(_) => "signature",
        Error::Serialization(_) | Error::Semver(_) => "invalid-manifest",
        _ => "failed",
    }
}

fn fail(stage: &str, error: Error) -> String {
    eprintln!("Mise à jour ({stage}) impossible : {error}");
    code(&error).into()
}

#[tauri::command]
pub async fn check_update(app: AppHandle, channel: Option<String>) -> Result<Option<UpdateInfo>, String> {
    if !available() {
        return Err("unsupported-package".into());
    }
    let mut builder = app.updater_builder().timeout(Duration::from_secs(20));
    if let Some(endpoint) = endpoint_for(channel.as_deref()) {
        let url = Url::parse(endpoint).map_err(|_| "configuration".to_string())?;
        builder = builder.endpoints(vec![url]).map_err(|e| fail("configuration", e))?;
    }
    let update = builder
        .build()
        .map_err(|e| fail("configuration", e))?
        .check()
        .await
        .map_err(|e| fail("vérification", e))?;
    let info = update.as_ref().map(|update| UpdateInfo {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        notes: update.body.clone().filter(|notes| !notes.trim().is_empty()),
        date: update.date.map(|date| date.to_string()),
    });
    *app.state::<Pending>().0.lock().map_err(|e| e.to_string())? = update;
    Ok(info)
}

#[tauri::command]
pub async fn install_update(app: AppHandle, channel: Option<String>) -> Result<(), String> {
    // Le canal a déjà été appliqué à la vérification : la mise à jour en attente porte son point de terminaison.
    let _ = channel;
    let update = app
        .state::<Pending>()
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .take()
        .ok_or("no-pending")?;
    let mut downloaded: u64 = 0;
    let progress_app = app.clone();
    let finished_app = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                crate::notify_main(
                    &progress_app,
                    "update-progress",
                    &serde_json::json!({ "downloaded": downloaded, "total": total }),
                );
            },
            // Téléchargement terminé et signature vérifiée : installation puis redémarrage.
            move || crate::notify_main(&finished_app, "update-installing", &serde_json::Value::Null),
        )
        .await
        .map_err(|e| fail("installation", e))?;
    crate::desktop::close_all(&app);
    app.restart();
}

/// Ouvre la page des installateurs dans le navigateur (adresse fixe, aucun paramètre).
#[tauri::command]
pub fn open_download_page(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = std::process::Command::new("explorer");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut command = std::process::Command::new("xdg-open");
    command.arg(DOWNLOAD_PAGE).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Page de signalement GitHub pré-remplie (le journal est joint par la personne, rien n'est envoyé automatiquement).
#[tauri::command]
pub fn open_report_page(window: tauri::WebviewWindow, title: String, body: String) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Commande réservée à la fenêtre principale.".into());
    }
    let title: String = title.chars().take(120).collect();
    let body: String = body.chars().take(6000).collect();
    let url = format!(
        "https://github.com/MP329COde/winterlight-releases/issues/new?title={}&body={}",
        percent_encode(&title),
        percent_encode(&body)
    );
    open_url(&url)
}

/// Ouvre une adresse dans le navigateur de la personne.
pub(crate) fn open_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = std::process::Command::new("explorer");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut command = std::process::Command::new("xdg-open");
    command.arg(url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Encodage en pourcentage : A-Z a-z 0-9 - _ . ~ restent tels quels, chaque autre octet UTF-8 devient %XX.
pub(crate) fn percent_encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{code, endpoint_for, percent_encode, BETA_ENDPOINT, DOWNLOAD_PAGE};
    use tauri_plugin_updater::Error;

    #[test]
    fn channel_selects_update_endpoint() {
        assert_eq!(endpoint_for(Some("beta")), Some(BETA_ENDPOINT));
        assert!(BETA_ENDPOINT.starts_with("https://"));
        assert_eq!(endpoint_for(Some("stable")), None);
        assert_eq!(endpoint_for(Some("inconnu")), None);
        assert_eq!(endpoint_for(None), None);
    }

    #[test]
    fn update_errors_map_to_stable_codes() {
        assert_eq!(code(&Error::ReleaseNotFound), "no-release");
        assert_eq!(code(&Error::TargetNotFound("linux-x86_64".into())), "no-release");
        assert_eq!(code(&Error::Network("503".into())), "offline");
        assert_eq!(code(&Error::SignatureUtf8("x".into())), "signature");
        assert_eq!(code(&Error::EmptyEndpoints), "failed");
        assert!(DOWNLOAD_PAGE.starts_with("https://github.com/"));
    }

    #[test]
    fn percent_encode_escapes_utf8_and_reserved_bytes() {
        assert_eq!(percent_encode("é a/b"), "%C3%A9%20a%2Fb");
    }
}
