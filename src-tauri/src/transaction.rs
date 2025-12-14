use crate::auth::AuthState;
use crate::cache::{CacheKeys, CacheTTL};
use crate::db::Database;
use crate::models::*;
use crate::repository::{filter_report_rows, filter_transactions};
use crate::{CACHE, DB};
use chrono::{DateTime, Duration, NaiveDate, NaiveTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::State;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct ProctorAssignmentInput {
    pub transaction_id: String,
    pub assistant_id: String,
}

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
        let transaction = database
            .get_exam_transaction(&transaction_id)
            .await?
            .ok_or_else(|| format!("Transaction {} not found", transaction_id))?;

        let subject = database
            .get_subject_by_code(&transaction.subject_code)
            .await?
            .unwrap_or_else(|| Subject {
                code: transaction.subject_code.clone(),
                name: transaction.subject_name.clone(),
                synced_at: None,
            });

        let room = database
            .get_room_by_id(&transaction.room_id)
            .await?
            .unwrap_or_else(|| Room {
                id: transaction.room_id.clone(),
                room_number: transaction
                    .room_number
                    .clone()
                    .unwrap_or_else(|| "Unassigned".to_string()),
                capacity: None,
                campus: None,
                available: true,
                synced_at: None,
            });

        let assistant = database
            .get_user_by_id(&transaction.proctoring_assistant_id)
            .await?
            .map(UserPublic::from)
            .unwrap_or_else(|| UserPublic {
                id: transaction.proctoring_assistant_id.clone(),
                name: transaction
                    .proctoring_assistant_name
                    .clone()
                    .unwrap_or_else(|| "Unknown Assistant".to_string()),
                initial: None,
                generation: None,
                nim: None,
                major: None,
                role: UserRole::Assistant,
                bn_number: transaction.proctoring_assistant_id.clone(),
                last_login: None,
                credits: None,
                assistant_scopes: Vec::new(),
            });

        let seat_assignments = database
            .get_seat_assignments_by_transaction(&transaction_id)
            .await?;
        let notes = database.get_transaction_notes(&transaction_id).await?;
        let time_extensions = database.get_time_extensions(&transaction_id).await?;
        let cheating_reports = database.get_cheating_reports(&transaction_id).await?;

        let students: Vec<StudentDetailRow> = seat_assignments
            .into_iter()
            .map(|assignment| {
                let student_name = assignment
                    .student_name
                    .clone()
                    .unwrap_or_else(|| assignment.student_nim.clone());
                let total_extension: i32 = time_extensions
                    .iter()
                    .filter(|ext| ext.student_nim.as_deref() == Some(&assignment.student_nim))
                    .map(|ext| ext.minutes_added)
                    .sum();
                let offense_count = cheating_reports
                    .iter()
                    .filter(|report| report.student_nim == assignment.student_nim)
                    .count() as i32;

                StudentDetailRow {
                    student_nim: assignment.student_nim.clone(),
                    student_name,
                    seat_number: assignment.seat_number,
                    submission_status: assignment.submission_status,
                    answer_file_url: assignment.answer_file_url,
                    finalized_at: assignment.finalized_at,
                    total_time_extension_minutes: total_extension,
                    has_offense: offense_count > 0,
                    offense_count,
                }
            })
            .collect();

        let response = EnhancedTransactionDetailResponse {
            transaction,
            subject,
            room,
            assistant,
            students,
            notes,
            time_extensions,
            cheating_reports,
        };

        let response_value = serde_json::to_value(&response)
            .map_err(|e| format!("Failed to serialize transaction details: {}", e))?;

        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .set(
                    &cache_key,
                    &response_value.to_string(),
                    Some(CacheTTL::TRANSACTION_DATA),
                )
                .await;
        }

        Ok(response_value)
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
                    "subject_name": txn.subject_name,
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
        .map(|mut user| {
            if user.id.is_empty() {
                user.id = user.bn_number.clone();
            }
            (user.id.clone(), user)
        })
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
                proctor_initial: txn
                    .proctoring_assistant_initial
                    .clone()
                    .or_else(|| assistant.and_then(|u| u.initial.clone())),
                proctor_name: assistant.map(|u| u.name.clone()),
                status: txn.status.clone(),
                assigned_classes: Some(txn.assigned_classes.clone()),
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
    proctoring_assistant_initial: String,
) -> Result<Value, String> {
    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let subject_info = database.get_subject_by_code(&subject_code).await?;
        let room_info = database.get_room_by_id(&room_id).await?;
        let mut assistant_info = database
            .get_user_by_initial(&proctoring_assistant_initial)
            .await?
            .ok_or_else(|| "Assistant not found".to_string())?;
        if assistant_info.id.is_empty() {
            assistant_info.id = assistant_info.bn_number.clone();
        }
        let assistant_id = assistant_info.id.clone();
        let assistant_initial = assistant_info
            .initial
            .clone()
            .or_else(|| Some(proctoring_assistant_initial.clone()));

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
            proctoring_assistant_id: assistant_id.clone(),
            proctoring_assistant_initial: assistant_initial,
            proctoring_assistant_name: Some(assistant_info.name.clone()),
            duration_hours,
            status: TransactionStatus::Ongoing,
            case_file_url: None,
            case_file_name: None,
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
                .delete(&CacheKeys::proctor_schedule(&assistant_id))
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
pub async fn assign_proctors(
    state: State<'_, AuthState>,
    assignments: Vec<ProctorAssignmentInput>,
) -> Result<Value, String> {
    if assignments.is_empty() {
        return Ok(json!({"updated": 0}));
    }

    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    let can_assign = matches!(session.user.role, UserRole::ExamCoordinator)
        || (matches!(session.user.role, UserRole::Assistant)
            && session
                .user
                .assistant_scopes
                .iter()
                .any(|scope| scope == &AssistantScope::ExamCoordinator));

    if !can_assign {
        return Err("You are not allowed to assign proctors".into());
    }

    let db = DB.lock().await;
    let database = db
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let mut updated = 0usize;
    for assignment in assignments {
        let mut assistant = database
            .get_user_by_id(&assignment.assistant_id)
            .await?
            .ok_or_else(|| "Assistant not found".to_string())?;
        if assistant.id.is_empty() {
            assistant.id = assistant.bn_number.clone();
        }

        let assistant_name = assistant.name.clone();
        let assistant_initial = assistant
            .initial
            .clone()
            .or(Some(assistant.bn_number.clone()));
        database
            .update_transaction_proctor(
                &assignment.transaction_id,
                &assistant.id,
                assistant_initial.as_deref(),
                Some(assistant_name.as_str()),
            )
            .await?;

        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::exam_transaction(&assignment.transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&assignment.transaction_id))
                .await;
            let _ = cache_obj.delete(&CacheKeys::all_exam_transactions()).await;
            let _ = cache_obj
                .delete(&CacheKeys::proctor_schedule(&assistant.id))
                .await;
        }

        updated += 1;
    }

    Ok(json!({ "updated": updated }))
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
        let student_name_for_note = student_name.clone();
        let reason_for_note = reason.clone();
        let granted_by_note = granted_by.clone();
        let granted_by_name_note = granted_by_name.clone();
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

        let note_text = match (student_nim.as_ref(), student_name_for_note.as_ref()) {
            (Some(nim), Some(name)) => format!(
                "Time extension for {} ({}): {} minutes. Reason: {}",
                name, nim, minutes_added, reason_for_note
            ),
            (Some(nim), None) => format!(
                "Time extension for {}: {} minutes. Reason: {}",
                nim, minutes_added, reason_for_note
            ),
            _ => format!(
                "Class-wide time extension: {} minutes. Reason: {}",
                minutes_added, reason_for_note
            ),
        };

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text,
            note_type: Some("time_extension".to_string()),
            created_by: granted_by_note,
            created_by_name: granted_by_name_note,
            related_student_nim: student_nim.clone(),
            related_student_name: student_name_for_note,
            created_at: Utc::now(),
        };

        let _ = database.add_transaction_note(&note).await?;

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
pub async fn change_student_seat(
    state: State<'_, AuthState>,
    transaction_id: String,
    student_nim: String,
    new_seat_number: i32,
    reason: String,
) -> Result<Value, String> {
    if new_seat_number <= 0 {
        return Err("Seat number must be greater than zero".into());
    }

    if reason.trim().is_empty() {
        return Err("Reason is required".into());
    }

    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    if session.user.role != UserRole::Assistant {
        return Err("Only proctoring assistants can change seats".into());
    }

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let transaction = database
            .get_exam_transaction(&transaction_id)
            .await?
            .ok_or_else(|| "Transaction not found".to_string())?;

        if transaction.status != TransactionStatus::Ongoing {
            return Err("Seat changes are only allowed while the transaction is ongoing".into());
        }

        let assignment = database
            .get_seat_assignment(&transaction_id, &student_nim)
            .await?
            .ok_or_else(|| "Student assignment not found".to_string())?;

        if assignment.seat_number == new_seat_number {
            return Err("Student is already assigned to that seat".into());
        }

        if let Some(existing) = database
            .get_seat_assignment_by_seat(&transaction_id, new_seat_number)
            .await?
        {
            return Err(format!(
                "Seat {} is occupied by {}",
                new_seat_number, existing.student_nim
            ));
        }

        database
            .update_seat_number(&assignment.id, new_seat_number)
            .await?;

        let student_name = assignment
            .student_name
            .clone()
            .unwrap_or_else(|| student_nim.clone());

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text: format!(
                "Seat change for {} ({}): {} -> {}. Reason: {}",
                student_name, student_nim, assignment.seat_number, new_seat_number, reason
            ),
            note_type: Some("seat_change".to_string()),
            created_by: Some(session.user.id.clone()),
            created_by_name: Some(session.user.name.clone()),
            related_student_nim: Some(student_nim.clone()),
            related_student_name: Some(student_name.clone()),
            created_at: Utc::now(),
        };

        let _ = database.add_transaction_note(&note).await?;

        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::student_exam_schedule(&student_nim))
                .await;
        }

        Ok(json!({"status": "seat_changed"}))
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
            student_name: student_name.clone(),
            seat_number: Some(assignment.seat_number),
            description: description.clone(),
            evidence_images,
            reported_by,
            reported_by_name,
            created_at: Utc::now(),
        };

        let report_id = database.report_cheating(&report).await?;

        let student_label = student_name.clone().unwrap_or_else(|| student_nim.clone());
        let note_text = format!(
            "Cheating report filed for {} ({}): {}",
            student_label, student_nim, description
        );

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text,
            note_type: Some("cheating_report".to_string()),
            created_by: report.reported_by.clone(),
            created_by_name: report.reported_by_name.clone(),
            related_student_nim: Some(student_nim.clone()),
            related_student_name: student_name.clone(),
            created_at: Utc::now(),
        };

        let _ = database.add_transaction_note(&note).await?;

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
pub async fn upload_transaction_case_file(
    state: State<'_, AuthState>,
    transaction_id: String,
    file_name: String,
    file_data_base64: String,
) -> Result<Value, String> {
    if file_name.trim().is_empty() || file_data_base64.trim().is_empty() {
        return Err("File name and data are required".into());
    }

    if !file_name.to_ascii_lowercase().ends_with(".zip") {
        return Err("Case file must be a .zip archive".into());
    }

    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    let authorized = matches!(
        session.user.role,
        UserRole::SubjectDevelopment | UserRole::ExamCoordinator
    ) || (session.user.role == UserRole::Assistant
        && assistant_has_scope(&session.user, AssistantScope::ExamCoordinator));

    if !authorized {
        return Err("You do not have permission to upload case files".into());
    }

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        database
            .get_exam_transaction(&transaction_id)
            .await?
            .ok_or_else(|| "Transaction not found".to_string())?;

        let encoded_url = format!("data:application/zip;base64,{}", file_data_base64);
        database
            .update_transaction_case_file(
                &transaction_id,
                Some(encoded_url.clone()),
                Some(file_name.clone()),
                Some(session.user.id.clone()),
            )
            .await?;

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text: format!(
                "Case file uploaded ({}) by {}",
                file_name, session.user.name
            ),
            note_type: Some("case_file".to_string()),
            created_by: Some(session.user.id.clone()),
            created_by_name: Some(session.user.name.clone()),
            related_student_nim: None,
            related_student_name: None,
            created_at: Utc::now(),
        };

        let _ = database.add_transaction_note(&note).await?;

        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj.delete(&CacheKeys::all_exam_transactions()).await;
        }

        Ok(json!({"status": "case_uploaded"}))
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

