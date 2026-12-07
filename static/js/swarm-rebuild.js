/**
 * Swarm Rebuild Extension Engine (120Hz Smooth Web Edition)
 * Inspirasikan oleh Swarm (Joel Califa) & Swarm Rebuild (Dhvanil Patel).
 * Mengubah halaman website menjadi kanvas blueprint lalu membangun ulang
 * elemen UI & teks dengan koreografi gelombang teratur, kursor Figma 120Hz
 * bebas layout-thrashing, auto-scroll Tour berbasis spring, serta Web Audio.
 */
(function () {
    'use strict';

    const CURSOR_ROSTER = [
        { name: 'Alex', color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.05)', fillStrong: 'rgba(56, 189, 248, 0.16)' },
        { name: 'Maya', color: '#a855f7', fill: 'rgba(168, 85, 247, 0.05)', fillStrong: 'rgba(168, 85, 247, 0.16)' },
        { name: 'Kai', color: '#34d399', fill: 'rgba(52, 211, 153, 0.05)', fillStrong: 'rgba(52, 211, 153, 0.16)' },
        { name: 'Sora', color: '#fb7185', fill: 'rgba(251, 113, 133, 0.05)', fillStrong: 'rgba(251, 113, 133, 0.16)' },
        { name: 'Leo', color: '#fbbf24', fill: 'rgba(251, 191, 36, 0.05)', fillStrong: 'rgba(251, 191, 36, 0.16)' }
    ];

    // =========================================================================
    // 1. PROCEDURAL WEB AUDIO ENGINE (Gesture-safe for autoplay compatibility)
    // =========================================================================
    class SwarmAudio {
        constructor() {
            this.ctx = null;
            this.muted = false;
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
                this.ctx.resume().catch(() => {});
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

            gain.gain.setValueAtTime(0.03, now);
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
            if (now - this.lastKeyTime < 0.05) return;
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
            gain.gain.setValueAtTime(0.022, now);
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
                gain.gain.linearRampToValueAtTime(0.024, start + 0.04);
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
    // 3. MAIN 120Hz SWARM REBUILD CONTROLLER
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
        lastFrameTime: 0,
        lastScrollY: 0,
        lastGuideTime: 0,

        // 120Hz Continuous Camera Scroll State
        cameraY: 0,
        cameraTargetY: 0,
        cameraVy: 0,
        cameraReturning: false,
        autoCloseTimer: null,
        returnStartTimer: null,
        doneCount: 0,

        init() {
            this.injectLauncherAndTriggers();
            this.bindShortcutsAndGestures();

            const params = new URLSearchParams(window.location.search);
            const isHome = window.location.pathname === '/' || window.location.pathname === '';
            const forceSwarm = params.get('swarm') === '1';

            if (isHome || forceSwarm) {
                const launchAuto = () => {
                    setTimeout(() => {
                        if (!this.active) {
                            window.scrollTo({ top: 0, behavior: 'instant' });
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
                    window.scrollTo({ top: 0, behavior: 'instant' });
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

            const onUserManualScroll = () => {
                if (this.active && (this.tourMode || this.cameraReturning)) {
                    this.tourMode = false;
                    this.cameraReturning = false;
                    this.returnToTopOnFinish = false;
                    this.cameraTargetY = window.scrollY;
                    this.cameraY = window.scrollY;
                    this.cameraVy = 0;
                    if (!this.completed) this.updateHud();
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

            window.addEventListener('resize', () => {
                if (!this.active || this.completed) return;
                this.refreshCachedRects();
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
            this.cameraY = window.scrollY;
            this.cameraTargetY = window.scrollY;
            this.cameraVy = 0;
            this.cameraReturning = false;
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
            window.scrollTo({ top: 0, behavior: 'instant' });
            this.audio.muted = keepMuted;
            setTimeout(() => {
                this.start({ autoTour: true, speed: keepSpeed, returnToTopOnFinish: true });
            }, 50);
        },

        goLive() {
            if (!this.active && !this.overrides.length && !this.hudEl) return;
            const snapTop = this.cameraReturning && window.scrollY < 30;
            this.active = false;
            this.tourMode = false;
            this.cameraReturning = false;
            this.returnToTopOnFinish = false;
            this.cleanupDOMState();
            if (snapTop) window.scrollTo({ top: 0, behavior: 'instant' });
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
            if (this.tourMode) {
                this.cameraY = window.scrollY;
                this.cameraTargetY = window.scrollY;
                this.cameraVy = 0;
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

        cleanupDOMState() {
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            if (this.returnStartTimer) {
                clearTimeout(this.returnStartTimer);
                this.returnStartTimer = null;
            }
            if (this.autoCloseTimer) {
                clearTimeout(this.autoCloseTimer);
                this.autoCloseTimer = null;
            }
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

                const fixedFlag = isStickyOrFixed(el);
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
                        fixedTop: rect.top,
                        fixedLeft: rect.left,
                        width: rect.width,
                        height: rect.height,
                        isFixed: fixedFlag,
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
                            fixedTop: rect.top,
                            fixedLeft: rect.left,
                            width: rect.width,
                            height: rect.height,
                            borderRadius: cs.borderRadius,
                            isFixed: fixedFlag,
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
                                fixedTop: rect.top,
                                fixedLeft: rect.left,
                                width: rect.width,
                                height: rect.height,
                                isFixed: fixedFlag,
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
                                    fixedTop: tr.top,
                                    fixedLeft: tr.left,
                                    width: tr.width,
                                    height: tr.height,
                                    isFixed: fixedFlag,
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

        refreshCachedRects() {
            const sx = window.scrollX;
            const sy = window.scrollY;
            for (const t of this.tasks) {
                if (t.done) continue;
                const targetEl = t.kind === 'text' ? t.anchorEl : t.el;
                if (!targetEl) continue;
                const r = targetEl.getBoundingClientRect();
                t.top = r.top + sy;
                t.left = r.left + sx;
                t.fixedTop = r.top;
                t.fixedLeft = r.left;
                t.width = r.width;
                t.height = r.height;
            }
        },

        // Zero-DOM-read fast cached coordinates for 120Hz frame pacing
        getCachedDocRect(task) {
            if (task.isFixed) {
                return {
                    left: task.fixedLeft + window.scrollX,
                    top: task.fixedTop + window.scrollY,
                    width: task.width,
                    height: task.height
                };
            }
            return {
                left: task.left,
                top: task.top,
                width: task.width,
                height: task.height
            };
        },

        // ---------------------------------------------------------------------
        // PHASE 3: 120Hz CURSOR SWARM & FLUID CAMERA PHYSICS
        // ---------------------------------------------------------------------
        spawnInitialCursors(count) {
            const vw = window.innerWidth;
            const sx = window.scrollX;
            const sy = window.scrollY;

            const n = Math.min(vw < 640 ? 3 : count, CURSOR_ROSTER.length);
            for (let i = 0; i < n; i++) {
                this.createCursorAgent(
                    i,
                    sx + 70 + i * 38,
                    sy + 26 + (i % 2) * 14
                );
            }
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
            const arrowEl = el.querySelector('.swarm-cursor-arrow');
            this.cursors.push({
                spec,
                el,
                arrowEl,
                toolEl,
                x: docX,
                y: docY,
                prevX: docX,
                prevY: docY,
                tilt: 0,
                state: 'idle',
                task: null,
                moveT: 0,
                startX: docX,
                startY: docY,
                dragT: 0,
                dragDuration: 300,
                ghostEl: null,
                dimBadgeEl: null,
                charProgress: 0,
                lastCharIdx: -1,
                caretEl: null,
                caretTargetVx: 0,
                caretTargetVy: 0,
                caretHeight: 16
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

        getMoveTargetCoords(task) {
            const r = this.getCachedDocRect(task);
            if (task.kind === 'box' && task.duplicateOf) {
                const prevRect = this.getCachedDocRect(task.duplicateOf);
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
            const viewTop = sy - 110;
            const viewBottom = sy + vh + 180;

            const candidates = [];
            let minTop = Infinity;

            for (const t of this.tasks) {
                if (t.assigned || t.done || !this.isTaskUnlocked(t)) continue;
                const lr = this.getCachedDocRect(t);
                const bottom = lr.top + lr.height;
                if (bottom < viewTop || lr.top > viewBottom) continue;

                candidates.push({ task: t, lr });
                if (lr.top < minTop) minTop = lr.top;
            }

            if (!candidates.length) return null;

            const frontierMaxTop = minTop + 115;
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
            const cutoff = window.scrollY - 110;
            let sweptAny = false;
            for (const t of this.tasks) {
                if (t.assigned || t.done || !this.isTaskUnlocked(t)) continue;
                const lr = this.getCachedDocRect(t);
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

        // Continuous framerate-independent critically-damped 120Hz spring camera
        updateCamera120Hz(rawDt) {
            const vh = window.innerHeight;
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
            const dtSec = rawDt / 1000;

            if (this.cameraReturning) {
                const stiffness = 36;
                const damping = 12;
                const force = (0 - this.cameraY) * stiffness;
                this.cameraVy += force * dtSec;
                this.cameraVy *= Math.exp(-damping * dtSec);
                this.cameraY += this.cameraVy * dtSec;

                if (this.cameraY <= 0.8 && Math.abs(this.cameraVy) < 8) {
                    this.cameraY = 0;
                    this.cameraVy = 0;
                    this.cameraReturning = false;
                    window.scrollTo({ top: 0, behavior: 'instant' });
                } else {
                    window.scrollTo({ top: Math.max(0, this.cameraY), behavior: 'instant' });
                }
                return;
            }

            if (!this.tourMode || this.completed || maxScroll <= 4) return;

            // Find top-most unlocked undone non-fixed task to lead the 120Hz spring camera smoothly
            let nextWaveTop = null;
            for (const t of this.tasks) {
                if (!t.done && !t.isFixed && this.isTaskUnlocked(t)) {
                    const r = this.getCachedDocRect(t);
                    nextWaveTop = r.top;
                    break;
                }
            }

            if (nextWaveTop !== null) {
                const desiredY = Math.min(maxScroll, Math.max(0, nextWaveTop - vh * 0.36));
                // Monotonic forward chase prevents micro upward bounce
                if (desiredY > this.cameraTargetY) {
                    this.cameraTargetY = desiredY;
                }
            } else if (this.doneCount < this.tasks.length) {
                this.cameraTargetY = Math.min(maxScroll, this.cameraTargetY + 120 * dtSec);
            }

            const stiffness = 18 * Math.min(1.6, Math.max(0.85, this.speed * 0.55));
            const damping = 8.8 * Math.min(1.4, Math.max(0.9, Math.sqrt(this.speed * 0.6)));
            const force = (this.cameraTargetY - this.cameraY) * stiffness;
            this.cameraVy += force * dtSec;
            this.cameraVy *= Math.exp(-damping * dtSec);
            this.cameraY = Math.min(maxScroll, Math.max(0, this.cameraY + this.cameraVy * dtSec));

            window.scrollTo({ top: this.cameraY, behavior: 'instant' });
        },

        loop(now) {
            if (!this.active) return;

            // True high-refresh delta: handles 60Hz (16.6ms), 120Hz (8.33ms), 144Hz+, 240Hz
            const rawDt = Math.min(40, Math.max(0.5, now - this.lastFrameTime));
            this.lastFrameTime = now;
            const dt = rawDt * this.speed;

            this.updateCamera120Hz(rawDt);
            this.sweepOffscreenAboveTasks();

            if (!this.completed) {
                for (const cursor of this.cursors) {
                    this.stepCursor(cursor, dt, rawDt);
                }

                if (this.doneCount >= this.tasks.length && this.tasks.length > 0) {
                    this.handleComplete(this.tourMode);
                }
            }

            this.renderCursorsToScreen(rawDt);
            this.rafId = requestAnimationFrame((t) => this.loop(t));
        },

        stepCursor(cursor, dt, rawDt) {
            if (cursor.state === 'idle') {
                const picked = this.findNextTask(cursor);
                if (picked) {
                    picked.assigned = true;
                    cursor.task = picked;
                    cursor.state = 'moving';
                    cursor.moveT = 0;
                    cursor.startX = cursor.x;
                    cursor.startY = cursor.y;

                    if (picked.kind === 'box' && picked.duplicateOf) {
                        this.setCursorTool(cursor, '⌥');
                    } else {
                        this.setCursorTool(cursor, '');
                    }
                } else {
                    this.setCursorTool(cursor, '');
                    const idx = this.cursors.indexOf(cursor);
                    const total = Math.max(1, this.cursors.length);
                    const spread = (idx - (total - 1) / 2) * 34;
                    const drift = Math.sin(performance.now() * 0.0018 + idx) * 8;
                    const restX = window.scrollX + window.innerWidth * 0.5 + spread + drift;
                    const restY = window.scrollY + window.innerHeight * 0.48 + Math.abs(spread) * 0.14;
                    const follow = 1 - Math.exp(-7.5 * (rawDt / 1000));
                    cursor.x += (restX - cursor.x) * follow;
                    cursor.y += (restY - cursor.y) * follow;
                }
                return;
            }

            if (cursor.state === 'moving') {
                const task = cursor.task;
                const liveTarget = this.getMoveTargetCoords(task);

                const dist = Math.hypot(liveTarget.x - cursor.startX, liveTarget.y - cursor.startY);
                const moveDuration = Math.max(110, Math.min(290, dist * 0.45));
                cursor.moveT += dt / moveDuration;

                const tNorm = Math.min(1, cursor.moveT);
                const ease = 1 - Math.pow(1 - tNorm, 3);
                cursor.x = cursor.startX + (liveTarget.x - cursor.startX) * ease;
                cursor.y = cursor.startY + (liveTarget.y - cursor.startY) * ease;

                if (tNorm >= 1) {
                    const lr = this.getCachedDocRect(task);
                    cursor.el.classList.add('is-pressing');
                    this.audio.click(false);

                    if (task.kind === 'text') {
                        cursor.state = 'typing';
                        cursor.charProgress = 0;
                        cursor.lastCharIdx = -1;
                        cursor.caretTargetVx = lr.left - window.scrollX + 6;
                        cursor.caretTargetVy = lr.top - window.scrollY + 4;
                        cursor.caretHeight = 16;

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
                            cursor.dragDuration = 280;
                        } else if (isTiny) {
                            cursor.dragDuration = 80;
                        } else {
                            cursor.dragDuration = task.kind === 'media' ? 190 : Math.max(200, Math.min(380, (lr.width + lr.height) * 0.34));
                        }

                        const ghost = document.createElement('div');
                        ghost.className = 'swarm-ghost-box' + (task.kind === 'media' ? ' is-media' : '');
                        ghost.style.setProperty('--swarm-color', cursor.spec.color);
                        ghost.style.setProperty('--swarm-fill', cursor.spec.fill);
                        ghost.style.setProperty('--swarm-fill-strong', cursor.spec.fillStrong);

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
                const lr = this.getCachedDocRect(task);
                cursor.dragT += dt / cursor.dragDuration;
                const tNorm = Math.min(1, cursor.dragT);
                const ease = tNorm < 0.5 ? 4 * tNorm * tNorm * tNorm : 1 - Math.pow(-2 * tNorm + 2, 3) / 2;

                let curVx, curVy, curW, curH;

                if (task.kind === 'box' && task.duplicateOf) {
                    const prevR = this.getCachedDocRect(task.duplicateOf);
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
                    cursor.ghostEl.style.transform = `translate3d(${curVx.toFixed(2)}px, ${curVy.toFixed(2)}px, 0)`;
                    cursor.ghostEl.style.width = `${curW.toFixed(1)}px`;
                    cursor.ghostEl.style.height = `${curH.toFixed(1)}px`;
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
                const charsPerSec = total <= 24 ? 54 : total <= 70 ? 96 : 180;
                cursor.charProgress += (charsPerSec * dt) / 1000;
                const charIdx = Math.min(total, Math.max(1, Math.floor(cursor.charProgress)));

                // Only touch text & DOM Range when character index actually advances
                if (charIdx !== cursor.lastCharIdx) {
                    cursor.lastCharIdx = charIdx;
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

                    if (activeSeg) {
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

                        const cached = this.getCachedDocRect(task);
                        const vx = caretRect ? caretRect.right : (cached.left - window.scrollX + 8);
                        const vy = caretRect ? caretRect.top : (cached.top - window.scrollY + 4);
                        const ch = caretRect ? Math.max(12, caretRect.height) : 18;

                        cursor.caretTargetVx = vx;
                        cursor.caretTargetVy = vy;
                        cursor.caretHeight = ch;
                    }

                    this.audio.keystroke();
                }

                // Glide cursor & caret seamlessly across 120Hz intermediate frames
                if (cursor.caretEl) {
                    cursor.caretEl.style.transform = `translate3d(${cursor.caretTargetVx.toFixed(1)}px, ${cursor.caretTargetVy.toFixed(1)}px, 0)`;
                    cursor.caretEl.style.height = `${cursor.caretHeight}px`;
                }
                const targetDocX = cursor.caretTargetVx + window.scrollX + 3;
                const targetDocY = cursor.caretTargetVy + window.scrollY + cursor.caretHeight + 3;
                const typeFollow = 1 - Math.exp(-26 * (rawDt / 1000));
                cursor.x += (targetDocX - cursor.x) * typeFollow;
                cursor.y += (targetDocY - cursor.y) * typeFollow;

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

        renderCursorsToScreen(rawDt) {
            const sx = window.scrollX;
            const sy = window.scrollY;
            const dtSec = Math.max(0.001, rawDt / 1000);

            for (const c of this.cursors) {
                const vx = c.x - sx;
                const vy = c.y - sy;
                const dx = c.x - c.prevX;
                c.prevX = c.x;
                c.prevY = c.y;

                // Subtle 120Hz aerodynamic arrow lean based on horizontal velocity
                const targetTilt = Math.max(-12, Math.min(12, (dx / dtSec) * 0.012));
                const tiltLerp = 1 - Math.exp(-16 * dtSec);
                c.tilt += (targetTilt - c.tilt) * tiltLerp;

                c.el.style.transform = `translate3d(${vx.toFixed(2)}px, ${vy.toFixed(2)}px, 0)`;
                if (c.arrowEl) {
                    const scale = c.state === 'dragging' || c.state === 'typing' ? 0.88 : 1;
                    c.arrowEl.style.transform = `scale(${scale}) rotate(${c.tilt.toFixed(1)}deg)`;
                }
            }
        },

        handleComplete(wasAutoTour) {
            if (this.completed) return;
            this.completed = true;
            this.tourMode = false;
            this.audio.chord();

            for (const t of this.tasks) {
                if (!t.done) this.completeTaskSilently(t);
            }

            this.restoreInlineOverrides();
            if (this.gridEl) this.gridEl.classList.remove('active');

            const shouldReturnTop = wasAutoTour && this.returnToTopOnFinish && window.scrollY > 40;

            setTimeout(() => {
                if (!this.active || !this.completed) return;
                this.cursors.forEach((c) => {
                    c.el.style.opacity = '0';
                });
            }, 650);

            if (shouldReturnTop) {
                this.returnStartTimer = setTimeout(() => {
                    this.returnStartTimer = null;
                    if (!this.active || !this.completed) return;
                    this.cameraY = window.scrollY;
                    this.cameraVy = 0;
                    this.cameraReturning = true;
                }, 700);
            }

            if (this.returnToTopOnFinish) {
                this.autoCloseTimer = setTimeout(() => {
                    this.autoCloseTimer = null;
                    if (!this.active || !this.completed) return;
                    if (this.hudEl) this.hudEl.classList.add('is-closing');
                    setTimeout(() => {
                        if (this.active && this.completed) {
                            this.goLive();
                        }
                    }, 340);
                }, 2200);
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
                            <span data-hud-cursors class="hidden sm:inline text-slate-500 ml-1">(4 Kursor)</span>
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
