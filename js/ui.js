// ============================================================
// 3:17 — The Last Local · UI
// Owns every DOM screen/HUD element in index.html. No game logic:
// state changes are reported through the callbacks given to the
// constructor; main.js drives gameplay and calls the setters.
// ============================================================

const SETTINGS_KEY = 'lastlocal.settings';

const DEFAULT_SETTINGS = {
  quality: 'auto',
  sensitivity: 1,
  volume: 0.8,
  subtitles: true,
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
    this._on('btn-newgame', 'click', () => this.cb.onNewGame?.(this.difficulty));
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
      this.el.setSubtitles, this.el.setReducedFlashing, this.el.setInvertY,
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
    s.reducedFlashing = !!s.reducedFlashing;
    s.invertY = !!s.invertY;
    this.settings = s;

    const el = this.el;
    if (el.setQuality) el.setQuality.value = s.quality;
    if (el.setSensitivity) el.setSensitivity.value = String(s.sensitivity);
    if (el.setVolume) el.setVolume.value = String(s.volume);
    if (el.setSubtitles) el.setSubtitles.checked = s.subtitles;
    if (el.setReducedFlashing) el.setReducedFlashing.checked = s.reducedFlashing;
    if (el.setInvertY) el.setInvertY.checked = s.invertY;

    this._applySettingsSideEffects();
    if (persist) this._saveSettings();
    return { ...this.settings };
  }

  _applySettingsSideEffects() {
    document.body.classList.toggle('reduced-flashing', !!this.settings.reducedFlashing);
    if (!this.settings.subtitles) this._hideSubtitle();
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

    if (name === 'intro' && this.currentScreen !== 'intro') this.introSkipped = false;
    if (name === 'title') this.introSkipped = false;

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

  // ---------------------------------------------------------- intro cards

  /**
   * Fade one cinematic card in; resolves on click / Space / Enter,
   * after 4.5s, or immediately once the player has pressed Skip.
   */
  introCard(text) {
    if (this.introSkipped) return Promise.resolve();
    if (this.currentScreen !== 'intro') this.showScreen('intro');
    // A still-pending card is finished before the next one starts.
    this._introFinish?.(true);

    const screen = this.el.introScreen;
    const node = this.el.introText;
    if (!screen || !node) return Promise.resolve();

    node.textContent = text || '';
    node.classList.remove('intro-visible');
    void node.offsetWidth;
    node.classList.add('intro-visible');

    return new Promise((resolve) => {
      let settled = false;
      const finish = (immediate = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        screen.removeEventListener('click', onClick);
        window.removeEventListener('keydown', onKey, true);
        if (this._introFinish === finish) this._introFinish = null;
        node.classList.remove('intro-visible');
        if (immediate || this.introSkipped) resolve();
        else setTimeout(resolve, 380); // let the fade-out breathe
      };
      const onClick = () => finish();
      const onKey = (e) => {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          finish();
        }
      };
      const timer = setTimeout(() => finish(), 4500);
      screen.addEventListener('click', onClick);
      window.addEventListener('keydown', onKey, true);
      this._introFinish = finish;
    });
  }

  // ---------------------------------------------------------- endings

  showGameOver(title, body) {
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
