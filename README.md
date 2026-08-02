# Spicetify Miniplayer with Lyrics

Floating, lightweight custom miniplayer for Spotify Desktop via Spicetify, built on Chromium native Document Picture-in-Picture (PiP) API.

![Preview](preview.png)

## Key Features

- **Native Document Picture-in-Picture (PiP)**: Opened via `window.documentPictureInPicture.requestWindow()`. Completely free of Electron framing and DevTools headers, with native Always-On-Top OS behavior.
- **Top Drag Handle Bar**: Custom top header (`:::`) with `-webkit-app-region: drag` support for smooth window repositioning.
- **Synced Lyrics Engine**: Powered by LRCLIB API (`syncedLyrics` / `plainLyrics`) with automatic queue prefetching. Renders GPU-composited 3D sliding scroll (`translate3d`) with top and bottom linear gradient overlays.
- **Double-Click Cover Lyrics Toggle**: Double-clicking the album cover (`ondblclick`) instantly toggles lyrics visibility. Toggling off shuts down background lyrics fetching, prefetching, and line-sync loops to conserve system resources.
- **Invisible Volume Control (Touchpad-Aware)**: Scrolling the mouse wheel or touchpad anywhere over the miniplayer window adjusts Spotify volume (`±5%` default, `±1%` with `Shift`). Includes gesture inertia filtering and a floating glassmorphism volume HUD that fades smoothly.
- **Playback Controls & Heart Sync**: Integrated Previous, Play/Pause, Next controls, discrete 300ms low-CPU progress bar ticks, and real-time Spotify Library (`contains`) heart status synchronization.
- **Window Size Persistence**: Automatically saves miniplayer width and height (`custom_miniplayer_w` / `custom_miniplayer_h`) to Spicetify LocalStorage on resize.

## Controls Summary

| Gesture / Action | Action Description |
| --- | --- |
| **Top Bar Drag (`:::`)** | Move the floating miniplayer window across the screen. |
| **Double-Click Track Cover** | Toggle synchronized lyrics display on or off (halts background API loops when off). |
| **Mouse / Touchpad Scroll** | Adjust volume up/down anywhere over the window (`±5%`). |
| **Shift + Scroll** | Precision volume adjustments (`±1%`). |
| **Heart Icon Click** | Optimistic toggle to add or remove current track from Liked Songs. |
| **Play / Pause / Next / Prev** | Immediate playback state control. |

## Installation

1. Copy `spicetify-miniplayer-lyrics.js` to your Spicetify extensions directory:
   - **Windows**: `%LOCALAPPDATA%\spicetify\Extensions\`

2. Enable and apply the extension using Spicetify CLI:
   ```bash
   spicetify config extensions spicetify-miniplayer-lyrics.js
   spicetify apply
   ```
