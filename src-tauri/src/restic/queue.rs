use std::sync::Arc;
use tokio::sync::Mutex;

/// Serializes mutating Restic operations (`backup`, `forget`, `prune`, `init`, `unlock`, `restore`)
/// so concurrent triggers never collide on Restic repository locks.
#[derive(Clone, Default)]
pub struct RepoJobQueue {
    lock: Arc<Mutex<()>>,
}

impl RepoJobQueue {
    pub fn new() -> Self {
        Self {
            lock: Arc::new(Mutex::new(())),
        }
    }

    pub async fn run_exclusive<F, Fut, T>(&self, job: F) -> T
    where
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = T>,
    {
        let _guard = self.lock.lock().await;
        job().await
    }
}
