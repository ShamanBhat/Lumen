use std::collections::HashMap;

const SERVICE: &str = "dev.lumen.mail";
// Windows Credential Manager caps a secret at 2560 bytes; larger values are split into chunks.
const CHUNK_CHARS: usize = 1000;
const TOKEN_ENDPOINTS: [&str; 2] = [
    "https://oauth2.googleapis.com/token",
    "https://login.microsoftonline.com/common/oauth2/v2.0/token",
];

fn entry(key: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, key).map_err(|e| e.to_string())
}

fn read(key: &str) -> Result<Option<String>, String> {
    match entry(key)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn remove(key: &str) -> Result<(), String> {
    match entry(key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn chunk_count(head: &str) -> Option<usize> {
    head.strip_prefix("chunks:").and_then(|n| n.parse().ok())
}

#[tauri::command]
fn secure_get(key: String) -> Result<Option<String>, String> {
    let Some(head) = read(&key)? else { return Ok(None) };
    let Some(n) = chunk_count(&head) else { return Ok(Some(head)) };
    let mut out = String::new();
    for i in 0..n {
        out.push_str(&read(&format!("{key}#{i}"))?.ok_or("missing secure chunk")?);
    }
    Ok(Some(out))
}

#[tauri::command]
fn secure_delete(key: String) -> Result<(), String> {
    if let Some(n) = read(&key)?.as_deref().and_then(chunk_count) {
        for i in 0..n {
            remove(&format!("{key}#{i}"))?;
        }
    }
    remove(&key)
}

#[tauri::command]
fn secure_set(key: String, value: String) -> Result<(), String> {
    secure_delete(key.clone())?;
    let chars: Vec<char> = value.chars().collect();
    if chars.len() <= CHUNK_CHARS {
        return entry(&key)?.set_password(&value).map_err(|e| e.to_string());
    }
    let chunks: Vec<String> = chars.chunks(CHUNK_CHARS).map(|c| c.iter().collect()).collect();
    for (i, chunk) in chunks.iter().enumerate() {
        entry(&format!("{key}#{i}"))?.set_password(chunk).map_err(|e| e.to_string())?;
    }
    entry(&key)?
        .set_password(&format!("chunks:{}", chunks.len()))
        .map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
struct TokenResponse {
    status: u16,
    body: String,
}

/// Token exchange runs natively so no browser Origin header is attached (required for desktop OAuth clients).
#[tauri::command]
async fn oauth_token(url: String, form: HashMap<String, String>) -> Result<TokenResponse, String> {
    if !TOKEN_ENDPOINTS.contains(&url.as_str()) {
        return Err("token endpoint not allowed".into());
    }
    let res = reqwest::Client::new()
        .post(&url)
        .form(&form)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(TokenResponse { status, body })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_oauth::init())
        .invoke_handler(tauri::generate_handler![secure_get, secure_set, secure_delete, oauth_token])
        .run(tauri::generate_context!())
        .expect("error while running Lumen");
}
