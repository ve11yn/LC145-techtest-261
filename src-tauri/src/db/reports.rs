use super::Database;
use crate::models::CheatingReport;
use serde_json::Value;

impl Database {
    pub async fn report_cheating(&self, report: &CheatingReport) -> Result<String, String> {
        self.db
            .fluent()
            .insert()
            .into("cheating_reports")
            .document_id(&report.id)
            .object(report)
            .execute::<Value>()
            .await
            .map(|_| report.id.clone())
            .map_err(|e| format!("Failed to report cheating: {}", e))
    }

    pub async fn get_cheating_reports(
        &self,
        transaction_id: &str,
    ) -> Result<Vec<CheatingReport>, String> {
        self.db
            .fluent()
            .select()
            .from("cheating_reports")
            .filter(|q| q.field("transaction_id").eq(transaction_id))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch cheating reports: {}", e))
    }

    pub async fn get_student_cheating_reports(
        &self,
        transaction_id: &str,
        student_nim: &str,
    ) -> Result<Vec<CheatingReport>, String> {
        self.db
            .fluent()
            .select()
            .from("cheating_reports")
            .filter(|q| {
                q.for_all([
                    q.field("transaction_id").eq(transaction_id),
                    q.field("student_nim").eq(student_nim),
                ])
            })
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch student cheating reports: {}", e))
    }

    pub async fn get_all_cheating_reports(&self) -> Result<Vec<CheatingReport>, String> {
        self.db
            .fluent()
            .select()
            .from("cheating_reports")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch cheating reports: {}", e))
    }
}
