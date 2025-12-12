use super::Database;
use crate::models::TimeExtension;
use serde_json::Value;

impl Database {
    pub async fn add_time_extension(&self, extension: &TimeExtension) -> Result<String, String> {
        self.db
            .fluent()
            .insert()
            .into("time_extensions")
            .document_id(&extension.id)
            .object(extension)
            .execute::<Value>()
            .await
            .map(|_| extension.id.clone())
            .map_err(|e| format!("Failed to add time extension: {}", e))
    }

    pub async fn get_time_extensions(
        &self,
        transaction_id: &str,
    ) -> Result<Vec<TimeExtension>, String> {
        self.db
            .fluent()
            .select()
            .from("time_extensions")
            .filter(|q| q.field("transaction_id").eq(transaction_id))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch time extensions: {}", e))
    }

    pub async fn get_student_time_extensions(
        &self,
        transaction_id: &str,
        student_nim: &str,
    ) -> Result<Vec<TimeExtension>, String> {
        self.db
            .fluent()
            .select()
            .from("time_extensions")
            .filter(|q| {
                q.for_all([
                    q.field("transaction_id").eq(transaction_id),
                    q.field("student_nim").eq(student_nim),
                ])
            })
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch student time extensions: {}", e))
    }
}
