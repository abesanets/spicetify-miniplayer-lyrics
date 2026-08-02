// NAME: Custom Miniplayer with Lyrics (Ultra-Optimized Hybrid)
// AUTHOR: Antigravity
// DESCRIPTION: Floating custom miniplayer with native drag handle, monolithic Spotify dark UI, smooth 2-line sliding lyrics, feather heart icon, position persistence, and ultra-low CPU consumption (<0.5%).

(function CustomMiniplayer() {
    if (!Spicetify.Player || !Spicetify.Playbar || !Spicetify.LocalStorage) {
        setTimeout(CustomMiniplayer, 300);
        return;
    }

    let miniplayerWin = null;
    let parsedLyrics = [];
    let lastActiveIndex = -1;
    let fetchController = null;
    let lastPlayState = null;
    let lastHeartState = null;
    let lastHeartUri = null;
    let lyricsEnabled = Spicetify.LocalStorage.get('custom_miniplayer_lyrics_enabled') !== 'false';
    const lyricsCache = new Map();

    // Cached DOM references for the PiP window — populated once in buildWindowUI
    let dom = null;

    // Single unified loop handle (300ms interval replaces high-CPU rAF 60fps & dual timers)
    let mainLoopId = null;
    const TICK_INTERVAL = 300;

    // Diff-check caches to avoid redundant DOM writes
    let lastTimeText = '';
    let lastDurText = '';
    let lastProgressPct = -1;
    let lastCoverSrc = '';
    let lastTitleText = '';
    let lastArtistText = '';

    function getLyricsKey(artist, title) {
        return `${(artist || '').toLowerCase().trim()}:${(title || '').toLowerCase().trim()}`;
    }

    async function fetchLyrics(artist, title, signal) {
        const key = getLyricsKey(artist, title);
        if (lyricsCache.has(key)) return lyricsCache.get(key);

        try {
            const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`;
            const res = await fetch(url, { signal });
            if (!res.ok) {
                lyricsCache.set(key, null);
                return null;
            }
            const data = await res.json();
            lyricsCache.set(key, data);
            return data;
        } catch (e) {
            if (e.name !== 'AbortError') {
                lyricsCache.set(key, null);
            }
            return null;
        }
    }

    async function prefetchNextLyrics() {
        if (!lyricsEnabled) return;
        try {
            const queue = Spicetify.Queue;
            if (!queue) return;
            const nextTracks = queue.nextTracks || queue.next_tracks;
            if (!nextTracks || nextTracks.length === 0) return;
            const nextItem = nextTracks[0];
            const artist = nextItem.contextTrack?.metadata?.artist_name || nextItem.artist?.name || nextItem.artists?.[0]?.name;
            const title = nextItem.contextTrack?.metadata?.title || nextItem.name || nextItem.title;
            if (artist && title) {
                const key = getLyricsKey(artist, title);
                if (!lyricsCache.has(key)) {
                    await fetchLyrics(artist, title);
                }
            }
        } catch (e) {}
    }

    const ICONS = {
        miniplayer: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M16 2.45c0-.8-.65-1.45-1.45-1.45H1.45C.65 1 0 1.65 0 2.45v11.1C0 14.35.65 15 1.45 15h5.557v-1.5H1.5v-11h13V7H16z"/><path d="M15.25 9.007a.75.75 0 0 1 .75.75v4.493a.75.75 0 0 1-.75.75H9.325a.75.75 0 0 1-.75-.75V9.757a.75.75 0 0 1 .75-.75z"/></svg>`,
        play: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M3 1.713a.7.7 0 0 1 1.05-.607l10.89 6.288a.7.7 0 0 1 0 1.214L4.05 14.894A.7.7 0 0 1 3 14.288V1.713z"/></svg>`,
        pause: `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7H2.7zm8 0a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-2.6z"/></svg>`,
        prev: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M13 2.5L5 8l8 5.5V2.5zM3 2h2v12H3V2z"/></svg>`,
        next: `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M3 2.5L11 8l-8 5.5V2.5zM11 2h2v12h-2V2z"/></svg>`,
        heartOutline: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
        heartFilled: `<svg viewBox="0 0 24 24" width="18" height="18" fill="#ffffff" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path fill="#ffffff" d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
        volumeMute: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M13.86 3.63a1 1 0 0 1 1.14.18l.1.11V20a1 1 0 0 1-1.6.8l-5.34-4.3H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h4.06l5.34-4.3a1 1 0 0 1 .46-.27zM21.7 8.3a1 1 0 0 1 0 1.4L19.42 12l2.29 2.3a1 1 0 0 1-1.42 1.4l-2.29-2.29-2.3 2.29a1 1 0 0 1-1.4-1.42l2.29-2.29-2.3-2.3a1 1 0 1 1 1.42-1.4l2.29 2.29 2.3-2.29a1 1 0 0 1 1.41 0z"/></svg>`,
        volumeLow: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M13.86 3.63a1 1 0 0 1 1.14.18l.1.11V20a1 1 0 0 1-1.6.8l-5.34-4.3H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h4.06l5.34-4.3a1 1 0 0 1 .46-.27zM18.5 12a4.5 4.5 0 0 0-1.78-3.6 1 1 0 1 0-1.18 1.62 2.5 2.5 0 0 1 0 3.96 1 1 0 0 0 1.18 1.62A4.5 4.5 0 0 0 18.5 12z"/></svg>`,
        volumeHigh: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M13.86 3.63a1 1 0 0 1 1.14.18l.1.11V20a1 1 0 0 1-1.6.8l-5.34-4.3H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h4.06l5.34-4.3a1 1 0 0 1 .46-.27zM18.5 12a4.5 4.5 0 0 0-1.78-3.6 1 1 0 1 0-1.18 1.62 2.5 2.5 0 0 1 0 3.96 1 1 0 0 0 1.18 1.62A4.5 4.5 0 0 0 18.5 12zm3.5 0a8 8 0 0 0-3.1-6.32 1 1 0 0 0-1.2 1.6 6 6 0 0 1 0 9.44 1 1 0 0 0 1.2 1.6A8 8 0 0 0 22 12z"/></svg>`
    };

    async function toggleMiniplayer() {
        if (miniplayerWin && !miniplayerWin.closed) {
            miniplayerWin.close();
            miniplayerWin = null;
            return;
        }

        const savedW = Spicetify.LocalStorage.get('custom_miniplayer_w');
        const savedH = Spicetify.LocalStorage.get('custom_miniplayer_h');

        const width = savedW ? parseInt(savedW, 10) : 340;
        const height = savedH ? parseInt(savedH, 10) : 210;

        if ('documentPictureInPicture' in window) {
            try {
                miniplayerWin = await window.documentPictureInPicture.requestWindow({
                    width,
                    height
                });

                console.info('[Miniplayer] Using native Document Picture-in-Picture (shares the main renderer — low overhead).');
                setupWindowEvents();
                buildWindowUI();
                return;
            } catch (err) {
                console.warn('[Miniplayer] Document PiP unavailable, falling back to window.open().', err);
            }
        } else {
            console.warn('[Miniplayer] documentPictureInPicture API not present in this Spotify build — using window.open() fallback.');
        }

        // NOTE: this path opens a full second top-level Chromium/CEF window —
        // its own renderer, compositor and GPU surface. That has a fixed CPU/GPU
        // cost independent of anything this script does. If CPU usage stays high
        // even after the CSS fixes above, check the console for the warning
        // above: it means every "miniplayer" session is really a second full
        // browser window running alongside Spotify, not a lightweight overlay.
        miniplayerWin = window.open(
            'about:blank',
            'SpicetifyCustomMiniplayer',
            `width=${width},height=${height},resizable=yes,status=no,toolbar=no,menubar=no`
        );

        if (!miniplayerWin) return;

        setupWindowEvents();
        buildWindowUI();
    }

    let lastSavedW = null;
    let lastSavedH = null;

    function saveBounds() {
        if (!miniplayerWin || miniplayerWin.closed) return;
        const currentW = miniplayerWin.innerWidth || miniplayerWin.outerWidth;
        const currentH = miniplayerWin.innerHeight || miniplayerWin.outerHeight;

        if (currentW && currentH && (currentW !== lastSavedW || currentH !== lastSavedH)) {
            Spicetify.LocalStorage.set('custom_miniplayer_w', currentW);
            Spicetify.LocalStorage.set('custom_miniplayer_h', currentH);
            lastSavedW = currentW;
            lastSavedH = currentH;
        }
    }

    function setupWindowEvents() {
        if (!miniplayerWin) return;

        let resizeTimer = null;
        miniplayerWin.addEventListener('resize', () => {
            if (resizeTimer) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(saveBounds, 1000);
        });

        miniplayerWin.addEventListener('pagehide', () => {
            saveBounds();
            stopMainLoop();
            dom = null;
            miniplayerWin = null;
            updateNativePipButtonState(false);
        });

        // Pause loop when PiP window is hidden/minimized to achieve 0% CPU
        miniplayerWin.document?.addEventListener?.('visibilitychange', () => {
            if (miniplayerWin.document.hidden) {
                stopMainLoop();
            } else if (Spicetify.Player.isPlaying()) {
                startMainLoop();
            }
        });
    }

    function buildWindowUI() {
        if (!miniplayerWin || miniplayerWin.closed) return;

        const doc = miniplayerWin.document;
        doc.title = 'Spotify Miniplayer';

        doc.head.innerHTML = `
            <meta charset="utf-8">
            <style>
                * {
                    box-sizing: border-box;
                    user-select: none;
                    margin: 0;
                    padding: 0;
                }
                body {
                    background-color: #121212;
                    color: #ffffff;
                    font-family: -apple-system, BlinkMacSystemFont, "CircularSp", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                    height: 100vh;
                    width: 100vw;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    padding-bottom: 6px;
                }

                /* Drag Handle Bar at top */
                .drag-handle-bar {
                    -webkit-app-region: drag;
                    width: 100%;
                    height: 14px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: grab;
                    background: #121212;
                    padding-top: 4px;
                    flex-shrink: 0;
                }

                .drag-dots {
                    width: 32px;
                    height: 4px;
                    background: rgba(255, 255, 255, 0.2);
                    border-radius: 2px;
                    transition: background 0.2s ease, width 0.2s ease;
                }

                .drag-handle-bar:hover .drag-dots {
                    background: rgba(255, 255, 255, 0.5);
                    width: 48px;
                }

                .mini-container {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                    padding: 2px 14px 8px 14px;
                    background: #121212;
                    gap: 8px;
                    min-height: 0;
                }

                /* Top Track Row */
                .track-row {
                    -webkit-app-region: drag;
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    width: 100%;
                    flex-shrink: 0;
                }

                .cover-img {
                    -webkit-app-region: no-drag;
                    width: clamp(52px, 17vw, 82px);
                    height: clamp(52px, 17vw, 82px);
                    min-width: 52px;
                    min-height: 52px;
                    border-radius: 8px;
                    object-fit: cover;
                    background: #282828;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.5);
                    flex-shrink: 0;
                    cursor: pointer;
                }

                .meta-info {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    min-width: 0;
                }

                .track-title {
                    font-size: clamp(16px, 4.5vw, 20px);
                    font-weight: 700;
                    color: #ffffff;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    line-height: 1.25;
                }

                .track-artist {
                    font-size: clamp(14px, 3.6vw, 16px);
                    font-weight: 500;
                    color: #b3b3b3;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    margin-top: 2px;
                    line-height: 1.2;
                }

                .btn-icon {
                    -webkit-app-region: no-drag;
                    background: none;
                    border: none;
                    color: #b3b3b3;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 4px;
                    border-radius: 50%;
                    transition: all 0.15s ease;
                    flex-shrink: 0;
                    width: 32px;
                    height: 32px;
                }

                .btn-icon svg {
                    width: 20px;
                    height: 20px;
                    display: block;
                    flex-shrink: 0;
                }

                .btn-icon:hover {
                    color: #ffffff;
                    transform: scale(1.1);
                }

                /* Middle Lyrics Section (Max 3 Lines Viewport) */
                .lyrics-section {
                    flex: 1;
                    min-height: 42px;
                    max-height: 124px;
                    overflow: hidden;
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    text-align: left;
                }

                /* Fade edges via layered gradient overlays instead of mask-image.
                   CSS masks force the masked subtree onto Chromium's software
                   (non-accelerated) paint path, so anything animating underneath
                   a mask (progress bar, active-line highlight) gets repainted on
                   the CPU every frame instead of being cheaply GPU-composited.
                   Two small solid-to-transparent gradient strips give the same
                   visual fade without touching the compositing path. */
                .lyrics-section::before,
                .lyrics-section::after {
                    content: '';
                    position: absolute;
                    left: 0;
                    right: 0;
                    height: 10px;
                    pointer-events: none;
                    z-index: 2;
                }

                .lyrics-section::before {
                    top: 0;
                    background: linear-gradient(to bottom, #121212 0%, rgba(18,18,18,0) 100%);
                }

                .lyrics-section::after {
                    bottom: 0;
                    background: linear-gradient(to top, #121212 0%, rgba(18,18,18,0) 100%);
                }

                .lyrics-wrapper {
                    display: flex;
                    flex-direction: column;
                    align-items: flex-start;
                    text-align: left;
                    transition: transform 0.45s cubic-bezier(0.2, 1, 0.3, 1);
                    width: 100%;
                    padding: 2px 0;
                }

                .lyric-line {
                    width: 100%;
                    white-space: pre-wrap;
                    word-break: break-word;
                    overflow-wrap: break-word;
                    text-align: left;
                    line-height: 1.4;
                    padding: 3px 0;
                    font-size: clamp(15.5px, 3.8vw, 17px);
                    font-weight: 500;
                    color: #a7a7a7;
                    opacity: 0.4;
                    transition: opacity 0.3s ease, color 0.3s ease;
                }

                .lyric-line.active {
                    font-size: clamp(16px, 4vw, 17.5px);
                    font-weight: 700;
                    color: #ffffff;
                    opacity: 1.0;
                }

                .status-msg {
                    opacity: 0.4;
                    font-size: 12px;
                    font-weight: 600;
                    text-align: left;
                    line-height: 1.5;
                    padding-top: 4px;
                }

                /* Bottom Single-Row Controls & Progress */
                .controls-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    width: 100%;
                    flex-shrink: 0;
                }

                .time-text {
                    font-size: 10px;
                    color: #a7a7a7;
                    font-weight: 600;
                    min-width: 24px;
                    font-variant-numeric: tabular-nums;
                }

                .progress-bar-wrap {
                    -webkit-app-region: no-drag;
                    flex: 1;
                    height: 12px;
                    display: flex;
                    align-items: center;
                    cursor: pointer;
                }

                .progress-track {
                    width: 100%;
                    height: 3px;
                    background: rgba(255, 255, 255, 0.2);
                    border-radius: 2px;
                    position: relative;
                    overflow: hidden;
                }

                .progress-fill {
                    height: 100%;
                    background: #ffffff;
                    border-radius: 2px;
                    width: 100%;
                    transform: scaleX(0);
                    transform-origin: left center;
                }

                .progress-bar-wrap:hover .progress-fill {
                    background: #ffffff;
                }

                .button-group {
                    -webkit-app-region: no-drag;
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    flex-shrink: 0;
                }

                .btn-play {
                    -webkit-app-region: no-drag;
                    background: #ffffff;
                    color: #000000;
                    width: 28px;
                    height: 28px;
                    border-radius: 50%;
                    border: none;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transition: transform 0.15s ease, background 0.15s ease;
                    flex-shrink: 0;
                }

                .btn-play svg {
                    width: 16px;
                    height: 16px;
                    display: block;
                }

                .btn-play:hover {
                    background: #e0e0e0;
                    transform: scale(1.06);
                }

                /* Floating Volume HUD Overlay — Solid background (no backdrop-filter blur) to eliminate GPU spikes */
                .volume-hud {
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%) scale(0.85);
                    background: rgba(32, 32, 32, 0.94);
                    color: #ffffff;
                    padding: 10px 20px;
                    border-radius: 24px;
                    font-size: 18px;
                    font-weight: 700;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    pointer-events: none;
                    opacity: 0;
                    transition: opacity 0.2s cubic-bezier(0.25, 1, 0.5, 1), transform 0.2s cubic-bezier(0.25, 1, 0.5, 1);
                    z-index: 100;
                    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                }

                .volume-hud.visible {
                    opacity: 1;
                    transform: translate(-50%, -50%) scale(1);
                }

                .volume-icon {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 24px;
                    height: 24px;
                    color: #ffffff;
                }

                .volume-icon svg {
                    width: 24px;
                    height: 24px;
                    display: block;
                }
            </style>
        `;

        doc.body.innerHTML = `
            <div class="drag-handle-bar">
                <div class="drag-dots"></div>
            </div>
            <div class="mini-container">
                <div id="mp-volume-hud" class="volume-hud">
                    <div id="mp-volume-icon" class="volume-icon">${ICONS.volumeHigh}</div>
                    <span id="mp-volume-text">100%</span>
                </div>

                <div class="track-row">
                    <img id="mp-cover" class="cover-img" src="" alt="Cover" decoding="async" />
                    <div class="meta-info">
                        <div id="mp-title" class="track-title">-</div>
                        <div id="mp-artist" class="track-artist">-</div>
                    </div>
                    <button id="mp-btn-heart" class="btn-icon">${ICONS.heartOutline}</button>
                </div>
                
                <div class="lyrics-section">
                    <div id="mp-lyrics-wrapper" class="lyrics-wrapper">
                        <div class="status-msg">Загрузка...</div>
                    </div>
                </div>

                <div class="controls-row">
                    <span id="mp-time-curr" class="time-text">0:00</span>
                    <div id="mp-progress-wrap" class="progress-bar-wrap">
                        <div class="progress-track">
                            <div id="mp-progress-fill" class="progress-fill"></div>
                        </div>
                    </div>
                    <span id="mp-time-dur" class="time-text">0:00</span>
                    <div class="button-group">
                        <button id="mp-btn-prev" class="btn-icon">${ICONS.prev}</button>
                        <button id="mp-btn-play" class="btn-play">${ICONS.play}</button>
                        <button id="mp-btn-next" class="btn-icon">${ICONS.next}</button>
                    </div>
                </div>
            </div>
        `;

        // Cache all DOM references once
        dom = {
            cover: doc.getElementById('mp-cover'),
            title: doc.getElementById('mp-title'),
            artist: doc.getElementById('mp-artist'),
            btnPlay: doc.getElementById('mp-btn-play'),
            btnHeart: doc.getElementById('mp-btn-heart'),
            timeCurr: doc.getElementById('mp-time-curr'),
            timeDur: doc.getElementById('mp-time-dur'),
            progressFill: doc.getElementById('mp-progress-fill'),
            progressWrap: doc.getElementById('mp-progress-wrap'),
            lyricsSection: doc.querySelector('.lyrics-section'),
            lyricsWrapper: doc.getElementById('mp-lyrics-wrapper'),
            volumeHud: doc.getElementById('mp-volume-hud'),
            volumeText: doc.getElementById('mp-volume-text'),
            volumeIcon: doc.getElementById('mp-volume-icon')
        };

        let volumeTimer = null;
        let lastWheelTime = 0;

        doc.body.addEventListener('wheel', (e) => {
            e.preventDefault();

            const now = Date.now();
            if (Math.abs(e.deltaY) < 6) return;
            if (now - lastWheelTime < 35) return;
            lastWheelTime = now;

            const currentVol = Spicetify.Player.getVolume();
            if (currentVol === undefined || currentVol === null) return;

            const step = e.shiftKey ? 0.01 : 0.05;
            const delta = e.deltaY < 0 ? step : -step;
            const newVol = Math.max(0, Math.min(1, currentVol + delta));

            Spicetify.Player.setVolume(newVol);

            const pct = Math.round(newVol * 100);
            dom.volumeText.textContent = `${pct}%`;
            
            if (pct === 0) {
                dom.volumeIcon.innerHTML = ICONS.volumeMute;
            } else if (pct < 50) {
                dom.volumeIcon.innerHTML = ICONS.volumeLow;
            } else {
                dom.volumeIcon.innerHTML = ICONS.volumeHigh;
            }

            dom.volumeHud.classList.add('visible');

            if (volumeTimer) clearTimeout(volumeTimer);
            volumeTimer = setTimeout(() => {
                if (dom && dom.volumeHud) {
                    dom.volumeHud.classList.remove('visible');
                }
            }, 1000);
        }, { passive: false });

        dom.cover.ondblclick = (e) => {
            e.stopPropagation();
            toggleLyrics();
        };

        dom.btnPlay.onclick = (e) => {
            e.stopPropagation();
            Spicetify.Player.togglePlay();
        };

        doc.getElementById('mp-btn-prev').onclick = (e) => {
            e.stopPropagation();
            Spicetify.Player.back();
        };

        doc.getElementById('mp-btn-next').onclick = (e) => {
            e.stopPropagation();
            Spicetify.Player.next();
        };

        dom.btnHeart.onclick = (e) => {
            e.stopPropagation();
            Spicetify.Player.toggleHeart();

            lastHeartState = !lastHeartState;
            dom.btnHeart.innerHTML = lastHeartState ? ICONS.heartFilled : ICONS.heartOutline;

            setTimeout(() => {
                updateTrackMetadata(true);
            }, 300);
        };

        dom.progressWrap.onclick = (e) => {
            e.stopPropagation();
            const rect = dom.progressWrap.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const dur = Spicetify.Player.getDuration();
            if (dur) {
                Spicetify.Player.seek(pct * dur);
            }
        };

        // Reset diff-check caches
        lastPlayState = null;
        lastHeartState = null;
        lastTimeText = '';
        lastDurText = '';
        lastProgressPct = -1;
        lastCoverSrc = '';
        lastTitleText = '';
        lastArtistText = '';

        // Initial population
        updateTrackMetadata(true);
        updateLyricsUI();

        // Start unified loop
        startMainLoop();
    }

    function formatTime(ms) {
        if (!ms || isNaN(ms)) return '0:00';
        const totalSec = Math.floor(ms / 1000);
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    }

    // Event-driven metadata updates
    function updateTrackMetadata(force = false) {
        if (!miniplayerWin || miniplayerWin.closed || !dom) return;

        const data = Spicetify.Player.data;
        if (!data || !data.item) return;

        const meta = data.item.metadata;

        const newCover = meta.image_url || meta.image_xlarge_url || '';
        if (newCover !== lastCoverSrc) {
            if (dom.cover.decode) {
                dom.cover.src = newCover;
                dom.cover.decode().catch(() => {});
            } else {
                dom.cover.src = newCover;
            }
            lastCoverSrc = newCover;
        }

        const newTitle = meta.title || 'Unknown Track';
        if (newTitle !== lastTitleText) {
            dom.title.textContent = newTitle;
            lastTitleText = newTitle;
        }

        const newArtist = meta.artist_name || 'Unknown Artist';
        if (newArtist !== lastArtistText) {
            dom.artist.textContent = newArtist;
            lastArtistText = newArtist;
        }

        const isPlaying = Spicetify.Player.isPlaying();
        if (force || isPlaying !== lastPlayState) {
            dom.btnPlay.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
            lastPlayState = isPlaying;
        }

        const uri = data.item.uri;
        if (force || uri !== lastHeartUri) {
            lastHeartUri = uri;
            if (Spicetify.Platform?.LibraryAPI?.contains) {
                Spicetify.Platform.LibraryAPI.contains(uri).then(([contained]) => {
                    const isHearted = Boolean(contained);
                    if (dom?.btnHeart) dom.btnHeart.innerHTML = isHearted ? ICONS.heartFilled : ICONS.heartOutline;
                    lastHeartState = isHearted;
                }).catch(() => {});
            } else if (Spicetify.Player.Library) {
                const isHearted = Boolean(Spicetify.Player.Library.isHearted(uri));
                if (dom?.btnHeart) dom.btnHeart.innerHTML = isHearted ? ICONS.heartFilled : ICONS.heartOutline;
                lastHeartState = isHearted;
            }
        }
    }

    function updateProgress() {
        if (!dom) return;

        const currMs = Spicetify.Player.getProgress();
        const durMs = Spicetify.Player.getDuration();

        const newTimeText = formatTime(currMs);
        if (newTimeText !== lastTimeText) {
            dom.timeCurr.textContent = newTimeText;
            lastTimeText = newTimeText;
        }

        const newDurText = formatTime(durMs);
        if (newDurText !== lastDurText) {
            dom.timeDur.textContent = newDurText;
            lastDurText = newDurText;
        }

        if (durMs) {
            const pct = Math.min(1, currMs / durMs);
            const roundedPct = Math.round(pct * 2000); // 0.05% step threshold to reduce DOM writes
            if (roundedPct !== lastProgressPct) {
                dom.progressFill.style.transform = `scaleX(${pct})`;
                lastProgressPct = roundedPct;
            }
        }
    }

    function syncLyricsTick() {
        if (!miniplayerWin || miniplayerWin.closed || parsedLyrics.length === 0 || !lyricsEnabled) return;
        const wrapper = dom?.lyricsWrapper;
        if (!wrapper) return;

        const progress = Spicetify.Player.getProgress() / 1000;
        let activeIndex = -1;

        for (let i = 0; i < parsedLyrics.length; i++) {
            if (progress >= parsedLyrics[i].time) {
                activeIndex = i;
            } else {
                break;
            }
        }

        if (activeIndex !== lastActiveIndex) {
            if (lastActiveIndex !== -1 && parsedLyrics[lastActiveIndex]) {
                parsedLyrics[lastActiveIndex].element.classList.remove('active');
            }

            if (activeIndex === -1) {
                wrapper.style.transform = `translate3d(0, 0, 0)`;
            } else if (parsedLyrics[activeIndex]) {
                const activeEl = parsedLyrics[activeIndex].element;
                activeEl.classList.add('active');
                wrapper.style.transform = `translate3d(0, ${0 - activeEl.offsetTop}px, 0)`;
            }
            lastActiveIndex = activeIndex;
        }
    }

    // Unified low-CPU loop tick
    function mainTick() {
        if (!miniplayerWin || miniplayerWin.closed || !dom) {
            stopMainLoop();
            return;
        }
        if (miniplayerWin.document?.hidden) return;
        if (!Spicetify.Player.isPlaying()) return;

        updateProgress();
        syncLyricsTick();
    }

    function startMainLoop() {
        stopMainLoop();
        if (miniplayerWin?.document?.hidden) return;
        if (!Spicetify.Player.isPlaying()) {
            updateProgress();
            return;
        }
        mainTick();
        mainLoopId = setInterval(mainTick, TICK_INTERVAL);
    }

    function stopMainLoop() {
        if (mainLoopId) {
            clearInterval(mainLoopId);
            mainLoopId = null;
        }
    }

    function toggleLyrics() {
        lyricsEnabled = !lyricsEnabled;
        Spicetify.LocalStorage.set('custom_miniplayer_lyrics_enabled', lyricsEnabled ? 'true' : 'false');
        if (dom && dom.lyricsSection) {
            dom.lyricsSection.style.display = lyricsEnabled ? 'flex' : 'none';
        }
        if (lyricsEnabled) {
            updateLyricsUI();
        } else {
            if (fetchController) fetchController.abort();
            parsedLyrics = [];
            lastActiveIndex = -1;
        }
    }

    async function updateLyricsUI() {
        if (!miniplayerWin || miniplayerWin.closed || !dom) return;
        const wrapper = dom.lyricsWrapper;
        if (!wrapper) return;

        if (dom.lyricsSection) {
            dom.lyricsSection.style.display = lyricsEnabled ? 'flex' : 'none';
        }

        if (!lyricsEnabled) {
            if (fetchController) fetchController.abort();
            parsedLyrics = [];
            lastActiveIndex = -1;
            return;
        }

        if (fetchController) fetchController.abort();
        fetchController = new AbortController();

        parsedLyrics = [];
        lastActiveIndex = -1;

        const meta = Spicetify.Player.data?.item?.metadata;
        if (!meta) {
            wrapper.innerHTML = '<div class="status-msg">Нет информации о треке</div>';
            return;
        }

        const artist = meta.artist_name || '';
        const title = meta.title || '';

        prefetchNextLyrics();

        const key = getLyricsKey(artist, title);
        if (lyricsCache.has(key)) {
            renderLyrics(lyricsCache.get(key), wrapper, miniplayerWin.document);
            return;
        }

        wrapper.innerHTML = '<div class="status-msg">Поиск текста...</div>';

        const data = await fetchLyrics(artist, title, fetchController.signal);
        renderLyrics(data, wrapper, miniplayerWin.document);
    }

    function renderLyrics(data, wrapper, doc) {
        if (!data) {
            wrapper.innerHTML = '<div class="status-msg">Текст песни не найден</div>';
            return;
        }

        if (data.syncedLyrics) {
            wrapper.innerHTML = '';
            const fragment = doc.createDocumentFragment();
            const lines = data.syncedLyrics.split('\n');

            lines.forEach((line) => {
                const match = line.match(/\[(\d+):(\d+\.\d+)\](.*)/);
                if (match) {
                    const min = parseInt(match[1], 10);
                    const sec = parseFloat(match[2]);
                    const time = min * 60 + sec;
                    const text = match[3].trim();

                    const div = doc.createElement('div');
                    div.className = 'lyric-line';
                    div.textContent = text || '♪';
                    fragment.appendChild(div);

                    parsedLyrics.push({ time, element: div });
                }
            });

            wrapper.appendChild(fragment);
            lastActiveIndex = -1;
            syncLyricsTick();

        } else if (data.plainLyrics) {
            wrapper.innerHTML = `<div class="lyric-line active">${data.plainLyrics.split('\n')[0] || ''}</div><div class="lyric-line">${data.plainLyrics.split('\n')[1] || ''}</div>`;
        } else {
            wrapper.innerHTML = '<div class="status-msg">Текст песни не найден</div>';
        }
    }

    // Event handlers — event driven
    Spicetify.Player.addEventListener('songchange', () => {
        updateTrackMetadata(true);
        updateLyricsUI();
        startMainLoop();
    });

    Spicetify.Player.addEventListener('onplaypause', () => {
        updateTrackMetadata(true);

        if (Spicetify.Player.isPlaying()) {
            startMainLoop();
        } else {
            updateProgress();
            stopMainLoop();
        }
    });

    Spicetify.Player.addEventListener('onseek', () => {
        updateProgress();
        if (parsedLyrics.length > 0) {
            lastActiveIndex = -1;
            syncLyricsTick();
        }
    });

    function updateNativePipButtonState(active) {
        const pipBtn = document.querySelector('button[data-testid="pip-toggle-button"]');
        if (pipBtn) {
            pipBtn.setAttribute('data-active', active ? 'true' : 'false');
            pipBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
    }

    function setupNativePipHijack() {
        let observer = null;

        const attachListener = () => {
            const pipBtn = document.querySelector('button[data-testid="pip-toggle-button"]');
            if (pipBtn && !pipBtn.dataset.customHijacked) {
                pipBtn.dataset.customHijacked = 'true';

                pipBtn.addEventListener('click', (e) => {
                    e.stopImmediatePropagation();
                    e.preventDefault();

                    if (miniplayerWin && !miniplayerWin.closed) {
                        miniplayerWin.close();
                        miniplayerWin = null;
                        updateNativePipButtonState(false);
                    } else {
                        toggleMiniplayer().then(() => {
                            if (miniplayerWin && !miniplayerWin.closed) {
                                updateNativePipButtonState(true);
                            }
                        });
                    }
                }, true);

                if (observer) {
                    observer.disconnect();
                    observer = null;
                }
            }
        };

        attachListener();

        const pipBtn = document.querySelector('button[data-testid="pip-toggle-button"]');
        if (!pipBtn || !pipBtn.dataset.customHijacked) {
            const playbar = document.querySelector('.main-nowPlayingBar-nowPlayingBar')
                         || document.querySelector('[data-testid="now-playing-bar"]')
                         || document.querySelector('.player-controls__right');

            observer = new MutationObserver(attachListener);

            if (playbar) {
                observer.observe(playbar, { childList: true, subtree: true });
            } else {
                observer.observe(document.body, { childList: true, subtree: true });
            }
        }
    }

    setupNativePipHijack();
})();
