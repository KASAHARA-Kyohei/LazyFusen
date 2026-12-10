use crate::{background, files, Access, FileError, FileResult};
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tempfile::tempdir_in;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    path: PathBuf,
    name: String,
    directory: bool,
    hidden: bool,
}

pub fn hidden(name: &str, metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if metadata.file_attributes() & 0x2 != 0 {
            return true;
        }
    }
    let _ = metadata;
    name.starts_with('.')
}

fn is_link(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    metadata.file_type().is_symlink()
}

fn unavailable_directory(path: &Path) -> FileError {
    FileError::new(
        "directory-unavailable",
        format!(
            "フォルダが見つかりません。開き直してください。 {}",
            path.display()
        ),
    )
}

fn directory_error(path: &Path, error: FileError) -> FileError {
    if matches!(error.kind, "missing" | "not-directory") {
        unavailable_directory(path)
    } else {
        error
    }
}

fn require_directory(path: &Path) -> FileResult<()> {
    let metadata = fs::metadata(path).map_err(|error| directory_error(path, error.into()))?;
    if !metadata.is_dir() {
        return Err(unavailable_directory(path));
    }
    Ok(())
}

fn checked_directory(access: &Access, path: &Path) -> FileResult<PathBuf> {
    let path = access
        .check(path)
        .map_err(|error| directory_error(path, error))?;
    require_directory(&path)?;
    Ok(path)
}

