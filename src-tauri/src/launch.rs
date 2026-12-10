use crate::{background, Access, FileResult};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct Launches(Mutex<(bool, Vec<PathBuf>)>);

pub fn arguments(args: impl IntoIterator<Item = PathBuf>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .skip(1)
        .map(|path| {
            if path.is_absolute() {
                path
            } else {
                cwd.join(path)
            }
        })
        .collect()
}

fn grant(access: &Access, paths: Vec<PathBuf>) -> Vec<PathBuf> {
    paths
        .into_iter()
        .filter(|path| path.is_file() || path.is_dir())
        .filter_map(|path| access.grant(&path).ok())
        .collect()
}

#[tauri::command]
pub async fn launch_paths(app: AppHandle) -> FileResult<Vec<PathBuf>> {
    background(move || {
        let mut args = arguments(
            std::env::args_os().map(PathBuf::from),
            &std::env::current_dir()?,
        );
        let state = app.state::<Launches>();
        let mut launch = state.0.lock().unwrap();
        launch.0 = true;
        args.append(&mut launch.1);
        Ok(grant(&app.state::<Access>(), args))
    })
    .await
}

pub fn enqueue(app: &AppHandle, paths: Vec<PathBuf>) {
    let state = app.state::<Launches>();
    let mut launch = state.0.lock().unwrap();
    if !launch.0 {
        launch.1.extend(paths);
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let paths = grant(&app.state::<Access>(), paths);
        if !paths.is_empty() {
            let _ = app.emit_to("main", "launch-paths", paths);
        }
    });
}
