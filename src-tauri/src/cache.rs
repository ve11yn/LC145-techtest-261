use redis::aio::Connection;
use redis::AsyncCommands;
use std::sync::Arc;

// redis cache wrapper
#[derive(Clone)]
pub struct Cache {
    conn: Arc<tokio::sync::Mutex<Connection>>,
}

impl Cache {
    // initialize redis cache connection
    pub async fn new(redis_url: &str) -> Result<Self, String> {
        let client = redis::Client::open(redis_url)
            .map_err(|e| format!("Failed to create Redis client: {}", e))?;
        let conn = client
            .get_async_connection()
            .await
            .map_err(|e| format!("Failed to connect to Redis: {}", e))?;

        Ok(Cache {
            conn: Arc::new(tokio::sync::Mutex::new(conn)),
        })
    }

    pub async fn health_check(&self) -> Result<bool, String> {
        let mut conn = self.conn.lock().await;
        redis::cmd("PING")
            .query_async::<_, String>(&mut *conn)
            .await
            .map(|response| response == "PONG")
            .map_err(|e| format!("Redis health check failed: {}", e))
    }

    // set value for ttl (time to live)
    pub async fn set(
        &self,
        key: &str,
        value: &str,
        ttl_seconds: Option<usize>,
    ) -> Result<(), String> {
        let mut conn = self.conn.lock().await;

        match ttl_seconds {
            Some(ttl) => {
                let ttl_u64 = ttl as u64;
                conn.set_ex::<_, _, ()>(key, value, ttl_u64)
                    .await
                    .map_err(|e| format!("Failed to set key: {}", e))?;
            }
            None => {
                conn.set::<_, _, ()>(key, value)
                    .await
                    .map_err(|e| format!("Failed to set key: {}", e))?;
            }
        }
        Ok(())
    }

    pub async fn get(&self, key: &str) -> Result<Option<String>, String> {
        let mut conn = self.conn.lock().await;
        conn.get(key)
            .await
            .map_err(|e| format!("Failed to get key: {}", e))
    }

    pub async fn delete(&self, key: &str) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        conn.del(key)
            .await
            .map_err(|e| format!("Failed to delete key: {}", e))
    }

    pub async fn delete_many(&self, keys: &[&str]) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        conn.del(keys)
            .await
            .map_err(|e| format!("Failed to delete keys: {}", e))
    }

    pub async fn clear_all(&self) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        redis::cmd("FLUSHDB")
            .query_async::<_, ()>(&mut *conn)
            .await
            .map_err(|e| format!("Failed to clear cache: {}", e))
    }

    pub async fn get_with_ttl(&self, key: &str) -> Result<Option<(String, i64)>, String> {
        let mut conn = self.conn.lock().await;

        let value: Option<String> = conn
            .get(key)
            .await
            .map_err(|e| format!("Failed to get key: {}", e))?;

        match value {
            Some(v) => {
                let ttl: i64 = conn
                    .ttl(key)
                    .await
                    .map_err(|e| format!("Failed to get TTL: {}", e))?;
                Ok(Some((v, ttl)))
            }
            None => Ok(None),
        }
    }

    pub async fn set_many(
        &self,
        pairs: &[(&str, &str)],
        ttl_seconds: Option<usize>,
    ) -> Result<(), String> {
        let mut conn = self.conn.lock().await;
        let mut pipe = redis::pipe();

        for (key, value) in pairs {
            match ttl_seconds {
                Some(ttl) => {
                    let ttl_u64 = ttl as u64;
                    pipe.set_ex(key, value, ttl_u64);
                }
                None => {
                    pipe.set(key, value);
                }
            }
        }

        pipe.query_async::<_, ()>(&mut *conn)
            .await
            .map_err(|e| format!("Failed to set multiple keys: {}", e))
    }

    pub async fn get_many(&self, keys: &[&str]) -> Result<Vec<Option<String>>, String> {
        let mut conn = self.conn.lock().await;
        conn.get(keys)
            .await
            .map_err(|e| format!("Failed to get multiple keys: {}", e))
    }

    pub fn key(parts: &[&str]) -> String {
        parts.join("::")
    }
}

pub struct CacheKeys;
impl CacheKeys {
    pub fn all_enrollments() -> String {
        Cache::key(&["enrollments", "all"])
    }
    pub fn enrollment_by_nim(nim: &str) -> String {
        Cache::key(&["enrollments", "nim", nim])
    }
    pub fn enrollment_by_subject(subject_code: &str) -> String {
        Cache::key(&["enrollments", "subject", subject_code])
    }
    pub fn all_users() -> String {
        Cache::key(&["users", "all"])
    }
    pub fn user_by_nim(nim: &str) -> String {
        Cache::key(&["users", "nim", nim])
    }
    pub fn user_by_initial(initial: &str) -> String {
        Cache::key(&["users", "initial", initial])
    }
    pub fn user_by_role(role: &str) -> String {
        Cache::key(&["users", "role", role])
    }
    pub fn all_rooms() -> String {
        Cache::key(&["rooms", "all"])
    }
    pub fn room_by_number(room_number: &str) -> String {
        Cache::key(&["rooms", "number", room_number])
    }
    pub fn room_by_capacity(capacity: i32) -> String {
        Cache::key(&["rooms", "capacity", &capacity.to_string()])
    }
    pub fn all_subjects() -> String {
        Cache::key(&["subjects", "all"])
    }
    pub fn subject_by_code(subject_code: &str) -> String {
        Cache::key(&["subjects", "code", subject_code])
    }
    pub fn subject_by_name(subject_name: &str) -> String {
        Cache::key(&["subjects", "name", subject_name])
    }
    pub fn students_by_class_subject(class_code: &str, subject_code: &str) -> String {
        Cache::key(&["students", class_code, subject_code])
    }
    pub fn exam_transaction(transaction_id: &str) -> String {
        Cache::key(&["transaction", transaction_id])
    }
    pub fn all_exam_transactions() -> String {
        Cache::key(&["transactions", "all"])
    }
    pub fn transaction_details(transaction_id: &str) -> String {
        Cache::key(&["transaction", transaction_id, "details"])
    }
    pub fn student_exam_schedule(nim: &str) -> String {
        Cache::key(&["student", nim, "schedule"])
    }
    pub fn proctor_schedule(initial: &str) -> String {
        Cache::key(&["proctor", initial, "schedule"])
    }
    pub fn classroom_reference() -> String {
        Cache::key(&["classrooms", "reference"])
    }
}

pub struct CacheTTL;
impl CacheTTL {
    pub const API_DATA: usize = 3600;
    pub const USER_DATA: usize = 1800;
    pub const TRANSACTION_DATA: usize = 600;
    pub const SCHEDULE_DATA: usize = 900;
    pub const QUICK_CACHE: usize = 300;
}
