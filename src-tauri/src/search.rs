use crate::{background, files, Access, FileError, FileResult};
use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};
use std::collections::BinaryHeap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};

const RESULT_LIMIT: usize = 300;
const FILE_SCAN_LIMIT: usize = 200_000;
const GREP_FILE_LIMIT: u64 = 2 * 1024 * 1024;
const GREP_SCAN_BYTES: u64 = 512 * 1024 * 1024;

#[derive(Default)]
pub struct Searches {
    active: Mutex<Option<(String, Arc<AtomicBool>)>>,
    worker: Mutex<()>,
}

impl Searches {
    fn replace(&self, id: String) -> Arc<AtomicBool> {
        let token = Arc::new(AtomicBool::new(false));
        let previous = self.active.lock().unwrap().replace((id, token.clone()));
        if let Some((_, previous)) = previous {
            previous.store(true, Ordering::Relaxed);
        }
        token
    }

    fn cancel(&self, id: &str) {
        if let Some((active, token)) = self.active.lock().unwrap().as_ref() {
            if active == id {
                token.store(true, Ordering::Relaxed);
            }
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SearchKind {
    Files,
    Grep,
}

#[derive(Serialize)]
pub struct Hit {
    path: PathBuf,
    relative: String,
    line: Option<usize>,
    preview: Option<String>,
}

#[derive(Serialize)]
pub struct Results {
    hits: Vec<Hit>,
    limited: bool,
}

fn fuzzy_score(text: &str, query: &str) -> Option<i32> {
    let mut needle = query.chars().peekable();
    let mut score = 0;
    let mut streak = 0;
    let mut previous = ' ';
    for (index, value) in text.chars().enumerate() {
        if needle.peek().is_some_and(|wanted| *wanted == value) {
            needle.next();
            score += 15 + streak * 5 - (index.min(80) as i32 / 4);
            if previous.is_whitespace() || matches!(previous, '/' | '\\' | '_' | '-') {
                score += 8;
            }
            streak += 1;
        } else {
            streak = 0;
        }
        if needle.peek().is_none() {
            return Some(score - text.chars().count().min(300) as i32 / 4);
        }
        previous = value;
    }
    None
}

fn scan(
    root: &Path,
    kind: SearchKind,
    query: &str,
    show_hidden: bool,
    token: &AtomicBool,
) -> Results {
    let query = query.trim().to_lowercase();
    let mut ranked = BinaryHeap::new();
    let mut hits = Vec::new();
    let mut limited = false;
    let mut scanned_bytes = 0;
    if matches!(kind, SearchKind::Grep) && query.is_empty() {
        return Results { hits, limited };
    }
    let walker = WalkBuilder::new(root)
        .hidden(!show_hidden)
        .follow_links(false)
        .git_global(false)
        .git_exclude(false)
        .filter_entry(|entry| {
            entry.depth() == 0
                || !matches!(
                    entry.file_name().to_str(),
                    Some(".git" | "node_modules" | "dist" | "target" | ".next" | ".venv")
                )
        })
        .build();

    for (visited, entry) in walker.enumerate() {
        if token.load(Ordering::Relaxed) {
            return Results {
                hits: Vec::new(),
                limited: false,
            };
        }
        if visited >= FILE_SCAN_LIMIT || scanned_bytes >= GREP_SCAN_BYTES {
            limited = true;
            break;
        }
        let Ok(entry) = entry else { continue };
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let path = entry.path();
        let Some(relative) = path.strip_prefix(root).ok().and_then(Path::to_str) else {
            continue;
        };
        #[cfg(windows)]
        if !show_hidden
            && entry.metadata().is_ok_and(|meta| {
                crate::explorer::hidden(entry.file_name().to_str().unwrap_or(""), &meta)
            })
        {
            continue;
        }
        match kind {
            SearchKind::Files => {
                let score = if query.is_empty() {
                    Some(-(entry.depth() as i32))
                } else {
                    fuzzy_score(&relative.to_lowercase(), &query)
                };
                if let Some(score) = score {
                    // The worst ranked entry is kept at the top so memory stays bounded.
                    ranked.push((
                        std::cmp::Reverse(score),
                        relative.to_owned(),
                        path.to_path_buf(),
                    ));
                    if ranked.len() > RESULT_LIMIT {
                        ranked.pop();
                        limited = true;
                    }
                }
            }
            SearchKind::Grep => {
                let Ok(bytes) = files::read_bytes(path, GREP_FILE_LIMIT) else {
                    continue;
                };
                scanned_bytes += bytes.len() as u64;
                let Ok((text, _)) = files::decode(&bytes) else {
                    continue;
                };
                for (index, line) in text.lines().enumerate() {
                    if token.load(Ordering::Relaxed) {
                        return Results {
                            hits: Vec::new(),
                            limited: false,
                        };
                    }
                    if line.to_lowercase().contains(&query) {
                        if hits.len() == RESULT_LIMIT {
                            return Results {
                                hits,
                                limited: true,
                            };
                        }
                        hits.push(Hit {
                            path: path.to_path_buf(),
                            relative: relative.to_owned(),
                            line: Some(index + 1),
                            preview: Some(line.trim().chars().take(240).collect()),
                        });
                    }
                }
            }
        }
    }
    hits.extend(
        ranked
            .into_sorted_vec()
            .into_iter()
            .map(|(_, relative, path)| Hit {
                path,
                relative,
                line: None,
                preview: None,
            }),
    );
    Results { hits, limited }
}

#[tauri::command]
pub async fn search_folder(
    app: AppHandle,
    root: PathBuf,
    kind: SearchKind,
    query: String,
    show_hidden: bool,
    request_id: String,
) -> FileResult<Results> {
    let token = app.state::<Searches>().replace(request_id);
    background(move || {
        let state = app.state::<Searches>();
        let _guard = state.worker.lock().unwrap();
        let root = app.state::<Access>().check(&root)?;
        if !root.is_dir() {
            return Err(FileError::new(
                "invalid",
                "検索するフォルダを開いてください",
            ));
        }
        Ok(scan(&root, kind, &query, show_hidden, &token))
    })
    .await
}

#[tauri::command]
pub fn cancel_search(searches: State<'_, Searches>, request_id: String) {
    searches.cancel(&request_id);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_japanese_names_and_cp932_lines_without_excluded_paths() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("node_modules")).unwrap();
        fs::write(dir.path().join("node_modules/付箋.txt"), "本文").unwrap();
        let file = dir.path().join("仕事 付箋.txt");
        files::write_file(
            &file,
            "一行目\n本文\n",
            files::Format {
                encoding: files::Encoding::Cp932,
                ending: files::Ending::Crlf,
            },
            None,
        )
        .unwrap();
        let token = AtomicBool::new(false);
        let found = scan(dir.path(), SearchKind::Files, "仕事付", false, &token);
        assert_eq!(found.hits.len(), 1);
        assert_eq!(found.hits[0].path, file);
        let grep = scan(dir.path(), SearchKind::Grep, "本文", false, &token);
        assert_eq!(grep.hits.len(), 1);
        assert_eq!(grep.hits[0].line, Some(2));
        token.store(true, Ordering::Relaxed);
        assert!(scan(dir.path(), SearchKind::Grep, "本文", false, &token)
            .hits
            .is_empty());
    }
}
