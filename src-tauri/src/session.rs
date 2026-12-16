use crate::{background, files, Access, FileError, FileResult};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewWindow};
use tempfile::Builder;

const MAX_SESSION_BYTES: u64 = 128 * 1024 * 1024;

pub struct SessionState {
    disk: Mutex<()>,
    pub exit_allowed: AtomicBool,
    started: Instant,
    ready_ms: Mutex<Option<f64>>,
}

impl SessionState {
    pub fn new() -> Self {
        Self {
            disk: Mutex::new(()),
            exit_allowed: AtomicBool::new(false),
            started: Instant::now(),
            ready_ms: Mutex::new(None),
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedTab {
    path: Option<PathBuf>,
    name: String,
    format: files::Format,
    saved_format: files::Format,
    language: String,
    auto_language: bool,
    revision: Option<String>,
    text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text_escaped: Option<bool>,
    dirty: bool,
    anchor: usize,
    head: usize,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    version: u8,
    tabs: Vec<SavedTab>,
    primary: usize,
    secondary: Option<usize>,
    active_secondary: bool,
    split: Option<String>,
    root: Option<PathBuf>,
    recent: Vec<PathBuf>,
    explorer: bool,
    explorer_width: u16,
}

#[derive(Serialize, Deserialize)]
struct Geometry {
    x: i32,
    y: i32,
    width: f64,
    height: f64,
    maximized: bool,
}

#[derive(Serialize)]
pub struct Restore {
    session: Option<Session>,
    warning: Option<String>,
}

struct Storage {
    primary: PathBuf,
    alternate: PathBuf,
}

impl Storage {
    fn for_app(app: &AppHandle) -> FileResult<Self> {
        if let Some(primary) = std::env::var_os("LAZYFUSEN_DATA_DIR")
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())
        {
            return Ok(Self {
                alternate: primary.join("recovery"),
                primary,
            });
        }
        let primary = app
            .path()
            .app_local_data_dir()
            .map_err(|error| FileError::new("session", error.to_string()))?;
        let alternate = if cfg!(windows) {
            primary.with_file_name("com.lazyfusen.editor-recovery")
        } else {
            primary.join("recovery")
        };
        Ok(Self { primary, alternate })
    }

    // Keep using the alternate once it contains a session. A previously locked
    // primary can become readable again, but it no longer holds the latest edits.
    fn active(&self) -> FileResult<&Path> {
        if self.alternate.join("session.json").try_exists()? {
            Ok(&self.alternate)
        } else {
            Ok(&self.primary)
        }
    }

    fn write_session(&self, data: &Session) -> FileResult<&Path> {
        let directory = self.active()?;
        match save_json(directory, "session.json", data) {
            Ok(()) => Ok(directory),
            Err(error) if error.kind == "locked" && directory == self.primary => {
                save_json(&self.alternate, "session.json", data)?;
                Ok(&self.alternate)
            }
            Err(error) => Err(error),
        }
    }
}

fn locked(error: &io::Error) -> bool {
    error.kind() == io::ErrorKind::PermissionDenied
        || cfg!(windows) && matches!(error.raw_os_error(), Some(32 | 33))
}

fn retry_locked<T>(mut action: impl FnMut() -> io::Result<T>) -> io::Result<T> {
    for delay in [30, 100] {
        match action() {
            Err(error) if locked(&error) => {
                std::thread::sleep(std::time::Duration::from_millis(delay))
            }
            result => return result,
        }
    }
    action()
}

fn save_json<T: Serialize>(directory: &Path, name: &str, data: &T) -> FileResult<()> {
    let bytes =
        serde_json::to_vec(data).map_err(|error| FileError::new("session", error.to_string()))?;
    if bytes.len() as u64 > MAX_SESSION_BYTES {
        return Err(FileError::new(
            "session",
            "復元用バックアップが128 MiBを超えました。タブを個別に保存してください",
        ));
    }
    let path = directory.join(name);
    let describe = |error: io::Error| {
        FileError::new(
            if locked(&error) { "locked" } else { "io" },
            format!("{} — {error}", path.display()),
        )
    };
    retry_locked(|| fs::create_dir_all(directory)).map_err(describe)?;
    let mut temporary = retry_locked(|| {
        Builder::new()
            .prefix("lazyfusen-")
            .suffix(".json")
            .tempfile_in(directory)
    })
    .map_err(describe)?;
    temporary.write_all(&bytes).map_err(describe)?;
    temporary.as_file().sync_all().map_err(describe)?;
    // Close the writer before Windows attempts the atomic replacement. Keep
    // the same fully flushed temporary file across transient sharing failures.
    let mut pending = Some(temporary.into_temp_path());
    retry_locked(|| {
        pending.take().unwrap().persist(&path).map_err(|error| {
            pending = Some(error.path);
            error.error
        })
    })
    .map_err(describe)
}

fn recover(directory: &Path) -> FileResult<Restore> {
    let path = directory.join("session.json");
    let bytes = match files::read_bytes(&path, MAX_SESSION_BYTES) {
        Ok(bytes) => bytes,
        Err(error) if error.kind == "missing" => {
            return Ok(Restore {
                session: None,
                warning: None,
            })
        }
        Err(error) => return Err(error),
    };
    if let Ok(session) = serde_json::from_slice::<Session>(&bytes) {
        if session.version == 1 {
            return Ok(Restore {
                session: Some(session),
                warning: None,
            });
        }
    }
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let backup = directory.join(format!("session-unreadable-{time}.json"));
    fs::rename(path, &backup)?;
    Ok(Restore {
        session: None,
        warning: Some(format!(
            "セッションを読み込めませんでした。元のデータは {} に保存しました",
            backup.display()
        )),
    })
}

fn remember_path(access: &Access, path: &Path, directory: bool) -> bool {
    if !path.is_absolute()
        || path
            .components()
            .any(|part| matches!(part, std::path::Component::ParentDir))
    {
        return false;
    }
    if let Ok(resolved) = files::resolved_path(path) {
        if path != resolved {
            return false;
        }
    } else if path.exists() {
        return false;
    }
    let list = if directory {
        &access.folders
    } else {
        &access.files
    };
    let mut list = list.lock().unwrap();
    if !list.contains(&path.to_path_buf()) {
        list.push(path.to_path_buf());
    }
    true
}

fn restore_access(session: &mut Session, access: &Access) -> bool {
    let unavailable_root = session
        .root
        .as_ref()
        .is_some_and(|path| !path.is_dir() || !remember_path(access, path, true));
    if unavailable_root {
        session.root = None;
    }
    session
        .recent
        .retain(|path| remember_path(access, path, false));
    for tab in &mut session.tabs {
        if tab
            .path
            .as_ref()
            .is_some_and(|path| !remember_path(access, path, false))
        {
            tab.path = None;
        }
    }
    unavailable_root
}

#[tauri::command]
pub async fn load_session(app: AppHandle) -> FileResult<Restore> {
    background(move || {
        let state = app.state::<SessionState>();
        let _disk = state.disk.lock().unwrap();
        let storage = Storage::for_app(&app)?;
        let mut recovered = recover(storage.active()?)?;
        if let Some(session) = &mut recovered.session {
            let access = app.state::<Access>();
            if restore_access(session, &access) {
                recovered.warning = Some(
                    "前回のフォルダが見つかりません。エクスプローラーで開き直してください。".into(),
                );
            }
        }
        Ok(recovered)
    })
    .await
}

#[tauri::command]
pub async fn save_session(app: AppHandle, session: Session) -> FileResult<Option<String>> {
    background(move || {
        let access = app.state::<Access>();
        let paths = session
            .root
            .iter()
            .chain(session.recent.iter())
            .chain(session.tabs.iter().filter_map(|tab| tab.path.as_ref()));
        if session.version != 1 || paths.into_iter().any(|path| !access.permits(path)) {
            return Err(FileError::new(
                "denied",
                "セッションに許可されていないパスがあります",
            ));
        }
        let state = app.state::<SessionState>();
        let _disk = state.disk.lock().unwrap();
        let storage = Storage::for_app(&app)?;
        let geometry = app
            .get_webview_window("main")
            .as_ref()
            .and_then(current_geometry);
        save_backup(&storage, &session, geometry.as_ref())
    })
    .await
}

fn save_backup(
    storage: &Storage,
    session: &Session,
    geometry: Option<&Geometry>,
) -> FileResult<Option<String>> {
    let directory = storage.write_session(session)?;
    if let Some(geometry) = geometry {
        if let Err(error) = save_json(directory, "window.json", geometry) {
            return Ok(Some(format!(
                "メモは保護されましたがウィンドウ位置を保存できませんでした。 {}",
                error.message
            )));
        }
    }
    Ok((directory == storage.alternate).then(|| {
        format!(
            "復元用バックアップは予備の保存先を使用しています。 {}",
            directory.display()
        )
    }))
}

fn current_geometry(window: &WebviewWindow) -> Option<Geometry> {
    let position = window.outer_position().ok()?;
    let size = window
        .inner_size()
        .ok()?
        .to_logical::<f64>(window.scale_factor().ok()?);
    Some(Geometry {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
        maximized: window.is_maximized().unwrap_or(false),
    })
}

pub fn restore_window(app: &AppHandle, window: &WebviewWindow) {
    let geometry = Storage::for_app(app)
        .ok()
        .and_then(|storage| {
            files::read_bytes(&storage.active().ok()?.join("window.json"), 4096).ok()
        })
        .and_then(|bytes| serde_json::from_slice::<Geometry>(&bytes).ok());
    if let Some(geometry) = geometry {
        let on_screen = window
            .monitor_from_point(geometry.x as f64 + 40.0, geometry.y as f64 + 25.0)
            .ok()
            .flatten()
            .is_some();
        if on_screen {
            let _ = window.set_position(PhysicalPosition::new(geometry.x, geometry.y));
        }
        let window_config = app
            .config()
            .app
            .windows
            .iter()
            .find(|config| config.label == window.label());
        let min_width = window_config
            .and_then(|config| config.min_width)
            .unwrap_or_default();
        let min_height = window_config
            .and_then(|config| config.min_height)
            .unwrap_or_default();
        let _ = window.set_size(LogicalSize::new(
            geometry.width.min(4000.0).max(min_width),
            geometry.height.min(3000.0).max(min_height),
        ));
        if geometry.maximized {
            let _ = window.maximize();
        }
    }
}

#[tauri::command]
pub fn app_ready(app: AppHandle) {
    let state = app.state::<SessionState>();
    let mut ready = state.ready_ms.lock().unwrap();
    if ready.is_none() {
        let elapsed = state.started.elapsed().as_secs_f64() * 1000.0;
        *ready = Some(elapsed);
        if std::env::var_os("LAZYFUSEN_BENCH").is_some() {
            eprintln!("LazyFusen startup_ms={elapsed:.1}");
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    startup_ms: Option<f64>,
    memory_bytes: Option<u64>,
}

#[tauri::command]
pub async fn app_metrics(app: AppHandle) -> FileResult<Metrics> {
    background(move || {
        let pid = sysinfo::get_current_pid().ok();
        let memory_bytes = pid.and_then(|pid| {
            let mut system = sysinfo::System::new();
            system.refresh_processes_specifics(
                sysinfo::ProcessesToUpdate::Some(&[pid]),
                true,
                sysinfo::ProcessRefreshKind::nothing().with_memory(),
            );
            system.process(pid).map(sysinfo::Process::memory)
        });
        let startup_ms = *app.state::<SessionState>().ready_ms.lock().unwrap();
        Ok(Metrics {
            startup_ms,
            memory_bytes,
        })
    })
    .await
}

#[tauri::command]
pub fn close_app(app: AppHandle) {
    app.state::<SessionState>()
        .exit_allowed
        .store(true, Ordering::Release);
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample_session() -> serde_json::Value {
        json!({
            "version": 1,
            "tabs": [{
                "path": null, "name": "無題", "format": { "encoding": "utf8", "ending": "lf" },
                "savedFormat": { "encoding": "utf8", "ending": "lf" },
                "language": "Plain Text", "autoLanguage": true, "revision": null, "text": "復元",
                "dirty": true, "anchor": 2, "head": 2
            }],
            "primary": 0, "secondary": null, "activeSecondary": false, "split": null,
            "root": null, "recent": [], "explorer": false, "explorerWidth": 240
        })
    }

    #[test]
    fn retries_only_temporary_access_errors() {
        let mut calls = 0;
        retry_locked(|| {
            calls += 1;
            if calls == 1 {
                Err(io::ErrorKind::PermissionDenied.into())
            } else {
                Ok(())
            }
        })
        .unwrap();
        assert_eq!(calls, 2);
        let error = retry_locked(|| {
            calls += 1;
            Err::<(), _>(io::ErrorKind::InvalidInput.into())
        })
        .unwrap_err();
        assert_eq!(calls, 3);
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }

    #[test]
    fn locked_session_preserves_original_and_restores_alternate_after_unlock() {
        let temp = tempfile::tempdir().unwrap();
        let storage = Storage {
            primary: temp.path().join("通常"),
            alternate: temp.path().join("予備"),
        };
        let mut session: Session = serde_json::from_value(sample_session()).unwrap();
        assert!(save_backup(&storage, &session, None).unwrap().is_none());
        #[cfg(windows)]
        let target = storage.primary.join("session.json");
        #[cfg(not(windows))]
        let target = storage.primary.clone();
        let original = fs::metadata(&target).unwrap().permissions();
        let mut readonly = original.clone();
        readonly.set_readonly(true);
        fs::set_permissions(&target, readonly).unwrap();
        session.tabs[0].text = Some("変更".into());
        let result = save_backup(&storage, &session, None);
        fs::set_permissions(&target, original).unwrap();
        assert!(result.unwrap().unwrap().contains("予備"));
        let text = |dir: &Path| {
            recover(dir)
                .unwrap()
                .session
                .unwrap()
                .tabs
                .remove(0)
                .text
                .unwrap()
        };
        assert_eq!(text(&storage.primary), "復元");
        assert_eq!(text(storage.active().unwrap()), "変更");
        session.tabs[0].text = Some("続き".into());
        save_backup(&storage, &session, None).unwrap();
        assert_eq!(text(storage.active().unwrap()), "続き");
        assert_eq!(text(&storage.primary), "復元");
    }

    #[test]
    fn geometry_failure_does_not_fail_session_save() {
        let temp = tempfile::tempdir().unwrap();
        let storage = Storage {
            primary: temp.path().into(),
            alternate: temp.path().join("other"),
        };
        fs::create_dir(storage.primary.join("window.json")).unwrap();
        let session: Session = serde_json::from_value(sample_session()).unwrap();
        let geometry = Geometry {
            x: 0,
            y: 0,
            width: 700.,
            height: 500.,
            maximized: false,
        };
        let warning = save_backup(&storage, &session, Some(&geometry))
            .unwrap()
            .unwrap();
        assert!(warning.contains("window.json"));
        assert!(recover(&storage.primary).unwrap().session.is_some());
    }

    #[test]
    fn atomically_round_trips_session_and_keeps_unreadable_data() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path();
        let data = sample_session();
        save_json(dir, "session.json", &data).unwrap();
        let recovered = recover(dir).unwrap().session.unwrap();
        assert_eq!(recovered.tabs[0].text.as_deref(), Some("復元"));
        assert_eq!(recovered.tabs[0].head, 2);
        assert_eq!(recovered.tabs[0].text_escaped, None);

        // A paste between the two halves of 😀 used to fail at the IPC boundary.
        let broken = r#""\ud83dX\ude00ABC""#;
        let error = serde_json::from_str::<String>(broken).unwrap_err();
        assert!(error.to_string().contains("unexpected end of hex escape"));
        let mut snapshot = data.clone();
        snapshot["tabs"][0]["text"] = json!(broken);
        snapshot["tabs"][0]["textEscaped"] = json!(true);
        let session: Session = serde_json::from_value(snapshot).unwrap();
        save_json(dir, "session.json", &session).unwrap();
        let tab = &recover(dir).unwrap().session.unwrap().tabs[0];
        assert_eq!(tab.text.as_deref(), Some(broken));
        assert_eq!(tab.text_escaped, Some(true));

        fs::write(dir.join("session.json"), b"partial").unwrap();
        assert!(recover(dir).unwrap().warning.is_some());
        assert!(!dir.join("session.json").exists());
        assert!(fs::read_dir(dir).unwrap().any(|item| item
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with("session-unreadable")));
    }

    #[test]
    fn drops_an_unavailable_root_and_keeps_the_editing_session() {
        let temp = tempfile::tempdir().unwrap();
        let dir = fs::canonicalize(temp.path()).unwrap();
        let root = dir.join("削除済み").join("作業フォルダ");
        let file = root.join("未保存.txt");
        let format = files::Format {
            encoding: files::Encoding::Utf8,
            ending: files::Ending::Lf,
        };
        let mut session = Session {
            version: 1,
            tabs: vec![SavedTab {
                path: Some(file.clone()),
                name: "未保存.txt".into(),
                format,
                saved_format: format,
                language: "Plain Text".into(),
                auto_language: true,
                revision: None,
                text: Some("保持する編集内容".into()),
                text_escaped: None,
                dirty: true,
                anchor: 2,
                head: 2,
            }],
            primary: 0,
            secondary: None,
            active_secondary: false,
            split: None,
            root: Some(root.clone()),
            recent: Vec::new(),
            explorer: true,
            explorer_width: 240,
        };
        let access = Access::default();
        assert!(restore_access(&mut session, &access));
        assert!(session.root.is_none());
        assert!(session.explorer);
        assert_eq!(session.tabs[0].path.as_ref(), Some(&file));
        assert_eq!(session.tabs[0].text.as_deref(), Some("保持する編集内容"));
        assert_eq!(session.tabs[0].head, 2);
        assert!(access.permits(&file));
        assert!(!access.permits(&root.join("別のファイル.txt")));
    }

    #[test]
    fn an_unrelated_path_is_not_granted_when_a_session_is_saved() {
        let access = Access::default();
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("付箋.txt");
        assert!(!access.permits(&path));
        let granted = access.grant(temp.path()).unwrap().join("付箋.txt");
        assert!(access.permits(&granted));
        assert!(!access.permits(&granted.join("../other")));
    }
}