fn list(path: &Path, show_hidden: bool) -> FileResult<Vec<Entry>> {
    let mut entries = Vec::new();
    let directory = fs::read_dir(path).map_err(|error| directory_error(path, error.into()))?;
    for entry in directory {
        let entry = entry?;
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if !kind.is_file() && !kind.is_dir() {
            continue;
        }
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if is_link(&metadata) {
            continue;
        }
        let hidden = hidden(&name, &metadata);
        if show_hidden || !hidden {
            entries.push(Entry {
                path: entry.path(),
                name,
                directory: kind.is_dir(),
                hidden,
            });
        }
    }
    entries.sort_unstable_by(|a, b| {
        b.directory
            .cmp(&a.directory)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

fn destination(directory: &Path, name: &str) -> FileResult<PathBuf> {
    let mut parts = Path::new(name).components();
    let single = matches!(parts.next(), Some(Component::Normal(value)) if value == name)
        && parts.next().is_none();
    let illegal = name
        .chars()
        .any(|c| c.is_control() || matches!(c, '/' | '\\'));
    #[cfg(windows)]
    let illegal = illegal
        || name.ends_with([' ', '.'])
        || name.contains([':', '<', '>', '"', '|', '?', '*'])
        || is_windows_device(name);
    if !single || illegal || name.trim().is_empty() {
        return Err(FileError::new(
            "invalid",
            "ファイル名またはフォルダ名が無効です",
        ));
    }
    Ok(directory.join(name))
}

fn relative_destination(directory: &Path, name: &str) -> FileResult<PathBuf> {
    name.split(['/', '\\'])
        .try_fold(directory.to_path_buf(), |parent, part| {
            destination(&parent, part)
        })
}

fn missing_parent(base: &Path, target: &Path) -> FileResult<Option<PathBuf>> {
    let relative = target
        .strip_prefix(base)
        .expect("destination is relative to base");
    let mut directory = base.to_path_buf();
    if let Some(parent) = relative.parent() {
        for part in parent.components() {
            directory.push(part);
            match fs::symlink_metadata(&directory) {
                Ok(metadata) if metadata.is_dir() && !is_link(&metadata) => {}
                Ok(_) => {
                    return Err(FileError::new(
                        "invalid",
                        "通常のフォルダ内を指定してください",
                    ))
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(Some(directory))
                }
                Err(error) => return Err(error.into()),
            }
        }
    }
    Ok(None)
}

fn create_node(path: &Path, folder: bool) -> FileResult<()> {
    if folder {
        fs::create_dir(path)?;
    } else {
        OpenOptions::new().write(true).create_new(true).open(path)?;
    }
    Ok(())
}

fn create_entry(base: &Path, name: &str, folder: bool) -> FileResult<PathBuf> {
    let target = relative_destination(base, name)?;
    if let Some(missing) = missing_parent(base, &target)? {
        let staging = tempdir_in(missing.parent().expect("base exists"))?;
        let staged_root = staging.path().join("item");
        let staged_target =
            staged_root.join(target.strip_prefix(&missing).expect("missing parent"));
        fs::create_dir_all(staged_target.parent().expect("staging has parent"))?;
        create_node(&staged_target, folder)?;
        rename_new(&staged_root, &missing)?;
    } else {
        create_node(&target, folder)?;
    }
    Ok(target)
}

#[cfg(windows)]
fn is_windows_device(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) || ["COM", "LPT"].iter().any(|prefix| {
        stem.strip_prefix(prefix).is_some_and(|digit| {
            matches!(
                digit,
                "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
            )
        })
    })
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn rename_new(source: &Path, target: &Path) -> std::io::Result<()> {
    use rustix::fs::{renameat_with, RenameFlags, CWD};
    renameat_with(CWD, source, CWD, target, RenameFlags::NOREPLACE).map_err(Into::into)
}

#[cfg(windows)]
fn rename_new(source: &Path, target: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let source: Vec<u16> = source.as_os_str().encode_wide().chain([0]).collect();
    let target: Vec<u16> = target.as_os_str().encode_wide().chain([0]).collect();
    // Both buffers are NUL-terminated and stay alive through this synchronous call.
    if unsafe { MoveFileExW(source.as_ptr(), target.as_ptr(), 0) } == 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

fn copy_node(source: &Path, target: &Path) -> FileResult<()> {
    let metadata = fs::symlink_metadata(source)?;
    if is_link(&metadata) {
        return Err(FileError::new(
            "invalid",
            "リンクを含む項目はコピーできません",
        ));
    }
    let kind = metadata.file_type();
    if kind.is_dir() {
        fs::create_dir(target)?;
        for child in fs::read_dir(source)? {
            let child = child?;
            copy_node(&child.path(), &target.join(child.file_name()))?;
        }
        fs::set_permissions(target, fs::metadata(source)?.permissions())?;
    } else if kind.is_file() {
        fs::copy(source, target)?;
    } else {
        return Err(FileError::new(
            "invalid",
            "リンクや特殊ファイルを含む項目はコピーできません",
        ));
    }
    Ok(())
}

fn copy_new(source: &Path, target: &Path) -> FileResult<()> {
    if target.starts_with(source) {
        return Err(FileError::new(
            "invalid",
            "コピー先に元のフォルダの中を指定できません",
        ));
    }
    let parent = target
        .parent()
        .ok_or_else(|| FileError::new("invalid", "コピー先が無効です"))?;
    let staging = tempdir_in(parent)?;
    let data = staging.path().join("item");
    copy_node(source, &data)?;
    rename_new(&data, target)?;
    Ok(())
}

fn recycle(path: &Path) -> FileResult<()> {
    trash::delete(path)
        .map_err(|error| FileError::new("trash", format!("ごみ箱へ移動できませんでした。{error}")))
}

#[tauri::command]
pub async fn list_directory(
    app: AppHandle,
    path: PathBuf,
    show_hidden: bool,
) -> FileResult<Vec<Entry>> {
    background(move || {
        list(
            &checked_directory(&app.state::<Access>(), &path)?,
            show_hidden,
        )
    })
    .await
}

#[tauri::command]
pub async fn classify_paths(app: AppHandle, paths: Vec<PathBuf>) -> FileResult<Vec<Entry>> {
    background(move || {
        let access = app.state::<Access>();
        Ok(paths
            .into_iter()
            .filter_map(|path| {
                let path = access.check(&path).ok()?;
                let directory = path.is_dir();
                let name = path
                    .file_name()
                    .map(|name| name.to_string_lossy().into_owned())
                    .unwrap_or_default();
                Some(Entry {
                    path,
                    name,
                    directory,
                    hidden: false,
                })
            })
            .collect())
    })
    .await
}

#[tauri::command]
pub async fn edit_entry(
    app: AppHandle,
    action: String,
    source: Option<PathBuf>,
    directory: Option<PathBuf>,
    name: Option<String>,
) -> FileResult<Option<PathBuf>> {
    background(move || {
        let access = app.state::<Access>();
        let files_lock = app.state::<Mutex<()>>();
        let _guard = files_lock.lock().unwrap();
        let directory = || -> FileResult<PathBuf> {
            checked_directory(
                &access,
                directory
                    .as_deref()
                    .ok_or_else(|| FileError::new("invalid", "フォルダが指定されていません"))?,
            )
        };
        let source = || -> FileResult<PathBuf> {
            let path = source
                .as_deref()
                .ok_or_else(|| FileError::new("invalid", "項目が指定されていません"))?;
            if is_link(&fs::symlink_metadata(path)?) {
                return Err(FileError::new(
                    "invalid",
                    "シンボリックリンクは操作できません",
                ));
            }
            let path = access.check(path)?;
            if access.folders.lock().unwrap().contains(&path) {
                return Err(FileError::new(
                    "invalid",
                    "開いているルートフォルダはここから変更できません",
                ));
            }
            Ok(path)
        };
        let name = name.as_deref().unwrap_or("");
        match action.as_str() {
            "file" | "folder" => {
                let base = directory()?;
                let target = create_entry(&base, name, action == "folder").map_err(|error| {
                    match error.kind {
                        "missing" | "not-directory" => directory_error(&base, error),
                        _ => error,
                    }
                })?;
                Ok(Some(target))
            }
            "rename" => {
                let source = source()?;
                let parent = source
                    .parent()
                    .ok_or_else(|| FileError::new("invalid", "名前を変更できません"))?;
                let target = destination(parent, name)?;
                if source != target {
                    rename_new(&source, &target)?;
                }
                Ok(Some(target))
            }
            "trash" => {
                recycle(&source()?)?;
                Ok(None)
            }
            "copy" | "move" => {
                let source = source()?;
                let base = directory()?;
                let target = relative_destination(&base, name)?;
                if missing_parent(&base, &target)?.is_some() {
                    return Err(FileError::new(
                        "missing",
                        "先に移動・コピー先のフォルダを作成してください",
                    ));
                }
                if action == "copy" {
                    copy_new(&source, &target)?;
                } else if source != target {
                    if target.starts_with(&source) {
                        return Err(FileError::new(
                            "invalid",
                            "元のフォルダの中には移動できません",
                        ));
                    }
                    match rename_new(&source, &target) {
                        Err(error) if error.kind() == std::io::ErrorKind::CrossesDevices => {
                            copy_new(&source, &target)?;
                            recycle(&source).map_err(|e| {
                                FileError::new(
                                    "trash",
                                    format!(
                                        "コピーは完了しました。元の項目は残っています。{}",
                                        e.message
                                    ),
                                )
                            })?;
                        }
                        result => result?,
                    }
                }
                Ok(Some(target))
            }
            _ => Err(FileError::new("invalid", "ファイル操作が無効です")),
        }
    })
    .await
}

#[derive(Default)]
pub struct WatchState(Mutex<Option<(RecommendedWatcher, HashSet<PathBuf>)>>);

#[tauri::command]
pub async fn watch_paths(app: AppHandle, paths: Vec<PathBuf>) -> FileResult<()> {
    background(move || {
        let state = app.state::<WatchState>();
        let access = app.state::<Access>();
        let paths: HashSet<_> = paths
            .into_iter()
            .filter_map(|path| {
                let path = access.check(&path).ok()?;
                if path.is_dir() {
                    Some(path)
                } else {
                    path.parent().map(Path::to_path_buf)
                }
            })
            .collect();
        let mut state = state.0.lock().unwrap();
        if state.is_none() {
            let handle = app.clone();
            let watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
                if let Ok(event) = event {
                    if event.need_rescan()
                        || matches!(
                            event.kind,
                            EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(_)
                        )
                    {
                        let paths: Vec<_> = event
                            .paths
                            .iter()
                            .map(|path| files::resolved_path(path).unwrap_or_else(|_| path.clone()))
                            .collect();
                        let _ = handle.emit_to("main", "disk-changed", paths);
                    }
                }
            })
            .map_err(|e| FileError::new("watch", e.to_string()))?;
            *state = Some((watcher, HashSet::new()));
        }
        let (watcher, previous) = state.as_mut().unwrap();
        for removed in previous.difference(&paths).cloned().collect::<Vec<_>>() {
            let _ = watcher.unwatch(&removed);
            previous.remove(&removed);
        }
        for added in paths.difference(previous).cloned().collect::<Vec<_>>() {
            if watcher.watch(&added, RecursiveMode::NonRecursive).is_ok() {
                previous.insert(added);
            }
        }
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_a_removed_or_replaced_explorer_directory() {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path().join("作業フォルダ");
        fs::create_dir(&folder).unwrap();
        let access = Access::default();
        let granted = access.grant(&folder).unwrap();
        assert_eq!(checked_directory(&access, &granted).unwrap(), granted);

        fs::remove_dir(&granted).unwrap();
        let lookup = checked_directory(&access, &granted).unwrap_err();
        assert_eq!(lookup.kind, "directory-unavailable");
        assert_eq!(
            list(&granted, false).unwrap_err().kind,
            "directory-unavailable"
        );
        assert_eq!(
            checked_directory(&access, &granted.join("下書き"))
                .unwrap_err()
                .kind,
            "directory-unavailable"
        );
        fs::write(&granted, "外部のファイル").unwrap();
        assert_eq!(
            checked_directory(&access, &granted).unwrap_err().kind,
            "directory-unavailable"
        );
        assert_eq!(fs::read_to_string(&granted).unwrap(), "外部のファイル");
    }

    #[test]
    fn creates_nested_japanese_paths_without_overwriting() {
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path();
        let file = create_entry(base, "企画/下書き/付箋.md", false).unwrap();
        fs::write(&file, "keep").unwrap();
        assert!(create_entry(base, "企画/下書き/付箋.md", false).is_err());
        assert_eq!(fs::read_to_string(file).unwrap(), "keep");
        assert!(create_entry(base, "企画/資料", true).unwrap().is_dir());
        assert!(create_entry(base, "新規/../本文.txt", false).is_err());
        assert!(!base.join("新規").exists());
        assert!(create_entry(base, "/作成禁止.txt", false).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn blocks_nested_operations_through_symlink_parents() {
        let temp = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), temp.path().join("linked")).unwrap();
        assert!(create_entry(temp.path(), "linked/付箋.txt", false).is_err());
        assert!(!outside.path().join("付箋.txt").exists());
    }

    #[test]
    fn lists_one_level_and_rejects_path_traversal() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("フォルダ")).unwrap();
        fs::write(dir.path().join("フォルダ/本文.txt"), "日本語").unwrap();
        fs::write(dir.path().join(".hidden"), "").unwrap();
        assert_eq!(list(dir.path(), false).unwrap().len(), 1);
        assert_eq!(list(dir.path(), true).unwrap().len(), 2);
        assert!(destination(dir.path(), "../本文.txt").is_err());
        assert!(destination(dir.path(), "フォルダ/本文.txt").is_err());
    }

    #[test]
    fn staged_copy_and_rename_do_not_replace_existing_entries() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("元");
        let target = dir.path().join("先");
        fs::create_dir(&source).unwrap();
        fs::write(source.join("本文.txt"), "日本語").unwrap();
        copy_new(&source, &target).unwrap();
        assert_eq!(
            fs::read_to_string(target.join("本文.txt")).unwrap(),
            "日本語"
        );
        assert!(copy_new(&source, &target).is_err());
        assert!(copy_new(&source, &source.join("循環")).is_err());
        assert!(rename_new(&source, &target).is_err());
        assert!(source.is_dir());
    }
}
