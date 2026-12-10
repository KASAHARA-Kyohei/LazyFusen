#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod explorer;
mod files;
mod launch;
mod search;
mod session;
mod window_appearance;
mod window_pin;
mod window_shortcut;

use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewEvent, WindowEvent};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::DialogExt;

use files::{FileError, FileResult};

#[derive(Default)]
struct Access {
    files: Mutex<Vec<PathBuf>>,
    folders: Mutex<Vec<PathBuf>>,
}

impl Access {
    fn grant(&self, path: &Path) -> FileResult<PathBuf> {
        let path = files::resolved_path(path)?;
        let paths = if path.is_dir() {
            &self.folders
        } else {
            &self.files
        };
        let mut paths = paths.lock().unwrap();
        if !paths.contains(&path) {
            paths.push(path.clone());
        }
        Ok(path)
    }

    fn permits(&self, path: &Path) -> bool {
        path.is_absolute()
            && !path
                .components()
                .any(|part| matches!(part, std::path::Component::ParentDir))
            && (self
                .files
                .lock()
                .unwrap()
                .iter()
                .any(|granted| granted == path)
                || self
                    .folders
                    .lock()
                    .unwrap()
                    .iter()
                    .any(|root| path.starts_with(root)))
    }

    fn check(&self, path: &Path) -> FileResult<PathBuf> {
        let path = files::resolved_path(path)?;
        if self.permits(&path) {
            return Ok(path);
        }
        Err(FileError::new(
            "denied",
            "ダイアログからファイルまたはフォルダを選択してください",
        ))
    }
}

async fn background<T: Send + 'static>(
    action: impl FnOnce() -> FileResult<T> + Send + 'static,
) -> FileResult<T> {
    tauri::async_runtime::spawn_blocking(action)
        .await
        .map_err(|error| FileError::new("io", error.to_string()))?
}

#[tauri::command]
async fn choose_paths(
    app: AppHandle,
    kind: String,
    name: Option<String>,
) -> FileResult<Vec<PathBuf>> {
    background(move || {
        let mut dialog = app.dialog().file();
        if let Some(window) = app.get_webview_window("main") {
            dialog = dialog.set_parent(&window);
        }
        let paths = match kind.as_str() {
            "open" => dialog.blocking_pick_files().unwrap_or_default(),
            "save" => dialog
                .set_file_name(name.as_deref().unwrap_or("無題.txt"))
                .blocking_save_file()
                .into_iter()
                .collect(),
            "folder" => dialog.blocking_pick_folder().into_iter().collect(),
            _ => return Err(FileError::new("invalid", "無効なダイアログです")),
        };
        let access = app.state::<Access>();
        paths
            .into_iter()
            .map(|p| {
                let path = p
                    .into_path()
                    .map_err(|e| FileError::new("invalid", e.to_string()))?;
                access.grant(&path)
            })
            .collect()
    })
    .await
}

#[tauri::command]
async fn read_file(app: AppHandle, path: PathBuf) -> FileResult<files::Opened> {
    background(move || files::read_file(&app.state::<Access>().check(&path)?)).await
}

#[tauri::command]
async fn write_file(
    app: AppHandle,
    path: PathBuf,
    text: String,
    format: files::Format,
    expected: Option<String>,
) -> FileResult<String> {
    background(move || {
        let path = app.state::<Access>().check(&path)?;
        let writes = app.state::<Mutex<()>>();
        let _guard = writes.lock().unwrap();
        files::write_file(&path, &text, format, expected.as_deref())
    })
    .await
}

#[tauri::command]
fn clipboard_read(app: AppHandle) -> FileResult<String> {
    app.clipboard()
        .read_text()
        .map_err(|e| FileError::new("clipboard", e.to_string()))
}

#[tauri::command]
fn clipboard_write(app: AppHandle, text: String) -> FileResult<()> {
    app.clipboard()
        .write_text(text)
        .map_err(|e| FileError::new("clipboard", e.to_string()))
}

fn grant_dropped(access: &Access, paths: &[PathBuf]) {
    for path in paths {
        let _ = access.grant(path);
    }
}

fn main() {
    let application = tauri::Builder::default()
        .manage(session::SessionState::new())
        .manage(launch::Launches::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            launch::enqueue(
                app,
                launch::arguments(args.into_iter().map(PathBuf::from), Path::new(&cwd)),
            );
            if let Some(window) = app.get_webview_window("main") {
                let _ = window_shortcut::show(&window);
            }
        }))
        .manage(Access::default())
        .manage(explorer::WatchState::default())
        .manage(search::Searches::default())
        .manage(Mutex::new(()))
        .manage(window_shortcut::WindowShortcut::default())
        .plugin(window_shortcut::plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.manage(window_pin::OriginalWindowState::default());
            if let Some(window) = app.get_webview_window("main") {
                session::restore_window(app.handle(), &window);
                window.show()?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !window
                    .state::<session::SessionState>()
                    .exit_allowed
                    .load(Ordering::Acquire)
                {
                    api.prevent_close();
                    let _ = window.emit("session-close", ());
                }
            }
            if let WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                grant_dropped(window.state::<Access>().inner(), paths);
            }
        })
        .on_webview_event(|view, event| {
            if let WebviewEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                grant_dropped(view.state::<Access>().inner(), paths);
            }
        })
        .invoke_handler(tauri::generate_handler![
            choose_paths,
            launch::launch_paths,
            read_file,
            write_file,
            clipboard_read,
            clipboard_write,
            explorer::list_directory,
            explorer::classify_paths,
            explorer::edit_entry,
            explorer::watch_paths,
            search::search_folder,
            search::cancel_search,
            session::load_session,
            session::save_session,
            session::app_ready,
            session::app_metrics,
            session::close_app,
            window_appearance::set_window_opacity,
            window_pin::set_window_pinned,
            window_shortcut::set_window_shortcut
        ])
        .build(tauri::generate_context!())
        .expect("LazyFusenの起動に失敗しました");
    application.run(|app, event| match event {
        RunEvent::ExitRequested { api, .. }
            if !app
                .state::<session::SessionState>()
                .exit_allowed
                .load(Ordering::Acquire) =>
        {
            api.prevent_exit();
            let _ = app.emit_to("main", "session-close", ());
        }
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => {
            launch::enqueue(
                app,
                urls.into_iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .collect(),
            );
            if let Some(window) = app.get_webview_window("main") {
                let _ = window_shortcut::show(&window);
            }
        }
        #[cfg(target_os = "macos")]
        RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window_shortcut::show(&window);
            }
        }
        _ => {}
    });
}
