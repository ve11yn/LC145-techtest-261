use crate::cache::{CacheKeys, CacheTTL};

use super::common::fetch_with_cache;

#[tauri::command]
pub async fn fetch_users() -> Result<String, String> {
    let query = r#"
        query {
            getAllUser {
                bn_number
                nim
                name
                major
                initial
                role
            }
        }
    "#
    .to_string();

    fetch_with_cache(
        Some(CacheKeys::all_users()),
        query,
        Some(CacheTTL::API_DATA),
    )
    .await
}

#[tauri::command]
pub async fn fetch_user_by_nim(nim: String) -> Result<String, String> {
    let cache_key = CacheKeys::user_by_nim(&nim);
    let query = format!(
        r#"
        query {{
            getUserByNIM (nim: "{}") {{
                bn_number
                nim
                name
                major
                initial
                role
            }}
        }}
    "#,
        nim
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::USER_DATA)).await
}

#[tauri::command]
pub async fn fetch_user_by_initial(initial: String) -> Result<String, String> {
    let cache_key = CacheKeys::user_by_initial(&initial);
    let query = format!(
        r#"
        query {{
            getUserByInitial (initial: "{}") {{
                bn_number
                nim
                name
                major
                initial
                role
            }}
        }}
    "#,
        initial
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::USER_DATA)).await
}

#[tauri::command]
pub async fn fetch_user_by_role(role: String) -> Result<String, String> {
    let cache_key = CacheKeys::user_by_role(&role);
    let query = format!(
        r#"
        query {{
            getUserWithRole (role: "{}") {{
                bn_number
                nim
                name
                major
                initial
                role
            }}
        }}
    "#,
        role
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::USER_DATA)).await
}

#[tauri::command]
pub async fn fetch_student_by_class_and_subject_code(
    class_code: String,
    subject_code: String,
) -> Result<String, String> {
    let cache_key = CacheKeys::students_by_class_subject(&class_code, &subject_code);
    let query = format!(
        r#"
        query {{
            getStudentsByClassAndSubjectCode (class_code: "{}", subject_code: "{}")
        }}
    "#,
        class_code, subject_code
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::SCHEDULE_DATA)).await
}
