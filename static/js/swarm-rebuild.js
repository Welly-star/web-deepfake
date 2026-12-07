/**
 * Swarm Rebuild Extension Engine (Built-In Web Edition)
 * Inspirasikan oleh Swarm (Joel Califa) & Swarm Rebuild (Dhvanil Patel).
 * Mengubah halaman website menjadi kanvas blueprint lalu membangun ulang
 * elemen UI dan teks secara live menggunakan kawanan kursor multiplayer,
 * auto-scroll Tour otomatis saat membuka beranda, garis bantu Figma,
 * dimensi bounding box, serta audio Web API.
 */
(function () {
    'use strict';

    const CURSOR_ROSTER = [
        { name: 'Alex', role: 'Frame', color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.08)', fillStrong: 'rgba(56, 189, 248, 0.25)', glow: 'rgba(56, 189, 248, 0.22)' },
        { name: 'Maya', role: 'Layout', color: '#a855f7', fill: 'rgba(168, 85, 247, 0.08)', fillStrong: 'rgba(168, 85, 247, 0.25)', glow: 'rgba(168, 85, 247, 0.22)' },
        { name: 'Kai', role: 'Type', color: '#34d399', fill: 'rgba(52, 211, 153, 0.08)', fillStrong: 'rgba(52, 211, 153, 0.25)', glow: 'rgba(52, 211, 153, 0.22)' },
        { name: 'Sora', role: 'Vector', color: '#fb7185', fill: 'rgba(251, 113, 133, 0.08)', fillStrong: 'rgba(251, 113, 133, 0.25)', glow: 'rgba(251, 113, 133, 0.22)' },
        { name: 'Leo', role: 'Grid', color: '#fbbf24', fill: 'rgba(251, 191, 36, 0.08)', fillStrong: 'rgba(251, 191, 36, 0.25)', glow: 'rgba(251, 191, 36, 0.22)' },
        { name: 'Nina', role: 'Spec', color: '#818cf8', fill: 'rgba(129, 140, 248, 0.08)', fillStrong: 'rgba(129, 140, 248, 0.25)', glow: 'rgba(129, 140, 248, 0.22)' },
        { name: 'Ryo', role: 'Boost', color: '#2dd4bf', fill: 'rgba(45, 212, 191, 0.08)', fillStrong: 'rgba(45, 212, 191, 0.25)', glow: 'rgba(45, 212, 191, 0.22)' },
        { name: 'Zara', role: 'Sync', color: '#f472b6', fill: 'rgba(244, 114, 182, 0.08)', fillStrong: 'rgba(244, 114, 182, 0.25)', glow: 'rgba(244, 114, 182, 0.22)' },
        { name: 'Milo', role: 'Align', color: '#60a5fa', fill: 'rgba(96, 165, 250, 0.08)', fillStrong: 'rgba(96, 165, 250, 0.25)', glow: 'rgba(96, 165, 250, 0.22)' },
        { name: 'Vex', role: 'Edge', color: '#c084fc', fill: 'rgba(192, 132, 252, 0.08)', fillStrong: 'rgba(192, 132, 252, 0.25)', glow: 'rgba(192, 132, 252, 0.22)' }
    ];

    // =========================================================================
    // 1. PROCEDURAL WEB AUDIO ENGINE (Gesture-safe for autoplay compatibility)
    // =========================================================================
    class SwarmAudio {
        constructor() {
            this.ctx = null;
            this.muted = false;
            this.unlocked = false;
            this.lastKeyTime = 0;
            this.lastClickTime = 0;
            this.noteIndex = 0;
            this.scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
        }

        unlockFromGesture() {
            if (this.muted) return;
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            if (!this.ctx) {
                this.ctx = new AudioCtx();
            }
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().then(() => {
                    this.unlocked = true;
                }).catch(() => {});
            } else if (this.ctx.state === 'running') {
                this.unlocked = true;
            }
        }

        getReadyContext() {
            if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
            return this.ctx;
        }

        click(isRelease) {
            const ctx = this.getReadyContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            if (now - this.lastClickTime < 0.045) return;
            this.lastClickTime = now;

            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isRelease ? 620 : 860, now);
            osc.frequency.exponentialRampToValueAtTime(isRelease ? 280 : 340, now + 0.025);

            gain.gain.setValueAtTime(0.032, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.032);
        }

        keystroke() {
            const ctx = this.getReadyContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            if (now - this.lastKeyTime < 0.048) return;
            this.lastKeyTime = now;

            const bufferSize = Math.floor(ctx.sampleRate * 0.015);
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
            }

            const noise = ctx.createBufferSource();
            noise.buffer = buffer;

            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(1900 + Math.random() * 700, now);
            filter.Q.value = 1.6;

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.024, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            noise.start(now);
        }

        chime() {
            const ctx = this.getReadyContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const freq = this.scale[this.noteIndex % this.scale.length];
            this.noteIndex++;

            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.018, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.26);
        }

        chord() {
            const ctx = this.getReadyContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.055;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);

                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(0.025, start + 0.04);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.95);
            });
        }
    }

    // =========================================================================
    // 2. DOM HELPER & CHROME DETECTION UTILS
    // =========================================================================
    function parseAlpha(colorStr) {
        if (!colorStr || colorStr === 'transparent') return 0;
        const slashMatch = colorStr.match(/\/\s*([\d.]+%?)\s*\)/);
        if (slashMatch) {
            const raw = slashMatch[1];
            return raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
        }
        const match = colorStr.match(/rgba?\(([^)]+)\)/);
        if (!match) return 1;
        const parts = match[1].split(',').map((s) => parseFloat(s.trim()));
        if (parts.length < 4 || Number.isNaN(parts[3])) return 1;
        return parts[3];
    }

    function hasVisibleChrome(el, cs) {
        const bgClip = cs.webkitBackgroundClip || cs.backgroundClip || '';
        const isGradientText = bgClip.includes('text');

        const bgAlpha = parseAlpha(cs.backgroundColor);
        const hasBg = bgAlpha > 0.02 || (!isGradientText && cs.backgroundImage && cs.backgroundImage !== 'none');

        let hasBorder = false;
        const sides = ['Top', 'Right', 'Bottom', 'Left'];
        for (const side of sides) {
            const bw = parseFloat(cs['border' + side + 'Width']) || 0;
            const bc = cs['border' + side + 'Color'];
            if (bw >= 0.8 && parseAlpha(bc) > 0.02) {
                hasBorder = true;
                break;
            }
        }

        const tag = el.tagName;
        const isInteractive = tag === 'BUTTON' || tag === 'TR' || tag === 'INPUT' || tag === 'SELECT';
        return hasBg || hasBorder || isInteractive;
    }

    function isStickyOrFixed(el) {
        let cur = el;
        while (cur && cur !== document.body) {
            const pos = window.getComputedStyle(cur).position;
            if (pos === 'fixed' || pos === 'sticky') return true;
            cur = cur.parentElement;
        }
        return false;
    }

    function cleanDisplayText(raw, isFirstSeg, isLastSeg) {
        let s = raw.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
        if (isFirstSeg) s = s.replace(/^ +/, '');
        if (isLastSeg) s = s.replace(/ +$/, '');
        return s;
    }

    // =========================================================================
    // 3. MAIN SWARM REBUILD CONTROLLER
    // =========================================================================
    const SwarmController = {
        active: false,
        completed: false,
        speed: 2,
        tourMode: false,
        returnToTopOnFinish: false,
        audio: new SwarmAudio(),
        tasks: [],
        cursors: [],
        overrides: [],
        stageEl: null,
        gridEl: null,
        hudEl: null,
        hudRefs: null,
        fabEl: null,
        rafId: null,
        scrollAnimRaf: null,
        tourPauseTimer: null,
        lastFrameTime: 0,
        lastScrollY: 0,
        scrollBurstCooldown: 0,
        lastGuideTime: 0,
        tourScrolling: false,
        tourPendingScroll: false,
        autoCloseTimer: null,
        doneCount: 0,

        init() {
            this.injectLauncherAndTriggers();
            this.bindShortcutsAndGestures();

            const params = new URLSearchParams(window.location.search);
            const isHome = window.location.pathname === '/' || window.location.pathname === '';
            const forceSwarm = params.get('swarm') === '1';

            // Auto-start automatically with self-scrolling Tour on homepage or ?swarm=1
            if (isHome || forceSwarm) {
                const launchAuto = () => {
                    // Brief pause so Tailwind CDN finishes computing styles before DOM blueprint scan
                    setTimeout(() => {
                        if (!this.active) {
                            window.scrollTo(0, 0);
                            this.start({
                                autoTour: true,
                                speed: 2,
                                returnToTopOnFinish: true
                            });
                        }
                    }, 220);
                };

                if (document.readyState === 'complete') {
                    launchAuto();
                } else {
                    window.addEventListener('load', launchAuto, { once: true });
                }
            }
        },

        injectLauncherAndTriggers() {
            const fab = document.createElement('button');
            fab.id = 'swarm-launcher-fab';
            fab.type = 'button';
            fab.title = 'Aktifkan Efek Swarm Rebuild (Alt+Shift+S)';
            fab.className = 'hidden sm:inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900/90 hover:bg-indigo-600 border border-indigo-500/40 hover:border-indigo-400 text-xs font-semibold text-indigo-200 hover:text-white shadow-[0_8px_30px_rgba(79,70,229,0.35)] backdrop-blur-xl transition-all duration-200 group';
            fab.innerHTML = `
                <svg class="w-4 h-4 text-cyan-400 group-hover:rotate-12 transition-transform" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87c.48 0 .72-.58.38-.92L6.35 2.85a.5.5 0 0 0-.85.36Z"/>
                </svg>
                <span>Swarm Rebuild</span>
                <span class="hidden md:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 group-hover:bg-indigo-500 group-hover:text-white">Alt+Shift+S</span>
            `;
            fab.addEventListener('click', () => {
                this.audio.unlockFromGesture();
                this.toggle();
            });
            document.body.appendChild(fab);
            this.fabEl = fab;

            document.querySelectorAll('[data-swarm-trigger]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.audio.unlockFromGesture();
                    const mobileMenu = document.getElementById('mobile-menu');
                    if (mobileMenu && !mobileMenu.classList.contains('hidden')) {
                        mobileMenu.classList.add('hidden');
                    }
                    window.scrollTo(0, 0);
                    this.start({ autoTour: true, speed: this.speed, returnToTopOnFinish: true });
                });
            });
        },

        bindShortcutsAndGestures() {
            const unlockOnce = () => {
                this.audio.unlockFromGesture();
            };
            window.addEventListener('pointerdown', unlockOnce, { passive: true });
            window.addEventListener('touchstart', unlockOnce, { passive: true });

            // Pause auto-scroll Tour politely if user manually wheels or swipes
            const onUserManualScroll = () => {
                if (this.active && !this.completed && (this.tourMode || this.tourScrolling)) {
                    this.cancelTourScroll();
                    this.tourMode = false;
                    this.returnToTopOnFinish = false;
                    this.updateHud();
                }
            };
            window.addEventListener('wheel', onUserManualScroll, { passive: true });
            window.addEventListener('touchmove', onUserManualScroll, { passive: true });

            window.addEventListener('keydown', (e) => {
                this.audio.unlockFromGesture();
                if (e.altKey && e.shiftKey && e.code === 'KeyS') {
                    e.preventDefault();
                    this.toggle();
                } else if (this.active && e.code === 'KeyM') {
                    const tag = (document.activeElement && document.activeElement.tagName) || '';
                    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
                        this.toggleMute();
                    }
                } else if (this.active && e.code === 'Escape') {
                    this.goLive();
                }
            });

            window.addEventListener('scroll', () => {
                if (!this.active || this.completed) return;
                const dy = Math.abs(window.scrollY - this.lastScrollY);
                if (dy > 90 && performance.now() - this.scrollBurstCooldown > 500) {
                    this.scrollBurstCooldown = performance.now();
                    this.recruitExtraCursors(Math.min(4, Math.ceil(dy / 220)));
                }
                this.lastScrollY = window.scrollY;
            }, { passive: true });
        },

        toggle() {
            if (this.active) {
                this.goLive();
            } else {
                this.start({ autoTour: true, speed: this.speed, returnToTopOnFinish: true });
            }
        },

        start(options = {}) {
            if (this.active) {
                this.cleanupDOMState();
            }

            this.active = true;
            this.completed = false;
            this.doneCount = 0;
            this.tourMode = Boolean(options.autoTour);
            this.speed = options.speed || this.speed || 2;
            this.returnToTopOnFinish = Boolean(options.returnToTopOnFinish);
            this.tourScrolling = false;
            this.tourPendingScroll = false;
            this.audio.noteIndex = 0;
            this.lastScrollY = window.scrollY;

            if (this.fabEl) this.fabEl.style.display = 'none';

            this.createStageLayers();
            this.extractBlueprintAndWipe();
            this.spawnInitialCursors(4);
            this.renderHud();

            this.audio.click(false);

            this.lastFrameTime = performance.now();
            this.rafId = requestAnimationFrame((t) => this.loop(t));
        },

        replay() {
            this.audio.unlockFromGesture();
            const keepSpeed = this.speed;
            const keepMuted = this.audio.muted;
            this.cleanupDOMState();
            window.scrollTo(0, 0);
            this.audio.muted = keepMuted;
            setTimeout(() => {
                this.start({ autoTour: true, speed: keepSpeed, returnToTopOnFinish: true });
            }, 60);
        },

        goLive() {
            if (!this.active && !this.overrides.length) return;
            this.active = false;
            this.tourMode = false;
            this.returnToTopOnFinish = false;
            this.cleanupDOMState();
            if (this.fabEl) this.fabEl.style.display = '';
        },

        setSpeed(s) {
            this.audio.unlockFromGesture();
            this.speed = s;
            this.audio.click(false);
            this.updateHud();
        },

        toggleMute() {
            this.audio.muted = !this.audio.muted;
            if (!this.audio.muted) {
                this.audio.unlockFromGesture();
                this.audio.click(false);
            }
            this.updateHud();
        },

        toggleTour() {
            this.audio.unlockFromGesture();
            this.tourMode = !this.tourMode;
            this.audio.click(false);
            if (!this.tourMode) {
                this.cancelTourScroll();
            }
            this.updateHud();
        },

        // ---------------------------------------------------------------------
        // LAYER CREATION & CLEANUP
        // ---------------------------------------------------------------------
        createStageLayers() {
            const grid = document.createElement('div');
            grid.id = 'swarm-drafting-grid';
            document.body.appendChild(grid);
            requestAnimationFrame(() => grid.classList.add('active'));
            this.gridEl = grid;

            const stage = document.createElement('div');
            stage.id = 'swarm-stage';
            document.body.appendChild(stage);
            this.stageEl = stage;
        },

        saveStyleOverride(el, prop, newValue) {
            this.overrides.push({
                type: 'style',
                el,
                prop,
                prev: el.style[prop]
            });
            el.style[prop] = newValue;
        },

        saveTextOverride(node, newValue) {
            this.overrides.push({
                type: 'text',
                node,
                prev: node.nodeValue
            });
            node.nodeValue = newValue;
        },

        restoreInlineOverrides() {
            for (let i = this.overrides.length - 1; i >= 0; i--) {
                const ov = this.overrides[i];
                if (ov.type === 'text') {
                    ov.node.nodeValue = ov.prev;
                } else if (ov.type === 'style') {
                    ov.el.style[ov.prop] = ov.prev;
                }
            }
            this.overrides = [];
        },

        cancelTourScroll() {
            if (this.scrollAnimRaf) {
                cancelAnimationFrame(this.scrollAnimRaf);
                this.scrollAnimRaf = null;
            }
            if (this.tourPauseTimer) {
                clearTimeout(this.tourPauseTimer);
                this.tourPauseTimer = null;
            }
            if (this.autoCloseTimer) {
                clearTimeout(this.autoCloseTimer);
                this.autoCloseTimer = null;
            }
            this.tourScrolling = false;
            this.tourPendingScroll = false;
        },

        cleanupDOMState() {
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            this.cancelTourScroll();
            this.restoreInlineOverrides();
            this.tasks = [];
            this.cursors = [];

            if (this.stageEl) {
                this.stageEl.remove();
                this.stageEl = null;
            }
            if (this.gridEl) {
                this.gridEl.remove();
                this.gridEl = null;
            }
            if (this.hudEl) {
                this.hudEl.remove();
                this.hudEl = null;
                this.hudRefs = null;
            }
        },

        // ---------------------------------------------------------------------
        // PHASE 1 & 2: BLUEPRINT EXTRACTION + ZERO-REFLOW WIPE
        // ---------------------------------------------------------------------
        extractBlueprintAndWipe() {
            const roots = ['nav', 'main', 'footer']
                .map((sel) => document.querySelector(sel))
                .filter(Boolean);

            const collectedBoxes = [];
            const collectedMedia = [];
            const collectedTexts = [];
            const lockCandidates = [];
            const lastBoxByParent = new Map();
            let idCounter = 1;

            const vw = document.documentElement.clientWidth || window.innerWidth;
            const vh = window.innerHeight;

            const isIgnorable = (el, cs, rect) => {
                if (!el || el.nodeType !== 1) return true;
                if (el.id && el.id.startsWith('swarm-')) return true;
                if (el.hasAttribute('data-swarm-ignore')) return true;
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return true;
                if (el.classList.contains('hidden') || el.classList.contains('sr-only')) return true;
                if (rect.width < 4 || rect.height < 4) return true;

                if (
                    cs.pointerEvents === 'none' &&
                    el.tagName === 'DIV' &&
                    (rect.width > vw * 0.65 || (el.className && typeof el.className === 'string' && (el.className.includes('blur-') || el.className.includes('inset-0'))))
                ) {
                    return true;
                }
                return false;
            };

            const isTextTypographyBlock = (el) => {
                const tag = el.tagName;
                if (!['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LI'].includes(tag)) return false;
                const children = el.querySelectorAll('*');
                for (const c of children) {
                    if (c.tagName === 'SVG' || c.tagName === 'IMG') return false;
                    const cCs = window.getComputedStyle(c);
                    if (hasVisibleChrome(c, cCs)) return false;
                }
                return true;
            };

            const collectDescendantTextNodes = (root) => {
                const list = [];
                const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
                let node;
                while ((node = walker.nextNode())) {
                    if (node.nodeValue && node.nodeValue.trim().length > 0) {
                        list.push(node);
                    }
                }
                return list;
            };

            const walk = (el, nearestParentBox) => {
                const cs = window.getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                if (isIgnorable(el, cs, rect)) return;

                const docTop = rect.top + window.scrollY;
                const docLeft = rect.left + window.scrollX;
                const tag = el.tagName;

                if (tag === 'SVG' || tag === 'IMG') {
                    collectedMedia.push({
                        id: idCounter++,
                        kind: 'media',
                        el,
                        parentBox: nearestParentBox,
                        top: docTop,
                        left: docLeft,
                        width: rect.width,
                        height: rect.height,
                        isFixed: isStickyOrFixed(el),
                        assigned: false,
                        done: false
                    });
                    return;
                }

                let boxTaskForChildren = nearestParentBox;
                const isRootSection =
                    tag === 'SECTION' ||
                    (tag === 'DIV' && el.parentElement && el.parentElement.tagName === 'MAIN' && rect.width >= vw * 0.85 && rect.height >= vh * 0.6);

                if (!isRootSection && hasVisibleChrome(el, cs)) {
                    // Suppress redundant wireframe box-drags for micro badges/dots inside an already-drawn card
                    const isMicroInsideBox = Boolean(nearestParentBox) && rect.width < 110 && rect.height < 34;
                    if (!isMicroInsideBox) {
                        const parentKey = el.parentElement;
                        const prevSiblingBox = parentKey ? lastBoxByParent.get(parentKey) : null;
                        let duplicateOf = null;
                        if (
                            prevSiblingBox &&
                            Math.abs(rect.width - prevSiblingBox.width) < 32 &&
                            Math.abs(rect.height - prevSiblingBox.height) < 36 &&
                            rect.width >= 60 &&
                            rect.height >= 40
                        ) {
                            duplicateOf = prevSiblingBox;
                        }

                        const boxTask = {
                            id: idCounter++,
                            kind: 'box',
                            el,
                            parentBox: nearestParentBox,
                            top: docTop,
                            left: docLeft,
                            width: rect.width,
                            height: rect.height,
                            borderRadius: cs.borderRadius,
                            isFixed: isStickyOrFixed(el),
                            duplicateOf,
                            assigned: false,
                            done: false
                        };
                        collectedBoxes.push(boxTask);
                        if (parentKey) lastBoxByParent.set(parentKey, boxTask);
                        boxTaskForChildren = boxTask;

                        if (tag === 'A' || tag === 'BUTTON' || cs.display === 'inline-flex' || cs.display === 'inline-block') {
                            lockCandidates.push({ el, width: rect.width, height: rect.height, lockWidth: true });
                        } else if (cs.display !== 'inline') {
                            lockCandidates.push({ el, width: rect.width, height: rect.height, lockWidth: false });
                        }
                    }
                }

                if (isTextTypographyBlock(el)) {
                    const nodes = collectDescendantTextNodes(el);
                    if (nodes.length > 0) {
                        lockCandidates.push({ el, width: rect.width, height: rect.height, lockWidth: false });
                        const segments = nodes.map((n, idx) => ({
                            node: n,
                            orig: n.nodeValue,
                            display: cleanDisplayText(n.nodeValue, idx === 0, idx === nodes.length - 1)
                        }));
                        const totalLen = segments.reduce((acc, s) => acc + s.display.length, 0);
                        if (totalLen > 0) {
                            collectedTexts.push({
                                id: idCounter++,
                                kind: 'text',
                                anchorEl: el,
                                parentBox: boxTaskForChildren,
                                segments,
                                totalLen,
                                top: docTop,
                                left: docLeft,
                                width: rect.width,
                                height: rect.height,
                                isFixed: isStickyOrFixed(el),
                                assigned: false,
                                done: false
                            });
                        }
                        return;
                    }
                }

                for (let i = 0; i < el.childNodes.length; i++) {
                    const child = el.childNodes[i];
                    if (child.nodeType === 1) {
                        walk(child, boxTaskForChildren);
                    } else if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim().length > 0) {
                        if (cs.display !== 'inline') {
                            lockCandidates.push({ el, width: rect.width, height: rect.height, lockWidth: false });
                        }
                        const r = document.createRange();
                        r.selectNodeContents(child);
                        const tr = r.getBoundingClientRect();
                        if (tr.width > 1 && tr.height > 1) {
                            const display = cleanDisplayText(child.nodeValue, true, true);
                            if (display.length > 0) {
                                collectedTexts.push({
                                    id: idCounter++,
                                    kind: 'text',
                                    anchorEl: el,
                                    parentBox: boxTaskForChildren,
                                    segments: [{ node: child, orig: child.nodeValue, display }],
                                    totalLen: display.length,
                                    top: tr.top + window.scrollY,
                                    left: tr.left + window.scrollX,
                                    width: tr.width,
                                    height: tr.height,
                                    isFixed: isStickyOrFixed(el),
                                    assigned: false,
                                    done: false
                                });
                            }
                        }
                    }
                }
            };

            roots.forEach((root) => walk(root, null));

            const lockedEls = new Set();
            for (const lc of lockCandidates) {
                if (lockedEls.has(lc.el)) continue;
                lockedEls.add(lc.el);
                this.saveStyleOverride(lc.el, 'minHeight', lc.height + 'px');
                if (lc.lockWidth) {
                    this.saveStyleOverride(lc.el, 'minWidth', lc.width + 'px');
                }
            }

            for (const b of collectedBoxes) {
                this.saveStyleOverride(b.el, 'visibility', 'hidden');
            }
            for (const m of collectedMedia) {
                this.saveStyleOverride(m.el, 'visibility', 'hidden');
            }
            for (const t of collectedTexts) {
                for (const seg of t.segments) {
                    this.saveTextOverride(seg.node, '');
                }
            }

            const kindWeight = { box: 0, media: 1, text: 2 };
            this.tasks = [...collectedBoxes, ...collectedMedia, ...collectedTexts].sort((a, b) => {
                const yDiff = Math.round(a.top / 24) - Math.round(b.top / 24);
                if (yDiff !== 0) return yDiff;
                if (kindWeight[a.kind] !== kindWeight[b.kind]) {
                    return kindWeight[a.kind] - kindWeight[b.kind];
                }
                return a.left - b.left;
            });
        },

        // ---------------------------------------------------------------------
        // PHASE 3: CURSOR SWARM & TOOL CHOREOGRAPHY
        // ---------------------------------------------------------------------
        spawnInitialCursors(count) {
            const vw = window.innerWidth;
            const sx = window.scrollX;
            const sy = window.scrollY;

            const n = Math.min(vw < 640 ? 3 : count, 5);
            for (let i = 0; i < n; i++) {
                // Start cleanly clustered near top-left edge so the swarm sweeps down harmoniously
                this.createCursorAgent(
                    i,
                    sx + 70 + i * 38,
                    sy + 26 + (i % 2) * 14
                );
            }
        },

        recruitExtraCursors(addCount) {
            if (!this.stageEl || this.cursors.length >= 5) return;
            const sx = window.scrollX;
            const sy = window.scrollY;
            const vw = window.innerWidth;
            const vh = window.innerHeight;

            for (let k = 0; k < addCount && this.cursors.length < 5; k++) {
                const idx = this.cursors.length;
                const startX = sx + vw * 0.35 + k * 45;
                const startY = sy + vh + 24;
                this.createCursorAgent(idx, startX, startY);
            }
            this.updateHud();
        },

        createCursorAgent(rosterIdx, docX, docY) {
            const spec = CURSOR_ROSTER[rosterIdx % CURSOR_ROSTER.length];
            const el = document.createElement('div');
            el.className = 'swarm-cursor';
            el.innerHTML = `
                <svg class="swarm-cursor-arrow" viewBox="0 0 24 24" fill="none">
                    <path d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87c.48 0 .72-.58.38-.92L6.35 2.85a.5.5 0 0 0-.85.36Z"
                          fill="${spec.color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
                </svg>
                <div class="swarm-cursor-tag" style="background:${spec.color};">
                    <span>${spec.name}</span>
                    <span class="swarm-cursor-tool" style="display:none;"></span>
                </div>
            `;
            this.stageEl.appendChild(el);

            const toolEl = el.querySelector('.swarm-cursor-tool');
            this.cursors.push({
                spec,
                el,
                toolEl,
                x: docX,
                y: docY,
                state: 'idle',
                task: null,
                moveT: 0,
                startX: docX,
                startY: docY,
                targetX: docX,
                targetY: docY,
                dragT: 0,
                dragDuration: 320,
                ghostEl: null,
                dimBadgeEl: null,
                charProgress: 0,
                caretEl: null
            });
        },

        setCursorTool(cursor, label) {
            if (!cursor.toolEl) return;
            if (!label) {
                cursor.toolEl.style.display = 'none';
            } else {
                cursor.toolEl.textContent = label;
                cursor.toolEl.style.display = 'inline-block';
            }
        },

        getLiveDocRect(task) {
            const targetEl = task.kind === 'text' ? task.anchorEl : task.el;
            const r = targetEl.getBoundingClientRect();
            return {
                left: r.left + window.scrollX,
                top: r.top + window.scrollY,
                width: r.width,
                height: r.height
            };
        },

        getMoveTargetCoords(task) {
            const r = this.getLiveDocRect(task);
            if (task.kind === 'box' && task.duplicateOf) {
                const prevRect = this.getLiveDocRect(task.duplicateOf);
                return { x: prevRect.left + prevRect.width * 0.45, y: prevRect.top + prevRect.height * 0.45 };
            }
            if (task.kind === 'text') {
                return { x: r.left + 4, y: r.top + Math.min(14, r.height * 0.5) };
            }
            return { x: r.left, y: r.top };
        },

        isTaskUnlocked(task) {
            if (task.parentBox && !task.parentBox.done) return false;
            if (task.duplicateOf && !task.duplicateOf.done) return false;
            return true;
        },

        findNextTask(cursor) {
            const sy = window.scrollY;
            const vh = window.innerHeight;
            const viewTop = sy - 100;
            const viewBottom = sy + vh + 140;

            // Find top-most horizontal frontier row so cursors sweep cleanly top-down instead of scattering
            const candidates = [];
            let minTop = Infinity;

            for (const t of this.tasks) {
                if (t.assigned || t.done || !this.isTaskUnlocked(t)) continue;
                const lr = this.getLiveDocRect(t);
                const bottom = lr.top + lr.height;
                if (bottom < viewTop || lr.top > viewBottom) continue;

                candidates.push({ task: t, lr });
                if (lr.top < minTop) minTop = lr.top;
            }

            if (!candidates.length) return null;

            const frontierMaxTop = minTop + 110;
            let best = null;
            let bestScore = Infinity;

            for (const c of candidates) {
                if (c.lr.top > frontierMaxTop) continue;
                const dist = Math.hypot(c.lr.left - cursor.x, c.lr.top - cursor.y);
                const rowBias = (c.lr.top - minTop) * 2.1;
                const score = rowBias + c.lr.left * 0.25 + dist * 0.3;
                if (score < bestScore) {
                    bestScore = score;
                    best = c.task;
                }
            }
            return best;
        },

        sweepOffscreenAboveTasks() {
            const cutoff = window.scrollY - 100;
            let sweptAny = false;
            for (const t of this.tasks) {
                if (t.assigned || t.done || !this.isTaskUnlocked(t)) continue;
                const lr = this.getLiveDocRect(t);
                if (lr.top + lr.height < cutoff) {
                    this.completeTaskSilently(t);
                    sweptAny = true;
                }
            }
            if (sweptAny) this.updateHud();
        },

        completeTaskSilently(task) {
            if (task.done) return;
            task.assigned = true;
            task.done = true;
            this.doneCount++;

            if (task.kind === 'box' || task.kind === 'media') {
                task.el.style.visibility = 'visible';
            } else if (task.kind === 'text') {
                for (const seg of task.segments) {
                    seg.node.nodeValue = seg.orig;
                }
            }
        },

        flashAlignmentGuides(vx, vy) {
            if (!this.stageEl) return;
            const now = performance.now();
            if (now - this.lastGuideTime < 260) return;
            this.lastGuideTime = now;

            const gh = document.createElement('div');
            gh.className = 'swarm-guide-h';
            gh.style.top = `${Math.round(vy)}px`;

            const gv = document.createElement('div');
            gv.className = 'swarm-guide-v';
            gv.style.left = `${Math.round(vx)}px`;

            this.stageEl.appendChild(gh);
            this.stageEl.appendChild(gv);
            setTimeout(() => {
                gh.remove();
                gv.remove();
            }, 300);
        },

        smoothScrollTo(targetY, durationMs, onDone) {
            const startY = window.scrollY;
            const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            const clampedTarget = Math.min(maxY, Math.max(0, targetY));
            const delta = clampedTarget - startY;

            if (Math.abs(delta) < 4) {
                this.tourScrolling = false;
                if (onDone) onDone(false);
                return;
            }

            const startTime = performance.now();
            this.tourScrolling = true;

            const step = (now) => {
                if (!this.active || !this.tourMode) {
                    this.tourScrolling = false;
                    this.scrollAnimRaf = null;
                    return;
                }
                const elapsed = now - startTime;
                const t = Math.min(1, elapsed / durationMs);
                const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
                window.scrollTo(0, startY + delta * ease);

                if (t < 1) {
                    this.scrollAnimRaf = requestAnimationFrame(step);
                } else {
                    this.tourScrolling = false;
                    this.scrollAnimRaf = null;
                    if (onDone) onDone(true);
                }
            };

            this.scrollAnimRaf = requestAnimationFrame(step);
        },

        loop(now) {
            if (!this.active) return;

            const rawDt = Math.min(50, Math.max(8, now - this.lastFrameTime));
            this.lastFrameTime = now;
            const dt = rawDt * this.speed;

            this.sweepOffscreenAboveTasks();

            let activeWorking = 0;
            for (const cursor of this.cursors) {
                this.stepCursor(cursor, dt);
                if (cursor.state !== 'idle') activeWorking++;
            }

            if (this.doneCount >= this.tasks.length && this.tasks.length > 0) {
                if (!this.completed) {
                    this.handleComplete(this.tourMode);
                }
            } else if (this.tourMode && activeWorking === 0 && !this.tourScrolling && !this.tourPendingScroll) {
                this.scheduleNextTourScroll();
            }

            this.renderCursorsToScreen();
            this.rafId = requestAnimationFrame((t) => this.loop(t));
        },

        scheduleNextTourScroll() {
            if (!this.tourMode || this.tourScrolling || this.tourPendingScroll || this.completed) return;
            this.tourPendingScroll = true;

            // Brief pause to admire the newly constructed viewport section before scrolling
            const pauseMs = Math.max(150, Math.round(420 / this.speed));
            this.tourPauseTimer = setTimeout(() => {
                this.tourPauseTimer = null;
                this.tourPendingScroll = false;
                if (this.active && this.tourMode && !this.completed) {
                    this.maybeAdvanceTour();
                }
            }, pauseMs);
        },

        maybeAdvanceTour() {
            if (!this.tourMode || this.tourScrolling || this.completed) return;

            const curScroll = window.scrollY;
            const vh = window.innerHeight;
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);

            let nextBelow = null;
            for (const t of this.tasks) {
                if (!t.done && this.isTaskUnlocked(t)) {
                    const lr = this.getLiveDocRect(t);
                    if (lr.top > curScroll + vh * 0.45) {
                        nextBelow = lr.top;
                        break;
                    }
                }
            }

            if (nextBelow !== null && curScroll < maxScroll - 4) {
                const rawTarget = Math.max(curScroll + vh * 0.56, nextBelow - vh * 0.24);
                const clamped = Math.min(maxScroll, rawTarget);
                const scrollDuration = Math.max(360, Math.round(760 / Math.max(1, this.speed * 0.75)));
                this.smoothScrollTo(clamped, scrollDuration, (moved) => {
                    if (!moved && !this.completed) {
                        for (const t of this.tasks) {
                            if (!t.done) this.completeTaskSilently(t);
                        }
                        this.handleComplete(true);
                    }
                });
            } else if (curScroll >= maxScroll - 4 && nextBelow === null) {
                for (const t of this.tasks) {
                    if (!t.done) this.completeTaskSilently(t);
                }
                this.handleComplete(true);
            } else {
                // Straggler unlocked tasks offscreen
                for (const t of this.tasks) {
                    if (!t.done) this.completeTaskSilently(t);
                }
                this.handleComplete(true);
            }
        },

        stepCursor(cursor, dt) {
            if (cursor.state === 'idle') {
                const picked = this.findNextTask(cursor);
                if (picked) {
                    picked.assigned = true;
                    cursor.task = picked;
                    cursor.state = 'moving';
                    cursor.moveT = 0;
                    cursor.startX = cursor.x;
                    cursor.startY = cursor.y;

                    const coords = this.getMoveTargetCoords(picked);
                    cursor.targetX = coords.x;
                    cursor.targetY = coords.y;

                    if (picked.kind === 'box' && picked.duplicateOf) {
                        this.setCursorTool(cursor, '⌥');
                    } else {
                        this.setCursorTool(cursor, '');
                    }
                } else {
                    this.setCursorTool(cursor, '');
                    // Calm tight formation gliding near the active horizon
                    const idx = this.cursors.indexOf(cursor);
                    const total = Math.max(1, this.cursors.length);
                    const spread = (idx - (total - 1) / 2) * 34;
                    const drift = Math.sin(performance.now() * 0.0018 + idx) * 8;
                    const restX = window.scrollX + window.innerWidth * 0.5 + spread + drift;
                    const restY = window.scrollY + window.innerHeight * 0.52 + Math.abs(spread) * 0.15;
                    cursor.x += (restX - cursor.x) * 0.06;
                    cursor.y += (restY - cursor.y) * 0.06;
                }
                return;
            }

            if (cursor.state === 'moving') {
                const task = cursor.task;
                const liveTarget = this.getMoveTargetCoords(task);
                cursor.targetX = liveTarget.x;
                cursor.targetY = liveTarget.y;

                const dist = Math.hypot(cursor.targetX - cursor.startX, cursor.targetY - cursor.startY);
                const moveDuration = Math.max(120, Math.min(320, dist * 0.5));
                cursor.moveT += dt / moveDuration;

                const tNorm = Math.min(1, cursor.moveT);
                const ease = 1 - Math.pow(1 - tNorm, 3);
                cursor.x = cursor.startX + (cursor.targetX - cursor.startX) * ease;
                cursor.y = cursor.startY + (cursor.targetY - cursor.startY) * ease;

                if (tNorm >= 1) {
                    const lr = this.getLiveDocRect(task);
                    cursor.el.classList.add('is-pressing');
                    this.audio.click(false);

                    if (task.kind === 'text') {
                        cursor.state = 'typing';
                        cursor.charProgress = 0;
                        const caret = document.createElement('div');
                        caret.className = 'swarm-caret';
                        caret.style.setProperty('--swarm-color', cursor.spec.color);
                        this.stageEl.appendChild(caret);
                        cursor.caretEl = caret;
                    } else {
                        cursor.state = 'dragging';
                        cursor.dragT = 0;

                        const isLargeFrame = lr.width >= 150 && lr.height >= 64;
                        const isTiny = lr.width < 36 || lr.height < 22;
                        if (task.kind === 'box' && task.duplicateOf) {
                            cursor.dragDuration = 290;
                        } else if (isTiny) {
                            cursor.dragDuration = 85;
                        } else {
                            cursor.dragDuration = task.kind === 'media' ? 200 : Math.max(210, Math.min(400, (lr.width + lr.height) * 0.35));
                        }

                        const ghost = document.createElement('div');
                        ghost.className = 'swarm-ghost-box' + (task.kind === 'media' ? ' is-media' : '');
                        ghost.style.setProperty('--swarm-color', cursor.spec.color);
                        ghost.style.setProperty('--swarm-fill', cursor.spec.fill);
                        ghost.style.setProperty('--swarm-fill-strong', cursor.spec.fillStrong);
                        ghost.style.setProperty('--swarm-glow', cursor.spec.glow);

                        if (isLargeFrame) {
                            ghost.innerHTML = `
                                <span class="swarm-handle tl"></span>
                                <span class="swarm-handle tr"></span>
                                <span class="swarm-handle bl"></span>
                                <span class="swarm-handle br"></span>
                                <span class="swarm-dim-badge">${Math.round(lr.width)} × ${Math.round(lr.height)}</span>
                            `;
                        } else if (!isTiny) {
                            ghost.innerHTML = `
                                <span class="swarm-handle tl"></span>
                                <span class="swarm-handle tr"></span>
                                <span class="swarm-handle bl"></span>
                                <span class="swarm-handle br"></span>
                            `;
                        }
                        this.stageEl.appendChild(ghost);
                        cursor.ghostEl = ghost;
                        cursor.dimBadgeEl = ghost.querySelector('.swarm-dim-badge');
                    }
                }
                return;
            }

            if (cursor.state === 'dragging') {
                const task = cursor.task;
                const lr = this.getLiveDocRect(task);
                cursor.dragT += dt / cursor.dragDuration;
                const tNorm = Math.min(1, cursor.dragT);
                const ease = tNorm < 0.5 ? 4 * tNorm * tNorm * tNorm : 1 - Math.pow(-2 * tNorm + 2, 3) / 2;

                let curVx, curVy, curW, curH;

                if (task.kind === 'box' && task.duplicateOf) {
                    const prevR = this.getLiveDocRect(task.duplicateOf);
                    const curDocX = prevR.left + (lr.left - prevR.left) * ease;
                    const curDocY = prevR.top + (lr.top - prevR.top) * ease;
                    curVx = curDocX - window.scrollX;
                    curVy = curDocY - window.scrollY;
                    curW = lr.width;
                    curH = lr.height;
                    cursor.x = curDocX + lr.width * 0.5;
                    cursor.y = curDocY + lr.height * 0.5;
                } else {
                    curW = Math.max(6, lr.width * ease);
                    curH = Math.max(6, lr.height * ease);
                    curVx = lr.left - window.scrollX;
                    curVy = lr.top - window.scrollY;
                    cursor.x = lr.left + curW;
                    cursor.y = lr.top + curH;
                }

                if (cursor.ghostEl) {
                    cursor.ghostEl.style.left = `${curVx}px`;
                    cursor.ghostEl.style.top = `${curVy}px`;
                    cursor.ghostEl.style.width = `${curW}px`;
                    cursor.ghostEl.style.height = `${curH}px`;
                    if (task.borderRadius) cursor.ghostEl.style.borderRadius = task.borderRadius;
                    if (cursor.dimBadgeEl) {
                        cursor.dimBadgeEl.textContent = `${Math.round(curW)} × ${Math.round(curH)}`;
                    }
                }

                if (tNorm >= 1) {
                    cursor.el.classList.remove('is-pressing');
                    if (cursor.ghostEl) {
                        cursor.ghostEl.remove();
                        cursor.ghostEl = null;
                        cursor.dimBadgeEl = null;
                    }

                    if (lr.width >= 160 && lr.height >= 70) {
                        this.flashAlignmentGuides(lr.left - window.scrollX, lr.top - window.scrollY);
                    }

                    task.el.style.visibility = 'visible';
                    task.el.classList.add('swarm-revealed-fade');
                    setTimeout(() => task.el.classList.remove('swarm-revealed-fade'), 200);

                    this.audio.click(true);
                    if (task.kind === 'box' && lr.width > 90) this.audio.chime();

                    task.done = true;
                    this.doneCount++;
                    cursor.task = null;
                    cursor.state = 'idle';
                    this.updateHud();
                }
                return;
            }

            if (cursor.state === 'typing') {
                const task = cursor.task;
                const total = task.totalLen;
                const charsPerSec = total <= 24 ? 52 : total <= 70 ? 95 : 175;
                cursor.charProgress += (charsPerSec * dt) / 1000;
                const charIdx = Math.min(total, Math.max(1, Math.floor(cursor.charProgress)));

                let remaining = charIdx;
                let activeSeg = null;
                let activeLocalOffset = 0;

                for (const seg of task.segments) {
                    if (remaining >= seg.display.length) {
                        seg.node.nodeValue = seg.display;
                        remaining -= seg.display.length;
                        activeSeg = seg;
                        activeLocalOffset = seg.display.length;
                    } else if (remaining > 0) {
                        seg.node.nodeValue = seg.display.slice(0, remaining);
                        activeSeg = seg;
                        activeLocalOffset = remaining;
                        remaining = 0;
                    } else {
                        seg.node.nodeValue = '';
                    }
                }

                if (activeSeg && cursor.caretEl) {
                    let caretRect = null;
                    try {
                        const range = document.createRange();
                        const safeOff = Math.min(activeLocalOffset, activeSeg.node.nodeValue.length);
                        range.setStart(activeSeg.node, Math.max(0, safeOff - 1));
                        range.setEnd(activeSeg.node, safeOff);
                        const r = range.getBoundingClientRect();
                        if (r && r.height > 0 && (r.left !== 0 || r.top !== 0)) {
                            caretRect = r;
                        }
                    } catch (e) {
                        caretRect = null;
                    }

                    const fallback = task.anchorEl.getBoundingClientRect();
                    const vx = caretRect ? caretRect.right : fallback.left + 8;
                    const vy = caretRect ? caretRect.top : fallback.top + 4;
                    const ch = caretRect ? Math.max(12, caretRect.height) : 18;

                    cursor.caretEl.style.left = `${vx}px`;
                    cursor.caretEl.style.top = `${vy}px`;
                    cursor.caretEl.style.height = `${ch}px`;

                    cursor.x = vx + window.scrollX + 3;
                    cursor.y = vy + window.scrollY + ch + 3;
                }

                this.audio.keystroke();

                if (charIdx >= total) {
                    for (const seg of task.segments) {
                        seg.node.nodeValue = seg.orig;
                    }
                    cursor.el.classList.remove('is-pressing');
                    if (cursor.caretEl) {
                        cursor.caretEl.remove();
                        cursor.caretEl = null;
                    }

                    task.done = true;
                    this.doneCount++;
                    cursor.task = null;
                    cursor.state = 'idle';
                    this.updateHud();
                }
            }
        },

        renderCursorsToScreen() {
            const sx = window.scrollX;
            const sy = window.scrollY;
            for (const c of this.cursors) {
                const vx = c.x - sx;
                const vy = c.y - sy;
                c.el.style.transform = `translate3d(${vx.toFixed(1)}px, ${vy.toFixed(1)}px, 0)`;
            }
        },

        handleComplete(wasAutoTour) {
            if (this.completed) return;
            this.completed = true;
            this.tourMode = false;
            this.cancelTourScroll();
            this.audio.chord();

            for (const t of this.tasks) {
                if (!t.done) this.completeTaskSilently(t);
            }

            this.restoreInlineOverrides();
            if (this.gridEl) this.gridEl.classList.remove('active');

            const shouldReturnTop = wasAutoTour && this.returnToTopOnFinish && window.scrollY > 120;

            setTimeout(() => {
                if (!this.active || !this.completed) return;
                this.cursors.forEach((c) => {
                    c.el.style.opacity = '0';
                });

                if (shouldReturnTop) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }

                setTimeout(() => {
                    if (!this.active || !this.completed) return;
                    if (this.rafId) {
                        cancelAnimationFrame(this.rafId);
                        this.rafId = null;
                    }
                }, 400);
            }, 950);

            if (this.returnToTopOnFinish) {
                this.autoCloseTimer = setTimeout(() => {
                    this.autoCloseTimer = null;
                    if (this.active && this.completed) {
                        this.goLive();
                    }
                }, 2400);
            }

            this.updateHud();
        },

        // ---------------------------------------------------------------------
        // FLOATING CONTROL HUD BAR (Stable DOM nodes for reliable touch clicks)
        // ---------------------------------------------------------------------
        renderHud() {
            if (this.hudEl) this.hudEl.remove();
            const hud = document.createElement('div');
            hud.id = 'swarm-hud';
            hud.setAttribute('data-swarm-ignore', '1');
            hud.innerHTML = `
                <div class="bg-slate-900/95 border border-indigo-500/40 rounded-2xl px-3.5 py-2.5 shadow-[0_12px_45px_rgba(2,6,23,0.9)] backdrop-blur-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-2.5">
                        <span data-hud-dot class="flex h-2.5 w-2.5 relative">
                            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                            <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400"></span>
                        </span>
                        <div class="font-mono">
                            <span data-hud-title class="font-bold text-white">Swarm Rebuild</span>
                            <span data-hud-pct class="text-cyan-400 font-bold ml-1.5">0%</span>
                            <span data-hud-cursors class="hidden sm:inline text-slate-500 ml-1">(6 Kursor)</span>
                        </div>
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        <div class="flex bg-slate-950/80 p-0.5 rounded-lg border border-slate-800">
                            ${[1, 2, 3].map((s) => `
                                <button type="button" data-swarm-speed="${s}"
                                    class="px-2 py-1 rounded-md font-mono font-bold transition-all text-slate-400 hover:text-white">
                                    ${s}×
                                </button>
                            `).join('')}
                        </div>

                        <button type="button" data-swarm-tour="1"
                            class="px-2.5 py-1.5 rounded-lg font-semibold border transition-all flex items-center gap-1 bg-slate-800/80 border-slate-700/70 text-slate-300 hover:text-white">
                            ▶ Tour
                        </button>

                        <button type="button" data-swarm-mute="1" title="Suara (M)"
                            class="px-2.5 py-1.5 rounded-lg font-semibold border transition-all bg-slate-800/80 border-slate-700/70 text-slate-200 hover:text-white">
                            🔊 Audio
                        </button>

                        <button type="button" data-swarm-replay="1"
                            class="px-2.5 py-1.5 rounded-lg font-semibold bg-slate-800/80 hover:bg-slate-700 border border-slate-700/70 text-slate-200 transition-all">
                            ↻ Ulangi
                        </button>

                        <button type="button" data-swarm-live="1" title="Tutup Bar & Mode Live (Esc)"
                            class="px-3 py-1.5 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.35)] transition-all">
                            ⚡ Live
                        </button>
                    </div>
                </div>
            `;
            document.body.appendChild(hud);
            this.hudEl = hud;

            this.hudRefs = {
                dot: hud.querySelector('[data-hud-dot]'),
                title: hud.querySelector('[data-hud-title]'),
                pct: hud.querySelector('[data-hud-pct]'),
                cursors: hud.querySelector('[data-hud-cursors]'),
                speedBtns: Array.from(hud.querySelectorAll('[data-swarm-speed]')),
                tourBtn: hud.querySelector('[data-swarm-tour]'),
                muteBtn: hud.querySelector('[data-swarm-mute]'),
                replayBtn: hud.querySelector('[data-swarm-replay]'),
                liveBtn: hud.querySelector('[data-swarm-live]')
            };

            this.hudRefs.speedBtns.forEach((btn) => {
                btn.addEventListener('click', () => this.setSpeed(Number(btn.getAttribute('data-swarm-speed'))));
            });
            this.hudRefs.tourBtn.addEventListener('click', () => this.toggleTour());
            this.hudRefs.muteBtn.addEventListener('click', () => this.toggleMute());
            this.hudRefs.replayBtn.addEventListener('click', () => this.replay());
            this.hudRefs.liveBtn.addEventListener('click', () => this.goLive());

            this.updateHud();
        },

        updateHud() {
            if (!this.hudRefs) return;
            const total = Math.max(1, this.tasks.length);
            const pct = this.completed ? 100 : Math.min(99, Math.round((this.doneCount / total) * 100));

            this.hudRefs.title.textContent = this.completed ? 'Rebuild Selesai' : 'Swarm Rebuild';
            this.hudRefs.pct.textContent = `${pct}%`;
            this.hudRefs.cursors.textContent = `(${this.cursors.length} Kursor)`;

            this.hudRefs.dot.innerHTML = this.completed
                ? '<span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400"></span>'
                : '<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span><span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400"></span>';

            this.hudRefs.speedBtns.forEach((btn) => {
                const s = Number(btn.getAttribute('data-swarm-speed'));
                btn.className = 'px-2 py-1 rounded-md font-mono font-bold transition-all ' +
                    (this.speed === s ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white');
            });

            this.hudRefs.tourBtn.textContent = this.tourMode ? '⏸ Tour' : '▶ Tour';
            this.hudRefs.tourBtn.className = 'px-2.5 py-1.5 rounded-lg font-semibold border transition-all flex items-center gap-1 ' +
                (this.tourMode ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300' : 'bg-slate-800/80 border-slate-700/70 text-slate-300 hover:text-white');

            this.hudRefs.muteBtn.innerHTML = this.audio.muted
                ? '🔇 <span class="hidden sm:inline">Mati</span>'
                : '🔊 <span class="hidden sm:inline">Audio</span>';
            this.hudRefs.muteBtn.className = 'px-2.5 py-1.5 rounded-lg font-semibold border transition-all ' +
                (this.audio.muted ? 'bg-slate-900 border-slate-800 text-slate-500' : 'bg-slate-800/80 border-slate-700/70 text-slate-200 hover:text-white');
        }
    };

    window.SwarmRebuild = SwarmController;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => SwarmController.init());
    } else {
        SwarmController.init();
    }
})();
