use crate::cache::{CacheKeys, CacheTTL};

use super::common::fetch_with_cache;

#[tauri::command]
pub async fn fetch_rooms() -> Result<String, String> {
    let query = r#"
        query {
            getAllRoom {
                room_number
                room_capacity
                campus
            }
        }
    "#
    .to_string();

    fetch_with_cache(
        Some(CacheKeys::all_rooms()),
        query,
        Some(CacheTTL::API_DATA),
    )
    .await
}

#[tauri::command]
pub async fn fetch_room_by_number(room_number: String) -> Result<String, String> {
    let cache_key = CacheKeys::room_by_number(&room_number);
    let query = format!(
        r#"
        query {{
            getRoomByNumber (room_number: "{}") {{
                room_number
                room_capacity
                campus
            }}
        }}
    "#,
        room_number
    );

    fetch_with_cache(Some(cache_key), query, Some(CacheTTL::API_DATA)).await
}

#[tauri::command]
pub async fn fetch_room_by_capacity(room_capacity: i32) -> Result<String, String> {
    let query = format!(
        r#"
        query {{
            getRoomByCapacity (room_capacity: {}) {{
                room_number
                room_capacity
                campus
            }}
        }}
    "#,
        room_capacity
    );

    fetch_with_cache(
        Some(CacheKeys::room_by_capacity(room_capacity)),
        query,
        Some(CacheTTL::API_DATA),
    )
    .await
}
