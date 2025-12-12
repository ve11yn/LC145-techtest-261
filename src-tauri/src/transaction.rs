use crate::auth::AuthState;
use crate::cache::{CacheKeys, CacheTTL};
use crate::db::Database;
use crate::models::*;
use crate::repository::{filter_report_rows, filter_transactions};
use crate::{CACHE, DB};
use chrono::{NaiveTime, Utc};
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub async fn get_all_exam_transactions() -> Result<Value, String> {
    let cache = CACHE.lock().await;
    let cache_key = CacheKeys::all_exam_transactions();

    // Try cache first
    if let Some(ref cache_obj) = *cache {
        if let Ok(Some(cached)) = cache_obj.get(&cache_key).await {
            return serde_json::from_str(&cached)
                .map_err(|e| format!("Failed to parse cached transactions: {}", e));
        }
    }

    // Fetch from Firestore
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let transactions = database.get_all_exam_transactions().await?;
        let result_value = serde_json::to_value(&transactions)
            .map_err(|e| format!("Failed to serialize transactions: {}", e))?;

        // Cache result
        if let Some(ref cache_obj) = *cache {
            if let Ok(serialized) = serde_json::to_string(&result_value) {
                let _ = cache_obj
                    .set(&cache_key, &serialized, Some(CacheTTL::TRANSACTION_DATA))
                    .await;
            }
        }

        Ok(result_value)
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn get_exam_transaction(transaction_id: String) -> Result<Value, String> {
    let cache = CACHE.lock().await;
    let cache_key = CacheKeys::exam_transaction(&transaction_id);

    // Try cache first
    if let Some(ref cache_obj) = *cache {
        if let Ok(Some(cached)) = cache_obj.get(&cache_key).await {
            return serde_json::from_str(&cached)
                .map_err(|e| format!("Failed to parse cached transaction: {}", e));
        }
    }

    // Fetch from Firestore
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let transaction = database.get_exam_transaction(&transaction_id).await?;

        match transaction {
            Some(txn) => {
                let result_value = serde_json::to_value(&txn)
                    .map_err(|e| format!("Failed to serialize transaction: {}", e))?;

                // Cache result
                if let Some(ref cache_obj) = *cache {
                    if let Ok(serialized) = serde_json::to_string(&result_value) {
                        let _ = cache_obj
                            .set(&cache_key, &serialized, Some(CacheTTL::TRANSACTION_DATA))
                            .await;
                    }
                }

                Ok(result_value)
            }
            None => Err(format!("Transaction {} not found", transaction_id)),
        }
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn get_transaction_details(transaction_id: String) -> Result<Value, String> {
    let cache = CACHE.lock().await;
    let cache_key = CacheKeys::transaction_details(&transaction_id);

    // Try cache first
    if let Some(ref cache_obj) = *cache {
        if let Ok(Some(cached)) = cache_obj.get(&cache_key).await {
            return serde_json::from_str(&cached)
                .map_err(|e| format!("Failed to parse cached transaction details: {}", e));
        }
    }

    // Fetch from Firestore
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        // Get transaction
        let transaction = database
            .get_exam_transaction(&transaction_id)
            .await?
            .ok_or_else(|| format!("Transaction {} not found", transaction_id))?;

        // Get seat assignments
        let seat_assignments = database
            .get_seat_assignments_by_transaction(&transaction_id)
            .await?;

        // Get notes
        let notes = database.get_transaction_notes(&transaction_id).await?;

        // Get time extensions
        let time_extensions = database.get_time_extensions(&transaction_id).await?;

        // Get cheating reports
        let cheating_reports = database.get_cheating_reports(&transaction_id).await?;

        // Build enhanced response
        let response = json!({
            "transaction": transaction,
            "seat_assignments": seat_assignments,
            "notes": notes,
            "time_extensions": time_extensions,
            "cheating_reports": cheating_reports,
        });

        // Cache result
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .set(
                    &cache_key,
                    &response.to_string(),
                    Some(CacheTTL::TRANSACTION_DATA),
                )
                .await;
        }

        Ok(response)
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn get_student_exam_schedule(nim: String) -> Result<Value, String> {
    let cache = CACHE.lock().await;
    let cache_key = CacheKeys::student_exam_schedule(&nim);

    // Try cache first
    if let Some(ref cache_obj) = *cache {
        if let Ok(Some(cached)) = cache_obj.get(&cache_key).await {
            return serde_json::from_str(&cached)
                .map_err(|e| format!("Failed to parse cached student schedule: {}", e));
        }
    }

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        // Get all transactions (for now - optimize later with better querying)
        let transactions = database.get_all_exam_transactions().await?;

        let mut schedule = Vec::new();

        for txn in transactions {
            // Get seat assignments for this student in this transaction
            if let Ok(assignment) = database.get_seat_assignment(&txn.id, &nim).await {
                if assignment.is_some() {
                    schedule.push(json!({
                        "transaction_id": txn.id,
                        "subject_code": txn.subject_code,
                        "room_id": txn.room_id,
                        "date": txn.date,
                        "time_start": txn.time_start,
                        "time_end": txn.time_end,
                        "status": txn.status,
                        "assignment": assignment,
                    }));
                }
            }
        }

        let result_value = serde_json::to_value(&schedule)
            .map_err(|e| format!("Failed to serialize schedule: {}", e))?;

        // Cache result
        if let Some(ref cache_obj) = *cache {
            if let Ok(serialized) = serde_json::to_string(&result_value) {
                let _ = cache_obj
                    .set(&cache_key, &serialized, Some(CacheTTL::SCHEDULE_DATA))
                    .await;
            }
        }

        Ok(result_value)
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn get_proctor_schedule(assistant_id: String) -> Result<Value, String> {
    let cache = CACHE.lock().await;
    let cache_key = CacheKeys::proctor_schedule(&assistant_id);

    // Try cache first
    if let Some(ref cache_obj) = *cache {
        if let Ok(Some(cached)) = cache_obj.get(&cache_key).await {
            return serde_json::from_str(&cached)
                .map_err(|e| format!("Failed to parse cached proctor schedule: {}", e));
        }
    }

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        // Get all transactions for this assistant
        let transactions = database.get_all_exam_transactions().await?;

        let schedule: Vec<_> = transactions
            .into_iter()
            .filter(|txn| txn.proctoring_assistant_id == assistant_id)
            .map(|txn| {
                json!({
                    "transaction_id": txn.id,
                    "subject_code": txn.subject_code,
                    "assigned_classes": txn.assigned_classes,
                    "room_id": txn.room_id,
                    "date": txn.date,
                    "time_start": txn.time_start,
                    "time_end": txn.time_end,
                    "status": txn.status,
                })
            })
            .collect();

        let result_value = serde_json::to_value(&schedule)
            .map_err(|e| format!("Failed to serialize schedule: {}", e))?;

        // Cache result
        if let Some(ref cache_obj) = *cache {
            if let Ok(serialized) = serde_json::to_string(&result_value) {
                let _ = cache_obj
                    .set(&cache_key, &serialized, Some(CacheTTL::SCHEDULE_DATA))
                    .await;
            }
        }

        Ok(result_value)
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn filter_exam_transactions(
    date: Option<String>,
    room_number: Option<String>,
    subject_code: Option<String>,
    subject_name: Option<String>,
    status: Option<String>,
    proctor_keyword: Option<String>,
) -> Result<Value, String> {
    let status_filter = match clean_optional(status) {
        Some(value) => match TransactionStatus::from_str(&value) {
            Some(parsed) => Some(parsed),
            None => return Err(format!("Invalid status filter: {}", value)),
        },
        None => None,
    };

    let filters = TransactionFilterInput {
        date: clean_optional(date),
        room_number: clean_optional(room_number),
        subject_code: clean_optional(subject_code),
        subject_name: clean_optional(subject_name),
        status: status_filter,
        proctor_keyword: clean_optional(proctor_keyword),
    };

    let db = DB.lock().await;
    let database = db
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let transactions = database.get_all_exam_transactions().await?;
    let subjects = database.get_all_subjects().await?;
    let rooms = database.get_all_rooms().await?;
    let users = database.get_all_users().await?;

    let subject_map: HashMap<_, _> = subjects
        .into_iter()
        .map(|subject| (subject.code.clone(), subject))
        .collect();
    let room_map: HashMap<_, _> = rooms
        .into_iter()
        .map(|room| (room.id.clone(), room))
        .collect();
    let user_map: HashMap<_, _> = users
        .into_iter()
        .map(|user| (user.id.clone(), user))
        .collect();

    let rows: Vec<TransactionListItem> = transactions
        .into_iter()
        .map(|txn| {
            let subject = subject_map.get(&txn.subject_code);
            let room = room_map.get(&txn.room_id);
            let assistant = user_map.get(&txn.proctoring_assistant_id);

            TransactionListItem {
                transaction_id: txn.id.clone(),
                subject_code: txn.subject_code.clone(),
                subject_name: subject.and_then(|s| s.name.clone()),
                room_id: txn.room_id.clone(),
                room_number: room.map(|r| r.room_number.clone()),
                room_campus: room.and_then(|r| r.campus.clone()),
                date: txn.date.clone(),
                time_start: txn.time_start.clone(),
                time_end: txn.time_end.clone(),
                proctor_id: txn.proctoring_assistant_id.clone(),
                proctor_initial: assistant.and_then(|u| u.initial.clone()),
                proctor_name: assistant.map(|u| u.name.clone()),
                status: txn.status.clone(),
            }
        })
        .collect();

    let filtered = filter_transactions(rows, &filters);
    serde_json::to_value(filtered)
        .map_err(|e| format!("Failed to serialize filtered transactions: {}", e))
}

#[tauri::command]
pub async fn filter_report_transactions(
    date: Option<String>,
    room_number: Option<String>,
    subject_keyword: Option<String>,
    proctor_keyword: Option<String>,
) -> Result<Value, String> {
    let filters = ReportFilterInput {
        date: clean_optional(date),
        room_number: clean_optional(room_number),
        subject_keyword: clean_optional(subject_keyword),
        proctor_keyword: clean_optional(proctor_keyword),
    };

    let db = DB.lock().await;
    let database = db
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let transactions = database.get_all_exam_transactions().await?;
    let subjects = database.get_all_subjects().await?;
    let rooms = database.get_all_rooms().await?;
    let users = database.get_all_users().await?;
    let reports = database.get_all_cheating_reports().await?;

    let subject_map: HashMap<_, _> = subjects
        .into_iter()
        .map(|subject| (subject.code.clone(), subject))
        .collect();
    let room_map: HashMap<_, _> = rooms
        .into_iter()
        .map(|room| (room.id.clone(), room))
        .collect();
    let user_map: HashMap<_, _> = users
        .into_iter()
        .map(|user| (user.id.clone(), user))
        .collect();

    let mut report_counter: HashMap<String, usize> = HashMap::new();
    for report in reports {
        *report_counter
            .entry(report.transaction_id.clone())
            .or_insert(0) += 1;
    }

    let rows: Vec<ReportTransactionRow> = transactions
        .into_iter()
        .filter_map(|txn| {
            let count = report_counter.get(&txn.id)?;
            if *count == 0 {
                return None;
            }

            let subject = subject_map.get(&txn.subject_code);
            let room = room_map.get(&txn.room_id);
            let assistant = user_map.get(&txn.proctoring_assistant_id);

            Some(ReportTransactionRow {
                transaction_id: txn.id.clone(),
                subject_code: txn.subject_code.clone(),
                subject_name: subject.and_then(|s| s.name.clone()),
                room_number: room.map(|r| r.room_number.clone()),
                room_campus: room.and_then(|r| r.campus.clone()),
                date: txn.date.clone(),
                time_start: txn.time_start.clone(),
                time_end: txn.time_end.clone(),
                proctor_initial: assistant.and_then(|u| u.initial.clone()),
                proctor_name: assistant.map(|u| u.name.clone()),
                report_count: *count,
            })
        })
        .collect();

    let filtered = filter_report_rows(rows, &filters);
    serde_json::to_value(filtered)
        .map_err(|e| format!("Failed to serialize report transactions: {}", e))
}

#[tauri::command]
pub async fn create_exam_transaction(
    subject_code: String,
    room_id: String,
    assigned_classes: Vec<String>,
    date: String,
    time_start: String,
    time_end: String,
    proctoring_assistant_id: String,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let subject_info = database.get_subject_by_code(&subject_code).await?;
        let room_info = database.get_room_by_id(&room_id).await?;
        let assistant_info = database.get_user_by_id(&proctoring_assistant_id).await?;

        let duration_hours = calculate_duration_hours(&time_start, &time_end);
        let now = Utc::now();
        let transaction = ExamTransaction {
            id: Uuid::new_v4().to_string(),
            subject_code,
            subject_name: subject_info
                .as_ref()
                .and_then(|subject| subject.name.clone()),
            room_id,
            room_number: room_info.as_ref().map(|room| room.room_number.clone()),
            assigned_classes,
            date,
            time_start,
            time_end,
            proctoring_assistant_id: proctoring_assistant_id.clone(),
            proctoring_assistant_name: assistant_info
                .as_ref()
                .map(|assistant| assistant.name.clone()),
            duration_hours,
            status: TransactionStatus::Ongoing,
            case_file_url: None,
            case_file_uploaded_by: None,
            case_file_uploaded_at: None,
            is_verified: false,
            verified_by: None,
            verified_at: None,
            created_at: now,
            updated_at: now,
        };

        let transaction_id = database.create_exam_transaction(&transaction).await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj.delete(&CacheKeys::all_exam_transactions()).await;
            let _ = cache_obj
                .delete(&CacheKeys::proctor_schedule(&proctoring_assistant_id))
                .await;
        }

        Ok(json!({"id": transaction_id, "status": "created"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn update_transaction_status(
    transaction_id: String,
    status: String,
) -> Result<Value, String> {
    let status = match status.as_str() {
        "ongoing" => TransactionStatus::Ongoing,
        "finished" => TransactionStatus::Finished,
        "unfinished" => TransactionStatus::Unfinished,
        _ => return Err("Invalid status".to_string()),
    };

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        database
            .update_transaction_status(&transaction_id, &status)
            .await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::exam_transaction(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj.delete(&CacheKeys::all_exam_transactions()).await;
        }

        Ok(json!({"id": transaction_id, "status": "updated"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn add_transaction_note(
    state: State<'_, AuthState>,
    transaction_id: String,
    note_text: String,
    note_type: Option<String>,
    related_student_nim: Option<String>,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let (created_by, created_by_name) = session_identity(&state).await;
        let related_student_name = match related_student_nim.as_deref() {
            Some(nim) => resolve_student_name(database, nim).await?,
            None => None,
        };

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text,
            note_type: Some(note_type.unwrap_or_else(|| "general".to_string())),
            created_by,
            created_by_name,
            related_student_nim,
            related_student_name,
            created_at: Utc::now(),
        };

        let note_id = database.add_transaction_note(&note).await?;

        // Invalidate cache
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
        }

        Ok(json!({"id": note_id, "status": "note_added"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn add_time_extension(
    state: State<'_, AuthState>,
    transaction_id: String,
    student_nim: Option<String>,
    minutes_added: i32,
    reason: String,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let (granted_by, granted_by_name) = session_identity(&state).await;
        let student_name = match student_nim.as_deref() {
            Some(nim) => resolve_student_name(database, nim).await?,
            None => None,
        };
        let extension = TimeExtension {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            student_nim: student_nim.clone(),
            student_name,
            minutes_added,
            reason,
            granted_by,
            granted_by_name,
            created_at: Utc::now(),
        };

        let extension_id = database.add_time_extension(&extension).await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            if let Some(nim) = student_nim {
                let _ = cache_obj
                    .delete(&CacheKeys::student_exam_schedule(&nim))
                    .await;
            }
        }

        Ok(json!({"id": extension_id, "status": "extension_added"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn report_cheating(
    state: State<'_, AuthState>,
    transaction_id: String,
    student_nim: String,
    description: String,
    evidence_images: Vec<String>,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let assignment = database
            .get_seat_assignment(&transaction_id, &student_nim)
            .await?
            .ok_or_else(|| "Student assignment not found".to_string())?;

        let student_name = match assignment.student_name.clone() {
            Some(name) => Some(name),
            None => resolve_student_name(database, &student_nim).await?,
        };

        let (reported_by, reported_by_name) = session_identity(&state).await;

        let report = CheatingReport {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            student_nim: student_nim.clone(),
            student_name,
            seat_number: Some(assignment.seat_number),
            description,
            evidence_images,
            reported_by,
            reported_by_name,
            created_at: Utc::now(),
        };

        let report_id = database.report_cheating(&report).await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::student_exam_schedule(&student_nim))
                .await;
        }

        Ok(json!({"id": report_id, "status": "report_submitted"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn submit_student_answer(
    transaction_id: String,
    student_nim: String,
    answer_file_url: String,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        // Get assignment
        let assignment = database
            .get_seat_assignment(&transaction_id, &student_nim)
            .await?
            .ok_or_else(|| "Student assignment not found".to_string())?;

        // Update submission
        database
            .update_submission_status(
                &assignment.id,
                &SubmissionStatus::Uploaded,
                Some(answer_file_url),
            )
            .await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::student_exam_schedule(&student_nim))
                .await;
        }

        Ok(json!({"status": "submitted"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command]
pub async fn finalize_student_submission(
    transaction_id: String,
    student_nim: String,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        // Get assignment
        let assignment = database
            .get_seat_assignment(&transaction_id, &student_nim)
            .await?
            .ok_or_else(|| "Student assignment not found".to_string())?;

        // Finalize submission
        database.finalize_submission(&assignment.id).await?;

        // Invalidate caches
        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::student_exam_schedule(&student_nim))
                .await;
        }

        Ok(json!({"status": "finalized"}))
    } else {
        Err("Database not initialized".to_string())
    }
}

fn clean_optional(value: Option<String>) -> Option<String> {
    value.and_then(|raw| {
        let trimmed = raw.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

fn calculate_duration_hours(time_start: &str, time_end: &str) -> f32 {
    let parse = |value: &str| NaiveTime::parse_from_str(value, "%H:%M");
    match (parse(time_start), parse(time_end)) {
        (Ok(start), Ok(end)) => {
            let minutes = end.signed_duration_since(start).num_minutes();
            if minutes <= 0 {
                0.0
            } else {
                (minutes as f32 / 60.0).ceil()
            }
        }
        _ => 0.0,
    }
}

async fn resolve_student_name(
    database: &Database,
    student_nim: &str,
) -> Result<Option<String>, String> {
    Ok(database
        .get_user_by_nim(student_nim)
        .await?
        .map(|user| user.name))
}

async fn session_identity(state: &State<'_, AuthState>) -> (Option<String>, Option<String>) {
    match state.get_session().await {
        Some(session) => (
            Some(session.user.id.clone()),
            Some(session.user.name.clone()),
        ),
        None => (None, None),
    }
}
