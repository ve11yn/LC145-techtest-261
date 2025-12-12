use crate::cache::{CacheKeys, CacheTTL};

use super::common::fetch_with_cache;

#[tauri::command]
pub async fn fetch_enrollment() -> Result<String, String> {
    let query = r#"
        query {
            getAllEnrollment {
                class_code
                subject_code
                nim
                __typename
            }
        }
    "#
    .to_string();

    fetch_with_cache(
        Some(CacheKeys::all_enrollments()),
        query,
        Some(CacheTTL::API_DATA),
    )
    .await
}

#[tauri::command]
pub async fn fetch_enrollment_by_nim(nim: String) -> Result<String, String> {
    let cache_key = CacheKeys::enrollment_by_nim(&nim);
    let query = format!(
        r#"
        query {{
            getEnrollmentByNIM(nim: "{}") {{
                class_code
                subject_code
                nim
            }}
        }}
    "#,
        nim
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::API_DATA)).await
}

#[tauri::command]
pub async fn fetch_enrollment_by_subject_code(subject_code: String) -> Result<String, String> {
    let cache_key = CacheKeys::enrollment_by_subject(&subject_code);
    let query = format!(
        r#"
        query {{
            getEnrollmentClassCodeBySubjectCode(subject_code: "{}")
        }}
    "#,
        subject_code
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::API_DATA)).await
}
