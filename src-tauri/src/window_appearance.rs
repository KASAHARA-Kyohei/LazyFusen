use crate::files::{FileError, FileResult};
use tauri::WebviewWindow;

#[tauri::command]
pub async fn set_window_opacity(window: WebviewWindow, percent: u8) -> FileResult<()> {
    if window.label() != "main" || !(50..=100).contains(&percent) {
        return Err(FileError::new(
            "window",
            "不透明度は50〜100%の範囲で指定してください",
        ));
    }
    #[cfg(target_os = "macos")]
    return with_appkit_window(window, move |_, native, _| {
        native.setAlphaValue(f64::from(percent) / 100.0);
        Ok(())
    })
    .await;
    #[cfg(not(target_os = "macos"))]
    Err(FileError::new(
        "window",
        "この環境ではウィンドウ全体の不透明度を変更できません",
    ))
}

#[cfg(target_os = "macos")]
pub async fn with_appkit_window(
    window: WebviewWindow,
    update: impl FnOnce(&WebviewWindow, &objc2_app_kit::NSWindow, objc2::MainThreadMarker) -> FileResult<()>
        + Send
        + 'static,
) -> FileResult<()> {
    use objc2::{rc::Retained, MainThreadMarker};
    use objc2_app_kit::NSWindow;
    use tauri::async_runtime::channel;

    fn window_error(error: impl std::fmt::Display) -> FileError {
        FileError::new(
            "window",
            format!("ウィンドウを操作できませんでした。 {error}"),
        )
    }

    let (sender, mut receiver) = channel(1);
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let result = (|| {
                let main = MainThreadMarker::new()
                    .ok_or_else(|| window_error("メインスレッドが必要です"))?;
                let handle = target.ns_window().map_err(window_error)?.cast::<NSWindow>();
                // SAFETY: Tauri gives us its live NSWindow on the main thread. Retain
                // it so it stays alive if AppKit dispatches window events below.
                let native = unsafe { Retained::retain(handle) }
                    .ok_or_else(|| window_error("ウィンドウがありません"))?;
                update(&target, &native, main)
            })();
            let _ = sender.try_send(result);
        })
        .map_err(window_error)?;
    receiver
        .recv()
        .await
        .ok_or_else(|| window_error("ウィンドウが閉じられました"))?
}
