use std::collections::HashMap;

use chrono::Utc;
use reqwest::Client;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::hash_password;
use crate::db::Database;
use crate::models::{
    ApiEnrollment, ApiRoom, ApiSubject, ApiUser, AssistantScope, Enrollment, Room, Subject,
    UserInternal, UserPublic, UserRole,
};
use crate::DB;

const GRAPHQL_ENDPOINT: &str = "https://academic-slc.apps.binus.ac.id/Technical-Test-241/query";

#[derive(Deserialize)]
struct GraphQLResponse<T> {
    data: Option<T>,
    errors: Option<Vec<GraphQLError>>,
}

#[derive(Deserialize)]
struct GraphQLError {
    message: String,
}

#[derive(Deserialize)]
struct UsersData {
    #[serde(rename = "getAllUser")]
    users: Vec<ApiUser>,
}

#[derive(Deserialize)]
struct SubjectsData {
    #[serde(rename = "getAllSubject")]
    subjects: Vec<ApiSubject>,
}

#[derive(Deserialize)]
struct RoomsData {
    #[serde(rename = "getAllRoom")]
    rooms: Vec<ApiRoom>,
}

#[derive(Deserialize)]
struct EnrollmentsData {
    #[serde(rename = "getAllEnrollment")]
    enrollments: Vec<ApiEnrollment>,
}

pub async fn sync_users() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let synced = sync_users_internal(&db).await?;
    Ok(json!({ "users": synced }))
}

pub async fn sync_subjects() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let synced = sync_subjects_internal(&db).await?;
    Ok(json!({ "subjects": synced }))
}

pub async fn sync_rooms() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let synced = sync_rooms_internal(&db).await?;
    Ok(json!({ "rooms": synced }))
}

pub async fn sync_enrollments() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let synced = sync_enrollments_internal(&db).await?;
    Ok(json!({ "enrollments": synced }))
}

pub async fn sync_reference_data() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let users = sync_users_internal(&db).await?;
    let subjects = sync_subjects_internal(&db).await?;
    let rooms = sync_rooms_internal(&db).await?;
    let enrollments = sync_enrollments_internal(&db).await?;

    Ok(json!({
        "users": users,
        "subjects": subjects,
        "rooms": rooms,
        "enrollments": enrollments
    }))
}

pub async fn ensure_reference_data_seeded() -> Result<(), String> {
    let db = get_db_instance().await?;

    // Always sync users to ensure we backfill new assistant scope fields
    sync_users_internal(&db).await?;

    if !db.collection_has_documents("subjects").await? {
        sync_subjects_internal(&db).await?;
    }

    if !db.collection_has_documents("rooms").await? {
        sync_rooms_internal(&db).await?;
    }

    if !db.collection_has_documents("enrollments").await? {
        sync_enrollments_internal(&db).await?;
    }

    Ok(())
}

pub async fn get_all_users() -> Result<Value, String> {
    let db = get_db_instance().await?;
    let users = db.get_all_users().await?;
    let user_public: Vec<UserPublic> = users.into_iter().map(UserPublic::from).collect();

    serde_json::to_value(user_public).map_err(|e| format!("Failed to serialize users: {}", e))
}

const DEFAULT_EXAM_COORDINATORS: &[&str] = &["JB20-1"];

fn default_scopes_for_user(role: &UserRole, bn_number: &str) -> Vec<AssistantScope> {
    let mut scopes = Vec::new();
    if matches!(role, UserRole::Assistant) {
        scopes.push(AssistantScope::Proctor);
    }

    if DEFAULT_EXAM_COORDINATORS
        .iter()
        .any(|id| id.eq_ignore_ascii_case(bn_number))
    {
        if !scopes.contains(&AssistantScope::ExamCoordinator) {
            scopes.push(AssistantScope::ExamCoordinator);
        }
    }

    scopes
}

fn ensure_required_scopes(user: &mut UserInternal) {
    if matches!(user.role, UserRole::Assistant)
        && !user.assistant_scopes.contains(&AssistantScope::Proctor)
    {
        user.assistant_scopes.push(AssistantScope::Proctor);
    }

    if DEFAULT_EXAM_COORDINATORS
        .iter()
        .any(|id| id.eq_ignore_ascii_case(&user.bn_number))
        && !user
            .assistant_scopes
            .contains(&AssistantScope::ExamCoordinator)
    {
        user.assistant_scopes.push(AssistantScope::ExamCoordinator);
    }
}

async fn sync_users_internal(db: &Database) -> Result<usize, String> {
    let payload: UsersData = fetch_graphql(USERS_QUERY).await?;
    let mut count = 0;

    for api_user in payload.users {
        let existing = db.get_user_by_bn_number(&api_user.bn_number).await?;
        let mapped_role = map_role(api_user.role.as_deref());

        let mut user_record = match existing {
            Some(record) => record,
            None => {
                let (password_hash, password_salt) = hash_password(&api_user.bn_number)?;
                UserInternal {
                    id: api_user.bn_number.clone(),
                    name: api_user.name.clone(),
                    initial: api_user
                        .initial
                        .as_ref()
                        .map(|value| value.trim().to_ascii_uppercase()),
                    generation: None,
                    nim: api_user.nim.clone(),
                    major: api_user.major.clone(),
                    role: mapped_role.clone(),
                    bn_number: api_user.bn_number.clone(),
                    password_hash,
                    password_salt,
                    last_login: None,
                    created_at: Utc::now(),
                    credits: None,
                    synced_at: None,
                    assistant_scopes: default_scopes_for_user(&mapped_role, &api_user.bn_number),
                }
            }
        };

        let sync_time = Utc::now();
        user_record.name = api_user.name.clone();
        user_record.initial = api_user
            .initial
            .as_ref()
            .map(|value| value.trim().to_ascii_uppercase());
        user_record.nim = api_user.nim.clone();
        user_record.major = api_user.major.clone();
        user_record.role = mapped_role.clone();
        user_record.bn_number = api_user.bn_number.clone();
        user_record.synced_at = Some(sync_time);
        ensure_required_scopes(&mut user_record);

        db.upsert_user(&user_record).await?;
        count += 1;
    }

    Ok(count)
}

