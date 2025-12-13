use super::Database;
use crate::models::{StudentSeatAssignment, SubmissionStatus};
use chrono::Utc;
use serde_json::Value;

impl Database {
    pub async fn create_seat_assignment(
        &self,
        assignment: &StudentSeatAssignment,
    ) -> Result<String, String> {
        self.db
            .fluent()
            .insert()
            .into("student_seat_assignments")
            .document_id(&assignment.id)
            .object(assignment)
            .execute::<Value>()
            .await
            .map(|_| assignment.id.clone())
            .map_err(|e| format!("Failed to create seat assignment: {}", e))
    }

    pub async fn get_seat_assignments_by_transaction(
        &self,
        transaction_id: &str,
    ) -> Result<Vec<StudentSeatAssignment>, String> {
        self.db
            .fluent()
            .select()
            .from("student_seat_assignments")
            .filter(|q| q.field("transaction_id").eq(transaction_id))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch seat assignments: {}", e))
    }

    pub async fn get_seat_assignment(
        &self,
        transaction_id: &str,
        student_nim: &str,
    ) -> Result<Option<StudentSeatAssignment>, String> {
        self.db
            .fluent()
            .select()
            .from("student_seat_assignments")
            .filter(|q| {
                q.for_all([
                    q.field("transaction_id").eq(transaction_id),
                    q.field("student_nim").eq(student_nim),
                ])
            })
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch seat assignment: {}", e))
            .map(|mut docs| docs.pop())
    }

    pub async fn get_seat_assignment_by_seat(
        &self,
        transaction_id: &str,
        seat_number: i32,
    ) -> Result<Option<StudentSeatAssignment>, String> {
        self.db
            .fluent()
            .select()
            .from("student_seat_assignments")
            .filter(|q| {
                q.for_all([
                    q.field("transaction_id").eq(transaction_id),
                    q.field("seat_number").eq(seat_number),
                ])
            })
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch seat assignment by seat: {}", e))
            .map(|mut docs| docs.pop())
    }

    pub async fn update_submission_status(
        &self,
        assignment_id: &str,
        status: &SubmissionStatus,
        answer_file_url: Option<String>,
    ) -> Result<(), String> {
        let mut data = serde_json::json!({
            "submission_status": status,
        });

        if let Some(url) = answer_file_url {
            data["answer_file_url"] = Value::String(url);
        }

        self.db
            .fluent()
            .update()
            .in_col("student_seat_assignments")
            .document_id(assignment_id)
            .object(&data)
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update submission status: {}", e))
    }

    pub async fn finalize_submission(&self, assignment_id: &str) -> Result<(), String> {
        self.db
            .fluent()
            .update()
            .in_col("student_seat_assignments")
            .document_id(assignment_id)
            .object(&serde_json::json!({
                "submission_status": SubmissionStatus::Finalized,
                "finalized_at": Utc::now()
            }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to finalize submission: {}", e))
    }

    pub async fn update_seat_number(
        &self,
        assignment_id: &str,
        new_seat_number: i32,
    ) -> Result<(), String> {
        self.db
            .fluent()
            .update()
            .in_col("student_seat_assignments")
            .document_id(assignment_id)
            .object(&serde_json::json!({ "seat_number": new_seat_number }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update seat number: {}", e))
    }

    pub async fn create_batch_seat_assignments(
        &self,
        assignments: Vec<StudentSeatAssignment>,
    ) -> Result<Vec<String>, String> {
        let mut ids = Vec::new();
        for assignment in assignments {
            let id = self.create_seat_assignment(&assignment).await?;
            ids.push(id);
        }
        Ok(ids)
    }
}
