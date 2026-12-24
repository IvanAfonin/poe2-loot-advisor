//! The overlay's window, drawn with GDI. It lives on its own thread and is drawn once per advice.

use std::{
    ptr::null_mut,
    sync::{
        Mutex,
        atomic::{AtomicIsize, Ordering},
    },
    thread,
};

use windows_sys::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        Graphics::Gdi::{
            BeginPaint, CreateFontW, CreateSolidBrush, DT_CALCRECT, DT_EDITCONTROL,
            DT_END_ELLIPSIS, DT_NOPREFIX, DT_RIGHT, DT_SINGLELINE, DT_WORDBREAK, DeleteObject,
            DrawTextW, EndPaint, FW_NORMAL, FW_SEMIBOLD, FillRect, FrameRect, GetMonitorInfoW, HDC,
            HFONT, InvalidateRect, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromPoint,
            PAINTSTRUCT, SelectObject, SetBkMode, SetTextColor, TRANSPARENT, UpdateWindow,
        },
        System::LibraryLoader::GetModuleHandleW,
        UI::{
            HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI},
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, GetClientRect, GetCursorPos,
                GetMessageW, HWND_TOPMOST, KillTimer, LWA_ALPHA, MSG, PostMessageW, RegisterClassW,
                SW_HIDE, SWP_NOACTIVATE, SWP_SHOWWINDOW, SetLayeredWindowAttributes, SetTimer,
                SetWindowPos, ShowWindow, WM_APP, WM_ERASEBKGND, WM_PAINT, WM_TIMER, WNDCLASSW,
                WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
                WS_EX_TRANSPARENT, WS_POPUP,
            },
        },
    },
    w,
};

use super::{Advice, place};

// Sizes at 100% display scale.
const WIDTH: i32 = 340;
const HEIGHT: i32 = 128;
const PADDING: i32 = 12;
/// Distance from the mouse pointer, so the item's own tooltip stays readable.
const GAP: i32 = 24;

const VISIBLE_FOR_MS: u32 = 4000;
const NEW_ADVICE: u32 = WM_APP;
const HIDE_TIMER: usize = 1;

// The same colours as in `src/index.css`.
const BACKGROUND: u32 = 0x21252e;
const BORDER: u32 = 0x6e7484;
const TEXT: u32 = 0xe6e8ec;

fn verdict_color(verdict: &str) -> u32 {
    match verdict {
        "trade" => 0xeec96c,
        "keep" => 0x79dbb2,
        "check" => 0x75caf2,
        "identify" => 0xe6a4e0,
        _ => 0xa3a8b1,
    }
}

fn rarity_color(rarity: &str) -> u32 {
    match rarity {
        "Magic" => 0xa3a9f6,
        "Rare" => 0xf2e075,
        "Unique" => 0xf0995b,
        "Currency" => 0xd9c59b,
        "Gem" => 0x63cfc9,
        _ => TEXT,
    }
}

struct Content {
    advice: Advice,
    dpi: i32,
}

/// The window handle, or 0 while there is no window.
static WINDOW: AtomicIsize = AtomicIsize::new(0);
static CONTENT: Mutex<Option<Content>> = Mutex::new(None);

/// Makes the hidden window. It waits for advice without using the processor.
pub fn spawn() {
    thread::spawn(|| {
        // SAFETY: the class and window names are static, and all calls that need the window's own
        // thread are on this one.
        unsafe {
            let instance = GetModuleHandleW(null_mut());
            let class = WNDCLASSW {
                lpfnWndProc: Some(handle),
                hInstance: instance,
                lpszClassName: w!("PoE2LootAdvisorOverlay"),
                ..std::mem::zeroed()
            };
            RegisterClassW(&class);
            let window = CreateWindowExW(
                WS_EX_TOPMOST
                    | WS_EX_NOACTIVATE
                    | WS_EX_TOOLWINDOW
                    | WS_EX_LAYERED
                    | WS_EX_TRANSPARENT,
                class.lpszClassName,
                w!("PoE2 Loot Advisor overlay"),
                WS_POPUP,
                0,
                0,
                WIDTH,
                HEIGHT,
                null_mut(),
                null_mut(),
                instance,
                null_mut(),
            );
            if window.is_null() {
                return;
            }
            // Fully opaque. Clicks only pass through to other programs when a window is layered.
            SetLayeredWindowAttributes(window, 0, 255, LWA_ALPHA);
            WINDOW.store(window as isize, Ordering::Release);

            let mut message: MSG = std::mem::zeroed();
            while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
                DispatchMessageW(&message);
            }
        }
    });
}

pub fn show(advice: Advice) {
    let window = WINDOW.load(Ordering::Acquire) as HWND;
    if window.is_null() {
        return;
    }
    *CONTENT.lock().expect("not poisoned") = Some(Content { advice, dpi: 96 });
    // SAFETY: posting to a window from another thread is allowed.
    unsafe { PostMessageW(window, NEW_ADVICE, 0, 0) };
}

