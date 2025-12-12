use serde_json::Value;

use crate::sync;

#[tauri::command]
pub async fn sync_users() -> Result<Value, String> {
    sync::sync_users().await
}

#[tauri::command]
pub async fn sync_subjects() -> Result<Value, String> {
    sync::sync_subjects().await
}

#[tauri::command]
pub async fn sync_rooms() -> Result<Value, String> {
    sync::sync_rooms().await
}

#[tauri::command]
pub async fn sync_enrollments() -> Result<Value, String> {
    sync::sync_enrollments().await
}

#[tauri::command]
pub async fn sync_reference_data() -> Result<Value, String> {
    sync::sync_reference_data().await
}

#[tauri::command]
pub async fn get_all_users() -> Result<Value, String> {
    sync::get_all_users().await
}
