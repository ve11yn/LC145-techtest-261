use std::sync::Arc;

use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use chrono::{DateTime, Utc};
use rand_core::OsRng;
use serde_json::{json, Value};
use tauri::State;
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::models::{UserInternal, UserPublic};
use crate::DB;

pub struct AuthState {
    session: Arc<RwLock<Option<AuthSession>>>,
}

impl Default for AuthState {
    fn default() -> Self {
        Self {
            session: Arc::new(RwLock::new(None)),
        }
    }
}

impl AuthState {
    pub async fn set_session(&self, new_session: Option<AuthSession>) {
        let mut guard = self.session.write().await;
        *guard = new_session;
    }

    pub async fn get_session(&self) -> Option<AuthSession> {
        self.session.read().await.clone()
    }
}

#[derive(Clone)]
pub struct AuthSession {
    pub token: String,
    pub user: UserInternal,
    pub issued_at: DateTime<Utc>,
}

pub fn hash_password(password: &str) -> Result<(String, String), String> {
    if password.trim().is_empty() {
        return Err("Password cannot be empty".into());
    }

    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    let password_hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| format!("Failed to hash password: {}", e))?
        .to_string();

    Ok((password_hash, salt.to_string()))
}

pub fn verify_password(
    password: &str,
    expected_hash: &str,
    expected_salt: &str,
) -> Result<bool, String> {
    let parsed_hash =
        PasswordHash::new(expected_hash).map_err(|e| format!("Invalid password hash: {}", e))?;

    let salt_matches = parsed_hash
        .salt
        .map(|salt| salt.as_str() == expected_salt)
        .unwrap_or(false);

    if !salt_matches {
        return Ok(false);
    }

    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .is_ok())
}

fn normalize_username(username: &str) -> String {
    username.trim().to_ascii_uppercase()
}

fn is_student_username(username: &str) -> bool {
    username.chars().all(|c| c.is_ascii_digit())
}

async fn get_user_for_login(username: &str) -> Result<UserInternal, String> {
    let db_guard = DB.lock().await;
    let database = db_guard
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    let trimmed = username.trim();
    if trimmed.is_empty() {
        return Err("Username is required".into());
    }

    let user = if is_student_username(trimmed) {
        database.get_user_by_nim(trimmed).await?
    } else {
        let normalized = normalize_username(trimmed);
        database.get_user_by_initial(&normalized).await?
    };

    user.ok_or_else(|| "User not found".to_string())
}

#[tauri::command]
pub async fn login(
    state: State<'_, AuthState>,
    username: String,
    password: String,
) -> Result<Value, String> {
    if username.trim().is_empty() || password.trim().is_empty() {
        return Err("All fields must be filled".into());
    }

    let user = get_user_for_login(&username).await?;
    let password_valid = verify_password(&password, &user.password_hash, &user.password_salt)?;

    if !password_valid {
        return Err("Invalid username or password".into());
    }

    let session = AuthSession {
        token: Uuid::new_v4().to_string(),
        user: user.clone(),
        issued_at: Utc::now(),
    };

    state.set_session(Some(session.clone())).await;

    Ok(json!({
        "token": session.token,
        "user": UserPublic::from(&session.user)
    }))
}

#[tauri::command]
pub async fn logout(state: State<'_, AuthState>) -> Result<Value, String> {
    state.set_session(None).await;
    Ok(json!({"status": "logged_out"}))
}

#[tauri::command]
pub async fn current_session(state: State<'_, AuthState>) -> Result<Value, String> {
    match state.get_session().await {
        Some(session) => Ok(json!({
            "token": session.token,
            "user": UserPublic::from(&session.user)
        })),
        None => Err("No active session".into()),
    }
}

#[tauri::command]
pub async fn change_password(
    state: State<'_, AuthState>,
    old_password: String,
    new_password: String,
    confirm_password: String,
) -> Result<Value, String> {
    if old_password.trim().is_empty()
        || new_password.trim().is_empty()
        || confirm_password.trim().is_empty()
    {
        return Err("All fields must be filled".into());
    }

    if new_password != confirm_password {
        return Err("Confirmation password must match".into());
    }

    if old_password == new_password {
        return Err("New password must be different from old password".into());
    }

    let session = state
        .get_session()
        .await
        .ok_or_else(|| "User must be logged in".to_string())?;

    if !verify_password(
        &old_password,
        &session.user.password_hash,
        &session.user.password_salt,
    )? {
        return Err("Old password does not match".into());
    }

    let (new_hash, new_salt) = hash_password(&new_password)?;

    let db_guard = DB.lock().await;
    let database = db_guard
        .as_ref()
        .ok_or_else(|| "Database not initialized".to_string())?;

    database
        .update_user_password(&session.user.id, &new_hash, &new_salt)
        .await?;

    let mut updated_user = session.user.clone();
    updated_user.password_hash = new_hash;
    updated_user.password_salt = new_salt;

    let updated_session = AuthSession {
        token: session.token,
        user: updated_user,
        issued_at: session.issued_at,
    };

    state.set_session(Some(updated_session)).await;

    Ok(json!({"status": "password_updated"}))
}
