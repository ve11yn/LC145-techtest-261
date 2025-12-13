use crate::auth::AuthState;
use crate::cache::{CacheKeys, CacheTTL};
use crate::models::{AssistantScope, UserPublic, UserRole};
use crate::DB;
use serde_json::{json, Value};
use std::str::FromStr;
use tauri::State;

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

fn can_manage_scopes(role: &UserRole, scopes: &[AssistantScope]) -> bool {
    matches!(role, UserRole::ExamCoordinator)
        || (matches!(role, UserRole::Assistant)
            && scopes.contains(&AssistantScope::ExamCoordinator))
}

fn parse_scopes(raw_scopes: Vec<String>) -> Result<Vec<AssistantScope>, String> {
    if raw_scopes.is_empty() {
        return Ok(vec![AssistantScope::Proctor]);
    }

    raw_scopes
        .into_iter()
        .map(|value| AssistantScope::from_str(&value))
        .collect()
}

#[tauri::command]
pub async fn update_assistant_scopes(
    state: State<'_, AuthState>,
    bn_number: String,
    scopes: Vec<String>,
) -> Result<Value, String> {
    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    if !can_manage_scopes(&session.user.role, &session.user.assistant_scopes) {
        return Err("You are not allowed to update assistant permissions".into());
    }

    let parsed_scopes = parse_scopes(scopes)?;

    let db_guard = DB.lock().await;
    let database = db_guard
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let mut assistant = database
        .get_user_by_bn_number(&bn_number)
        .await?
        .ok_or_else(|| "Assistant not found".to_string())?;

    if !matches!(assistant.role, UserRole::Assistant) {
        return Err("Target user is not registered as an assistant".into());
    }

    database
        .update_assistant_scopes(&assistant.id, &parsed_scopes)
        .await?;

    assistant.assistant_scopes = parsed_scopes.clone();

    if assistant.id == session.user.id {
        let mut updated_session = session.clone();
        updated_session.user.assistant_scopes = parsed_scopes;
        state.set_session(Some(updated_session)).await;
    }

    Ok(json!({ "user": UserPublic::from(assistant) }))
}

#[tauri::command]
pub async fn update_user_role(
    state: State<'_, AuthState>,
    bn_number: String,
    role: String,
) -> Result<Value, String> {
    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    if !matches!(session.user.role, UserRole::ExamCoordinator) {
        return Err("Only exam coordinators can update user roles".into());
    }

    let parsed_role = UserRole::from_str(&role)?;

    let db_guard = DB.lock().await;
    let database = db_guard
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let mut user = database
        .get_user_by_bn_number(&bn_number)
        .await?
        .ok_or_else(|| "User not found".to_string())?;

    database.update_user_role(&user.id, &parsed_role).await?;
    user.role = parsed_role;

    if user.id == session.user.id {
        let mut updated_session = session.clone();
        updated_session.user.role = user.role.clone();
        state.set_session(Some(updated_session)).await;
    }

    Ok(json!({ "user": UserPublic::from(user) }))
}
