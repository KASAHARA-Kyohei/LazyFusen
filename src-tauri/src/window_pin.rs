use crate::files::{FileError, FileResult};
use tauri::WebviewWindow;

fn pin_error(error: impl std::fmt::Display) -> FileError {
    FileError::new(
        "window",
        format!("前面固定を切り替えられませんでした。 {error}"),
    )
}

#[tauri::command]
pub async fn set_window_pinned(window: WebviewWindow, pinned: bool) -> FileResult<()> {
    if window.label() != "main" {
        return Err(pin_error("対象のウィンドウが見つかりません"));
    }
    #[cfg(target_os = "macos")]
    return macos::set_pinned(window, pinned).await;
    #[cfg(not(target_os = "macos"))]
    window.set_always_on_top(pinned).map_err(pin_error)
}

#[cfg(target_os = "macos")]
pub use macos::OriginalWindowState;

pub fn is_pinned(window: &WebviewWindow) -> bool {
    #[cfg(target_os = "macos")]
    return macos::is_pinned(window);
    #[cfg(not(target_os = "macos"))]
    window.is_always_on_top().unwrap_or_default()
}

#[cfg(target_os = "macos")]
mod macos {
    use super::{pin_error, FileResult, WebviewWindow};
    use crate::window_appearance::with_appkit_window;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{
        NSApp, NSApplicationActivationPolicy as Policy, NSStatusWindowLevel, NSWindow,
        NSWindowCollectionBehavior as Behavior,
    };
    use objc2_foundation::NSProcessInfo;
    use std::sync::Mutex;
    use tauri::Manager;

    #[derive(Default)]
    pub struct OriginalWindowState(Mutex<Option<(Behavior, isize, Policy)>>);

    pub fn is_pinned(window: &WebviewWindow) -> bool {
        window
            .state::<OriginalWindowState>()
            .0
            .try_lock()
            .is_ok_and(|state| state.is_some())
    }

    pub async fn set_pinned(window: WebviewWindow, pinned: bool) -> FileResult<()> {
        with_appkit_window(window, move |window, native, main| {
            update_window(window, native, main, pinned)
        })
        .await
    }

    fn update_window(
        window: &WebviewWindow,
        native: &NSWindow,
        main: MainThreadMarker,
        pinned: bool,
    ) -> FileResult<()> {
        let app = NSApp(main);
        let state = window.state::<OriginalWindowState>();
        let mut original = state.0.lock().map_err(pin_error)?;
        if pinned {
            let saved = original.unwrap_or_else(|| {
                (
                    native.collectionBehavior(),
                    native.level(),
                    app.activationPolicy(),
                )
            });
            // Accessory windows can accompany another app's full-screen Space.
            if !app.setActivationPolicy(Policy::Accessory) {
                return Err(pin_error("フルスクリーン用の表示を開始できませんでした"));
            }
            *original = Some(saved);
            let (behavior, _, _) = saved;
            let mut overlay = behavior
                & !(Behavior::MoveToActiveSpace
                    | Behavior::Managed
                    | Behavior::Transient
                    | Behavior::FullScreenPrimary
                    | Behavior::FullScreenNone);
            overlay.insert(
                Behavior::CanJoinAllSpaces | Behavior::Stationary | Behavior::FullScreenAuxiliary,
            );
            if NSProcessInfo::processInfo()
                .operatingSystemVersion()
                .majorVersion
                >= 13
            {
                overlay.remove(Behavior::Primary | Behavior::Auxiliary);
                overlay.insert(Behavior::CanJoinAllApplications);
            }
            native.setCollectionBehavior(overlay);
            native.setLevel(NSStatusWindowLevel);
            if native.isVisible() && !native.isMiniaturized() {
                native.orderFrontRegardless();
            }
        } else if let Some((behavior, level, policy)) = *original {
            if !app.setActivationPolicy(policy) {
                return Err(pin_error("通常のアプリ表示に戻せませんでした"));
            }
            native.setLevel(level);
            native.setCollectionBehavior(behavior);
            *original = None;
        }
        Ok(())
    }
}
