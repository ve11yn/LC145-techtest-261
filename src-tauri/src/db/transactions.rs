use super::Database;
use crate::models::{ExamTransaction, TransactionStatus};
use chrono::Utc;
use serde_json::Value;

impl Database {
    pub async fn create_exam_transaction(
        &self,
        transaction: &ExamTransaction,
    ) -> Result<String, String> {
        self.db
            .fluent()
            .insert()
            .into("exam_transactions")
            .document_id(&transaction.id)
            .object(transaction)
            .execute::<Value>()
            .await
            .map(|_| transaction.id.clone())
            .map_err(|e| format!("Failed to create exam transaction: {}", e))
    }

    pub async fn get_all_exam_transactions(&self) -> Result<Vec<ExamTransaction>, String> {
        self.db
            .fluent()
            .select()
            .from("exam_transactions")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch exam transactions: {}", e))
    }

    pub async fn get_exam_transaction(
        &self,
        transaction_id: &str,
    ) -> Result<Option<ExamTransaction>, String> {
        self.db
            .fluent()
            .select()
            .by_id_in("exam_transactions")
            .obj()
            .one(transaction_id)
            .await
            .map_err(|e| format!("Failed to fetch exam transaction: {}", e))
    }

    pub async fn update_transaction_status(
        &self,
        transaction_id: &str,
        status: &TransactionStatus,
    ) -> Result<(), String> {
        self.db
            .fluent()
            .update()
            .fields(["status", "updated_at"])
            .in_col("exam_transactions")
            .document_id(transaction_id)
            .object(&serde_json::json!({
                "status": status,
                "updated_at": Utc::now()
            }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update transaction status: {}", e))
    }

    pub async fn delete_exam_transaction(&self, transaction_id: &str) -> Result<(), String> {
        self.db
            .fluent()
            .delete()
            .from("exam_transactions")
            .document_id(transaction_id)
            .execute()
            .await
            .map_err(|e| format!("Failed to delete transaction: {}", e))?;

        let assignments = self
            .get_seat_assignments_by_transaction(transaction_id)
            .await?;
        for assignment in assignments {
            self.db
                .fluent()
                .delete()
                .from("student_seat_assignments")
                .document_id(&assignment.id)
                .execute()
                .await
                .map_err(|e| format!("Failed to delete seat assignment: {}", e))?;
        }

        Ok(())
    }
}
