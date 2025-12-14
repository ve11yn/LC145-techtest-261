use super::Database;
use crate::models::{AssistantScope, Enrollment, Room, Subject, UserInternal, UserRole};
use serde_json::{json, Value};

// USERS
impl Database {
    pub async fn get_all_users(&self) -> Result<Vec<UserInternal>, String> {
        self.db
            .fluent()
            .select()
            .from("users")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch users: {}", e))
    }

    pub async fn get_user_by_id(&self, user_id: &str) -> Result<Option<UserInternal>, String> {
        self.db
            .fluent()
            .select()
            .by_id_in("users")
            .obj()
            .one(user_id)
            .await
            .map_err(|e| format!("Failed to fetch user: {}", e))
    }

    pub async fn get_user_by_nim(&self, nim: &str) -> Result<Option<UserInternal>, String> {
        self.db
            .fluent()
            .select()
            .from("users")
            .filter(|q| q.field("nim").eq(nim))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch user by NIM: {}", e))
            .map(|mut docs| docs.pop())
    }

    pub async fn get_user_by_initial(&self, initial: &str) -> Result<Option<UserInternal>, String> {
        self.db
            .fluent()
            .select()
            .from("users")
            .filter(|q| q.field("initial").eq(initial))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch user by initial: {}", e))
            .map(|mut docs| docs.pop())
    }

    pub async fn get_user_by_bn_number(
        &self,
        bn_number: &str,
    ) -> Result<Option<UserInternal>, String> {
        self.db
            .fluent()
            .select()
            .from("users")
            .filter(|q| q.field("bn_number").eq(bn_number))
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch user by BN number: {}", e))
            .map(|mut docs| docs.pop())
    }

    pub async fn update_user_password(
        &self,
        user_id: &str,
        new_hash: &str,
        new_salt: &str,
    ) -> Result<(), String> {
        self.db
            .fluent()
            .update()
            .fields(["password_hash", "password_salt"])
            .in_col("users")
            .document_id(user_id)
            .object(&serde_json::json!({
                "password_hash": new_hash,
                "password_salt": new_salt,
            }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update user password: {}", e))
    }

    pub async fn update_user_role(&self, user_id: &str, role: &UserRole) -> Result<(), String> {
        self.db
            .fluent()
            .update()
            .fields(["role"])
            .in_col("users")
            .document_id(user_id)
            .object(&serde_json::json!({ "role": role }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update user role: {}", e))
    }

    pub async fn update_assistant_scopes(
        &self,
        user_id: &str,
        scopes: &[AssistantScope],
    ) -> Result<(), String> {
        let scope_values: Vec<String> = scopes
            .iter()
            .map(|scope| scope.as_str().to_string())
            .collect();

        self.db
            .fluent()
            .update()
            .fields(["assistant_scopes"])
            .in_col("users")
            .document_id(user_id)
            .object(&json!({ "assistant_scopes": scope_values }))
            .execute::<Value>()
            .await
            .map(|_| ())
            .map_err(|e| format!("Failed to update assistant scopes: {}", e))
    }

    pub async fn upsert_user(&self, user: &UserInternal) -> Result<(), String> {
        self.upsert_document("users", &user.id, user).await
    }
}

// SUBJECTS
impl Database {
    pub async fn get_all_subjects(&self) -> Result<Vec<Subject>, String> {
        self.db
            .fluent()
            .select()
            .from("subjects")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch subjects: {}", e))
    }

    pub async fn get_subject_by_code(&self, code: &str) -> Result<Option<Subject>, String> {
        self.db
            .fluent()
            .select()
            .by_id_in("subjects")
            .obj()
            .one(code)
            .await
            .map_err(|e| format!("Failed to fetch subject: {}", e))
    }

    pub async fn upsert_subject(&self, subject: &Subject) -> Result<(), String> {
        self.upsert_document("subjects", &subject.code, subject)
            .await
    }
}

// ROOMS
impl Database {
    pub async fn get_all_rooms(&self) -> Result<Vec<Room>, String> {
        self.db
            .fluent()
            .select()
            .from("rooms")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch rooms: {}", e))
    }

    pub async fn get_room_by_id(&self, room_id: &str) -> Result<Option<Room>, String> {
        self.db
            .fluent()
            .select()
            .by_id_in("rooms")
            .obj()
            .one(room_id)
            .await
            .map_err(|e| format!("Failed to fetch room: {}", e))
    }

    pub async fn upsert_room(&self, room: &Room) -> Result<(), String> {
        self.upsert_document("rooms", &room.id, room).await
    }
}

// ENROLLMENTS
impl Database {
    pub async fn upsert_enrollment(&self, enrollment: &Enrollment) -> Result<(), String> {
        self.upsert_document("enrollments", &enrollment.id, enrollment)
            .await
    }

    pub async fn get_all_enrollments(&self) -> Result<Vec<Enrollment>, String> {
        self.db
            .fluent()
            .select()
            .from("enrollments")
            .obj()
            .query()
            .await
            .map_err(|e| format!("Failed to fetch enrollments: {}", e))
    }
}