#[tauri::command]
pub async fn verify_transaction(
    state: State<'_, AuthState>,
    transaction_id: String,
) -> Result<Value, String> {
    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    let authorized = matches!(
        session.user.role,
        UserRole::SubjectDevelopment | UserRole::ExamCoordinator
    ) || (session.user.role == UserRole::Assistant
        && assistant_has_scope(&session.user, AssistantScope::ExamCoordinator));

    if !authorized {
        return Err("You do not have permission to verify transactions".into());
    }

    let db = DB.lock().await;
    if let Some(ref database) = *db {
        let transaction = database
            .get_exam_transaction(&transaction_id)
            .await?
            .ok_or_else(|| "Transaction not found".to_string())?;

        if transaction.is_verified {
            return Err("Transaction already verified".into());
        }

        if transaction.status == TransactionStatus::Unfinished {
            return Err("Unfinished transactions cannot be verified".into());
        }

        let end_time = parse_transaction_end(&transaction.date, &transaction.time_end)?;
        let now = Utc::now();
        let start_window = end_time - Duration::minutes(30);
        let end_window = end_time + Duration::minutes(30);
        if now < start_window || now > end_window {
            return Err(
                "Transactions can only be verified between 30 minutes before until 30 minutes after they end"
                    .into(),
            );
        }

        database
            .verify_transaction(&transaction_id, &session.user.id)
            .await?;

        let note = TransactionNote {
            id: Uuid::new_v4().to_string(),
            transaction_id: transaction_id.clone(),
            note_text: format!("Transaction verified by {}", session.user.name),
            note_type: Some("verification".to_string()),
            created_by: Some(session.user.id.clone()),
            created_by_name: Some(session.user.name.clone()),
            related_student_nim: None,
            related_student_name: None,
            created_at: Utc::now(),
        };
        let _ = database.add_transaction_note(&note).await?;

        let cache = CACHE.lock().await;
        if let Some(ref cache_obj) = *cache {
            let _ = cache_obj
                .delete(&CacheKeys::transaction_details(&transaction_id))
                .await;
            let _ = cache_obj
                .delete(&CacheKeys::exam_transaction(&transaction_id))
                .await;
            let _ = cache_obj.delete(&CacheKeys::all_exam_transactions()).await;
            let _ = cache_obj
                .delete(&CacheKeys::proctor_schedule(
                    &transaction.proctoring_assistant_id,
                ))
                .await;
        }

        Ok(json!({"status": "verified"}))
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

fn parse_transaction_end(date: &str, time: &str) -> Result<DateTime<Utc>, String> {
    let day = NaiveDate::parse_from_str(date, "%Y-%m-%d")
        .map_err(|e| format!("Failed to parse transaction date: {}", e))?;
    let clock = NaiveTime::parse_from_str(time, "%H:%M")
        .map_err(|e| format!("Failed to parse transaction time: {}", e))?;
    let naive = day.and_time(clock);
    Ok(DateTime::<Utc>::from_naive_utc_and_offset(naive, Utc))
}

fn assistant_has_scope(user: &UserInternal, scope: AssistantScope) -> bool {
    user.assistant_scopes
        .iter()
        .any(|assigned| assigned == &scope)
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
