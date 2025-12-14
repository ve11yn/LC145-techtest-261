use serde::{Deserialize, Serialize};

use crate::api::common::cache_instance;
use crate::cache::{CacheKeys, CacheTTL};
use crate::models::{ApiEnrollment, ApiSubject, Enrollment, Subject, UserPublic};
use crate::DB;

#[derive(Serialize, Deserialize)]
pub struct ClassroomReferenceData {
    pub enrollments: Vec<ApiEnrollment>,
    pub subjects: Vec<ApiSubject>,
    pub users: Vec<UserPublic>,
}

fn map_enrollment(enrollment: &Enrollment) -> ApiEnrollment {
    ApiEnrollment {
        class_code: Some(enrollment.class_name.clone()),
        subject_code: Some(enrollment.subject_code.clone()),
        nim: Some(enrollment.student_nim.clone()),
        typename: Some("Enrollment".to_string()),
    }
}

fn map_subject(subject: &Subject) -> ApiSubject {
    ApiSubject {
        subject_code: subject.code.clone(),
        subject_name: subject.name.clone(),
    }
}

#[tauri::command]
pub async fn get_classroom_reference_data() -> Result<ClassroomReferenceData, String> {
    let cache_key = CacheKeys::classroom_reference();
    if let Some(cache) = cache_instance().await {
        if let Ok(Some(cached)) = cache.get(&cache_key).await {
            let parsed: ClassroomReferenceData =
                serde_json::from_str(&cached).map_err(|e| format!("Invalid cache entry: {}", e))?;
            return Ok(parsed);
        }
    }

    let db_guard = DB.lock().await;
    let database = db_guard
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let enrollments = database.get_all_enrollments().await?;
    let subjects = database.get_all_subjects().await?;
    let users = database.get_all_users().await?;

    let payload = ClassroomReferenceData {
        enrollments: enrollments.iter().map(map_enrollment).collect(),
        subjects: subjects.iter().map(map_subject).collect(),
        users: users.into_iter().map(UserPublic::from).collect(),
    };

    if let Some(cache) = cache_instance().await {
        if let Ok(serialized) = serde_json::to_string(&payload) {
            let _ = cache
                .set(&cache_key, &serialized, Some(CacheTTL::API_DATA))
                .await;
        }
    }

    Ok(payload)
}

