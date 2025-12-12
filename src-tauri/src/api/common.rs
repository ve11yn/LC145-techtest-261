use crate::cache::Cache;
use crate::CACHE;
use reqwest::Client;
use serde_json::json;

pub(crate) async fn cache_instance() -> Option<Cache> {
    CACHE.lock().await.clone()
}

pub(crate) async fn execute_graphql(query: &str, token: Option<&str>) -> Result<String, String> {
    let client = Client::new();
    let mut request = client
        .post("https://academic-slc.apps.binus.ac.id/Technical-Test-241/query")
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .json(&json!({"query": query}));

    if let Some(token) = token {
        request = request.header("Authorization", format!("Bearer {}", token));
    }

    let res = request.send().await.map_err(|e| e.to_string())?;
    res.text().await.map_err(|e| e.to_string())
}

pub(crate) async fn fetch_with_cache(
    cache_key: Option<String>,
    query: String,
    ttl_seconds: Option<usize>,
) -> Result<String, String> {
    let cache = cache_instance().await;

    if let (Some(cache_ref), Some(key)) = (cache.as_ref(), cache_key.as_ref()) {
        if let Ok(Some(cached)) = cache_ref.get(key).await {
            return Ok(cached);
        }
    }

    let response = execute_graphql(&query, None).await?;

    serde_json::from_str::<serde_json::Value>(&response)
        .map_err(|e| format!("Invalid GraphQL response: {}", e))?;

    if let (Some(cache_ref), Some(key)) = (cache.as_ref(), cache_key.as_ref()) {
        let _ = cache_ref.set(key, &response, ttl_seconds).await;
    }

    Ok(response)
}
