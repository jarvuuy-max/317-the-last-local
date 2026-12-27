// ============================================================
// 3:17 — The Last Local · UI
// Owns every DOM screen/HUD element in index.html. No game logic:
// state changes are reported through the callbacks given to the
// constructor; main.js drives gameplay and calls the setters.
// ============================================================

import { GameAudio } from './audio.js';

const SETTINGS_KEY = 'lastlocal.settings';

const DEFAULT_SETTINGS = {
  quality: 'auto',
  sensitivity: 1,
  volume: 0.8,
  subtitles: true,
  narration: true,
  reducedFlashing: false,
  invertY: false,
};

const SCREEN_IDS = {
  loading: 'screen-loading',
  title: 'screen-title',
  intro: 'screen-intro',
  howto: 'screen-howto',
  settings: 'screen-settings',
  pause: 'screen-pause',
  document: 'screen-document',
  gameover: 'screen-gameover',
  ending: 'screen-ending',
  credits: 'screen-credits',
  nogl: 'screen-nogl',
};

// Screens that can be opened on top of another screen (Back returns).
const PANEL_SCREENS = new Set(['howto', 'settings', 'credits', 'document']);
// HUD stays up behind these so subtitles/toasts survive.
const HUD_SCREENS = new Set(['none', 'pause', 'document']);

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class UI {
  /**
   * @param {object} callbacks
   *   onNewGame(difficulty) onContinue onResume onRestartCheckpoint
   *   onQuitToTitle onSettingsChanged(settings) onInteract
   *   onFlashlight onCrouch onSprintToggle onPause
   *   (optional extras honoured if present: onSkipIntro, onCloseDocument)
   */
  constructor(callbacks = {}) {
    this.cb = callbacks || {};
    this.currentScreen = 'loading';
    this.difficulty = 'standard';
    this.isTouch = false;
    // moveX: -1 left .. 1 right · moveY: -1 stick up (forward) .. 1 down
    // lookDX/lookDY: accumulated drag pixels; main consumes + zeroes them.
    this.touchState = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0 };
    this.settings = { ...DEFAULT_SETTINGS };
    this.introSkipped = false;

    this._stack = [];
    this._toastQueue = [];
    this._toastShowing = false;
    this._subtitleTimer = null;
    this._damageTimer = null;
    this._introFinish = null;
    this._crouchOn = false;
    this._sprintOn = false;
    this._torchOn = false;
    // v1.1 narration state
    this._audio = null;          // shared GameAudio if coordinator wires it
    this._ownAudio = null;       // fallback GameAudio for cues only
    this._voice = null;
    this._narrToken = 0;         // bumped to invalidate a narration run
    this._narrating = null;      // 'intro' | 'ending' | null
    this._introCardCount = 0;
    this._narrAudio = null;      // v1.2 pre-recorded narration element
    this._narrPreload = {};      // src -> Audio (intro preloaded)
    this._initNarration();

    this._cacheDom();
    this._loadSettings();
    this._wireMenu();
    this._wireSettings();
    this._wireTouch();
    this._detectTouch();

    // Difficulty choice is visible up front; New Game starts immediately
    // with the selected difficulty (one click, no hidden second step).
    this.el.difficultyRow?.classList.remove('hidden');
    this._syncDifficultyButtons();

    document.body.dataset.screen = this.currentScreen;
  }

  // ---------------------------------------------------------- DOM

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      crosshair: $('crosshair'),
      objectiveBox: $('objective-box'),
      objectiveText: $('objective-text'),
      clock: $('hud-clock'),
      pages: $('hud-pages'),
      interactPrompt: $('interact-prompt'),
      interactLabel: $('interact-label'),
      subtitle: $('subtitle'),
      toast: $('toast'),
      inventory: $('inventory-hud'),
      barSanity: $('bar-sanity'),
      barBattery: $('bar-battery'),
      barStamina: $('bar-stamina'),
      barSanityRow: $('bar-sanity-row'),
      barBatteryRow: $('bar-battery-row'),
      barStaminaRow: $('bar-stamina-row'),
      touchControls: $('touch-controls'),
      joystick: $('joystick'),
      joystickKnob: $('joystick-knob'),
      loadingFill: $('loading-fill'),
      loadingText: document.querySelector('.loading-text'),
      difficultyRow: $('difficulty-row'),
      introScreen: $('screen-intro'),
      introText: $('intro-text'),
      introHint: $('intro-hint'),
      documentTitle: $('document-title'),
      documentBody: $('document-body'),
      howtoBody: $('howto-body'),
      creditsBody: $('credits-body'),
      gameoverTitle: $('gameover-title'),
      gameoverBody: $('gameover-body'),
      endingKicker: $('ending-kicker'),
      endingTitle: $('ending-title'),
      endingBody: $('ending-body'),
      endingStats: $('ending-stats'),
      damageFlash: $('damage-flash'),
      sanityPulse: $('sanity-pulse'),
      fadeBlack: $('fade-black'),
      btnContinue: $('btn-continue'),
      setQuality: $('set-quality'),
      setSensitivity: $('set-sensitivity'),
      setVolume: $('set-volume'),
      setSubtitles: $('set-subtitles'),
      setNarration: $('set-narration'),
      setReducedFlashing: $('set-reduced-flashing'),
      setInvertY: $('set-invert-y'),
    };
    this.screens = {};
    for (const [name, id] of Object.entries(SCREEN_IDS)) this.screens[name] = $(id);

    // Screen-reader announcements for transient HUD text.
    this.el.toast?.setAttribute('aria-live', 'polite');
    this.el.subtitle?.setAttribute('aria-live', 'polite');
    this.el.objectiveText?.setAttribute('aria-live', 'polite');
  }

  _on(id, event, handler) {
    const node = document.getElementById(id);
    if (node) node.addEventListener(event, handler);
    return node;
  }

  // ---------------------------------------------------------- wiring

  _wireMenu() {
    this._on('btn-continue', 'click', () => {
      if (this.el.btnContinue?.disabled) return;
      this.cb.onContinue?.();
    });
    this._on('btn-newgame', 'click', () => {
      // This click is the user gesture that unlocks speech + audio.
      this._primeNarration();
      this.cb.onNewGame?.(this.difficulty);
    });
    this._on('btn-howto', 'click', () => this.showScreen('howto'));
    this._on('btn-settings', 'click', () => this.showScreen('settings'));
    this._on('btn-credits', 'click', () => this.showScreen('credits'));

    this._on('btn-resume', 'click', () => {
      this.showScreen('none');
      this.cb.onResume?.();
    });
    this._on('btn-pause-settings', 'click', () => this.showScreen('settings'));
    this._on('btn-pause-howto', 'click', () => this.showScreen('howto'));
    this._on('btn-quit-title', 'click', () => {
      this._resetTouchToggles();
      this.showScreen('title');
      this.cb.onQuitToTitle?.();
    });

    this._on('btn-retry', 'click', () => {
      if (this.cb.onRestartCheckpoint) this.cb.onRestartCheckpoint();
      else this.showScreen('none');
    });
    const toTitle = () => {
      this._resetTouchToggles();
      this.showScreen('title');
      this.cb.onQuitToTitle?.();
    };
    this._on('btn-gameover-title', 'click', toTitle);
    this._on('btn-ending-title', 'click', toTitle);

    this._on('btn-close-document', 'click', () => {
      this.cb.onCloseDocument?.();
    });

    this._on('btn-skip-intro', 'click', (e) => {
      e.stopPropagation();
      this.introSkipped = true;
      this.cancelNarration(); // speech stops now, not at line end
      this.cb.onSkipIntro?.();
      this._introFinish?.(true);
    });

    document.querySelectorAll('[data-back]').forEach((btn) => {
      btn.addEventListener('click', () => this._back());
    });

    document.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.diff) this.difficulty = btn.dataset.diff;
        this._syncDifficultyButtons();
      });
    });
  }

  _syncDifficultyButtons() {
    document.querySelectorAll('.diff-btn').forEach((btn) => {
      const selected = btn.dataset.diff === this.difficulty;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }

  _back() {
    const prev = this._stack.pop();
    if (prev) {
      this.showScreen(prev, { fromBack: true });
    } else if (this.currentScreen === 'document') {
      this.showScreen('none', { fromBack: true });
    } else {
      this.showScreen('title', { fromBack: true });
    }
  }

  // ---------------------------------------------------------- settings

  _loadSettings() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    } catch {
      saved = null;
    }
    this.applySettings({ ...DEFAULT_SETTINGS, ...(saved || {}) }, { persist: false });
  }

  _saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* storage unavailable (private mode etc.) — settings still apply live */
    }
  }

  _wireSettings() {
    const inputs = [
      this.el.setQuality, this.el.setSensitivity, this.el.setVolume,
      this.el.setSubtitles, this.el.setNarration,
      this.el.setReducedFlashing, this.el.setInvertY,
    ].filter(Boolean);
    for (const input of inputs) {
      const event = input.type === 'range' ? 'input' : 'change';
      input.addEventListener(event, () => {
        this.settings = this.readSettings();
        this._applySettingsSideEffects();
        this._saveSettings();
        this.cb.onSettingsChanged?.({ ...this.settings });
      });
    }
  }

  readSettings() {
    const el = this.el;
    const quality = ['auto', 'low', 'medium', 'high'].includes(el.setQuality?.value)
      ? el.setQuality.value
      : 'auto';
    return {
      quality,
      sensitivity: clamp(parseFloat(el.setSensitivity?.value) || 1, 0.3, 2.2),
      volume: clamp01(parseFloat(el.setVolume?.value)),
      subtitles: el.setSubtitles ? !!el.setSubtitles.checked : true,
      narration: el.setNarration ? !!el.setNarration.checked : true,
      reducedFlashing: !!el.setReducedFlashing?.checked,
      invertY: !!el.setInvertY?.checked,
    };
  }

  /** Push a settings object into the inputs + body classes. No callback. */
  applySettings(settings, { persist = true } = {}) {
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    s.quality = ['auto', 'low', 'medium', 'high'].includes(s.quality) ? s.quality : 'auto';
    s.sensitivity = clamp(Number(s.sensitivity) || 1, 0.3, 2.2);
    s.volume = clamp01(s.volume);
    s.subtitles = !!s.subtitles;
    s.narration = s.narration === undefined ? true : !!s.narration;
    s.reducedFlashing = !!s.reducedFlashing;
    s.invertY = !!s.invertY;
    this.settings = s;

    const el = this.el;
    if (el.setQuality) el.setQuality.value = s.quality;
    if (el.setSensitivity) el.setSensitivity.value = String(s.sensitivity);
    if (el.setVolume) el.setVolume.value = String(s.volume);
    if (el.setSubtitles) el.setSubtitles.checked = s.subtitles;
    if (el.setNarration) el.setNarration.checked = s.narration;
    if (el.setReducedFlashing) el.setReducedFlashing.checked = s.reducedFlashing;
    if (el.setInvertY) el.setInvertY.checked = s.invertY;

    this._applySettingsSideEffects();
    if (persist) this._saveSettings();
    return { ...this.settings };
  }

  _applySettingsSideEffects() {
    document.body.classList.toggle('reduced-flashing', !!this.settings.reducedFlashing);
    if (!this.settings.subtitles) this._hideSubtitle();
    if (!this.settings.narration) this.cancelNarration();
    this._ownAudio?.setVolume?.(this.settings.volume);
  }

  // ---------------------------------------------------------- screens

  /**
   * name: 'title'|'intro'|'howto'|'settings'|'pause'|'gameover'|'ending'|
   *       'credits'|'loading'|'document'|'nogl'|'none' (HUD only)
   */
  showScreen(name, opts = {}) {
    if (name !== 'none' && !this.screens[name]) {
      console.warn(`[ui] unknown screen: ${name}`);
      return;
    }

    if (!opts.fromBack) {
      if (PANEL_SCREENS.has(name)) {
        if (this.currentScreen !== name && this._stack[this._stack.length - 1] !== this.currentScreen) {
          this._stack.push(this.currentScreen);
        }
      } else {
        this._stack.length = 0;
      }
    }

    if (name === 'intro' && this.currentScreen !== 'intro') {
      this.introSkipped = false;
      this._introCardCount = 0;
    }
    if (name === 'title') this.introSkipped = false;
    // Leaving a narrated screen kills the voice immediately. Re-showing
    // the same screen (main does this after showEnding) must not.
    if (name !== this.currentScreen &&
        ['title', 'pause', 'gameover', 'ending', 'none', 'loading', 'nogl'].includes(name)) {
      this.cancelNarration();
    }

    for (const [screenName, node] of Object.entries(this.screens)) {
      if (!node) continue;
      const visible = screenName === name;
      node.classList.toggle('hidden', !visible);
      node.setAttribute('aria-hidden', String(!visible));
    }

    this.currentScreen = name;
    document.body.dataset.screen = name;
    document.body.classList.toggle('in-game', name === 'none');

    this.el.hud?.classList.toggle('hidden', !HUD_SCREENS.has(name));
    this._refreshTouchVisibility();

    if (name !== 'none') {
      // Leaving gameplay: never carry stale movement into the next scene.
      this.touchState.moveX = 0;
      this.touchState.moveY = 0;
      this.touchState.lookDX = 0;
      this.touchState.lookDY = 0;
      this._resetJoystickKnob();
    }
  }

  setContinueEnabled(enabled) {
    if (!this.el.btnContinue) return;
    this.el.btnContinue.disabled = !enabled;
    this.el.btnContinue.setAttribute('aria-disabled', String(!enabled));
  }

  /** Extra helper (not in spec): loading progress 0..1 + optional caption. */
  setLoading(fraction, text) {
    if (this.el.loadingFill) {
      this.el.loadingFill.style.width = `${Math.round(clamp01(fraction) * 100)}%`;
    }
    if (text && this.el.loadingText) this.el.loadingText.textContent = text;
  }

  /** Extra helper: fill How-to-Play paragraphs from story.howToPlay. */
  setHowTo(lines) { this._fillParagraphs(this.el.howtoBody, lines); }

  /** Extra helper: fill Credits paragraphs from story.credits. */
  setCredits(lines) { this._fillParagraphs(this.el.creditsBody, lines); }

  _fillParagraphs(container, lines) {
    if (!container) return;
    container.replaceChildren();
    for (const line of [].concat(lines || [])) {
      const p = document.createElement('p');
      p.textContent = String(line);
      container.appendChild(p);
    }
  }

  /** Extra helper: open the aged-paper document reader. */
  showDocument(title, body) {
    if (this.el.documentTitle) this.el.documentTitle.textContent = title || '';
    if (this.el.documentBody) {
      this.el.documentBody.replaceChildren();
      for (const para of String(body || '').split(/\n{2,}/)) {
        const p = document.createElement('p');
        p.textContent = para.trim();
        if (p.textContent) this.el.documentBody.appendChild(p);
      }
    }
    this.showScreen('document');
  }

  // ---------------------------------------------------------- HUD

  setObjective(text) {
    if (!this.el.objectiveText) return;
    const next = text || '';
    if (this.el.objectiveText.textContent === next) return;
    this.el.objectiveText.textContent = next;
    const box = this.el.objectiveBox;
    if (box) {
      box.classList.remove('objective-flash');
      void box.offsetWidth; // restart animation
      box.classList.add('objective-flash');
    }
  }

  setClock(text) {
    if (this.el.clock) this.el.clock.textContent = text || '3:17 AM';
  }

  setPages(n, total = 8) {
    if (!this.el.pages) return;
    const next = `▤ ${n} / ${total}`;
    if (this.el.pages.textContent !== next) {
      this.el.pages.textContent = next;
      this.el.pages.classList.remove('pages-flash');
      void this.el.pages.offsetWidth;
      this.el.pages.classList.add('pages-flash');
    }
  }

  /** Extra helper: bottom-right inventory line. Empty string hides it. */
  setInventory(text) {
    if (this.el.inventory) this.el.inventory.textContent = text || '';
  }

  /** {health, sanity, battery, stamina} each 0..1. Stamina hides when full.
   *  The DOM has MIND/TORCH/BREATH rows; health, if sent without sanity,
   *  drives the MIND bar. */
  setBars({ health, sanity, battery, stamina } = {}) {
    const mind = sanity !== undefined ? sanity : health;
    this._setBar(this.el.barSanity, this.el.barSanityRow, mind);
    this._setBar(this.el.barBattery, this.el.barBatteryRow, battery);
    if (stamina !== undefined) {
      this._setBar(this.el.barStamina, this.el.barStaminaRow, stamina);
      this.el.barStaminaRow?.classList.toggle('bar-hidden', clamp01(stamina) >= 0.999);
    }
  }

  _setBar(fill, row, value) {
    if (value === undefined || value === null || !fill) return;
    const v = clamp01(value);
    fill.style.width = `${(v * 100).toFixed(1)}%`;
    row?.classList.toggle('bar-low', v < 0.3);
  }

  /** state: 'dot' | 'active' | 'hidden' */
  setCrosshair(state) {
    const c = this.el.crosshair;
    if (!c) return;
    c.classList.toggle('crosshair-active', state === 'active');
    c.classList.toggle('crosshair-hidden', state === 'hidden');
  }

  showInteract(labelOrNull) {
    const prompt = this.el.interactPrompt;
    if (!prompt) return;
    if (!labelOrNull) {
      prompt.classList.add('hidden');
      document.body.classList.remove('interact-available');
      this.setCrosshair('dot');
      return;
    }
    if (this.el.interactLabel) this.el.interactLabel.textContent = labelOrNull;
    prompt.classList.remove('hidden');
    document.body.classList.add('interact-available');
    this.setCrosshair('active');
  }

  // ---------------------------------------------------------- toast / subtitle

  toast(text) {
    if (!text) return;
    this._toastQueue.push(String(text));
    if (!this._toastShowing) this._nextToast();
  }

  _nextToast() {
    const node = this.el.toast;
    const text = this._toastQueue.shift();
    if (!node || text === undefined) {
      this._toastShowing = false;
      return;
    }
    this._toastShowing = true;
    node.textContent = text;
    node.classList.remove('hidden', 'toast-out');
    // Restart the entrance animation for back-to-back toasts.
    node.style.animation = 'none';
    void node.offsetWidth;
    node.style.animation = '';
    setTimeout(() => {
      node.classList.add('toast-out');
      setTimeout(() => {
        node.classList.add('hidden');
        node.classList.remove('toast-out');
        this._nextToast();
      }, 360);
    }, 3200);
  }

  /**
   * Show a subtitle. Fully respects the subtitles setting.
   * ms omitted -> 3.5s · ms === 0 -> stays until replaced/cleared.
   * Empty text clears immediately.
   */
  subtitle(text, ms) {
    if (!text) {
      this._hideSubtitle();
      return;
    }
    if (!this.settings.subtitles) return;
    const node = this.el.subtitle;
    if (!node) return;
    clearTimeout(this._subtitleTimer);
    node.textContent = String(text);
    node.classList.remove('hidden');
    node.style.animation = 'none';
    void node.offsetWidth;
    node.style.animation = '';
    const duration = ms === undefined ? 3500 : ms;
    if (duration > 0) {
      this._subtitleTimer = setTimeout(() => this._hideSubtitle(), duration);
    }
  }

  _hideSubtitle() {
    clearTimeout(this._subtitleTimer);
    this.el.subtitle?.classList.add('hidden');
  }

  // ---------------------------------------------------------- narration (v1.1)
  // Spoken voice over intro cards + ending cards via speechSynthesis.
  // The card text is always on screen (subtitles); words brighten as the
  // voice reaches them. Every failure path (no API, no voices, headless,
  // onend never firing) degrades to timed text with zero errors.

  /** Optional: share main.js's GameAudio so cues use the same context.
   *  Without it, UI lazily creates its own GameAudio for cues only;
   *  main's ambience (drone/rain) still runs underneath either way. */
  setAudio(audio) { this._audio = audio || null; }

  _initNarration() {
    // v1.2: narration is pre-recorded Indian English MP3s shipped with
    // the game (assets/narration/) — same accent on every device.
    // speechSynthesis remains only as a fallback if a file fails.
    try {
      const synth = window.speechSynthesis;
      if (synth) {
        this._pickVoice();
        synth.addEventListener?.('voiceschanged', () => this._pickVoice());
      }
    } catch { /* fallback voice unavailable — MP3s still play */ }
    this._preloadNarration();
  }

  _preloadNarration() {
    try {
      for (let i = 1; i <= 4; i++) { // v2.0: intro is 4 cards
        const src = `assets/narration/intro-${i}.mp3`;
        if (!this._narrPreload[src]) {
          const a = new Audio(src);
          a.preload = 'auto';
          this._narrPreload[src] = a;
        }
      }
    } catch { /* preload is best-effort */ }
  }

  _stopNarrAudio() {
    try {
      if (this._narrAudio) {
        this._narrAudio.pause();
        this._narrAudio.currentTime = 0;
      }
    } catch { /* ignore */ }
    this._narrAudio = null;
  }

  /** Play a pre-recorded narration MP3; word reveal follows playback.
   *  Falls back to device speech, then timed text, on any failure. */
  _playNarrationFile(src, { token, onProgress, fallbackText } = {}) {
    if (!this._narrationOn()) {
      const words = (String(fallbackText || '').match(/\S+/g) || []).length;
      return this._timedWait(clamp(words * 270 + 800, 2600, 6800), token, onProgress);
    }
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const done = (how) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        if (how === 'ended') onProgress?.(1);
        resolve(how);
      };
      const fallback = () => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        this._speakText(fallbackText || '', { token, onProgress }).then(resolve);
      };
      let audio;
      try {
        audio = this._narrPreload[src] || new Audio(src);
        this._narrPreload[src] = audio;
        audio.pause();
        audio.currentTime = 0;
        audio.volume = clamp01(this.settings.volume);
        audio.playbackRate = 0.92; // Yuvii: a little slower than normal pace
        this._narrAudio = audio;
      } catch { fallback(); return; }
      audio.onended = () => done('ended');
      audio.onerror = () => fallback();
      timer = setInterval(() => {
        if (token !== undefined && token !== this._narrToken) {
          this._stopNarrAudio();
          done('cancelled');
          return;
        }
        if (audio.duration > 0) {
          onProgress?.(Math.min(0.98, audio.currentTime / audio.duration));
        }
      }, 120);
      const playPromise = audio.play();
      if (playPromise?.catch) playPromise.catch(() => fallback());
    });
  }

  _primeNarration() {
    // Called inside the New Game click: the gesture that unlocks speech.
    try {
      window.speechSynthesis?.cancel();
      this._pickVoice();
    } catch { /* ignore */ }
  }

  _pickVoice() {
    try {
      const voices = window.speechSynthesis?.getVoices?.() || [];
      if (!voices.length) return null;
      const MALE = ['david', 'daniel', 'george', 'ryan', 'christopher', 'eric',
        'guy', 'male', 'ravi', 'hemant', 'prabhat', 'arjun', 'brian', 'arthur',
        'fred', 'alex', 'thomas', 'james', 'william', 'richard'];
      const FEMALE = ['zira', 'samantha', 'female', 'priya', 'heera', 'kalpana',
        'aria', 'jenny', 'michelle', 'sonia', 'neerja', 'veena', 'karen',
        'moira', 'fiona', 'catherine', 'susan', 'linda', 'eva'];
      let best = null;
      let bestScore = -Infinity;
      for (const v of voices) {
        const lang = (v.lang || '').toLowerCase().replace('_', '-');
        const name = (v.name || '').toLowerCase();
        if (!lang.startsWith('en')) continue;
        let score = 0;
        if (lang === 'en-in') score += 100; // Indian English wins decisively (v1.1.1)
        else if (lang === 'en-gb') score += 20;
        else if (lang === 'en-us') score += 10;
        else score += 10;
        const INDIAN = ['heera','ravi','priya','neerja','prabhat','indian','hemant','kalpana','veena','arjun'];
        if (INDIAN.some((m) => name.includes(m))) score += 60;
        if (MALE.some((m) => name.includes(m))) score += 25;
        if (FEMALE.some((f) => name.includes(f))) score -= 25;
        if (name.includes('google uk english male')) score += 18;
        if (v.localService) score += 4; // local voices don't hit the 15s cutoff
        if (v.default) score += 2;
        if (score > bestScore) { bestScore = score; best = v; }
      }
      this._voice = best || voices[0];
      return this._voice;
    } catch {
      return null;
    }
  }

  _narrationOn() {
    // v1.2: MP3 narration needs no device voice at all.
    return !!this.settings.narration && this.settings.volume > 0.01;
  }

  _cueAudio() {
    try {
      if (this._audio) { this._audio.init?.(); return this._audio; }
      if (!this._ownAudio) {
        this._ownAudio = new GameAudio();
        this._ownAudio.setVolume(this.settings.volume);
      }
      this._ownAudio.init();
      return this._ownAudio;
    } catch {
      return null;
    }
  }

  _cue(name) {
    this.cb.onNarrationCue?.(name);
    const a = this._cueAudio();
    try { a?.[name]?.(); } catch { /* cue must never break narration */ }
  }

  /** Stop speech + narration bed now. Safe to call anytime. */
  cancelNarration() {
    this._narrToken++;
    this._narrating = null;
    this._stopNarrAudio();
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    try { this._audio?.narrationBedStop?.(); } catch { /* ignore */ }
    try { this._ownAudio?.narrationBedStop?.(); } catch { /* ignore */ }
    document.querySelectorAll('.ending-para.speaking')
      .forEach((p) => p.classList.remove('speaking'));
  }

  _spokenText(text) {
    return String(text || '')
      .replace(/3:17/g, 'three seventeen')
      .replace(/[“”"]/g, '')
      .replace(/—/g, ', ')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  _estimateSpeechSec(text, rate) {
    const words = (text.match(/\S+/g) || []).length;
    const pauses = (text.match(/[.!?]/g) || []).length * 0.35 +
      (text.match(/,/g) || []).length * 0.16 +
      (text.match(/\.\.\./g) || []).length * 0.55;
    return words / (2.45 * rate) + pauses;
  }

  /**
   * Speak one chunk; always resolves. onProgress(fraction01) is driven by
   * boundary events when available, else by elapsed/estimated time.
   * Resolves early only via cancelNarration() token invalidation.
   */
  _speakChunk(text, { rate = 0.95, pitch = 0.75, token, onProgress } = {}) {
    const estSec = Math.max(1.2, this._estimateSpeechSec(text, rate));
    const words = (text.match(/\S+/g) || []).length;
    if (!this._narrationOn()) {
      // Text-only pacing: readable, not the full spoken duration.
      const waitMs = clamp(words * 330 + 900, 2600, 7000);
      return this._timedWait(waitMs, token, onProgress);
    }
    return new Promise((resolve) => {
      const synth = window.speechSynthesis;
      const startedAt = performance.now();
      // Per-chunk floor only: real speech (~430ms/word at rate 0.95)
      // always exceeds it; it exists for instant-end headless voices.
      const minMs = clamp(words * 180, 700, 4000);
      const maxMs = clamp((estSec * 1.45 + 2) * 1000, 5000, 30000);
      let settled = false;
      let started = false;
      let idleChecks = 0;
      let progressTimer = null;
      let watchdog = null;
      let maxTimer = null;

      const done = (how) => {
        if (settled) return;
        // A voice that "ends" instantly (headless/no-voice) still holds
        // the card for a readable minimum — unless we were cancelled.
        const elapsed = performance.now() - startedAt;
        if (how !== 'cancelled' && elapsed < minMs) {
          setTimeout(() => done(how), minMs - elapsed);
          return;
        }
        settled = true;
        clearInterval(progressTimer);
        clearInterval(watchdog);
        clearTimeout(maxTimer);
        onProgress?.(1);
        resolve(how);
      };

      progressTimer = setInterval(() => {
        if (token !== undefined && token !== this._narrToken) { done('cancelled'); return; }
        const frac = Math.min(0.98, (performance.now() - startedAt) / (estSec * 1000));
        onProgress?.(frac);
      }, 120);

      watchdog = setInterval(() => {
        if (token !== undefined && token !== this._narrToken) { done('cancelled'); return; }
        // Chrome sometimes drops onend; if it started and the queue is
        // now empty twice in a row, the line is over.
        if (started && !synth.speaking && !synth.pending) {
          if (++idleChecks >= 2 && performance.now() - startedAt > 900) done('ended');
        } else {
          idleChecks = 0;
        }
      }, 400);
      maxTimer = setTimeout(() => done('fallback'), maxMs);

      try {
        const u = new SpeechSynthesisUtterance(text);
        const voice = this._voice || this._pickVoice();
        if (voice) u.voice = voice;
        u.lang = 'en-IN'; // always Indian English, even on fallback voice
        u.rate = rate;
        u.pitch = pitch;
        u.volume = clamp01(this.settings.volume);
        u.onstart = () => { started = true; };
        u.onend = () => done('ended');
        u.onerror = (e) => {
          // 'interrupted'/'canceled' = our own cancel/advance; anything
          // else (synthesis-failed, no voices) = fall back to timing.
          if (e?.error === 'interrupted' || e?.error === 'canceled') done('cancelled');
          else done('fallback');
        };
        u.onboundary = (e) => {
          if (typeof e.charIndex === 'number' && text.length) {
            onProgress?.(Math.min(0.98, e.charIndex / text.length));
          }
        };
        synth.speak(u);
      } catch {
        done('fallback');
      }
    });
  }

  _timedWait(waitMs, token, onProgress) {
    return new Promise((resolve) => {
      const startedAt = performance.now();
      const timer = setInterval(() => {
        if (token !== undefined && token !== this._narrToken) {
          clearInterval(timer);
          resolve('cancelled');
          return;
        }
        const frac = (performance.now() - startedAt) / waitMs;
        onProgress?.(Math.min(1, frac));
        if (frac >= 1) {
          clearInterval(timer);
          resolve('timed');
        }
      }, 120);
    });
  }

  /** Speak a full card/paragraph sentence-by-sentence (avoids Chrome's
   *  long-utterance cutoff). onProgress gets overall fraction. */
  async _speakText(text, { rate = 0.95, pitch = 0.75, token, onProgress } = {}) {
    const spoken = this._spokenText(text);
    if (!this._narrationOn() || !window.speechSynthesis ||
        typeof SpeechSynthesisUtterance === 'undefined') {
      const words = (spoken.match(/\S+/g) || []).length;
      return this._timedWait(clamp(words * 270 + 800, 2600, 6800), token, onProgress);
    }
    const chunks = spoken.match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g)
      ?.map((c) => c.trim()).filter(Boolean) || [spoken];
    const totalChars = chunks.reduce((n, c) => n + c.length, 0) || 1;
    let doneChars = 0;
    for (const chunk of chunks) {
      if (token !== undefined && token !== this._narrToken) return 'cancelled';
      const base = doneChars;
      const how = await this._speakChunk(chunk, {
        rate, pitch, token,
        onProgress: (f) => onProgress?.(Math.min(1, (base + f * chunk.length) / totalChars)),
      });
      if (how === 'cancelled') return 'cancelled';
      doneChars += chunk.length;
      onProgress?.(doneChars / totalChars);
    }
    return 'ended';
  }

  /** Render card text as word spans; returns reveal(fraction01). */
  _renderIntroWords(node, text) {
    node.replaceChildren();
    const spans = [];
    const lines = String(text || '').split('\n');
    lines.forEach((line, li) => {
      if (li > 0) node.appendChild(document.createElement('br'));
      line.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
          node.appendChild(document.createTextNode(' '));
        } else {
          const s = document.createElement('span');
          s.className = 'intro-word';
          s.textContent = part;
          node.appendChild(s);
          spans.push(s);
        }
      });
    });
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) spans.forEach((s) => s.classList.add('spoken'));
    let revealed = reduced ? spans.length : 0;
    return (fraction) => {
      const target = Math.min(spans.length,
        Math.max(revealed, Math.ceil(fraction * spans.length)));
      while (revealed < target) spans[revealed++].classList.add('spoken');
    };
  }

  // ---------------------------------------------------------- intro cards

  /**
   * Fade one cinematic card in and narrate it (v1.1). The card stays
   * until the voice finishes the line; click / Space / Enter advances
   * (cancelling that line), Skip cancels everything. Without speech it
   * falls back to readable text timing. opts: {final, cue} optional —
   * main.js calls introCard(text) and final/cue are inferred.
   */
  introCard(text, opts = {}) {
    if (this.introSkipped) return Promise.resolve();
    if (this.currentScreen !== 'intro') this.showScreen('intro');
    // A still-pending card is finished before the next one starts.
    this._introFinish?.(true);

    const screen = this.el.introScreen;
    const node = this.el.introText;
    if (!screen || !node) return Promise.resolve();

    const index = ++this._introCardCount;
    const isFinal = opts.final ?? /waiting for me/i.test(String(text || ''));
    const reveal = this._renderIntroWords(node, text);
    node.classList.remove('intro-visible');
    void node.offsetWidth;
    node.classList.add('intro-visible');
    if (this.el.introHint) {
      this.el.introHint.textContent = this.settings.narration
        ? 'Listen · Click or press Space'
        : 'Click or press Space';
    }

    return new Promise((resolve) => {
      let settled = false;
      let startTimer = null;
      const finish = (immediate = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(startTimer);
        screen.removeEventListener('click', onClick);
        window.removeEventListener('keydown', onKey, true);
        if (this._introFinish === finish) this._introFinish = null;
        reveal(1);
        node.classList.remove('intro-visible');
        if (immediate || this.introSkipped) resolve();
        else setTimeout(resolve, 380); // let the fade-out breathe
      };
      const advance = () => {
        // Player wants the next line: kill this line's voice, keep bed.
        this._narrToken++;
        this._stopNarrAudio();
        try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
        finish();
      };
      const onClick = () => advance();
      const onKey = (e) => {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          advance();
        }
      };
      screen.addEventListener('click', onClick);
      window.addEventListener('keydown', onKey, true);
      this._introFinish = finish;

      // Procedural layer: bed under everything, cues between lines,
      // heartbeat swelling under the final line.
      this._narrating = 'intro';
      const token = ++this._narrToken;
      // Clear any superseded line so voices never queue up behind us.
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
      let speechDelay = 350;
      if (index === 1) {
        this._cue('narrationBedStart');
        this._cue('distantBell');
        speechDelay = 600; // v2.0: hook lands fast, no dead air
      } else if (isFinal) {
        this._cue('heartbeatSwell');
        speechDelay = 400;
      } else if (opts.cue) {
        this._cue(opts.cue);
        speechDelay = 450;
      } else if (index % 2 === 0) {
        this._cue('whisperBreath');
        speechDelay = 450;
      } else {
        this._cue('distantBell');
        speechDelay = 450;
      }

      startTimer = setTimeout(() => {
        if (settled || this.introSkipped) return;
        this._playNarrationFile(`assets/narration/intro-${index}.mp3`, {
          token, onProgress: reveal, fallbackText: text,
        }).then(() => { if (!settled) finish(); });
      }, speechDelay);
    });
  }

  // ---------------------------------------------------------- endings

  showGameOver(title, body) {
    this.cancelNarration();
    if (this.el.gameoverTitle) this.el.gameoverTitle.textContent = title || 'He found you.';
    if (this.el.gameoverBody) this.el.gameoverBody.textContent = body || '';
    this.letterbox(false);
    this.showScreen('gameover');
    this.fadeBlack(false, 900);
  }

  /** kind: 'dawn'|'passenger'|'signalman' (any string works as kicker). */
  showEnding(kind, title, paras, statsHtml) {
    if (this.el.endingKicker) {
      this.el.endingKicker.textContent = kind ? `Ending · ${String(kind).toUpperCase()}` : 'Ending';
    }
    if (this.el.endingTitle) this.el.endingTitle.textContent = title || '';
    if (this.el.endingBody) {
      this.el.endingBody.replaceChildren();
      const list = Array.isArray(paras) ? paras : [paras].filter(Boolean);
      list.forEach((para, i) => {
        const p = document.createElement('p');
        p.className = 'ending-para';
        p.textContent = String(para);
        p.style.animationDelay = `${0.35 + i * 0.45}s`;
        this.el.endingBody.appendChild(p);
      });
    }
    if (this.el.endingStats) {
      // statsHtml is markup built by main.js (trusted, first-party).
      this.el.endingStats.innerHTML = statsHtml || '';
    }
    this.letterbox(false);
    this.showScreen('ending');
    this.fadeBlack(false, 1100);
    // v1.1: same voice reads the ending. Fire-and-forget; leaving for
    // the title (or anywhere) cancels it via showScreen. The dawn
    // ending gets no drone bed — it is the one kind sound in the game.
    this._narrateEnding(kind, title, Array.isArray(paras) ? paras : [paras].filter(Boolean));
  }

  async _narrateEnding(kind, title, paras) {
    if (!this._narrationOn()) return; // no voice = silent ending, as before
    const token = ++this._narrToken;
    this._narrating = 'ending';
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    if (kind !== 'dawn') this._cue('narrationBedStart');
    const paraNodes = this.el.endingBody
      ? [...this.el.endingBody.querySelectorAll('.ending-para')]
      : [];
    // Let the title land before the voice starts.
    await this._timedWait(900, token, null); // v2.0: title lands, voice follows
    if (token !== this._narrToken) return;
    for (let i = 0; i < paras.length; i++) {
      if (token !== this._narrToken) return;
      paraNodes.forEach((p, j) => p.classList.toggle('speaking', j === i));
      const how = await this._playNarrationFile(
        `assets/narration/ending-${kind}-${i + 1}.mp3`,
        { token, fallbackText: i === 0 && title ? `${title}. ${paras[i]}` : paras[i] });
      if (how === 'cancelled' || token !== this._narrToken) return;
      await this._timedWait(450, token, null); // breath between paragraphs
    }
    paraNodes.forEach((p) => p.classList.remove('speaking'));
    if (token === this._narrToken) {
      this._narrating = null;
      try { this._audio?.narrationBedStop?.(); } catch { /* ignore */ }
      try { this._ownAudio?.narrationBedStop?.(); } catch { /* ignore */ }
    }
  }

  // ---------------------------------------------------------- effects

  damageFlash() {
    const node = this.el.damageFlash;
    if (!node) return;
    clearTimeout(this._damageTimer);
    node.classList.remove('flash');
    void node.offsetWidth; // restart animation on repeated hits
    node.classList.add('flash');
    this._damageTimer = setTimeout(() => node.classList.remove('flash'), 950);
  }

  /** level01: 0 = calm (hidden) .. 1 = sanity collapsing (edges close in). */
  sanityPulse(level01) {
    const node = this.el.sanityPulse;
    if (!node) return;
    const level = clamp01(level01);
    node.style.setProperty('--sanity-opacity', String((level * 0.88).toFixed(3)));
    node.classList.toggle('active', level > 0.03);
  }

  /** Fade the whole frame to/from black. Resolves when the fade completes. */
  fadeBlack(on, ms = 700) {
    const node = this.el.fadeBlack;
    if (!node) return Promise.resolve();
    const duration = Math.max(0, ms);
    node.style.transitionDuration = `${duration}ms`;
    // Force the duration to apply before toggling the target opacity.
    void node.offsetWidth;
    node.classList.toggle('on', !!on);
    return new Promise((resolve) => setTimeout(resolve, duration));
  }

  letterbox(on) {
    document.body.classList.toggle('letterbox', !!on);
  }

  // ---------------------------------------------------------- touch

  _detectTouch() {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (coarse || 'ontouchstart' in window) this._enableTouch();
    // First real touch anywhere also flips us into touch mode
    // (hybrid laptops, emulators, coarse-pointer detection misses).
    window.addEventListener('touchstart', () => this._enableTouch(), { passive: true });
  }

  _enableTouch() {
    if (this.isTouch) return;
    this.isTouch = true;
    document.body.classList.add('touch');
    this._refreshTouchVisibility();
  }

  _refreshTouchVisibility() {
    const show = this.isTouch && this.currentScreen === 'none';
    this.el.touchControls?.classList.toggle('hidden', !show);
  }

  _resetTouchToggles() {
    this._crouchOn = false;
    this._sprintOn = false;
    this._torchOn = false;
    for (const id of ['btn-crouch', 'btn-sprint', 'btn-flashlight']) {
      const btn = document.getElementById(id);
      btn?.classList.remove('toggle-on');
      btn?.setAttribute('aria-pressed', 'false');
    }
  }

  _wireTouch() {
    const toggle = (id, key, callback) => {
      this._on(id, 'click', (e) => {
        e.preventDefault();
        this[key] = !this[key];
        const btn = document.getElementById(id);
        btn?.classList.toggle('toggle-on', this[key]);
        btn?.setAttribute('aria-pressed', String(this[key]));
        callback?.();
      });
    };

    this._on('btn-interact', 'click', (e) => {
      e.preventDefault();
      this.cb.onInteract?.();
    });
    toggle('btn-flashlight', '_torchOn', () => this.cb.onFlashlight?.());
    toggle('btn-crouch', '_crouchOn', () => this.cb.onCrouch?.());
    toggle('btn-sprint', '_sprintOn', () => this.cb.onSprintToggle?.());
    this._on('btn-pause-touch', 'click', (e) => {
      e.preventDefault();
      if (this.cb.onPause) this.cb.onPause();
      else this.showScreen('pause');
    });

    this.el.touchControls?.addEventListener('contextmenu', (e) => e.preventDefault());
    this._wireJoystick();
    this._wireLookDrag();
  }

  _resetJoystickKnob() {
    if (this.el.joystickKnob) {
      this.el.joystickKnob.style.transform = 'translate(-50%, -50%)';
    }
    this.el.joystick?.classList.remove('joystick-active');
  }

  _wireJoystick() {
    const base = this.el.joystick;
    const knob = this.el.joystickKnob;
    if (!base || !knob) return;

    let activeId = null;

    const update = (clientX, clientY) => {
      const rect = base.getBoundingClientRect();
      const radius = rect.width / 2 - 10; // knob travel
      let dx = clientX - (rect.left + rect.width / 2);
      let dy = clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > radius) {
        dx = (dx / dist) * radius;
        dy = (dy / dist) * radius;
      }
      knob.style.transform =
        `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;

      let moveX = dx / radius;
      let moveY = dy / radius;
      const mag = Math.hypot(moveX, moveY);
      if (mag < 0.14) {
        moveX = 0;
        moveY = 0;
      } else {
        // Rescale past the deadzone so full tilt still reaches 1.
        const scaled = Math.min(1, (mag - 0.14) / 0.86) / mag;
        moveX *= scaled;
        moveY *= scaled;
      }
      this.touchState.moveX = clamp(moveX, -1, 1);
      this.touchState.moveY = clamp(moveY, -1, 1);
    };

    const release = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      this.touchState.moveX = 0;
      this.touchState.moveY = 0;
      this._resetJoystickKnob();
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._enableTouch();
      activeId = e.pointerId;
      try { base.setPointerCapture(e.pointerId); } catch { /* older engines */ }
      base.classList.add('joystick-active');
      update(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      e.preventDefault();
      update(e.clientX, e.clientY);
    });
    base.addEventListener('pointerup', release);
    base.addEventListener('pointercancel', release);
  }

  _wireLookDrag() {
    let lookId = null;
    let lastX = 0;
    let lastY = 0;

    window.addEventListener('pointerdown', (e) => {
      if (!this.isTouch || this.currentScreen !== 'none') return;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (lookId !== null) return;
      if (e.clientX < window.innerWidth * 0.38) return; // left side = joystick
      if (e.target.closest?.('button, #joystick, .screen, #touch-buttons')) return;
      lookId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      this.touchState.lookDX += e.clientX - lastX;
      this.touchState.lookDY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
    }, { passive: true });

    const end = (e) => {
      if (e.pointerId === lookId) lookId = null;
    };
    window.addEventListener('pointerup', end, { passive: true });
    window.addEventListener('pointercancel', end, { passive: true });
  }
}
