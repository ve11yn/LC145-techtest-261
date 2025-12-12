use super::Database;
use serde::{de::DeserializeOwned, Serialize};
use serde_json::Value;

impl Database {
    pub(crate) async fn upsert_document<T>(
        &self,
        collection: &str,
        doc_id: &str,
        data: &T,
    ) -> Result<(), String>
    where
        T: Serialize + DeserializeOwned + Send + Sync,
    {
        match self
            .db
            .fluent()
            .insert()
            .into(collection)
            .document_id(doc_id)
            .object(data)
            .execute::<Value>()
            .await
        {
            Ok(_) => Ok(()),
            Err(insert_err) => {
                let message = insert_err.to_string();
                if message.contains("ALREADY_EXISTS") {
                    self.db
                        .fluent()
                        .delete()
                        .from(collection)
                        .document_id(doc_id)
                        .execute()
                        .await
                        .map_err(|e| {
                            format!("Failed to delete existing {} record: {}", collection, e)
                        })?;

                    self.db
                        .fluent()
                        .insert()
                        .into(collection)
                        .document_id(doc_id)
                        .object(data)
                        .execute::<Value>()
                        .await
                        .map(|_| ())
                        .map_err(|e| format!("Failed to replace {} record: {}", collection, e))
                } else {
                    Err(format!(
                        "Failed to insert {} record: {}",
                        collection, message
                    ))
                }
            }
        }
    }
}