async fn sync_subjects_internal(db: &Database) -> Result<usize, String> {
    let payload: SubjectsData = fetch_graphql(SUBJECTS_QUERY).await?;
    let mut count = 0;

    for api_subject in payload.subjects {
        let subject = Subject {
            code: api_subject.subject_code.clone(),
            name: api_subject.subject_name.clone(),
            synced_at: Some(Utc::now()),
        };
        db.upsert_subject(&subject).await?;
        count += 1;
    }

    Ok(count)
}

async fn sync_rooms_internal(db: &Database) -> Result<usize, String> {
    let payload: RoomsData = fetch_graphql(ROOMS_QUERY).await?;
    let mut count = 0;

    for api_room in payload.rooms {
        let room = Room {
            id: api_room.room_number.clone(),
            room_number: api_room.room_number.clone(),
            capacity: api_room.room_capacity,
            campus: api_room.campus.clone(),
            available: true,
            synced_at: Some(Utc::now()),
        };
        db.upsert_room(&room).await?;
        count += 1;
    }

    Ok(count)
}

async fn sync_enrollments_internal(db: &Database) -> Result<usize, String> {
    let payload: EnrollmentsData = fetch_graphql(ENROLLMENTS_QUERY).await?;
    let mut count = 0;

    let students = db.get_all_users().await.unwrap_or_default();
    let subjects = db.get_all_subjects().await.unwrap_or_default();

    let mut student_map: HashMap<String, String> = HashMap::new();
    for student in students {
        if let Some(nim) = student.nim {
            student_map.insert(nim, student.name);
        }
    }

    let subject_map: HashMap<String, Option<String>> = subjects
        .into_iter()
        .map(|subject| (subject.code.clone(), subject.name.clone()))
        .collect();

    for api_enrollment in payload.enrollments {
        let Some(subject_code) = api_enrollment.subject_code.clone() else {
            continue;
        };
        let Some(class_code) = api_enrollment.class_code.clone() else {
            continue;
        };
        let Some(nim) = api_enrollment.nim.clone() else {
            continue;
        };
        let enrollment = Enrollment {
            id: format!("{}-{}-{}", nim, subject_code, class_code),
            student_nim: nim.clone(),
            student_name: student_map.get(&nim).cloned(),
            subject_code: subject_code.clone(),
            subject_name: subject_map.get(&subject_code).cloned().flatten(),
            class_name: class_code,
            synced_at: Some(Utc::now()),
        };
        db.upsert_enrollment(&enrollment).await?;
        count += 1;
    }

    Ok(count)
}

async fn fetch_graphql<T: DeserializeOwned>(query: &str) -> Result<T, String> {
    let client = Client::new();
    let response = client
        .post(GRAPHQL_ENDPOINT)
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .json(&json!({ "query": query }))
        .send()
        .await
        .map_err(|e| format!("GraphQL request failed: {}", e))?;

    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|e| format!("Failed to read GraphQL response body: {}", e))?;

    if !status.is_success() {
        return Err(format!(
            "GraphQL HTTP error {}: {}",
            status,
            truncate_body(&body)
        ));
    }

    let gql_response: GraphQLResponse<T> = serde_json::from_str(&body).map_err(|e| {
        format!(
            "Failed to parse GraphQL response: {}. Body: {}",
            e,
            truncate_body(&body)
        )
    })?;

    if let Some(errors) = gql_response.errors {
        let combined = errors
            .into_iter()
            .map(|err| err.message)
            .collect::<Vec<_>>()
            .join(", ");
        return Err(format!("GraphQL error: {}", combined));
    }

    gql_response
        .data
        .ok_or_else(|| "GraphQL response did not contain data".to_string())
}

async fn get_db_instance() -> Result<Database, String> {
    let guard = DB.lock().await;
    guard
        .as_ref()
        .cloned()
        .ok_or_else(|| "Database not initialized".to_string())
}

fn map_role(role: Option<&str>) -> UserRole {
    let normalized = role
        .unwrap_or("student")
        .trim()
        .to_ascii_lowercase()
        .replace('-', "");

    match normalized.as_str() {
        "student" => UserRole::Student,
        "assistant" => UserRole::Assistant,
        "subjectdevelopment" | "subject_development" => UserRole::SubjectDevelopment,
        "examcoordinator" | "exam_coordinator" => UserRole::ExamCoordinator,
        _ => UserRole::Student,
    }
}

fn truncate_body(body: &str) -> String {
    const MAX_LEN: usize = 200;
    if body.len() <= MAX_LEN {
        body.to_string()
    } else {
        format!("{}...", &body[..MAX_LEN])
    }
}

const USERS_QUERY: &str = r#"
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
"#;

const SUBJECTS_QUERY: &str = r#"
    query {
        getAllSubject {
            subject_code
            subject_name
        }
    }
"#;

const ROOMS_QUERY: &str = r#"
    query {
        getAllRoom {
            room_number
            room_capacity
            campus
        }
    }
"#;

const ENROLLMENTS_QUERY: &str = r#"
    query {
        getAllEnrollment {
            class_code
            subject_code
            nim
        }
    }
"#;