unsafe extern "system" fn handle(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    // SAFETY: Windows calls this on the window's thread with a valid window.
    unsafe {
        match message {
            NEW_ADVICE => appear(window),
            WM_TIMER => {
                KillTimer(window, HIDE_TIMER);
                ShowWindow(window, SW_HIDE);
            }
            WM_PAINT => {
                let mut paint: PAINTSTRUCT = std::mem::zeroed();
                let context = BeginPaint(window, &mut paint);
                if let Some(content) = CONTENT.lock().expect("not poisoned").as_ref() {
                    draw(window, context, content);
                }
                EndPaint(window, &paint);
            }
            // Drawing covers the whole window.
            WM_ERASEBKGND => return 1,
            _ => return DefWindowProcW(window, message, wparam, lparam),
        }
    }
    0
}

/// Moves the window next to the pointer and shows it without giving it the focus.
unsafe fn appear(window: HWND) {
    // SAFETY: all pointers are to local values, and the caller passes a valid window.
    unsafe {
        let mut pointer = POINT { x: 0, y: 0 };
        GetCursorPos(&mut pointer);
        let monitor = MonitorFromPoint(pointer, MONITOR_DEFAULTTONEAREST);
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = size_of::<MONITORINFO>() as u32;
        GetMonitorInfoW(monitor, &mut info);
        let (mut dpi, mut dpi_y) = (96, 96);
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
        let dpi = dpi as i32;
        if let Some(content) = CONTENT.lock().expect("not poisoned").as_mut() {
            content.dpi = dpi;
        }

        let scale = |size: i32| size * dpi / 96;
        let (width, height, gap) = (scale(WIDTH), scale(HEIGHT), scale(GAP));
        let screen = info.rcMonitor;
        SetWindowPos(
            window,
            HWND_TOPMOST,
            place(pointer.x, width, gap, screen.left, screen.right),
            place(pointer.y, height, gap, screen.top, screen.bottom),
            width,
            height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
        InvalidateRect(window, null_mut(), 0);
        UpdateWindow(window);
        // Starts over when the timer is already running.
        SetTimer(window, HIDE_TIMER, VISIBLE_FOR_MS, None);
    }
}

/// 0xRRGGBB to the order that GDI uses.
const fn color(rgb: u32) -> u32 {
    (rgb & 0xff) << 16 | rgb & 0xff00 | rgb >> 16 & 0xff
}

unsafe fn font(size: i32, weight: u32) -> HFONT {
    const DEFAULT_CHARSET: u32 = 1;
    const CLEARTYPE_QUALITY: u32 = 5;
    // SAFETY: the font name is static.
    unsafe {
        CreateFontW(
            -size,
            0,
            0,
            0,
            weight as i32,
            0,
            0,
            0,
            DEFAULT_CHARSET,
            0,
            0,
            CLEARTYPE_QUALITY,
            0,
            w!("Segoe UI"),
        )
    }
}

unsafe fn draw(window: HWND, context: HDC, Content { advice, dpi }: &Content) {
    let scale = |size: i32| size * dpi / 96;
    // SAFETY: the context is valid while painting, the text buffers outlive their calls, and the
    // fonts and brushes made here are deleted after they are no longer selected.
    unsafe {
        let mut area: RECT = std::mem::zeroed();
        GetClientRect(window, &mut area);
        for (brush, fill) in [(BACKGROUND, true), (BORDER, false)] {
            let brush = CreateSolidBrush(color(brush));
            if fill {
                FillRect(context, &area, brush);
            } else {
                FrameRect(context, &area, brush);
            }
            DeleteObject(brush);
        }
        SetBkMode(context, TRANSPARENT as i32);

        let title = font(scale(18), FW_SEMIBOLD);
        let strong = font(scale(15), FW_SEMIBOLD);
        let normal = font(scale(14), FW_NORMAL);
        let original = SelectObject(context, title);

        let line = |font: HFONT, text: &str, rgb: u32, mut rect: RECT, format: u32| {
            let mut text: Vec<u16> = text.encode_utf16().collect();
            SelectObject(context, font);
            SetTextColor(context, color(rgb));
            DrawTextW(
                context,
                text.as_mut_ptr(),
                text.len() as i32,
                &mut rect,
                format | DT_NOPREFIX,
            );
            rect
        };
        let row = |top: i32, bottom: i32| RECT {
            left: area.left + scale(PADDING),
            top: scale(top),
            right: area.right - scale(PADDING),
            bottom: scale(bottom),
        };
        let one_line = DT_SINGLELINE | DT_END_ELLIPSIS;

        let mut label = row(8, 34);
        if let Some(value) = &advice.value {
            let rect = row(10, 34);
            line(strong, value, TEXT, rect, DT_SINGLELINE | DT_RIGHT);
            let size = line(strong, value, TEXT, rect, DT_SINGLELINE | DT_CALCRECT);
            label.right -= size.right - size.left + scale(PADDING);
        }
        line(
            title,
            &advice.label,
            verdict_color(&advice.verdict),
            label,
            one_line,
        );
        line(
            strong,
            &advice.name,
            rarity_color(&advice.rarity),
            row(36, 58),
            one_line,
        );
        // The edit control flag leaves out a last line that would only fit partly.
        let wrap = DT_WORDBREAK | DT_END_ELLIPSIS | DT_EDITCONTROL;
        line(normal, &advice.reason, TEXT, row(62, 120), wrap);

        SelectObject(context, original);
        for font in [title, strong, normal] {
            DeleteObject(font);
        }
    }
}
