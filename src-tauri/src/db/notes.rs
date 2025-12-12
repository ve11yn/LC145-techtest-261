use super::Database;
use crate::models::TransactionNote;
use serde_json::Value;

impl Database {
    pub async fn add_transaction_note(&self, note: &TransactionNote) -> Result<String, String> {
        self.db
            .fluent()
            .insert()
            .into("transaction_notes")
            .document_id(&note.id)
            .object(note)
            .execute::<Value>()
            .await
            .map(|_| note.id.clone())
            .map_err(|e| format!("Failed to add transaction note: {}", e))
    }

    pub async fn get_transaction_notes(
        &self,
        transaction_id: &str,
    ) -> Result<Vec<TransactionNote>, String> {
        self.db
            .fluent()
            .select()
            .from("transaction_notes")
            .filter(|q| q.field("transaction_id").eq(transaction_id))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch transaction notes: {}", e))
    }
}
