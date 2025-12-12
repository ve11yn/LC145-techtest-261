use crate::cache::{CacheKeys, CacheTTL};

use super::common::fetch_with_cache;

#[tauri::command]
pub async fn fetch_subjects() -> Result<String, String> {
    let query = r#"
        query {
            getAllSubject {
                subject_code
                subject_name
            }
        }
    "#
    .to_string();

    fetch_with_cache(
        Some(CacheKeys::all_subjects()),
        query,
        Some(CacheTTL::API_DATA),
    )
    .await
}

#[tauri::command]
pub async fn fetch_subjects_by_code(subject_code: String) -> Result<String, String> {
    let cache_key = CacheKeys::subject_by_code(&subject_code);
    let query = format!(
        r#"
        query {{
            getSubjectByCode (subject_code: "{}") {{
                subject_code
                subject_name
            }}
        }}
    "#,
        subject_code
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::API_DATA)).await
}

#[tauri::command]
pub async fn fetch_subjects_by_name(subject_name: String) -> Result<String, String> {
    let cache_key = CacheKeys::subject_by_name(&subject_name);
    let query = format!(
        r#"
        query {{
            getSubjectByName (subject_name: "{}") {{
                subject_code
                subject_name
            }}
        }}
    "#,
        subject_name
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::API_DATA)).await
}
