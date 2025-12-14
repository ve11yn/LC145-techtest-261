pub mod api;
pub mod auth;
pub mod cache;
pub mod db;
pub mod models;
pub mod repository;
pub mod sync;
pub mod transaction;

use crate::cache::Cache;
use crate::db::Database;
use once_cell::sync::Lazy;

pub static CACHE: Lazy<tokio::sync::Mutex<Option<Cache>>> =
    Lazy::new(|| tokio::sync::Mutex::new(None));

pub static DB: Lazy<tokio::sync::Mutex<Option<Database>>> =
    Lazy::new(|| tokio::sync::Mutex::new(None));

pub async fn init_cache() -> Result<(), String> {
    let redis_url =
        std::env::var("REDIS_URL").unwrap_or_else(|_| "redis://127.0.0.1:6379/".to_string());

    let cache = Cache::new(&redis_url).await?;

    if cache.health_check().await? {
        println!("✓ Redis cache initialized successfully");
    }

    *CACHE.lock().await = Some(cache);
    Ok(())
}

pub async fn init_firestore() -> Result<(), String> {
    let db = Database::new().await?;

    if db.health_check().await? {
        println!("✓ Firestore database initialized successfully");
    }

    *DB.lock().await = Some(db);
    Ok(())
}

pub async fn init_all() -> Result<(), String> {
    if let Err(err) = init_cache().await {
        eprintln!("⚠ Redis cache initialization skipped: {}", err);
    }

    init_firestore().await?;
    sync::ensure_reference_data_seeded().await?;
    println!("✓ All systems initialized successfully");
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(auth::AuthState::default())
        .invoke_handler(tauri::generate_handler![
            api::enrollment_api::fetch_enrollment,
            api::enrollment_api::fetch_enrollment_by_nim,
            api::enrollment_api::fetch_enrollment_by_subject_code,
            api::user_api::fetch_users,
            api::user_api::fetch_user_by_nim,
            api::user_api::fetch_user_by_initial,
            api::user_api::fetch_user_by_role,
            api::user_api::fetch_student_by_class_and_subject_code,
            api::user_api::update_assistant_scopes,
            api::user_api::update_user_role,
            api::classroom_api::get_classroom_reference_data,
            api::room_api::fetch_rooms,
            api::room_api::fetch_room_by_number,
            api::room_api::fetch_room_by_capacity,
            api::subject_api::fetch_subjects,
            api::subject_api::fetch_subjects_by_code,
            api::subject_api::fetch_subjects_by_name,
            // api::test_graphql_endpoints,
            transaction::get_all_exam_transactions,
            transaction::get_exam_transaction,
            transaction::get_transaction_details,
            transaction::get_student_exam_schedule,
            transaction::get_proctor_schedule,
            transaction::filter_exam_transactions,
            transaction::filter_report_transactions,
            transaction::create_exam_transaction,
            transaction::update_transaction_status,
            transaction::assign_proctors,
            transaction::add_transaction_note,
            transaction::add_time_extension,
            transaction::change_student_seat,
            transaction::report_cheating,
            transaction::submit_student_answer,
            transaction::upload_transaction_case_file,
            transaction::finalize_student_submission,
            transaction::verify_transaction,
            api::sync_api::sync_users,
            api::sync_api::sync_subjects,
            api::sync_api::sync_rooms,
            api::sync_api::sync_enrollments,
            api::sync_api::sync_reference_data,
            api::sync_api::get_all_users,
            auth::login,
            auth::logout,
            auth::current_session,
            auth::change_password,
        ])
        .setup(|app| {
            tauri::async_runtime::spawn(async {
                match init_all().await {
                    Ok(_) => println!("✓ Application systems initialized"),
                    Err(e) => eprintln!("⚠ Initialization failed: {}", e),
                }
            });
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
