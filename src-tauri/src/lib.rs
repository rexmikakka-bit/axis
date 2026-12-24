// The Default layout is drawn on a 1640 x 1136 workspace (PRESET_SIZE in src/desktop/layout.js), plus
// the grid's 8 px margin; the app's header and status bar take another 76 px. A smaller window still
// works, the layout is just squeezed to fit it.
#[cfg(desktop)]
const DEFAULT_LAYOUT_INNER: (f64, f64) = (1648.0, 1220.0);

/// Open the main window big enough for the Default layout, as far as the screen allows: that size,
/// shortened to the screen's height and centred, or maximised when the screen is too narrow for it.
#[cfg(desktop)]
fn fit_main_window(app: &tauri::App) -> tauri::Result<()> {
  use tauri::{LogicalSize, Manager};
  let Some(win) = app.get_webview_window("main") else { return Ok(()) };
  let Some(monitor) = win.current_monitor()? else { return Ok(()) };
  let scale = monitor.scale_factor();
  let area = monitor.work_area().size.to_logical::<f64>(scale);
  // The title bar and borders sit outside the inner size, so the screen holds less than its height.
  let inner = win.inner_size()?.to_logical::<f64>(scale);
  let outer = win.outer_size()?.to_logical::<f64>(scale);
  let (frame_w, frame_h) = (outer.width - inner.width, outer.height - inner.height);
  let (w, h) = DEFAULT_LAYOUT_INNER;
  if w + frame_w > area.width {
    return win.maximize();
  }
  win.set_size(LogicalSize::new(w, h.min(area.height - frame_h)))?;
  win.center()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut builder = tauri::Builder::default();
  // ESI login comes back as eveauth-visviva://auth-callback?code=… (the phone's callback, already
  // registered on the EVE application). On Windows the OS answers a link by LAUNCHING the app with
  // it as an argument; single-instance (first, as its docs require) hands that to the window already
  // open instead of a second copy, and its deep-link feature re-emits it as a deep-link event, which
  // src/desktop/esi-desktop.js listens for. A second launch with no link just raises the window.
  #[cfg(desktop)]
  {
    builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
      use tauri::Manager;
      if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
      }
    }));
  }
  builder
    .plugin(tauri_plugin_deep_link::init())
    // Requests from Rust, where CORS does not apply: mutamarket.com sends no CORS headers, so a
    // webview fetch to it is refused. Scoped to its API in capabilities/default.json.
    .plugin(tauri_plugin_http::init())
    // Links out (MutaMarket listings) in the system browser: the webview refuses window.open.
    .plugin(tauri_plugin_opener::init())
    .setup(|app| {
      // Point the eveauth-visviva scheme at THIS executable. An installer registers it at install
      // time; a dev build or a moved install would otherwise leave Windows launching a stale path.
      #[cfg(any(windows, target_os = "linux"))]
      {
        use tauri_plugin_deep_link::DeepLinkExt;
        if let Err(e) = app.deep_link().register_all() {
          log::warn!("could not register the eveauth-visviva link handler: {e}");
        }
      }
      #[cfg(desktop)]
      if let Err(e) = fit_main_window(app) {
        log::warn!("could not size the main window: {e}");
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
