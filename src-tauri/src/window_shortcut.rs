use crate::files::{FileError, FileResult};
use tauri::{async_runtime::Mutex, AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Default)]
pub struct WindowShortcut(Mutex<Option<Shortcut>>);

#[tauri::command]
pub async fn set_window_shortcut(
    window: WebviewWindow,
    shortcut: Option<String>,
) -> FileResult<()> {
    if window.label() != "main" {
        return Err(FileError::new("hotkey", "対象のウィンドウが見つかりません"));
    }
    let next = shortcut
        .map(|value| {
            value
                .replace("Meta+", "Super+")
                .parse::<Shortcut>()
                .ok()
                .filter(|key| {
                    key.mods
                        .intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER)
                })
                .ok_or_else(|| FileError::new("hotkey", "修飾キーを含む同時押しを指定してください"))
        })
        .transpose()?;
    let state = window.state::<WindowShortcut>();
    let mut active = state.0.lock().await;
    if *active == next {
        return Ok(());
    }
    let hotkeys = window.global_shortcut();
    if let Some(key) = next {
        hotkeys.register(key).map_err(|error| {
            FileError::new("hotkey", format!("ショートカットを登録できませんでした。OSや他のアプリが使用中の可能性があります。 {error}"))
        })?;
    }
    if let Some(old) = *active {
        if let Err(error) = hotkeys.unregister(old) {
            if let Some(key) = next {
                let _ = hotkeys.unregister(key);
            }
            return Err(FileError::new(
                "hotkey",
                format!("以前のショートカットを解除できませんでした。 {error}"),
            ));
        }
    }
    *active = next;
    Ok(())
}

pub fn show(window: &WebviewWindow) -> tauri::Result<()> {
    if window.is_minimized()? {
        window.unminimize()?;
    }
    if !window.is_visible()? {
        window.show()?;
    }
    window.set_focus()
}

fn toggle(window: &WebviewWindow) -> tauri::Result<()> {
    if window.is_visible()?
        && !window.is_minimized()?
        && (window.is_focused()? || crate::window_pin::is_pinned(window))
    {
        window.hide()
    } else {
        show(window)
    }
}

pub fn plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, key, event| {
            if event.state != ShortcutState::Released {
                return;
            }
            let state = app.state::<WindowShortcut>();
            if !state
                .0
                .try_lock()
                .is_ok_and(|active| active.as_ref() == Some(key))
            {
                return;
            }
            let target = app.clone();
            let _ = app.run_on_main_thread(move || toggle_main(&target));
        })
        .build()
}

fn toggle_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = toggle(&window) {
            let _ = window.emit(
                "window-shortcut-error",
                format!("ウィンドウを切り替えられませんでした。 {error}"),
            );
        }
    }
}
