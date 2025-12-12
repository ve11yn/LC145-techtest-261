mod extensions;
mod notes;
mod reference;
mod reports;
mod seat_assignments;
mod transactions;
mod utils;

use firestore::{FirestoreDb, FirestoreDbOptions};
use gcloud_sdk::{TokenSourceType, GCP_DEFAULT_SCOPES};
use serde_json::Value;
use std::path::PathBuf;

#[derive(Clone)]
pub struct Database {
    pub(crate) db: FirestoreDb,
}

impl Database {
    pub async fn new() -> Result<Self, String> {
        let project_id =
            std::env::var("FIRESTORE_PROJECT_ID").unwrap_or_else(|_| "exam-sr".to_string());

        let credentials_path = std::env::var("FIRESTORE_CREDENTIALS").unwrap_or_else(|_| {
            "/Users/lyn/Desktop/lab/Tech test/sr-exam/src-tauri/secrets/exam-sr-firebase-adminsdk-fbsvc-58d78b0a96.json".to_string()
        });

        let credentials_path = PathBuf::from(credentials_path);
        if !credentials_path.exists() {
            return Err(format!(
                "Firestore credentials file not found: {}",
                credentials_path.display()
            ));
        }

        let options = FirestoreDbOptions::new(project_id);

        let db = FirestoreDb::with_options_token_source(
            options,
            GCP_DEFAULT_SCOPES.clone(),
            TokenSourceType::File(credentials_path),
        )
        .await
        .map_err(|e| format!("Failed to initialize Firestore: {}", e))?;

        Ok(Database { db })
    }

    pub async fn health_check(&self) -> Result<bool, String> {
        self.db
            .fluent()
            .select()
            .from("exam_transactions")
            .limit(1)
            .query()
            .await
            .map(|_| true)
            .map_err(|e| format!("Firestore health check failed: {}", e))
    }

    pub async fn collection_has_documents(&self, collection: &str) -> Result<bool, String> {
        let docs: Vec<Value> = self
            .db
            .fluent()
            .select()
            .from(collection)
            .limit(1)
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to inspect collection {}: {}", collection, e))?;

        Ok(!docs.is_empty())
    }
}
