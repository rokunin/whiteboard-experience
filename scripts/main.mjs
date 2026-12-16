/**
 * Whiteboard Experience - Simplified Core
 * Principles: DRY, KISS, YAGNI, SOLID
 */

// Load wbe-logger first so it's available globally
import { WbeLogger } from "./modules/wbe-logger.mjs";
window.WbeLogger = WbeLogger;

// Fractional indexing for z-index management (external utility, pure functions)
import { rankBetween, rankAfter, rankBefore } from './modules/fractional-index.mjs';

// Undo/Redo manager (Unified Diff Pattern)
import { UndoRedoManager } from './modules/undo-redo-manager.mjs';

// Authoritative object locking (activeGM arbitrates; see specs/authoritative-lock-design.md)
import { LockManager } from './modules/lock-manager.mjs';

// ==========================================
// FOUNDRY HOOKS - Bootstrap
// ==========================================

// Register module settings (must be in 'init' hook, before 'ready')
Hooks.once("init", () => {
  if (window.WBE_registerSettings) {
    window.WBE_registerSettings();
  }
  CONFIG.Canvas.maxZoom = 5.0;
  CONFIG.Canvas.minZoom = 0.18; // Prevent UI glitches at extreme zoom levels
});

// Initialize whiteboard after game is ready
Hooks.once("ready", async () => {
  // Load Google Fonts from settings
  if (window.WBE_loadGoogleFonts) {
    window.WBE_loadGoogleFonts();
  }
  
  // Initialize whiteboard
  if (window.Whiteboard) {
    await window.Whiteboard.init();
    
    // Register UI elements so clicks don't deselect objects
    // Color pickers
    window.Whiteboard.registerUISelector('.pcr-app');
    window.Whiteboard.registerUISelector('.wbe-color-swatches-popup');
    // Styling panels
    window.Whiteboard.registerUISelector('.wbe-text-styling-panel');
    window.Whiteboard.registerUISelector('.wbe-image-control-panel');
    window.Whiteboard.registerUISelector('.wbe-color-picker-panel');
    // Subpanels
    window.Whiteboard.registerUISelector('.wbe-text-styling-subpanel');
    window.Whiteboard.registerUISelector('.wbe-image-control-subpanel');
    window.Whiteboard.registerUISelector('.wbe-color-subpanel');
    window.Whiteboard.registerUISelector('.wbe-rotation-subpanel');
    // Mass selection panel (NOT bounding box - that needs to handle drag)
    window.Whiteboard.registerUISelector('.wbe-mass-selection-panel');
    // Help modal
    window.Whiteboard.registerUISelector('#wbe-help-modal');
  }
  console.log(`whiteboard-experience | Initialized`);
});

// Handler-based event system (declarative architecture)
import { HandlerResolver } from './modules/handler-resolver.mjs';
import { EventContext } from './modules/event-context.mjs';
import { getAllMouseDownHandlers } from './modules/mousedown-handlers.mjs';

// Alignment guides - auto-initializes via Hooks.once('ready')
import './modules/alignment-guides.mjs';

// Shapes (primitives) - auto-initializes via Hooks.once('ready')
import './modules/shapes.mjs';

// Connectors (bezier curves) - auto-initializes via Hooks.once('ready')
import './modules/connectors.mjs';

// WBE Floating Toolbar - независимый от Foundry тулбар
import { initToolbar, registerTool } from './modules/wbe-toolbar.mjs';
import { isHotkeyBlocked as _isHotkeyBlockedPure, getToolHotkeysToggleDisplay } from './modules/wbe-hotkey-gate.mjs';

// WBE Snapshot - debug state capture system
import { WbeSnapshot } from './modules/wbe-snapshot.mjs';

// Text width modes: auto (fits content) vs fixed (set with a handle)
import {
  widthUpdateFor, measureAutoTextWidth, textWidthStyles, applyTextWidthStyles,
  visibleTopLeft, positionKeepingTopLeft, MIN_FONT_SIZE, MAX_FONT_SIZE, scaledTextChanges, domTextMeasure, clampFontSize,
  syncEmptyTextClass, TEXT_EMPTY_CLASS, newTextFontSize, rememberedFontSize
} from './modules/text-width.mjs';
// Pasted text wider than this starts with a fixed width and wraps (matches the render cap).
const PASTED_TEXT_MAX_AUTO_WIDTH = 400;

// ==========================================
// Pickr - Color Picker Library (@simonwep/pickr)
// ==========================================
let _pickrLoaded = false;
let _pickrLoading = null;

/**
 * Load Pickr library from CDN
 * @returns {Promise<void>}
 */
async function loadPickr() {
  if (_pickrLoaded && window.Pickr) return;
  if (_pickrLoading) return _pickrLoading;

  _pickrLoading = new Promise((resolve, reject) => {
    // Load nano theme CSS
    if (!document.getElementById('pickr-css')) {
      const link = document.createElement('link');
      link.id = 'pickr-css';
      link.rel = 'stylesheet';
      link.href = 'https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.9.1/dist/themes/nano.min.css';
      document.head.appendChild(link);
    }

    // Add custom WBE styles for pickr
    if (!document.getElementById('wbe-pickr-css')) {
      const style = document.createElement('style');
      style.id = 'wbe-pickr-css';
      style.textContent = `
        .pcr-app {
          z-index: 100000 !important;
          border-radius: 12px !important;
          box-shadow: 0 12px 32px rgba(0,0,0,0.25) !important;
          font-family: system-ui, -apple-system, sans-serif !important;
        }
        .pcr-app * {
          box-sizing: border-box !important;
        }
      `;
      document.head.appendChild(style);
    }

    // Load JS
    if (!document.getElementById('pickr-js')) {
      const script = document.createElement('script');
      script.id = 'pickr-js';
      script.src = 'https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.9.1/dist/pickr.min.js';
      script.onload = () => {
        _pickrLoaded = true;
        console.log(`${MODULE_ID} | Pickr loaded`);
        resolve();
      };
      script.onerror = () => reject(new Error('Failed to load Pickr'));
      document.head.appendChild(script);
    } else {
      _pickrLoaded = true;
      resolve();
    }
  });

  return _pickrLoading;
}

// Load Pickr early
loadPickr().catch(err => console.warn(`${MODULE_ID} | ${err.message}`));

// Default color swatches (Miro-style palette + extended)
const DEFAULT_SWATCHES = [
  // Row 1: Yellow + white
  '#fff6b6', '#ffdc4a', '#af7e04', '#FFFFFF',
  // Row 2: Orange + light gray
  '#f8d3af', '#fe9f4d', '#9b4a08', '#e7e7e7',
  // Row 3: Pink/red + gray
  '#ffc6c6', '#ff6464', '#bd0a0a', '#b0b0b0',
  // Row 4: Green + dark gray
  '#adf0c7', '#2dc75c', '#067429', '#595959',
  // Row 5: Blue + black
  '#c6dcff', '#659df2', '#305bab', '#1a1a1a',
  // Row 6: Purple + red
  '#dedaff', '#8f7fee', '#6631d7', '#fd0101', 
  '#b4c1a7', '#fac710', '#9f3c3c'
];

// Custom swatches added by user (persisted in localStorage)
let _customSwatches = [];
try {
  const saved = localStorage.getItem('wbe-custom-swatches');
  if (saved) _customSwatches = JSON.parse(saved);
} catch {}

function _saveCustomSwatches() {
  try {
    localStorage.setItem('wbe-custom-swatches', JSON.stringify(_customSwatches));
  } catch {}
}

// Review finding 2: per-anchor registry of the currently-open picker controller, so a caller
// that opens the picker directly (Whiteboard.openColorPicker, called fresh on every mousedown by
// fate-card) can close/replace its own previous popup instead of stacking a new click listener
// on the anchor every time. Keyed by anchor element (WeakMap - no leak once the anchor is gone).
const _openColorPickersByAnchor = new WeakMap();

/**
 * Build and show the two-level colour picker (quick swatches + "+" full Pickr) anchored to
 * `anchor`, immediately - no click wiring. Extracted out of `attachColorPicker` (review finding
 * 2) so `Whiteboard.openColorPicker` can open the popup synchronously on call instead of waiting
 * for a click event that may never fire the way the caller expects (e.g. a caller that already
 * consumed the triggering event, or a keyboard activation).
 * @param {HTMLElement} anchor
 * @param {string} initialColor
 * @param {Function} onChange
 * @param {Function} [onClose]
 * @returns {{ setColor: (hex: string) => void, close: () => void }}
 */
function _openColorPickerPopup(anchor, initialColor, onChange, onClose) {
  let popup = null;
  let picker = null;
  let currentColor = initialColor;

  // Create quick swatches popup
  const rect = anchor.getBoundingClientRect();
  popup = document.createElement('div');
  popup.className = 'wbe-color-swatches-popup';
  popup.style.cssText = `
    position: fixed;
    left: ${rect.left}px;
    top: ${rect.bottom + 6}px;
    background: white;
    border: 1px solid #ddd;
    border-radius: 10px;
    padding: 8px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.2);
    z-index: 100000;
    display: grid;
    grid-template-columns: repeat(8, 24px);
    gap: 4px;
  `;

  // Add default swatches
  DEFAULT_SWATCHES.forEach(color => {
    const sw = createSwatchButton(color);
    popup.appendChild(sw);
  });

  // Add custom swatches
  _customSwatches.forEach(color => {
    const sw = createSwatchButton(color);
    popup.appendChild(sw);
  });

  // Add "+" button to open full picker
  const addBtn = document.createElement('button');
  addBtn.innerHTML = '<i class="fas fa-plus" style="font-size: 10px; color: #666;"></i>';
  addBtn.title = 'Custom color';
  addBtn.style.cssText = `
    all: unset;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    border: 1px dashed #ccc;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f9f9f9;
  `;
  addBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openFullPicker();
  });
  popup.appendChild(addBtn);

  document.body.appendChild(popup);

  // Close on outside click
  setTimeout(() => {
    document.addEventListener('mousedown', onOutsideClick);
  }, 10);

  function createSwatchButton(color) {
    const sw = document.createElement('button');
    sw.style.cssText = `
      all: unset;
      width: 24px;
      height: 24px;
      border-radius: 4px;
      background: ${color};
      cursor: pointer;
      border: 1px solid rgba(0,0,0,0.1);
      ${color.toUpperCase() === '#FFFFFF' ? 'border-color: #ddd;' : ''}
    `;
    sw.title = color;
    sw.addEventListener('click', (ev) => {
      ev.stopPropagation();
      currentColor = color;
      anchor.style.background = color;
      onChange(color);
      closePopup();
    });
    return sw;
  }

  function onOutsideClick(ev) {
    if (popup && !popup.contains(ev.target) && ev.target !== anchor) {
      if (!picker) closePopup();
    }
  }

  function openFullPicker() {
    if (!window.Pickr) return;

    // Create anchor for Pickr
    const btn = document.createElement('button');
    btn.style.cssText = 'position: fixed; opacity: 0; pointer-events: none; width: 1px; height: 1px;';
    document.body.appendChild(btn);

    picker = window.Pickr.create({
      el: btn,
      theme: 'nano',
      default: currentColor,
      position: 'bottom-middle',
      adjustableNumbers: true,
      comparison: false,
      useAsButton: true,
      swatches: [], // Swatches shown in quick popup, not here
      components: {
        preview: true,
        opacity: false,
        hue: true,
        interaction: {
          hex: true,
          input: true,
          save: true
        }
      }
    });

    picker.show();

    // Position picker
    requestAnimationFrame(() => {
      const app = picker.getRoot().app;
      if (app) {
        const popupRect = popup.getBoundingClientRect();
        app.style.position = 'fixed';
        app.style.left = `${popupRect.left}px`;
        app.style.top = `${popupRect.bottom + 4}px`;
        app.style.zIndex = '100001';
      }
    });

    picker.on('change', (color) => {
      const hex = color.toHEXA().toString().substring(0, 7);
      currentColor = hex;
      anchor.style.background = hex;
      onChange(hex);
    });

    picker.on('save', (color) => {
      const hex = color.toHEXA().toString().substring(0, 7).toUpperCase();
      currentColor = hex;
      anchor.style.background = hex;
      onChange(hex);

      // Add to custom swatches if not already there
      if (!DEFAULT_SWATCHES.includes(hex) && !_customSwatches.includes(hex)) {
        _customSwatches.push(hex);
        if (_customSwatches.length > 12) _customSwatches.shift(); // Keep max 12 custom
        _saveCustomSwatches();
      }

      closePicker();
      closePopup();
    });

    picker.on('hide', () => {
      closePicker();
    });

    function closePicker() {
      if (picker) {
        picker.destroyAndRemove();
        picker = null;
      }
      btn.remove();
    }
  }

  function closePopup() {
    document.removeEventListener('mousedown', onOutsideClick);
    if (picker) {
      picker.destroyAndRemove();
      picker = null;
    }
    if (popup) {
      popup.remove();
      popup = null;
    }
    if (typeof onClose === 'function') {
      onClose(currentColor);
    }
  }

  return {
    setColor: (hex) => {
      currentColor = hex;
      anchor.style.background = hex;
    },
    close: () => {
      if (popup) closePopup();
    },
  };
}

/**
 * Attach two-level color picker to a swatch element, wired to open/toggle on click of the
 * swatch itself (WBE's own internal shape/text/border colour swatches: attached ONCE, at swatch
 * creation time). Not used by `Whiteboard.openColorPicker` any more (review finding 2) - that API
 * opens the popup directly via `_openColorPickerPopup` instead, since it is called fresh on every
 * mousedown rather than attached once.
 * Level 1: Quick swatches panel with "+" button
 * Level 2: Full Pickr (opens on "+" click)
 * @param {HTMLElement} swatch - Swatch element to click
 * @param {string} initialColor - Initial color hex
 * @param {Function} onChange - Callback (hexColor) => void, fires on every live update
 * @param {Function} [onClose] - fires once, with the current color, whenever the popup closes (a
 *   value was picked, or the user clicked/Esc'd away) - the natural "commit once per pick" hook
 *   for a caller that only wants to persist a final value, not every intermediate drag step
 *   `onChange` already reports. Optional and backward compatible - every existing call site
 *   omits it and is unaffected.
 */
function attachColorPicker(swatch, initialColor, onChange, onClose) {
  let currentColor = initialColor;
  let controller = null;

  swatch.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();

    // If popup exists, close it (toggle)
    if (controller) {
      controller.close();
      controller = null;
      return;
    }

    controller = _openColorPickerPopup(swatch, currentColor, onChange, (hex) => {
      currentColor = hex;
      controller = null;
      if (typeof onClose === 'function') onClose(hex);
    });
  });

  // Return update function
  return {
    setColor: (hex) => {
      currentColor = hex;
      swatch.style.background = hex;
      controller?.setColor(hex);
    }
  };
}

// Export globally for use in subpanel classes
window.WBE_attachColorPicker = attachColorPicker;

// Use wbe-logger if available (should be loaded via scripts/main.mjs)
// Logger will be used in future steps for instrumentation
// For now, just ensure it's available globally
if (!window.WbeLogger) {
  window.WbeLogger = {
    flags: {},
    start: () => null,
    step: () => {},
    finish: () => {},
    error: () => {},
    getLogs: () => [],
    clear: () => {}
  };
}
const MODULE_ID = "whiteboard-experience";
const LAYER_ID = "whiteboard-experience-layer";
const SOCKET_NAME = `module.${MODULE_ID}`;
const ZINDEX_TEXT_COLOR_PICKER = 20100;
const ZINDEX_GM_WARNING_INDICATOR = 30003; // Above SELECTION_INDICATOR (30001)

/**
 * Server-synchronized timestamp for conflict resolution.
 *
 * WHY: Sync conflict resolution compares timestamps across clients (see Registry.update).
 * Using each client's local `Date.now()` is unsafe because clients' system clocks can be
 * skewed relative to each other, so a legitimately-newer edit from a client with a slow
 * clock could be wrongly discarded as "stale" (and vice-versa).
 *
 * `game.time.serverTime` is derived from the Foundry server clock plus a measured offset,
 * so it is consistent across all connected clients regardless of their local system time.
 * We fall back to `Date.now()` only when the game clock is not yet available (early init/tests).
 *
 * IMPORTANT: This must be used for BOTH the outgoing socket payload timestamp AND the local
 * fallback in Registry.update, otherwise the two sides would be measured on different clocks
 * and the comparison would be meaningless.
 *
 * @returns {number} Milliseconds on the shared server-synchronized clock.
 */
function wbeSyncNow() {
  const t = game?.time?.serverTime;
  return typeof t === 'number' ? t : Date.now();
}

// Default constants
const DEFAULT_TEXT_COLOR = "#000000";
const DEFAULT_BACKGROUND_COLOR = "transparent";
const DEFAULT_SPAN_BACKGROUND_COLOR = "#ffffff";
const DEFAULT_BORDER_HEX = DEFAULT_TEXT_COLOR;
const DEFAULT_BORDER_OPACITY = 100;
const DEFAULT_BORDER_WIDTH = 0;
const DEFAULT_BORDER_RADIUS = 0;

/**
 * Calculate inner border radius for imageWrapper clipping
 * SVG stroke is drawn centered on the line, so inner edge = rx - strokeWidth/2
 * Wrapper borderRadius must match this inner edge for seamless alignment
 * @param {number} scaledBorderRadius - Border radius after scaling (SVG rx value)
 * @param {number} baseBorderWidth - Border width (not scaled, visual constant)
 * @returns {number} Inner radius for imageWrapper
 */
function calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth) {
  if (scaledBorderRadius <= 0) return 0;
  // Inner edge of SVG stroke = rx - strokeWidth/2
  // But we add strokeWidth/2 to rx in _updateSvgPermanentBorder, so:
  // actual rx = scaledBorderRadius + borderWidth/2
  // inner edge = (scaledBorderRadius + borderWidth/2) - borderWidth/2 = scaledBorderRadius
  // So wrapper should just use scaledBorderRadius directly!
  return Math.max(0, Math.round(scaledBorderRadius));
}

const DEFAULT_SHADOW_HEX = '#000000';
const DEFAULT_SHADOW_OPACITY = 0;
const DEFAULT_FONT_WEIGHT = 400;
const DEFAULT_FONT_STYLE = "normal";
const DEFAULT_TEXT_ALIGN = "left";
const DEFAULT_FONT_FAMILY = "Arial";
const DEFAULT_FONT_SIZE = 16;

// Resize handle offset constants (half the handle size: 12px / 2)
const RESIZE_HANDLE_OFFSET_X = -6;
const RESIZE_HANDLE_OFFSET_Y = -6;

// ==========================================
// WBE Settings API (localStorage-based, per-user)
// ==========================================

const WBE_SETTINGS_KEY = 'wbe-settings';

/**
 * Default values for WBE settings
 */
const WBE_SETTINGS_DEFAULTS = {
  createObjectsHidden: false,  // GM-only: create new objects as hidden
};

/**
 * Get a WBE setting value
 * @param {string} key - Setting key
 * @returns {*} Setting value or default
 */
function getWBESetting(key) {
  try {
    const stored = localStorage.getItem(WBE_SETTINGS_KEY);
    if (!stored) return WBE_SETTINGS_DEFAULTS[key];
    
    const settings = JSON.parse(stored);
    return settings[key] !== undefined ? settings[key] : WBE_SETTINGS_DEFAULTS[key];
  } catch (e) {
    // Corrupted localStorage - return default
    console.warn(`${MODULE_ID} | Failed to read setting "${key}":`, e.message);
    return WBE_SETTINGS_DEFAULTS[key];
  }
}

/**
 * Set a WBE setting value (GM only for certain settings)
 * @param {string} key - Setting key
 * @param {*} value - Setting value
 * @returns {boolean} Success
 */
function setWBESetting(key, value) {
  // Validate key exists in defaults
  if (!(key in WBE_SETTINGS_DEFAULTS)) {
    console.warn(`${MODULE_ID} | Unknown setting key: "${key}"`);
    return false;
  }
  
  try {
    const stored = localStorage.getItem(WBE_SETTINGS_KEY);
    const settings = stored ? JSON.parse(stored) : {};
    settings[key] = value;
    localStorage.setItem(WBE_SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch (e) {
    console.error(`${MODULE_ID} | Failed to save setting "${key}":`, e.message);
    return false;
  }
}

/**
 * Clear all WBE settings (for testing/reset)
 */
function clearWBESettings() {
  try {
    localStorage.removeItem(WBE_SETTINGS_KEY);
  } catch (e) {
    console.warn(`${MODULE_ID} | Failed to clear settings:`, e.message);
  }
}

// Default Google Fonts (popular, support Latin + Cyrillic)
const DEFAULT_GOOGLE_FONTS = [
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Oswald',
  'Raleway',
  'Merriweather',
  'Playfair Display',
  'Nunito',
  'Ubuntu'
];

// System fonts (always available)
const SYSTEM_FONTS = [
  'Arial', 'Helvetica', 'Times New Roman', 'Courier New', 
  'Georgia', 'Verdana', 'Tahoma', 'Trebuchet MS'
];

console.log(`${MODULE_ID} | Initialized`);

// ==========================================
// Module Settings Registration
// ==========================================

/**
 * Register module settings (call from Hooks.once('init'))
 */
function registerModuleSettings() {
  // Feature toggles
  game.settings.register(MODULE_ID, 'enableTexts', {
    name: 'Enable Text Objects',
    hint: 'Allow creating and editing text objects on the whiteboard.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  game.settings.register(MODULE_ID, 'enableImages', {
    name: 'Enable Image Objects',
    hint: 'Allow creating and editing image objects on the whiteboard.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  game.settings.register(MODULE_ID, 'enableMassSelection', {
    name: 'Enable Mass Selection',
    hint: 'Allow selecting multiple objects at once with Shift+drag or toggle mode.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  game.settings.register(MODULE_ID, 'enableFateCards', {
    name: 'Enable Fate Cards',
    hint: 'Allow creating Fate character cards on the whiteboard (requires fate-card module).',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true
  });

  game.settings.register(MODULE_ID, 'enableShapes', {
    name: 'Enable Shapes',
    hint: 'Allow drawing shapes (rectangles, circles, freehand) on the whiteboard.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  // playersCanEdit: one world setting that lets the GM take the board away from the
  // players without disabling the module. Players still SEE the board - they just cannot
  // create, move, edit or delete anything on it. GMs and Assistant GMs are never affected.
  // Live, no reload: Foundry pushes a world setting change to every connected client and runs
  // onChange there, so applyBoardAccess() re-applies the lock on each client on the spot.
  // Enforced on both sides - the UI gates (toolbar, hotkeys, mouse) on the player's client,
  // and canUserEditBoard() in SocketController on every other client, including the activeGM
  // that writes the scene flags, so whatever a player client still emits is dropped rather
  // than saved - judged by the server-attached sender id where the core passes one (v14),
  // see canUserEditBoard.
  game.settings.register(MODULE_ID, 'playersCanEdit', {
    name: 'Players Can Edit the Whiteboard',
    hint: 'Off: only Game Masters and Assistant GMs can create, move, edit or delete whiteboard objects; players still see the board. Applies to every connected client immediately, no reload.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: () => applyBoardAccess({ notify: true, resync: true })
  });

  // wbe-toolbar-collapse: per-user client settings, driven from the toolbar's own ⚙ settings
  // popup (showWBESettingsPopup) rather than Foundry's "Configure Settings" menu, but registered
  // with config: true too so they also show up there for a user who looks.
  game.settings.register(MODULE_ID, 'collapseToolbar', {
    name: 'Collapse WBE Toolbar',
    hint: 'Shrink the WBE toolbar to its drag handle, the Settings button, and any button a module opts in to keep visible (e.g. Fate Card\'s Add Card button).',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    onChange: (value) => window.WBEToolbar?.setCollapsed?.(value)
  });

  // wbe-toolbar-orientation-select: switched by the toolbar's own orientation button.
  game.settings.register(MODULE_ID, 'toolbarOrientation', {
    name: 'WBE Toolbar Orientation',
    hint: 'Lay the WBE toolbar out as a vertical column or a horizontal row.',
    scope: 'client',
    config: true,
    type: String,
    choices: { vertical: 'Vertical', horizontal: 'Horizontal' },
    default: 'vertical',
    onChange: (value) => window.WBEToolbar?.setOrientation?.(value)
  });

  // Both hotkey settings refresh the toolbar tooltips, which name a key only while it works.
  game.settings.register(MODULE_ID, 'disableAllHotkeys', {
    name: 'Disable All WBE Hotkeys',
    hint: 'No WBE keyboard shortcut does anything (tool hotkeys and object hotkeys like Delete/Ctrl+C/PageUp alike).',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    onChange: () => window.WBEToolbar?.refreshTooltips?.()
  });

  game.settings.register(MODULE_ID, 'disableToolHotkeys', {
    name: 'Disable Tool Hotkeys',
    hint: 'S/C/F/T/B no longer create or activate a tool. Object hotkeys (Delete, Ctrl+C/V/Z, Ctrl+Shift+Z, PageUp/PageDown) keep working. Implied by "Disable All WBE Hotkeys".',
    scope: 'client',
    config: true,
    type: Boolean,
    default: false,
    onChange: () => window.WBEToolbar?.refreshTooltips?.()
  });

  // Google Fonts setting
  game.settings.register(MODULE_ID, 'googleFonts', {
    name: 'Google Fonts',
    hint: 'Comma-separated list of Google Font names (e.g., Roboto, Open Sans, Lato). Leave empty to use defaults.',
    scope: 'world',
    config: true,
    type: String,
    default: DEFAULT_GOOGLE_FONTS.join(', '),
    onChange: value => _loadGoogleFonts(value)
  });
  
  console.log(`${MODULE_ID} | Settings registered`);
}

/**
 * Get feature toggle state
 * @param {string} feature - Feature name (texts, images, massSelection)
 * @returns {boolean}
 */
function isFeatureEnabled(feature) {
  const settingMap = {
    texts: 'enableTexts',
    images: 'enableImages',
    massSelection: 'enableMassSelection',
    fateCards: 'enableFateCards',
    shapes: 'enableShapes'
  };
  const settingName = settingMap[feature];
  if (!settingName) return true;
  try {
    return game.settings.get(MODULE_ID, settingName);
  } catch {
    return true; // Default to enabled if setting not found
  }
}

/**
 * wbe-toolbar-collapse: reads the two hotkey client settings for wbe-hotkey-gate.mjs's pure
 * functions. Defaults both to off (hotkeys behave as before) if the settings aren't registered
 * yet (e.g. called too early) or throw.
 * @returns {{allDisabled: boolean, toolHotkeysDisabled: boolean}}
 */
function getHotkeyGateSettings() {
  try {
    return {
      // playersCanEdit: a locked-out player has no WBE hotkeys at all - this one flag reaches every
      // keyboard path (keydown, copy, paste, shapes.mjs, connectors.mjs) through the gate.
      allDisabled: isBoardReadOnly() || !!game.settings.get(MODULE_ID, 'disableAllHotkeys'),
      toolHotkeysDisabled: !!game.settings.get(MODULE_ID, 'disableToolHotkeys')
    };
  } catch {
    return { allDisabled: false, toolHotkeysDisabled: false };
  }
}

/** @returns {boolean} true while "Disable all WBE hotkeys" is on for this client */
function isAllHotkeysDisabled() {
  return getHotkeyGateSettings().allDisabled;
}

/**
 * @param {string} code - a KeyboardEvent.code value, e.g. 'KeyS'
 * @returns {boolean} true if this keypress must be ignored by WBE right now
 */
function isHotkeyBlocked(code) {
  return _isHotkeyBlockedPure(code, getHotkeyGateSettings());
}

// ==========================================
// playersCanEdit: "Players Can Edit the Whiteboard"
// ==========================================

/** playersCanEdit: cached answer of computeBoardReadOnly(); null until first asked for. */
let _boardReadOnly = null;

/**
 * playersCanEdit: is THIS client read-only right now - a non-GM user in a world whose GM has turned
 * "Players Can Edit the Whiteboard" off. GMs and Assistant GMs (Foundry's `isGM`) are never
 * read-only, matching every other GM-only check in WBE. Falls back to editable (upstream
 * behaviour) if the setting is not registered yet or the read throws.
 * @returns {boolean}
 */
function computeBoardReadOnly() {
  if (game.user?.isGM) return false;
  try {
    return !game.settings.get(MODULE_ID, 'playersCanEdit');
  } catch {
    return false;
  }
}

/**
 * playersCanEdit: the cached read-only state. Read from every capture-phase mouse and key event, so
 * it must not hit game.settings each time; applyBoardAccess() recomputes it whenever the
 * answer can change (init, the setting's onChange, this user's role changing).
 * @returns {boolean}
 */
function isBoardReadOnly() {
  if (_boardReadOnly === null) _boardReadOnly = computeBoardReadOnly();
  return _boardReadOnly;
}

/**
 * playersCanEdit: whether a socket message sent by `userId` may change the board on this client.
 * The UI gates only cover the normal paths; SocketController runs this on every incoming
 * object message so that, while players are locked out, anything a non-GM client sends is
 * ignored by every other client - above all by the activeGM, the only client that writes
 * scene flags. `userId` should be the sender id the Foundry server attaches to every module
 * socket message (the handler's second argument, taken from the sender's session, so a
 * client cannot forge it; v14 passes it), with the payload's self-reported id as the
 * fallback on a core that does not. Players cannot write scene flags themselves, so with
 * the server-attached id this is a real boundary for the socket path.
 * @param {string|undefined} userId
 * @returns {boolean}
 */
function canUserEditBoard(userId) {
  try {
    if (game.settings.get(MODULE_ID, 'playersCanEdit')) return true;
  } catch {
    return true;
  }
  return !!game.users?.get(userId)?.isGM;
}

/**
 * playersCanEdit: apply "Players Can Edit the Whiteboard" to THIS client. Called once at the end of
 * Whiteboard.init() and again from the setting's onChange, which Foundry runs on every
 * connected client when the GM flips it. A GM is never affected. For a locked-out player it
 * cancels whatever was in progress (active tool, text mode, selection, mass selection, open
 * panels), hides the toolbar and the "GM is not online" banner (there is nothing to save),
 * and marks the layer read-only so mouse input falls through to the Foundry canvas beneath
 * (InteractionManager._isInputPassthrough is the handler-side half of the same gate).
 * Unlocking reverses the visible parts; nothing else needs restoring.
 * @param {{notify?: boolean}} [opts] - notify: tell a player that the board was (un)locked
 */
function applyBoardAccess({ notify = false, resync = false } = {}) {
  const wasReadOnly = _boardReadOnly === true;
  const readOnly = (_boardReadOnly = computeBoardReadOnly());
  const im = Whiteboard.interaction;

  if (readOnly) {
    try {
      window.WBEToolbar?.deactivateAllTools?.();
      if (im) {
        // Cancel, never finish, whatever this client had in flight: finishing a drag, resize,
        // crop or text edit would commit locally exactly what every other client is about to
        // drop. mouseup is gated as well, so none of this is completed later either.
        if (im.unfreezeHoldState?.holdTimer) clearTimeout(im.unfreezeHoldState.holdTimer);
        im.unfreezeHoldState = null;
        im.dragState = null;
        im.panState = null;
        im.cropDragState = null;
        im.scaleResizeState = null;
        im.widthResizeState = null;
        im.stretchResizeState = null;
        // Every drag/resize/crop start hid Foundry's own box-select frame and set a board
        // cursor; the end handlers that would restore them are never reached now.
        FoundryAPIAdapter.enableMassSelect();
        im.layer?.applyBoardCursor?.('');
        if (im.massSelection) {
          im.massSelection.isSelecting = false;
          im.massSelection.isDragging = false;
          im.massSelection.isScaling = false;
          im.massSelection.view?.hideSelectionBox?.();
        }
        if (im.mode === 'text') im._exitTextMode();
        im._deselect();
        im._hideAllPanels();
      }
    } catch (err) {
      console.warn(`${MODULE_ID} | applyBoardAccess: could not reset interaction state`, err);
    }
  }

  Whiteboard.layer?.element?.classList.toggle('wbe-read-only', readOnly);
  window.WBEToolbar?.setToolbarVisible?.(!readOnly);
  updateGMWarningIndicator();

  // Only a real transition into read-only (the setting flipped, or this user's role changed)
  // re-reads the board - never the layer rebuild that calls this from _createLayer, which
  // the resync itself triggers.
  if (resync && readOnly && !wasReadOnly) _scheduleReadOnlyResync();

  if (notify && !game.user?.isGM) {
    ui?.notifications?.info?.(readOnly
      ? 'The GM has locked the whiteboard: you can see it, but not change it.'
      : 'The GM has unlocked the whiteboard.');
  }
  console.log(`${MODULE_ID} | Board access applied: ${readOnly ? 'read-only' : 'editable'} for ${game.user?.name}`);
}

/** playersCanEdit: pending read-only resync, see _scheduleReadOnlyResync. */
let _readOnlyResyncTimer = null;

/**
 * playersCanEdit: a player locked out mid-edit still holds, locally, the half-done edit that
 * applyBoardAccess() abandoned and that every other client dropped. Re-read the board from the
 * scene flags the way a scene change does - the layer's own canvasTearDown and canvasReady
 * callbacks: release held locks, clear the registry, rebuild the layer, loadAll - once the
 * activeGM's debounced save (300 ms) of anything it legitimately received just before the lock
 * has landed. Skipped if the board was unlocked again meanwhile, there is no scene, or the
 * first load never completed (the ready callback would then rebuild an empty board).
 */
function _scheduleReadOnlyResync() {
  clearTimeout(_readOnlyResyncTimer);
  _readOnlyResyncTimer = setTimeout(async () => {
    _readOnlyResyncTimer = null;
    const layer = Whiteboard.layer;
    const cb = layer?._hookCallbacks;
    if (!isBoardReadOnly() || !canvas?.scene || !layer?._hasLoadedInitialScene ||
        !cb?.canvasTearDown || !cb?.canvasReady) return;
    try {
      cb.canvasTearDown();
      await cb.canvasReady();
      console.log(`${MODULE_ID} | Board re-read from scene flags after the lock`);
    } catch (err) {
      console.warn(`${MODULE_ID} | read-only resync failed`, err);
    }
  }, 1000);
}

/**
 * Load Google Fonts from settings or defaults
 * @param {string} [fontsString] - Optional comma-separated font names
 */
function _loadGoogleFonts(fontsString) {
  // Get fonts from parameter or settings
  let fonts;
  if (fontsString !== undefined) {
    fonts = fontsString.split(',').map(f => f.trim()).filter(Boolean);
  } else if (game.settings) {
    try {
      const setting = game.settings.get(MODULE_ID, 'googleFonts');
      fonts = setting ? setting.split(',').map(f => f.trim()).filter(Boolean) : DEFAULT_GOOGLE_FONTS;
    } catch {
      fonts = DEFAULT_GOOGLE_FONTS;
    }
  } else {
    fonts = DEFAULT_GOOGLE_FONTS;
  }
  
  if (fonts.length === 0) {
    console.log(`${MODULE_ID} | No Google Fonts to load`);
    return;
  }
  
  // Remove old link if exists
  document.getElementById('wbe-google-fonts')?.remove();
  
  // Create new link with all fonts
  // Format: family=Font+Name:wght@400;700&family=Other+Font
  const families = fonts.map(f => `family=${f.replace(/ /g, '+')}:wght@400;700`).join('&');
  const link = document.createElement('link');
  link.id = 'wbe-google-fonts';
  link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
  link.rel = 'stylesheet';
  document.head.appendChild(link);
  
  console.log(`${MODULE_ID} | Loaded ${fonts.length} Google Fonts:`, fonts);
}

/**
 * Get list of Google Fonts from settings
 * @returns {string[]} Array of font names
 */
function _getGoogleFonts() {
  try {
    if (game.settings) {
      const setting = game.settings.get(MODULE_ID, 'googleFonts');
      if (setting) {
        return setting.split(',').map(f => f.trim()).filter(Boolean);
      }
    }
  } catch {}
  return DEFAULT_GOOGLE_FONTS;
}

// ==========================================
// 0. Utility Functions
// ==========================================

/**
 * Get current canvas zoom/scale level
 * Works across Foundry v11 and v13 with different API structures
 * @returns {number} Canvas scale (1 = 100% zoom)
 */
function getCanvasScale() {
  if (!canvas?.ready || !canvas?.stage) return 1;
  
  // Try worldTransform.a first (most reliable, used in _sync)
  if (canvas.stage.worldTransform?.a) {
    return canvas.stage.worldTransform.a;
  }
  
  // Fallback to stage.scale.x
  if (canvas.stage.scale?.x) {
    return canvas.stage.scale.x;
  }
  
  return 1;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function hexToRgba(hex, opacity = 100) {
  if (!hex || typeof hex !== "string") return null;
  const normalized = hex.replace("#", "");
  if (![3, 6].includes(normalized.length)) return null;
  const full = normalized.length === 3 ? normalized.split("").map(ch => ch + ch).join("") : normalized;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const alpha = clamp(Number(opacity) / 100, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
const normalizeFontWeight = value => {
  if (!value) return DEFAULT_FONT_WEIGHT;
  if (value === "bold") return 700;
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : DEFAULT_FONT_WEIGHT;
};
const normalizeFontStyle = value => {
  if (!value) return DEFAULT_FONT_STYLE;
  return value === "italic" ? "italic" : DEFAULT_FONT_STYLE;
};
async function getAvailableFonts() {
  // Combine system fonts + Google Fonts from settings
  const googleFonts = _getGoogleFonts();
  const allFonts = [...SYSTEM_FONTS, ...googleFonts];
  
  // Remove duplicates and sort (system fonts first, then Google Fonts)
  const uniqueFonts = [...new Set(allFonts)];
  
  // Wait for fonts to load (for accurate font detection)
  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {}
  
  return uniqueFonts;
}

/**
 * HTML sanitization for safe storage and display
 * Removes dangerous tags and attributes, leaves only safe tags for text formatting
 * @param {string} html - HTML HTML string to sanitize
 * @returns {string} Sanitized HTML
 */
function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') {
    return '';
  }

  // Create a temporary element for HTML parsing
  const temp = document.createElement('div');
  temp.innerHTML = html;

  // Allowed tags for text formatting
  const allowedTags = ['strong', 'em', 'b', 'i', 'u', 'span', 'div', 'p', 'br'];
  
  // Allowed attributes for styles
  const allowedAttributes = ['style'];

  /**
   * Recursive function for cleaning elements
   * Processes all child elements recursively
   */
  function cleanElement(element) {
    // Process all child elements in reverse order (to avoid breaking indices when removing)
    const children = Array.from(element.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const tagName = child.tagName.toLowerCase();
        
        // If tag is not allowed - replace with text node
        if (!allowedTags.includes(tagName)) {
          const textNode = document.createTextNode(child.textContent);
          element.replaceChild(textNode, child);
          continue;
        }

        // Clean attributes - keep only allowed ones
        const attributes = Array.from(child.attributes);
        for (const attr of attributes) {
          if (!allowedAttributes.includes(attr.name)) {
            child.removeAttribute(attr.name);
          } else if (attr.name === 'style') {
            // Sanitize style attribute - keep only safe CSS properties
            const style = child.getAttribute('style');
            if (style) {
              const safeStyles = [];
              const stylePairs = style.split(';');
              for (const pair of stylePairs) {
                const [prop, value] = pair.split(':').map(s => s.trim());
                if (prop && value) {
                  // Allowed CSS properties for text formatting
                  const allowedProps = [
                    'color', 'background-color', 'font-size', 'font-weight', 
                    'font-style', 'font-family', 'text-align', 'text-decoration'
                  ];
                  if (allowedProps.includes(prop.toLowerCase())) {
                    safeStyles.push(`${prop}: ${value}`);
                  }
                }
              }
              if (safeStyles.length > 0) {
                child.setAttribute('style', safeStyles.join('; '));
              } else {
                child.removeAttribute('style');
              }
            }
          }
        }

        // Recursively clean child elements
        cleanElement(child);
      } else if (child.nodeType === Node.TEXT_NODE) {
        // // Leave text nodes as is
        continue;
      } else {
        // // Remove all other node types (comments, CDATA, etc.)
        element.removeChild(child);
      }
    }
  }

  cleanElement(temp);
  return temp.innerHTML;
}

/**
 * Safe parseFloat with NaN filtering
 * CRITICAL: parseFloat("") returns NaN, which is NOT caught by ?? operator
 * This utility ensures NaN is replaced with defaultValue
 * @param {any} value - Value to parse
 * @param {number} defaultValue - Fallback value if parsing fails or returns NaN
 * @returns {number} Parsed number or defaultValue
 */
function safeParseFloat(value, defaultValue) {
  const parsed = parseFloat(value);
  return Number.isNaN(parsed) ? defaultValue : parsed;
}

// ==========================================
// WBE Settings Popup (GM only)
// ==========================================

/**
 * Show WBE Settings Popup with GM-only settings
 */
function showWBESettingsPopup() {
  // wbe-toolbar-collapse (design.md Decision 3): no longer GM-only - the "Toolbar & Hotkeys"
  // section below is per-user and useful to every user. The pre-existing "Hidden Objects"
  // section stays GM-only, gated individually further down instead of at this top level.
  const isGM = !!game.user?.isGM;
  // playersCanEdit: the "Players" row writes a WORLD setting, which core allows only with the
  // SETTINGS_MODIFY permission (every full GM; Assistant GMs by default, but revocable) -
  // the same test core's own Configure Settings uses before showing world settings at all.
  const canLockPlayers = isGM && !!game.user?.can?.('SETTINGS_MODIFY');

  // Remove existing popup if any (toggle behavior)
  const existingPopup = document.getElementById('wbe-settings-popup');
  if (existingPopup) {
    existingPopup.remove();
    return;
  }

  // Get current settings
  const createHidden = getWBESetting('createObjectsHidden');
  const playersCanEdit = !!game.settings.get(MODULE_ID, 'playersCanEdit'); // playersCanEdit, GM-only row
  const collapseToolbar = !!game.settings.get(MODULE_ID, 'collapseToolbar');
  const disableAllHotkeys = !!game.settings.get(MODULE_ID, 'disableAllHotkeys');
  const disableToolHotkeys = !!game.settings.get(MODULE_ID, 'disableToolHotkeys');
  const toolHotkeysDisplay = getToolHotkeysToggleDisplay({
    allDisabled: disableAllHotkeys,
    toolHotkeysDisabled: disableToolHotkeys
  });

  // Create popup overlay
  const overlay = document.createElement('div');
  overlay.id = 'wbe-settings-popup';
  overlay.innerHTML = `
    <style>
      #wbe-settings-popup {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        animation: wbe-settings-fade-in 0.15s ease;
      }
      @keyframes wbe-settings-fade-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .wbe-settings-content {
        background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
        border: 1px solid rgba(100, 149, 237, 0.3);
        border-radius: 10px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
        min-width: 320px;
        max-width: 400px;
        padding: 20px;
        color: #e0e0e0;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      .wbe-settings-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
        padding-bottom: 12px;
        border-bottom: 1px solid rgba(255,255,255,0.1);
      }
      .wbe-settings-title {
        font-size: 16px;
        font-weight: 600;
        color: #fff;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .wbe-settings-title i {
        color: rgba(100, 149, 237, 0.9);
      }
      .wbe-settings-close {
        background: none;
        border: none;
        color: rgba(255,255,255,0.5);
        font-size: 18px;
        cursor: pointer;
        padding: 4px 8px;
        border-radius: 4px;
        transition: all 0.15s;
      }
      .wbe-settings-close:hover {
        color: #fff;
        background: rgba(255,255,255,0.1);
      }
      .wbe-settings-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px;
        background: rgba(255,255,255,0.05);
        border-radius: 8px;
        margin-bottom: 8px;
      }
      .wbe-settings-option:last-child {
        margin-bottom: 0;
      }
      .wbe-settings-label {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .wbe-settings-label-text {
        font-size: 14px;
        color: #fff;
      }
      .wbe-settings-label-desc {
        font-size: 11px;
        color: rgba(255,255,255,0.5);
      }
      .wbe-settings-toggle {
        position: relative;
        width: 44px;
        height: 24px;
        background: rgba(255,255,255,0.2);
        border-radius: 12px;
        cursor: pointer;
        transition: background 0.2s;
      }
      .wbe-settings-toggle.active {
        background: rgba(76, 175, 80, 0.7);
      }
      .wbe-settings-toggle::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 20px;
        height: 20px;
        background: #fff;
        border-radius: 50%;
        transition: transform 0.2s;
        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
      }
      .wbe-settings-toggle.active::after {
        transform: translateX(20px);
      }
      .wbe-settings-toggle.locked {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .wbe-settings-section-title {
        font-size: 11px;
        color: rgba(255,255,255,0.4);
        text-transform: uppercase;
        letter-spacing: 0.5px;
        margin-bottom: 8px;
      }
    </style>
    <div class="wbe-settings-content">
      <div class="wbe-settings-header">
        <div class="wbe-settings-title">
          <i class="fa-solid fa-gear"></i>
          WBE Settings
        </div>
        <button class="wbe-settings-close" title="Close">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      ${isGM ? `
      ${canLockPlayers ? `
      <div class="wbe-settings-section-title">Players</div>

      <div class="wbe-settings-option">
        <div class="wbe-settings-label">
          <span class="wbe-settings-label-text">Players can edit the board</span>
          <span class="wbe-settings-label-desc">Off: only GMs can change the board; players still see it</span>
        </div>
        <div class="wbe-settings-toggle ${playersCanEdit ? 'active' : ''}" data-game-setting="playersCanEdit"></div>
      </div>
      ` : ''}

      <div class="wbe-settings-section-title">Hidden Objects</div>

      <div class="wbe-settings-option">
        <div class="wbe-settings-label">
          <span class="wbe-settings-label-text">Create objects as hidden</span>
          <span class="wbe-settings-label-desc">New objects will be hidden from players by default</span>
        </div>
        <div class="wbe-settings-toggle ${createHidden ? 'active' : ''}" data-setting="createObjectsHidden"></div>
      </div>
      ` : ''}

      <div class="wbe-settings-section-title">Toolbar &amp; Hotkeys</div>

      <div class="wbe-settings-option">
        <div class="wbe-settings-label">
          <span class="wbe-settings-label-text">Collapse toolbar</span>
          <span class="wbe-settings-label-desc">Shrink to the drag handle, Settings, and buttons that opt in (e.g. Fate Card)</span>
        </div>
        <div class="wbe-settings-toggle ${collapseToolbar ? 'active' : ''}" data-game-setting="collapseToolbar"></div>
      </div>

      <div class="wbe-settings-option">
        <div class="wbe-settings-label">
          <span class="wbe-settings-label-text">Disable all WBE hotkeys</span>
          <span class="wbe-settings-label-desc">No WBE keyboard shortcut will do anything</span>
        </div>
        <div class="wbe-settings-toggle ${disableAllHotkeys ? 'active' : ''}" data-game-setting="disableAllHotkeys"></div>
      </div>

      <div class="wbe-settings-option">
        <div class="wbe-settings-label">
          <span class="wbe-settings-label-text">Disable tool hotkeys</span>
          <span class="wbe-settings-label-desc">S/C/F/T/B won't activate tools; Delete, copy/paste, undo/redo and z-index keys keep working</span>
        </div>
        <div class="wbe-settings-toggle ${toolHotkeysDisplay.checked ? 'active' : ''} ${toolHotkeysDisplay.locked ? 'locked' : ''}" data-game-setting="disableToolHotkeys" data-locked="${toolHotkeysDisplay.locked}"></div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // Event handlers
  const closeBtn = overlay.querySelector('.wbe-settings-close');
  closeBtn.addEventListener('click', () => overlay.remove());

  // Click outside to close
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.remove();
    }
  });

  // Escape to close
  const escHandler = (e) => {
    if (e.key === 'Escape') {
      overlay.remove();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);

  // Toggle handlers (legacy localStorage-based settings, e.g. createObjectsHidden)
  const toggles = overlay.querySelectorAll('.wbe-settings-toggle[data-setting]');
  toggles.forEach(toggle => {
    toggle.addEventListener('click', () => {
      const settingKey = toggle.dataset.setting;
      const newValue = !toggle.classList.contains('active');

      setWBESetting(settingKey, newValue);
      toggle.classList.toggle('active', newValue);

      console.log(`${MODULE_ID} | Setting "${settingKey}" changed to ${newValue}`);
    });
  });

  // wbe-toolbar-collapse: toggle handlers for the real game.settings - the three client-scoped
  // ones, plus (playersCanEdit, GM-only row) the world-scoped playersCanEdit, which game.settings.set
  // pushes to every connected client.
  const gsToggles = overlay.querySelectorAll('.wbe-settings-toggle[data-game-setting]');
  gsToggles.forEach(toggle => {
    toggle.addEventListener('click', async () => {
      // "Disable tool hotkeys" is locked (non-interactive) while "Disable all" is on - see
      // design.md Decision 4.
      if (toggle.dataset.locked === 'true') return;

      const key = toggle.dataset.gameSetting;
      const newValue = !toggle.classList.contains('active');
      // playersCanEdit: a world setting's save can be refused by the server (the permission was
      // revoked after the popup opened); keep the toggle on the stored value and say why,
      // instead of an unhandled rejection out of this listener.
      try {
        await game.settings.set(MODULE_ID, key, newValue);
      } catch (err) {
        console.warn(`${MODULE_ID} | Could not save setting "${key}":`, err);
        ui?.notifications?.warn?.(`Could not save the WBE setting "${key}": ${err?.message ?? err}`);
        return;
      }
      toggle.classList.toggle('active', newValue);
      console.log(`${MODULE_ID} | Setting "${key}" changed to ${newValue}`);

      if (key === 'collapseToolbar') {
        window.WBEToolbar?.setCollapsed?.(newValue);
      }

      // Flipping "Disable all" changes the "Disable tool hotkeys" row's own checked/locked
      // display (it doesn't touch that setting's stored value - see getToolHotkeysToggleDisplay).
      if (key === 'disableAllHotkeys') {
        const toolToggle = overlay.querySelector('.wbe-settings-toggle[data-game-setting="disableToolHotkeys"]');
        if (toolToggle) {
          const disableToolHotkeysNow = !!game.settings.get(MODULE_ID, 'disableToolHotkeys');
          const display = getToolHotkeysToggleDisplay({
            allDisabled: newValue,
            toolHotkeysDisabled: disableToolHotkeysNow
          });
          toolToggle.classList.toggle('active', display.checked);
          toolToggle.classList.toggle('locked', display.locked);
          toolToggle.dataset.locked = String(display.locked);
        }
      }
    });
  });
}

// ==========================================
// WBE Help Modal
// ==========================================

/**
 * Show WBE Help Modal with tips and hotkeys
 */
function showWBEHelpModal() {
  // Remove existing modal if any
  const existingModal = document.getElementById('wbe-help-modal');
  if (existingModal) {
    existingModal.remove();
    return; // Toggle behavior - close if already open
  }

  // Create modal overlay
  const overlay = document.createElement('div');
  overlay.id = 'wbe-help-modal';
  overlay.innerHTML = `
    <style>
      #wbe-help-modal {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.6);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        animation: wbe-fade-in 0.2s ease;
      }
      @keyframes wbe-fade-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .wbe-help-content {
        background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
        border: 1px solid rgba(100, 149, 237, 0.3);
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255,255,255,0.05);
        max-width: 1000px;
        max-height: 100vh;
        overflow-y: auto;
        padding: 24px;
        color: #e0e0e0;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        animation: wbe-scale-in 0.2s ease;
      }
      @keyframes wbe-scale-in {
        from { transform: scale(0.95); opacity: 0; }
        to { transform: scale(1); opacity: 1; }
      }
      .wbe-help-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 20px;
        padding-bottom: 12px;
        border-bottom: 1px solid rgba(100, 149, 237, 0.2);
      }
      .wbe-help-title {
        font-size: 20px;
        font-weight: 600;
        color: #fff;
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .wbe-help-title i {
        color: #6495ed;
      }
      .wbe-help-close {
        background: rgba(255, 100, 100, 0.2);
        border: 1px solid rgba(255, 100, 100, 0.3);
        border-radius: 6px;
        color: #ff6b6b;
        width: 28px;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.15s;
      }
      .wbe-help-close:hover {
        background: rgba(255, 100, 100, 0.4);
        color: #fff;
      }
      .wbe-help-section {
        margin-bottom: 18px;
      }
      .wbe-help-section-title {
        font-size: 13px;
        font-weight: 600;
        color: #6495ed;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        margin-bottom: 10px;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .wbe-help-grid {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 6px 16px;
        font-size: 13px;
      }
      .wbe-help-key {
        background: rgba(100, 149, 237, 0.15);
        border: 1px solid rgba(100, 149, 237, 0.3);
        border-radius: 4px;
        padding: 2px 8px;
        font-family: 'SF Mono', Consolas, monospace;
        font-size: 11px;
        color: #87ceeb;
        text-align: center;
        white-space: nowrap;
      }
      .wbe-help-desc {
        color: #b0b0b0;
        line-height: 1.6;
      }
      .wbe-help-tip {
        background: rgba(76, 175, 80, 0.1);
        border-left: 3px solid #4caf50;
        padding: 10px 12px;
        margin-top: 8px;
        border-radius: 0 6px 6px 0;
        font-size: 12px;
        color: #a5d6a7;
      }
      .wbe-help-tip i {
        color: #4caf50;
        margin-right: 6px;
      }
    </style>
    <div class="wbe-help-content">
      <div class="wbe-help-header">
        <div class="wbe-help-title">
          <i class="fa-solid fa-circle-question"></i>
          Whiteboard Experience - Quick Guide
        </div>
        <button class="wbe-help-close" title="Close">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
      
      <div class="wbe-help-tip" style="margin-bottom: 16px; background: rgba(255, 193, 7, 0.1); border-left-color: #ffc107;">
        <i class="fa-solid fa-shield-halved" style="color: #ffc107;"></i>
        <strong>Browser Security:</strong> Copying images from Google, Pinterest, etc. is often blocked by browser security. 
        Use <strong>Print Screen</strong> (or Win+Shift+S) to capture any image, then paste it here with Ctrl+V. Or copy images from your images folder with Ctrl+C and paste it here with Ctrl+V.
      </div>
      
      <div class="wbe-help-section">
        <div class="wbe-help-section-title">
          <i class="fa-solid fa-plus"></i> Create, Copy & Delete
        </div>
        <div class="wbe-help-grid">
          <span class="wbe-help-key">Ctrl+V</span>
          <span class="wbe-help-desc">Paste image from clipboard</span>
          <span class="wbe-help-key">T</span>
          <span class="wbe-help-desc">Create text (click to place, right-click to exit)</span>
          <span class="wbe-help-key">S</span>
          <span class="wbe-help-desc">Draw rectangle (square)</span>
          <span class="wbe-help-key">C</span>
          <span class="wbe-help-desc">Draw circle</span>
          <span class="wbe-help-key">F</span>
          <span class="wbe-help-desc">Freehand drawing</span>
          <span class="wbe-help-key">Ctrl+C</span>
          <span class="wbe-help-desc">Copy selected object (text, image, shape)</span>
          <span class="wbe-help-key">Ctrl+V</span>
          <span class="wbe-help-desc">Paste object at cursor</span>
          <span class="wbe-help-key">Delete</span>
          <span class="wbe-help-desc">Delete selected objects</span>
        </div>
      </div>
      
      <div class="wbe-help-section">
        <div class="wbe-help-section-title">
          <i class="fa-solid fa-hand-pointer"></i> Selection & Editing
        </div>
        <div class="wbe-help-grid">
          <span class="wbe-help-key">Click</span>
          <span class="wbe-help-desc">Select object</span>
          <span class="wbe-help-key">Double-click</span>
          <span class="wbe-help-desc">Edit text / Edit shape text</span>
          <span class="wbe-help-key">Shift+Enter</span>
          <span class="wbe-help-desc">New line (while editing text)</span>
          <span class="wbe-help-key">Shift+Click</span>
          <span class="wbe-help-desc">Add/remove from selection</span>
          <span class="wbe-help-key">Shift+Drag</span>
          <span class="wbe-help-desc">Box select multiple objects</span>
          <span class="wbe-help-key">Drag corner</span>
          <span class="wbe-help-desc">Resize shapes and text</span>
        </div>
      </div>
      
      <div class="wbe-help-section">
        <div class="wbe-help-section-title">
          <i class="fa-solid fa-layer-group"></i> Z-Order & Organization
        </div>
        <div class="wbe-help-grid">
          <span class="wbe-help-key">PageUp</span>
          <span class="wbe-help-desc">Bring forward</span>
          <span class="wbe-help-key">PageDown</span>
          <span class="wbe-help-desc">Send backward</span>
          <span class="wbe-help-key">Shift+PageUp</span>
          <span class="wbe-help-desc">Bring to front</span>
          <span class="wbe-help-key">Shift+PageDown</span>
          <span class="wbe-help-desc">Send to back</span>
          <span class="wbe-help-key"><i class="fa-solid fa-lock" style="font-size:10px"></i> Freeze</span>
          <span class="wbe-help-desc">Lock object from editing (in style panel)</span>
          <span class="wbe-help-key">Long click <i class="fa-solid fa-lock" style="font-size:10px"></i></span>
          <span class="wbe-help-desc">Unfreeze object - zoom in and hold the tiny lock icon ~1 sec)</span>
        </div>
      </div>
      
      <div class="wbe-help-section">
        <div class="wbe-help-section-title">
          <i class="fa-solid fa-arrows-up-down-left-right"></i> Navigation
        </div>
        <div class="wbe-help-grid">
          <span class="wbe-help-key">Right-drag</span>
          <span class="wbe-help-desc">Pan canvas</span>
          <span class="wbe-help-key">Scroll</span>
          <span class="wbe-help-desc">Zoom in/out</span>
        </div>
      </div>

      <!-- playersCanEdit: the "Players Can Edit the Whiteboard" world setting -->
      <div class="wbe-help-section">
        <div class="wbe-help-section-title">
          <i class="fa-solid fa-user-lock"></i> GM: Lock the Board for Players
        </div>
        <div class="wbe-help-grid">
          <span class="wbe-help-key">⚙ → Players</span>
          <span class="wbe-help-desc">"Players can edit the board" switch in the toolbar's settings popup (GM only)</span>
          <span class="wbe-help-key">Settings</span>
          <span class="wbe-help-desc">Same switch under Configure Settings → Whiteboard Experience</span>
          <span class="wbe-help-key">Off</span>
          <span class="wbe-help-desc">Players still see the board, but their toolbar is hidden, hotkeys do nothing and clicks pass through to the canvas. Flips live for everyone, no reload.</span>
        </div>
      </div>

      <div class="wbe-help-tip">
        <i class="fa-solid fa-lightbulb"></i>
        <strong>Tip:</strong> Alignment guides appear automatically when dragging or resizing objects near other objects!
      </div>
    </div>
  `;

  // Close on overlay click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      overlay.remove();
    }
  });

  // Close button
  overlay.querySelector('.wbe-help-close').addEventListener('click', () => {
    overlay.remove();
  });

  // Close on Escape
  const handleEscape = (e) => {
    if (e.key === 'Escape') {
      overlay.remove();
      document.removeEventListener('keydown', handleEscape);
    }
  };
  document.addEventListener('keydown', handleEscape);

  document.body.appendChild(overlay);
}

// ==========================================
// 0.5 ZIndexModel - Fractional Indexing for Z-Order
// ==========================================
/**
 * ZIndexModel - Model for z-index management using fractional indexing
 * 
 * ARCHITECTURE:
 * - ONLY data and calculation logic
 * - NO DOM operations (WhiteboardLayer responsibility)
 * - NO singleton (created by Whiteboard, passed to Registry)
 * 
 * Benefits of fractional indexing:
 * - No conflicts during concurrent operations
 * - Only changed object needs to be updated
 * - O(1) insert at any position
 */
class ZIndexModel {
  constructor(baseZ = 1000) {
    this.objectRank = new Map(); // Map<id, {rank: string, type: string}>
    this.baseZ = baseZ;
    this._orderCache = null;
    this._dirty = true;
  }

  /**
   * Assign rank to new object (places at top)
   * @param {string} objectId - Object ID
   * @param {string} type - Object type ('text' | 'image')
   * @returns {number} Calculated DOM z-index
   */
  assign(objectId, type = 'image') {
    if (this.objectRank.has(objectId)) {
      const existingZ = this.get(objectId);
      console.log(`[ZIndexModel] assign: ${objectId.slice(-6)} already exists, z=${existingZ}`);
      return existingZ;
    }
    
    // Get last rank BEFORE adding (uses current cache)
    let lastRank = this._getLastRank();
    let rank = rankAfter(lastRank);
    
    // CRITICAL: Check for race condition - if rank already exists, generate unique one
    // This can happen when multiple objects are created in quick succession
    let attempts = 0;
    const maxAttempts = 10;
    while (this._rankExists(rank) && attempts < maxAttempts) {
      console.warn(`[ZIndexModel] assign: rank "${rank}" already exists, generating new one (attempt ${attempts + 1})`);
      rank = rankAfter(rank); // Generate next rank
      attempts++;
    }
    
    console.log(`[ZIndexModel] assign: ${objectId.slice(-6)}, lastRank="${lastRank}", newRank="${rank}"${attempts > 0 ? ` (fixed after ${attempts} attempts)` : ''}`);
    
    // Add to map and invalidate cache
    this.objectRank.set(objectId, { rank, type });
    this._dirty = true; // CRITICAL: invalidate AFTER adding to map
    
    const zIndex = this.get(objectId);
    console.log(`[ZIndexModel] assign: ${objectId.slice(-6)} → z=${zIndex}, total objects=${this.objectRank.size}`);
    
    return zIndex;
  }
  
  /**
   * Check if rank already exists in objectRank
   */
  _rankExists(rank) {
    for (const entry of this.objectRank.values()) {
      if (entry.rank === rank) return true;
    }
    return false;
  }

  /**
   * Assign with specific rank (for loading from DB)
   * @param {string} objectId - Object ID
   * @param {string} rank - Rank string
   * @param {string} type - Object type
   * @returns {number} Calculated DOM z-index
   */
  assignWithRank(objectId, rank, type = 'image') {
    if (!rank || typeof rank !== 'string') {
      return this.assign(objectId, type);
    }
    
    // CRITICAL: Check for duplicate ranks from other objects
    // This can happen with corrupted DB data or migration issues
    const existingWithSameRank = Array.from(this.objectRank.entries())
      .find(([id, entry]) => id !== objectId && entry.rank === rank);
    
    if (existingWithSameRank) {
      console.warn(`[ZIndexModel] DUPLICATE RANK detected: "${rank}" already used by ${existingWithSameRank[0].slice(-6)}, generating new rank for ${objectId.slice(-6)}`);
      // Generate a unique rank after the duplicate
      const newRank = rankAfter(rank);
      this.objectRank.set(objectId, { rank: newRank, type });
      this._dirty = true;
      console.log(`[ZIndexModel] assignWithRank: ${objectId.slice(-6)} -> rank=${newRank} (fixed duplicate)`);
      return this.get(objectId);
    }
    
    // Add to map and invalidate cache
    this.objectRank.set(objectId, { rank, type });
    this._dirty = true; // CRITICAL: invalidate AFTER adding to map
    
    return this.get(objectId);
  }

  /**
   * Get DOM z-index for object (derived from rank order)
   * @param {string} objectId - Object ID
   * @returns {number} DOM z-index
   */
  get(objectId) {
    const list = this._sorted();
    const idx = list.findIndex(o => o.id === objectId);
    return idx < 0 ? this.baseZ : (this.baseZ + idx);
  }

  /**
   * Get rank string for object
   * @param {string} objectId - Object ID
   * @returns {string} Rank string or empty
   */
  getRank(objectId) {
    return this.objectRank.get(objectId)?.rank || '';
  }

  /**
   * Set rank for object (used by undo/redo)
   * @param {string} objectId - Object ID
   * @param {string} rank - New rank value
   * @returns {boolean} true if successful
   */
  setRank(objectId, rank) {
    const entry = this.objectRank.get(objectId);
    if (!entry) return false;
    entry.rank = rank;
    this._dirty = true;
    return true;
  }

  /**
   * Check if object exists
   */
  has(objectId) {
    return this.objectRank.has(objectId);
  }

  /**
   * Move object up/down in z-order
   * @param {string} objectId - Object ID
   * @param {number} delta - Positive for up (higher z), negative for down
   * @returns {{ success: boolean, newZIndex: number, newRank: string, atBoundary?: boolean }}
   */
  move(objectId, delta) {
    const list = this._sorted();
    const fromIndex = list.findIndex(o => o.id === objectId);
    
    console.log(`[ZIndexModel.move] START: id=${objectId.slice(-8)}, delta=${delta}`);
    console.log(`[ZIndexModel.move] List BEFORE:`, list.map((o, i) => `${i}:${o.id.slice(-8)}[rank=${o.rank}]`).join(', '));
    console.log(`[ZIndexModel.move] fromIndex=${fromIndex}, isTopObject=${fromIndex === list.length - 1}`);
    
    if (fromIndex < 0) {
      return { success: false, newZIndex: this.baseZ, newRank: '' };
    }

    const toIndex = Math.max(0, Math.min(list.length - 1, fromIndex + delta));
    console.log(`[ZIndexModel.move] toIndex=${toIndex}`);
    
    if (toIndex === fromIndex) {
      console.log(`[ZIndexModel.move] AT BOUNDARY - no movement possible`);
      return { 
        success: true, 
        newZIndex: this.baseZ + fromIndex, 
        newRank: this.getRank(objectId),
        atBoundary: true 
      };
    }

    const currentRank = this.getRank(objectId);
    let beforeRank, afterRank;
    
    if (delta > 0) {
      // Moving up: insert after toIndex
      const adjustedToIndex = fromIndex < toIndex ? toIndex : toIndex;
      beforeRank = list[adjustedToIndex]?.rank ?? '';
      afterRank = list[adjustedToIndex + 1]?.rank ?? '';
      console.log(`[ZIndexModel.move] Moving UP: beforeRank=${beforeRank}, afterRank=${afterRank}`);
    } else {
      // Moving down: insert before toIndex
      if (toIndex > 0) {
      beforeRank = list[toIndex - 1]?.rank ?? '';
      afterRank = list[toIndex]?.rank ?? '';
        console.log(`[ZIndexModel.move] Moving DOWN: toIndex=${toIndex}, beforeRank=${beforeRank} (from idx ${toIndex-1}), afterRank=${afterRank} (from idx ${toIndex})`);
      } else {
        // Moving to bottom (toIndex = 0), use rankBefore
        const firstRank = list[0]?.rank ?? '';
        const newRank = rankBefore(firstRank);
        console.log(`[ZIndexModel.move] Moving to BOTTOM: firstRank=${firstRank}, newRank=${newRank}`);
        this.objectRank.get(objectId).rank = newRank;
        this._dirty = true;
        const actualZIndex = this.get(objectId);
        console.log(`[ZIndexModel.move] List AFTER:`, this._sorted().map((o, i) => `${i}:${o.id.slice(-8)}[rank=${o.rank}]`).join(', '));
        return {
          success: true,
          newZIndex: actualZIndex,
          newRank: newRank
        };
      }
    }
    
    // CRITICAL: Handle duplicate ranks (beforeRank === afterRank)
    // This can happen if objects were created with same rank from DB or migration issues
    // In this case, rankBetween would return a rank AFTER both, not between them
    let newRank;
    if (beforeRank === afterRank) {
      // Can't insert between identical ranks - use rankBefore to go BEFORE the target
      console.log(`[ZIndexModel.move] DUPLICATE RANKS detected: beforeRank=${beforeRank}, afterRank=${afterRank}`);
      newRank = rankBefore(afterRank);
      console.log(`[ZIndexModel.move] Using rankBefore(${afterRank}) = ${newRank}`);
    } else {
      newRank = rankBetween(beforeRank, afterRank);
    }
    
    console.log(`[ZIndexModel.move] currentRank=${currentRank}, newRank=${newRank}`);
    console.log(`[ZIndexModel.move] Rank comparison: newRank < afterRank? ${newRank < afterRank}, newRank > beforeRank? ${newRank > beforeRank}`);
    
    this.objectRank.get(objectId).rank = newRank;
    this._dirty = true;

    const actualZIndex = this.get(objectId);
    console.log(`[ZIndexModel.move] List AFTER:`, this._sorted().map((o, i) => `${i}:${o.id.slice(-8)}[rank=${o.rank}]`).join(', '));
    console.log(`[ZIndexModel.move] RESULT: actualZIndex=${actualZIndex}, expectedToIndex=${toIndex}`);

    return {
      success: true,
      newZIndex: actualZIndex,
      newRank: newRank
    };
  }

  /**
   * Move object to top
   */
  moveToTop(objectId) {
    if (!this.objectRank.has(objectId)) {
      return { success: false, newZIndex: this.baseZ, newRank: '' };
    }
    
    const lastRank = this._getLastRank();
    const entry = this.objectRank.get(objectId);
    
    // Already at top?
    if (entry.rank === lastRank) {
      return { success: true, newZIndex: this.get(objectId), newRank: entry.rank, atBoundary: true };
    }
    
    const newRank = rankAfter(lastRank);
    entry.rank = newRank;
    this._dirty = true;
    
    return { success: true, newZIndex: this.get(objectId), newRank };
  }

  /**
   * Move object to bottom
   */
  moveToBottom(objectId) {
    if (!this.objectRank.has(objectId)) {
      return { success: false, newZIndex: this.baseZ, newRank: '' };
    }
    
    const firstRank = this._getFirstRank();
    const entry = this.objectRank.get(objectId);
    
    // Already at bottom?
    if (entry.rank === firstRank) {
      return { success: true, newZIndex: this.get(objectId), newRank: entry.rank, atBoundary: true };
    }
    
    const newRank = rankBefore(firstRank);
    entry.rank = newRank;
    this._dirty = true;
    
    return { success: true, newZIndex: this.get(objectId), newRank };
  }

  /**
   * Remove object from z-index management
   */
  remove(objectId) {
    if (this.objectRank.delete(objectId)) {
      this._dirty = true;
      return true;
    }
    return false;
  }

  /**
   * Get all objects sorted by z-index (for debugging/export)
   */
  getAllSorted() {
    return this._sorted().map(o => ({
      id: o.id,
      rank: o.rank,
      type: o.type,
      zIndex: this.baseZ + this._sorted().findIndex(x => x.id === o.id)
    }));
  }

  /**
   * Clear all data
   */
  clear() {
    this.objectRank.clear();
    this._orderCache = null;
    this._dirty = true;
  }

  /**
   * Get count of managed objects
   */
  get size() {
    return this.objectRank.size;
  }

  /**
   * Move a group of objects as a unit (preserving internal order)
   * @param {Array<string>} objectIds - Array of object IDs to move
   * @param {number} delta - Direction: positive = up (higher z), negative = down (lower z)
   * @returns {object} Result with success, changes array, atBoundary flag
   */
  moveGroupAsUnit(objectIds, delta) {
    const list = this._sorted();
    const groupSet = new Set(objectIds);
    
    // Find group members with their current positions
    const groupMembers = list
      .map((obj, index) => ({ ...obj, index }))
      .filter(obj => groupSet.has(obj.id))
      .sort((a, b) => a.index - b.index); // Sort by current position (bottom to top)
    
    if (groupMembers.length === 0) {
      return { success: false, changes: [], reason: 'no_objects_found' };
    }
    
    // Find boundaries of the group
    const bottomIndex = groupMembers[0].index;
    const topIndex = groupMembers[groupMembers.length - 1].index;
    
    // Find target: first non-group object in the direction
    let targetIndex;
    if (delta > 0) {
      // Moving up: find first non-group object above the group
      targetIndex = topIndex + 1;
      while (targetIndex < list.length && groupSet.has(list[targetIndex].id)) {
        targetIndex++;
      }
      if (targetIndex >= list.length) {
        return { success: true, changes: [], atBoundary: true, reason: 'at_top' };
      }
    } else {
      // Moving down: find first non-group object below the group
      targetIndex = bottomIndex - 1;
      while (targetIndex >= 0 && groupSet.has(list[targetIndex].id)) {
        targetIndex--;
      }
      if (targetIndex < 0) {
        return { success: true, changes: [], atBoundary: true, reason: 'at_bottom' };
      }
    }
    
    // Calculate new ranks for all group members
    const changes = [];
    
    if (delta > 0) {
      // Moving up: place entire group AFTER the target object
      const afterRank = list[targetIndex].rank;
      const beforeRank = list[targetIndex + 1]?.rank ?? '';
      
      // Generate ranks for all group members, preserving their internal order
      let prevRank = afterRank;
      for (const member of groupMembers) {
        const newRank = rankBetween(prevRank, beforeRank);
        const oldRank = this.objectRank.get(member.id).rank;
        this.objectRank.get(member.id).rank = newRank;
        changes.push({ objectId: member.id, oldRank, newRank });
        prevRank = newRank;
      }
    } else {
      // Moving down: place entire group BEFORE the target object
      const beforeRank = list[targetIndex].rank;
      const afterRank = list[targetIndex - 1]?.rank ?? '';
      
      // Generate ranks for all group members, preserving their internal order
      let prevRank = afterRank;
      for (const member of groupMembers) {
        const newRank = rankBetween(prevRank, beforeRank);
        const oldRank = this.objectRank.get(member.id).rank;
        this.objectRank.get(member.id).rank = newRank;
        changes.push({ objectId: member.id, oldRank, newRank });
        prevRank = newRank;
      }
    }
    
    this._dirty = true;
    return { success: true, changes, atBoundary: false };
  }

  /**
   * Move a group of objects to the top (preserving internal order)
   * @param {Array<string>} objectIds - Array of object IDs to move
   * @returns {object} Result with success, changes array
   */
  moveGroupToTop(objectIds) {
    const list = this._sorted();
    const groupSet = new Set(objectIds);
    
    // Find group members sorted by current position
    const groupMembers = list
      .map((obj, index) => ({ ...obj, index }))
      .filter(obj => groupSet.has(obj.id))
      .sort((a, b) => a.index - b.index);
    
    if (groupMembers.length === 0) {
      return { success: false, changes: [], reason: 'no_objects_found' };
    }
    
    // Check if group is already at top (consecutive positions at end of list)
    // Group is at top only if ALL members occupy the last N positions
    const isAtTop = groupMembers.every((member, i) => {
      const expectedIndex = list.length - groupMembers.length + i;
      return member.index === expectedIndex;
    });
    if (isAtTop) {
      return { success: true, changes: [], atBoundary: true, reason: 'at_top' };
    }
    
    // Place group at the very top
    const lastRank = this._getLastRank();
    const changes = [];
    let prevRank = lastRank;
    
    for (const member of groupMembers) {
      const newRank = rankAfter(prevRank);
      const oldRank = this.objectRank.get(member.id).rank;
      this.objectRank.get(member.id).rank = newRank;
      changes.push({ objectId: member.id, oldRank, newRank });
      prevRank = newRank;
    }
    
    this._dirty = true;
    return { success: true, changes, atBoundary: false };
  }

  /**
   * Move a group of objects to the bottom (preserving internal order)
   * @param {Array<string>} objectIds - Array of object IDs to move
   * @returns {object} Result with success, changes array
   */
  moveGroupToBottom(objectIds) {
    const list = this._sorted();
    const groupSet = new Set(objectIds);
    
    // Find group members sorted by current position
    const groupMembers = list
      .map((obj, index) => ({ ...obj, index }))
      .filter(obj => groupSet.has(obj.id))
      .sort((a, b) => a.index - b.index);
    
    if (groupMembers.length === 0) {
      return { success: false, changes: [], reason: 'no_objects_found' };
    }
    
    // Check if group is already at bottom (consecutive positions at start of list)
    // Group is at bottom only if ALL members occupy the first N positions
    const isAtBottom = groupMembers.every((member, i) => member.index === i);
    if (isAtBottom) {
      return { success: true, changes: [], atBoundary: true, reason: 'at_bottom' };
    }
    
    // Place group at the very bottom
    const firstRank = this._getFirstRank();
    const changes = [];
    let nextRank = firstRank;
    
    // Generate ranks BEFORE the first rank, in reverse order to preserve internal order
    const newRanks = [];
    for (let i = 0; i < groupMembers.length; i++) {
      nextRank = rankBefore(nextRank);
      newRanks.unshift(nextRank); // Add to beginning to reverse order
    }
    
    // Apply ranks in correct order
    for (let i = 0; i < groupMembers.length; i++) {
      const member = groupMembers[i];
      const newRank = newRanks[i];
      const oldRank = this.objectRank.get(member.id).rank;
      this.objectRank.get(member.id).rank = newRank;
      changes.push({ objectId: member.id, oldRank, newRank });
    }
    
    this._dirty = true;
    return { success: true, changes, atBoundary: false };
  }

  // ========== PRIVATE ==========
  
  _sorted() {
    if (!this._dirty && this._orderCache) {
      return this._orderCache;
    }
    
    const list = Array.from(this.objectRank, ([id, data]) => ({
      id,
      rank: data.rank,
      type: data.type
    }));
    
    // Sort by rank (lexicographic), with id as tiebreaker
    list.sort((a, b) => {
      if (a.rank < b.rank) return -1;
      if (a.rank > b.rank) return 1;
      return a.id < b.id ? -1 : 1;
    });
    
    this._orderCache = list;
    this._dirty = false;
    return list;
  }

  _getLastRank() {
    const list = this._sorted();
    return list.length > 0 ? list[list.length - 1].rank : '';
  }

  _getFirstRank() {
    const list = this._sorted();
    return list.length > 0 ? list[0].rank : '';
  }
}

// ==========================================
// 1. Registry & State (Model)
// ==========================================
class ObjectRegistry {
  constructor() {
    this.objects = new Map();
    this._instanceId = Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    this.listeners = new Set();
    this._dragStateChecker = null; // Callback to check if object is in drag state
    
    // Z-index management via fractional indexing
    // CRITICAL: baseZ = 0 because layer creates stacking context (isolation: isolate)
    // Objects inside layer use z-index 0, 1, 2... relative to layer, not global
    // This allows unlimited objects without overlapping FoundryVTT UI (z-index 30-60)
    this.zIndexModel = new ZIndexModel(0);
  }

  /**
   * Set callback to check drag state for an object
   * Used to protect object styles from changes during drag operations
   * @param {Function} checker - Function(id) => boolean, returns true if object is being dragged
   */
  setDragStateChecker(checker) {
    this._dragStateChecker = checker;
  }
  register(obj, source = 'local') {
    // Set timestamp on creation (if not already set)
    if (!obj._lastModified) {
      obj._lastModified = wbeSyncNow(); // Server-synchronized clock (see wbeSyncNow)
      obj._lastModifiedSource = source;
    }
    
    // Assign z-index via ZIndexModel (fractional indexing)
    // If object has rank from DB - use it, otherwise assign new
    if (obj.rank && typeof obj.rank === 'string') {
      obj.zIndex = this.zIndexModel.assignWithRank(obj.id, obj.rank, obj.type);
    } else {
      obj.zIndex = this.zIndexModel.assign(obj.id, obj.type);
      obj.rank = this.zIndexModel.getRank(obj.id);
    }
    
    // UNDO-REDO: Save old z-index values BEFORE adding new object and syncing
    const oldZIndexValues = {};
    this.objects.forEach((o, objId) => {
      oldZIndexValues[objId] = { zIndex: o.zIndex, rank: o.rank };
    });
    
    this.objects.set(obj.id, obj);
    
    // CRITICAL: Sync ALL z-indexes after adding new object
    // Because adding new object may shift other objects' positions in sorted list
    // Returns array of changed object IDs (including the new object)
    const changedIds = this._syncAllZIndexes();
    
    // Notify Layer about batch z-index update if any objects changed
    if (changedIds.length > 0) {
      // UNDO-REDO: Build oldValues map for changed objects only
      const oldValues = {};
      changedIds.forEach(changedId => {
        if (oldZIndexValues[changedId]) {
          oldValues[changedId] = oldZIndexValues[changedId];
        }
        // New object won't have oldValues - that's expected
      });
      this._notify(null, 'zIndexBatchUpdate', null, source, { changedIds, oldValues });
    }
    
    // Set update callback for objects that support it
    if (obj.setUpdateCallback) {
      obj.setUpdateCallback((id, changes) => {
        this.update(id, changes, 'local');
      });
    }
    this._notify(obj.id, 'created', obj, source);
  }
  unregister(id, source = 'local') {
    if (this.objects.has(id)) {
      // UNDO-REDO: Save object data BEFORE deletion for undo restore
      const deletedObj = this.objects.get(id);
      this.objects.delete(id);
      this.zIndexModel.remove(id); // Remove from z-index management
      // Pass deleted object data to notify (needed for undo restore)
      this._notify(id, 'deleted', deletedObj, source);
    }
  }
  update(id, changes, source = 'local', metadata = {}) {
    if (this.objects.has(id)) {
      const obj = this.objects.get(id);

      // 🔍 SCALE DEBUG: Log scale changes
      if (changes.scale !== undefined && changes.scale !== obj.scale) {
        console.log(`[SCALE DEBUG] Registry.update: id=${id?.slice(-6)}, OLD scale=${obj.scale}, NEW scale=${changes.scale}, source=${source}`, {
          timestamp: Date.now(),
          oldScale: obj.scale,
          newScale: changes.scale,
          source,
          metadata
        });
      }

      // // RACE CONDITION PROTECTION: timestamp check
      // Use server-synchronized time so local and remote timestamps are comparable
      // across clients with skewed system clocks (see wbeSyncNow).
      const timestamp = metadata.timestamp || wbeSyncNow();
      const objTimestamp = obj._lastModified || 0;
      
      // // If this is a remote change and older than current - ignore
      if (source === 'remote' && timestamp < objTimestamp) {
        console.log(`[Registry] Ignoring stale update for ${id}: remote=${timestamp}, local=${objTimestamp}`);
        return;
      }
      
      // // If this is a remote change and simultaneous with local - local has priority
      if (source === 'remote' && timestamp === objTimestamp && obj._lastModifiedSource === 'local') {
        console.log(`[Registry] Ignoring concurrent remote update for ${id}: local has priority`);
        return;
      }

      // Check if object is being dragged
      if (this._dragStateChecker && this._dragStateChecker(id)) {
        // During LOCAL drag: block ALL remote changes (including x/y)
        // Only local client controls drag position - prevents interference from other clients
        if (source === 'remote') {
          // Silently ignore all remote changes during local drag
          return;
        }

        // During local drag: filter changes - only allow x/y (and selected for visual feedback)
        // This prevents style changes (textWidth, color, fontSize, etc.) from affecting the object
        const allowedChanges = {};

        // Always allow x/y from local source (main purpose of drag)
        if ('x' in changes) allowedChanges.x = changes.x;
        if ('y' in changes) allowedChanges.y = changes.y;

        // Allow selected for visual feedback (not a style property)
        if ('selected' in changes) allowedChanges.selected = changes.selected;
        if ('massSelected' in changes) allowedChanges.massSelected = changes.massSelected;

        // Apply only allowed changes
        if (Object.keys(allowedChanges).length > 0) {
          // UNDO-REDO: Save old values BEFORE applying changes
          const oldValues = {};
          for (const key in allowedChanges) {
            oldValues[key] = obj[key];
          }
          
          Object.assign(obj, allowedChanges);
          obj._lastModified = timestamp;
          obj._lastModifiedSource = source;
          // During drag: notify Layer for DOM updates, but SocketController will skip socket emit
          // Socket will be updated only once in _endDrag() with final position
          this._notify(id, 'updated', obj, source, allowedChanges, oldValues);
        }
        // If no allowed changes, silently ignore (don't notify)
        return;
      }

      // Normal update - apply all changes
      // // Protect against prototype method overwrite: filter properties with method names
      const methodNames = ['canEdit', 'getCopyData', 'getElementForHitTest', 'getSerializationKey', 
                           'onCreated', 'updateClickTarget', 'applyScaleTransform', 'getImageElementForCopy'];
      const safeChanges = {};
      for (const [key, value] of Object.entries(changes)) {
        if (!methodNames.includes(key)) {
          safeChanges[key] = value;
        } else {
          // // Log method overwrite attempt (should not happen)
          console.warn(`[Registry] Attempt to overwrite method '${key}' via update() - ignored`);
        }
      }
      
      // UNDO-REDO: Save old values BEFORE applying changes
      const oldValues = {};
      for (const key in safeChanges) {
        oldValues[key] = obj[key];
      }
      
      Object.assign(obj, safeChanges);
      obj._lastModified = timestamp;
      obj._lastModifiedSource = source;
      
      // CRITICAL: If rank was updated (typically from remote socket), sync ZIndexModel
      // This ensures local ZIndexModel stays in sync with remote z-index changes
      if ('rank' in safeChanges && this.zIndexModel && this.zIndexModel.has(id)) {
        this.zIndexModel.setRank(id, safeChanges.rank);
        // Recalculate all z-indexes to ensure consistency
        this._syncAllZIndexes();
      }
      
      this._notify(id, 'updated', obj, source, safeChanges, oldValues);
    }
  }
  get(id) {
    return this.objects.get(id);
  }
  getAll() {
    return Array.from(this.objects.values());
  }
  getAllIds() {
    return Array.from(this.objects.keys());
  }
  
  // ========== Z-Index Management ==========
  
  /**
   * Move object up in z-order (toward viewer)
   * @param {string} id - Object ID
   * @param {number} steps - Number of positions to move (default 1)
   * @returns {{ success: boolean, newZIndex: number, newRank: string }}
   */
  moveZIndexUp(id, steps = 1) {
    return this._moveZIndex(id, Math.abs(steps));
  }

  /**
   * Move object down in z-order (away from viewer)
   * @param {string} id - Object ID
   * @param {number} steps - Number of positions to move (default 1)
   * @returns {{ success: boolean, newZIndex: number, newRank: string }}
   */
  moveZIndexDown(id, steps = 1) {
    return this._moveZIndex(id, -Math.abs(steps));
  }

  /**
   * Move object to top of z-order
   * @param {string} id - Object ID
   * @returns {{ success: boolean, newZIndex: number, newRank: string }}
   */
  moveZIndexToTop(id) {
    const result = this.zIndexModel.moveToTop(id);
    if (result.success && !result.atBoundary) {
      this._applyZIndexChange(id, result);
    }
    return result;
  }

  /**
   * Move object to bottom of z-order
   * @param {string} id - Object ID
   * @returns {{ success: boolean, newZIndex: number, newRank: string }}
   */
  moveZIndexToBottom(id) {
    const result = this.zIndexModel.moveToBottom(id);
    if (result.success && !result.atBoundary) {
      this._applyZIndexChange(id, result);
    }
    return result;
  }

  /**
   * Move a group of objects up as a unit (preserving internal order)
   * @param {Array<string>} ids - Array of object IDs
   * @returns {object} Result with success flag
   */
  moveZIndexGroupUp(ids) {
    return this._moveZIndexGroup(ids, 1);
  }

  /**
   * Move a group of objects down as a unit (preserving internal order)
   * @param {Array<string>} ids - Array of object IDs
   * @returns {object} Result with success flag
   */
  moveZIndexGroupDown(ids) {
    return this._moveZIndexGroup(ids, -1);
  }

  /**
   * Move a group of objects to the top (preserving internal order)
   * @param {Array<string>} ids - Array of object IDs
   * @returns {object} Result with success flag
   */
  moveZIndexGroupToTop(ids) {
    const result = this.zIndexModel.moveGroupToTop(ids);
    if (result.success && result.changes.length > 0) {
      this._applyGroupZIndexChanges(result.changes);
    }
    return result;
  }

  /**
   * Move a group of objects to the bottom (preserving internal order)
   * @param {Array<string>} ids - Array of object IDs
   * @returns {object} Result with success flag
   */
  moveZIndexGroupToBottom(ids) {
    const result = this.zIndexModel.moveGroupToBottom(ids);
    if (result.success && result.changes.length > 0) {
      this._applyGroupZIndexChanges(result.changes);
    }
    return result;
  }

  /**
   * Internal: apply group z-index changes
   */
  _applyGroupZIndexChanges(changes) {
    // UNDO-REDO: Save old z-index values BEFORE any changes
    const oldZIndexValues = {};
    this.objects.forEach((o, objId) => {
      oldZIndexValues[objId] = { zIndex: o.zIndex, rank: o.rank };
    });
    
    // Update ranks in objects
    for (const change of changes) {
      const obj = this.objects.get(change.objectId);
      if (obj) {
        obj.rank = change.newRank;
        obj._lastModified = wbeSyncNow(); // Server-synchronized clock (see wbeSyncNow)
        obj._lastModifiedSource = 'local';
      }
    }
    
    // Sync all z-indexes and notify
    const changedIds = this._syncAllZIndexes();
    if (changedIds.length > 0) {
      // UNDO-REDO: Build oldValues map for changed objects
      const oldValues = {};
      changedIds.forEach(changedId => {
        if (oldZIndexValues[changedId]) {
          oldValues[changedId] = oldZIndexValues[changedId];
        }
      });
      this._notify(null, 'zIndexBatchUpdate', null, 'local', { changedIds, oldValues });
      
      // CRITICAL: Notify about ALL changed objects for socket sync (not just the group objects)
      // When group moves, non-group objects' z-indexes shift too - all must be synced
      for (const changedId of changedIds) {
        const changedObj = this.objects.get(changedId);
        if (changedObj) {
          const changedObjOldValues = oldZIndexValues[changedId] || {};
          this._notify(changedId, 'updated', changedObj, 'local', { zIndex: changedObj.zIndex, rank: changedObj.rank }, changedObjOldValues);
        }
      }
    }
    
    // UNDO-REDO: Emit zIndexChanged event for undo/redo tracking
    // changes array already has { objectId, oldRank, newRank } from ZIndexModel
    this._notify(null, 'zIndexChanged', null, 'local', {
      changes: changes.map(c => ({ id: c.objectId, oldRank: c.oldRank, newRank: c.newRank }))
    });
  }

  /**
   * Internal: move group by delta
   */
  _moveZIndexGroup(ids, delta) {
    const result = this.zIndexModel.moveGroupAsUnit(ids, delta);
    if (result.success && result.changes.length > 0) {
      this._applyGroupZIndexChanges(result.changes);
    }
    return result;
  }

  /**
   * Internal: move z-index by delta
   */
  _moveZIndex(id, delta) {
    const result = this.zIndexModel.move(id, delta);
    if (result.success && !result.atBoundary) {
      this._applyZIndexChange(id, result);
    }
    return result;
  }

  /**
   * Internal: apply z-index change to object and sync ALL Registry z-indexes
   * CRITICAL: When one object moves, all other objects' z-indexes may shift!
   * DOM updates are handled by Layer via batch notification (zIndexBatchUpdate)
   */
  _applyZIndexChange(id, result) {
    // UNDO-REDO: Save old z-index values BEFORE any changes
    const oldZIndexValues = {};
    this.objects.forEach((o, objId) => {
      oldZIndexValues[objId] = { zIndex: o.zIndex, rank: o.rank };
    });
    
    const obj = this.objects.get(id);
    if (obj) {
      // Only update rank here - z-index will be synced by _syncAllZIndexes()
      obj.rank = result.newRank;
      obj._lastModified = wbeSyncNow(); // Server-synchronized clock (see wbeSyncNow)
      obj._lastModifiedSource = 'local';
    }
    
    // CRITICAL: Sync ALL objects' z-indexes because moving one shifts others
    // This is the core difference from simple z-index swap
    // Returns array of changed object IDs
    const changedIds = this._syncAllZIndexes();
    
    // CRITICAL: Notify Layer about batch z-index update for ALL changed objects
    // This ensures DOM is updated for all objects, not just the moved one
    if (changedIds.length > 0) {
      // UNDO-REDO: Build oldValues map for changed objects
      const oldValues = {};
      changedIds.forEach(changedId => {
        if (oldZIndexValues[changedId]) {
          oldValues[changedId] = oldZIndexValues[changedId];
        }
      });
      this._notify(null, 'zIndexBatchUpdate', null, 'local', { changedIds, oldValues });
      
      // CRITICAL: Notify about ALL changed objects for socket sync (not just the moved one)
      // When object A moves, object B's z-index shifts too - both must be synced to other clients
      for (const changedId of changedIds) {
        const changedObj = this.objects.get(changedId);
        if (changedObj) {
          const changedObjOldValues = oldZIndexValues[changedId] || {};
          this._notify(changedId, 'updated', changedObj, 'local', { zIndex: changedObj.zIndex, rank: changedObj.rank }, changedObjOldValues);
        }
      }
    }
    
    // UNDO-REDO: Emit zIndexChanged event for undo/redo tracking
    // This is separate from zIndexBatchUpdate which is for DOM updates
    const oldRank = oldZIndexValues[id]?.rank || '';
    this._notify(null, 'zIndexChanged', null, 'local', {
      changes: [{ id, oldRank, newRank: result.newRank }]
    });
  }

  /**
   * Sync z-index for ALL objects in Registry (not DOM!)
   * Called after any z-order change because fractional indexing
   * means all objects' z-indexes are derived from their sorted position
   * 
   * CRITICAL: This method only updates Registry, NOT DOM!
   * DOM updates are handled by Layer via batch notification.
   * 
   * @returns {Array<string>} Array of object IDs whose z-index changed
   */
  _syncAllZIndexes() {
    const sorted = this.zIndexModel.getAllSorted();
    const changedIds = [];
    
    console.log(`[Registry] _syncAllZIndexes: ${sorted.length} objects`);
    
    // Update each object's z-index in Registry only (not DOM)
    sorted.forEach((item, index) => {
      const newZIndex = this.zIndexModel.baseZ + index;
      const obj = this.objects.get(item.id);
      
      if (obj) {
        const oldZ = obj.zIndex;
        if (oldZ !== newZIndex) {
          obj.zIndex = newZIndex;
          changedIds.push(item.id);
          console.log(`[Registry] Sync ${item.id.slice(-6)}: ${oldZ} → ${newZIndex}`);
        }
      }
    });
    
    return changedIds;
  }

  /**
   * Get z-index debug info
   */
  getZIndexDebugInfo() {
    return {
      modelSize: this.zIndexModel.size,
      objectsSize: this.objects.size,
      sorted: this.zIndexModel.getAllSorted(),
      objects: this.getAll().map(o => ({ id: o.id, zIndex: o.zIndex, rank: o.rank, type: o.type }))
    };
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
  // UNDO-REDO: Added oldValues parameter for undo support
  _notify(id, type, data, source, changes = null, oldValues = null) {
    this.listeners.forEach(cb => cb({
      id,
      type,
      data,
      source,
      changes,
      oldValues  // For undo: previous values before update
    }));
  }
}

// ==========================================
// 2. Layer Management (View/Controller)
// ==========================================
class WhiteboardLayer {
  constructor(registry) {
    this.element = null;
    this.registry = registry;
    this._syncAnimationId = null;
    this._interactionManager = null; // Reference to InteractionManager for accessing drag state

    // Selection overlay (SVG) - renders selection border ABOVE all objects (z-index: 999)
    this._selectionOverlay = null;
    this._selectionOverlayRect = null;
    this._selectionOverlaySelectedId = null;

    // Store hook callbacks for cleanup
    this._hookCallbacks = {
      canvasReady: null,
      canvasTearDown: null
    };
    
    // Flag to track if initial scene was loaded (to avoid double-loading on first canvasReady)
    this._hasLoadedInitialScene = false;

    // Store crop handles for each image (Map<imageId, {top, right, bottom, left, circleResize}>)
    this._cropHandles = new Map();

    // Subscribe to registry changes to update DOM
    this.registry.subscribe(this._handleRegistryChange.bind(this));
  }

  /**
   * Set reference to InteractionManager for accessing drag state
   * This allows Layer to read drag state without violating architecture (InteractionManager owns drag state)
   */
  setInteractionManager(interactionManager) {
    this._interactionManager = interactionManager;
  }

  /**
   * DEPRECATED: Use interactionManager.isDragging(id) instead
   * Kept for backward compatibility during transition
   */
  setDragState(_id, _isDragging) {
    // No-op: drag state is now managed by InteractionManager
    // This method is called but state is checked via interactionManager.isDragging()
  }

  /**
   * PUBLIC API // PUBLIC API for accessing DOM elements
   * // Semantic methods help tools (smart-search, Serena) track dependencies
   */

  /**
   * Get board element (main container canvas)
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getBoardElement")
   */
  getBoardElement() {
    return document.getElementById("board");
  }

  /**
   * Get the container of an object element by its ID ID
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getObjectContainer")
   */
  getObjectContainer(objectId) {
    return document.getElementById(objectId);
  }

  /**
   * Get the text element inside the object container
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getTextElement")
   */
  getTextElement(containerId) {
    const container = this.getObjectContainer(containerId);
    return container?.querySelector('.wbe-canvas-text');
  }

  /**
   * Get the text span (background span) inside the text element text span (background span) inside text element
   */
  getTextSpan(containerId) {
    const textElement = this.getTextElement(containerId);
    return textElement?.querySelector('.wbe-text-background-span');
  }

  /**
  // REMOVED: getTextResizeHandle() - old DOM handle no longer used, SVG overlay handle instead

  /**
   * Get the image element inside the object container
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getImageElement")
   */
  getImageElement(containerId) {
    const container = this.getObjectContainer(containerId);
    return container?.querySelector('.wbe-canvas-image');
  }

  /**
   * Get resize handle for image object
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getImageResizeHandle")
   */
  getImageResizeHandle(containerId) {
    const container = this.getObjectContainer(containerId);
    return container?.querySelector('.wbe-image-resize-handle');
  }

  /**
   * Get image click target inside container object
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/getImageClickTarget")
   */
  getImageClickTarget(containerId) {
    const container = this.getObjectContainer(containerId);
    return container?.querySelector('.wbe-image-click-target');
  }

  /**
   * Create crop gizmos for image
   * @param {string} imageId - ID images
   * @param {string} maskType - Mask type ('rect' or 'circle')
   * @returns {Object} Object with gizmos {top, right, bottom, left, circleResize}
   */
  createCropHandles(imageId, maskType) {
    const container = this.getObjectContainer(imageId);
    if (!container) {
      console.warn(`[Layer] Container not found for image ${imageId}`);
      return null;
    }

    // // Remove old gizmos if any
    this.removeCropHandles(imageId);

    const handles = {};
    if (maskType === 'rect') {
      const rectHandles = CropGizmoManager.createRectHandles(container);
      Object.assign(handles, rectHandles);
    } else if (maskType === 'circle') {
      handles.circleResize = CropGizmoManager.createCircleHandle(container);
    }

    this._cropHandles.set(imageId, handles);
    return handles;
  }

  /**
   * Update crop gizmo positions
   * @param {string} imageId - ID images
   */
  updateCropHandlesPosition(imageId) {
    const handles = this._cropHandles.get(imageId);
    if (!handles) return;

    const container = this.getObjectContainer(imageId);
    const imageElement = this.getImageElement(imageId);
    if (!container || !imageElement) return;

    const obj = this.registry.get(imageId);
    if (!obj || obj.type !== 'image') return;

    // CRITICAL: Calculate visible dimensions to get correct crop boundaries
    // dims contains scaled visible area dimensions (already accounts for scale and crop)
    const dims = this._calculateImageVisibleDimensions(imageElement, imageId);

    // Get canvas scale for gizmo size compensation
    const canvasScale = getCanvasScale();
    
    if (handles.top || handles.right || handles.bottom || handles.left) {
      // Rect handles - position on boundaries of visible area
      // SPECIAL CASE: In crop mode, container is FULL size, so we need to pass dims.left/top
      // In normal mode, container is shrunk to visible area, so dims.left/top should be 0
      if (obj.isCropping) {
        // Crop mode: the container is full size on entry, but _endCropDrag shrinks it to the
        // visible area after the first handle drag. Detect which layout is live instead of
        // assuming full size, otherwise handles land crop-offset pixels away from the edges.
        const cw = parseFloat(container.style.width) || 0;
        const ch = parseFloat(container.style.height) || 0;
        const shrunk = Math.abs(cw - dims.width) < 1 && Math.abs(ch - dims.height) < 1;
        CropGizmoManager.updateRectHandlesPosition(
          handles,
          shrunk ? { width: dims.width, height: dims.height, left: 0, top: 0 } : dims,
          canvasScale
        );
      } else {
        // Normal mode: container = visible area, no offset needed
        CropGizmoManager.updateRectHandlesPosition(handles, { width: dims.width, height: dims.height, left: 0, top: 0 }, canvasScale);
      }
    } else if (handles.circleResize) {
      // SPECIAL CASE: Circle in crop mode - position relative to FULL image, not dims
      if (obj.isCropping) {
        const scale = obj.scale || 1;
        const baseWidth = obj.baseWidth || imageElement.naturalWidth || 200;
        const baseHeight = obj.baseHeight || imageElement.naturalHeight || 200;
        const circleOffset = obj.circleOffset || { x: 0, y: 0 };
        const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
        const centerX = baseWidth / 2 + circleOffset.x;
        const centerY = baseHeight / 2 + circleOffset.y;
        
        const scaledRadius = circleRadius * scale;
        const scaledCenterX = centerX * scale;
        const scaledCenterY = centerY * scale;
        
        // Position gizmo at edge of circle (45 degrees, right-bottom)
        const handleX = scaledCenterX + scaledRadius * 0.707;
        const handleY = scaledCenterY + scaledRadius * 0.707;
        
        const halfHandleSize = CropGizmoManager.HANDLE_SIZE / 2;
        handles.circleResize.style.left = `${handleX - halfHandleSize}px`;
        handles.circleResize.style.top = `${handleY - halfHandleSize}px`;
        // Compensate for canvas zoom
        handles.circleResize.style.transform = `scale(${1 / canvasScale})`;
      } else {
        // Normal mode - use dims
        CropGizmoManager.updateCircleHandlePosition(
          handles.circleResize,
          imageElement,
          obj.circleOffset,
          obj.circleRadius,
          dims,
          canvasScale
        );
      }
    }
  }

  /**
   * Remove crop gizmos for the image
   * @param {string} imageId - ID images
   */
  removeCropHandles(imageId) {
    const handles = this._cropHandles.get(imageId);
    if (handles) {
      CropGizmoManager.removeAllHandles(handles);
      this._cropHandles.delete(imageId);
    }
  }

  /**
   * Get crop gizmos for the image
   * @param {string} imageId - ID images
   * @returns {Object|null} Object with gizmos or null
   */
  getCropHandles(imageId) {
    return this._cropHandles.get(imageId) || null;
  }

  /**
   * Update CSS clip-path to visualize crop CSS clip-path for crop visualization
   * @param {string} imageId - ID images
   */
  updateImageClipPath(imageId) {
    const container = this.getObjectContainer(imageId);
    const imageElement = this.getImageElement(imageId);
    if (!container || !imageElement) return;

    const obj = this.registry.get(imageId);
    if (!obj || obj.type !== 'image') return;

    const maskType = obj.maskType || 'rect';
    const scale = obj.scale || 1;
    const baseWidth = obj.baseWidth || (imageElement.naturalWidth > 0 ? imageElement.naturalWidth : 200);
    const baseHeight = obj.baseHeight || (imageElement.naturalHeight > 0 ? imageElement.naturalHeight : 200);

    // SPECIAL CASE: Circle mask in crop mode - container stays full size
    // SSOT: This is the ONLY place that handles circle crop mode visuals
    if (maskType === 'circle' && obj.isCropping) {
      // Round all dimensions to prevent subpixel jittering
      const fullWidth = Math.round(baseWidth * scale);
      const fullHeight = Math.round(baseHeight * scale);
      const circleOffset = obj.circleOffset || { x: 0, y: 0 };
      const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
      const centerX = baseWidth / 2 + circleOffset.x;
      const centerY = baseHeight / 2 + circleOffset.y;
      const scaledRadius = Math.round(circleRadius * scale);
      const scaledCenterX = Math.round(centerX * scale);
      const scaledCenterY = Math.round(centerY * scale);
      const clipPath = `circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px)`;
      const diameter = scaledRadius * 2;
      
      // Container = full size, at obj.x/y (NO dims offset!)
      container.style.width = `${fullWidth}px`;
      container.style.height = `${fullHeight}px`;
      container.style.left = `${obj.x}px`;
      container.style.top = `${obj.y}px`;
      
      // imageWrapper = full size, NO border-radius in crop mode (MUST be set before cropPreview)
      const imageWrapper = container.querySelector('.wbe-image-wrapper');
      if (imageWrapper) {
        imageWrapper.style.width = `${fullWidth}px`;
        imageWrapper.style.height = `${fullHeight}px`;
        imageWrapper.style.borderRadius = '0'; // No rounding in crop mode - show full image
      }
      
      // imageElement = full size, semi-transparent, no clip-path
      imageElement.style.left = '0px';
      imageElement.style.top = '0px';
      imageElement.style.width = `${fullWidth}px`;
      imageElement.style.height = `${fullHeight}px`;
      imageElement.style.opacity = '0.15';
      imageElement.style.clipPath = 'none';
      
      // cropPreview = full size, bright, with clip-path (CREATE if not exists)
      let cropPreview = container.querySelector('.wbe-crop-preview');
      if (!cropPreview && imageWrapper) {
        cropPreview = document.createElement('img');
        cropPreview.className = 'wbe-crop-preview';
        cropPreview.src = imageElement.src;
        imageWrapper.appendChild(cropPreview);
      }
      if (cropPreview) {
        cropPreview.style.cssText = `
          position: absolute;
          left: 0px;
          top: 0px;
          width: ${fullWidth}px;
          height: ${fullHeight}px;
          opacity: 1;
          clip-path: ${clipPath};
          pointer-events: none;
          z-index: 1;
        `;
      }
      
      // circleOverlay = purple border around mask (CREATE if not exists)
      let circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
      if (!circleOverlay) {
        circleOverlay = document.createElement('div');
        circleOverlay.className = 'wbe-crop-circle-overlay';
        container.appendChild(circleOverlay);
      }
      circleOverlay.style.cssText = `
        position: absolute;
        left: ${scaledCenterX - scaledRadius}px;
        top: ${scaledCenterY - scaledRadius}px;
        width: ${diameter}px;
        height: ${diameter}px;
        border-radius: 50%;
        border: 2px solid rgba(128, 0, 255, 0.9);
        pointer-events: none;
        z-index: 1002;
      `;
      
      // selectionBorder = full size (blue frame)
      const selectionBorder = container.querySelector('.wbe-image-selection-border');
      if (selectionBorder) {
        selectionBorder.style.width = `${fullWidth}px`;
        selectionBorder.style.height = `${fullHeight}px`;
        selectionBorder.style.left = '0px';
        selectionBorder.style.top = '0px';
      }
      
      // clickTarget = full size
      const clickTarget = container.querySelector('.wbe-image-click-target');
      if (clickTarget) {
        clickTarget.style.width = `${fullWidth}px`;
        clickTarget.style.height = `${fullHeight}px`;
      }
      
      return; // DONE for circle crop mode
    }

    // NORMAL MODE: Container shrinks to visible area (dims)
    if (maskType === 'rect') {
      // Rect mask: NO clip-path needed!
      // overflow: hidden on imageWrapper + imageElement offset does the cropping
      imageElement.style.clipPath = 'none';
      imageElement.dataset.maskType = 'rect';
    } else if (maskType === 'circle') {
      // Circle mask (not in crop mode): apply clip-path
      const circleOffset = obj.circleOffset || { x: 0, y: 0 };
      const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
      const baseCenterX = baseWidth / 2 + circleOffset.x;
      const baseCenterY = baseHeight / 2 + circleOffset.y;
      const scaledRadius = circleRadius * scale;
      const scaledCenterX = baseCenterX * scale;
      const scaledCenterY = baseCenterY * scale;
      const clipPath = `circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px)`;
      imageElement.style.clipPath = clipPath;
      imageElement.dataset.maskType = 'circle';
    }
    
    // Calculate visible dimensions and shrink container
    const dims = this._calculateImageVisibleDimensions(imageElement, imageId);
    
    if (dims.width > 0 && dims.height > 0) {
      container.style.width = `${dims.width}px`;
      container.style.height = `${dims.height}px`;
      container.style.left = `${obj.x + (dims.left || 0)}px`;
      container.style.top = `${obj.y + (dims.top || 0)}px`;
      
      // imageElement shifted for left/top crop
      imageElement.style.left = `${-(dims.left || 0)}px`;
      imageElement.style.top = `${-(dims.top || 0)}px`;
      
      // imageWrapper = visible area
      const imageWrapper = container.querySelector('.wbe-image-wrapper');
      if (imageWrapper) {
        imageWrapper.style.width = `${dims.width}px`;
        imageWrapper.style.height = `${dims.height}px`;
        imageWrapper.style.left = '0px';
        imageWrapper.style.top = '0px';
      }
      
      // selectionBorder = visible area + borderWidth offset (must be OUTSIDE permanentBorder)
      // BUT in crop mode, permanentBorder is hidden, so no offset needed
      const selectionBorder = container.querySelector('.wbe-image-selection-border');
      if (selectionBorder) {
        if (obj.isCropping) {
          // In crop mode: no offset
          selectionBorder.style.width = `${dims.width}px`;
          selectionBorder.style.height = `${dims.height}px`;
          selectionBorder.style.left = '0px';
          selectionBorder.style.top = '0px';
        } else {
          // Normal mode: expand by borderWidth (not scaled - border is visual constant)
          const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
          selectionBorder.style.width = `${dims.width + 2 * baseBorderWidth}px`;
          selectionBorder.style.height = `${dims.height + 2 * baseBorderWidth}px`;
          selectionBorder.style.left = `-${baseBorderWidth}px`;
          selectionBorder.style.top = `-${baseBorderWidth}px`;
        }
      }
      
      // Update SVG permanentBorder to match visible area
      const permanentBorder = container.querySelector('.wbe-image-permanent-border');
      if (permanentBorder) {
        const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
        const baseBorderRadius = obj.borderRadius !== undefined ? obj.borderRadius : DEFAULT_BORDER_RADIUS;
        // borderWidth is NOT scaled - it's a visual constant
        // borderRadius IS scaled - it's relative to image dimensions
        const scaledBorderRadius = Math.round(baseBorderRadius * scale);
        const borderRgba = baseBorderWidth > 0 
          ? hexToRgba(obj.borderHex || DEFAULT_BORDER_HEX, obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY) 
          : null;
        const isCircleMask = maskType === 'circle';
        this._updateSvgPermanentBorder(permanentBorder, dims.width, dims.height, baseBorderWidth, borderRgba, scaledBorderRadius, isCircleMask);
      }
      
      // clickTarget = visible area
      const clickTarget = container.querySelector('.wbe-image-click-target');
      if (clickTarget) {
        clickTarget.style.width = `${dims.width}px`;
        clickTarget.style.height = `${dims.height}px`;
        clickTarget.style.left = '0px';
        clickTarget.style.top = '0px';
      }
    }
  }

  /**
   * Set cursor on board element board element
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/applyBoardCursor") find_referencing_symbols("WhiteboardLayer/applyBoardCursor")
   */
  applyBoardCursor(cursor) {
    const board = this.getBoardElement();
    if (board) {
      this._applyElementStyles(board, {
        cursor
      });
    }
    // Also set cursor on layer element (layer is sibling of board, not child)
    if (this.element) {
      this._applyElementStyles(this.element, {
        cursor
      });
    }
  }

  /**
   * Set passthrough mode - layer becomes transparent and non-interactive
   * Used when holding the passthrough hotkey to interact with Foundry VTT underneath
   * @param {boolean} enabled - Whether passthrough mode is enabled
   */
  setPassthroughMode(enabled) {
    if (!this.element) return;
    
    // Inject CSS rule once for passthrough mode
    if (!this._passthroughStyleInjected) {
      const style = document.createElement('style');
      style.textContent = `
        .wbe-passthrough-mode,
        .wbe-passthrough-mode * {
          pointer-events: none !important;
        }
      `;
      document.head.appendChild(style);
      this._passthroughStyleInjected = true;
    }
    
    if (enabled) {
      this.element.classList.add('wbe-passthrough-mode');
      this.element.style.opacity = '0.2';
      // Also hide selection overlay
      if (this._selectionOverlay) {
        this._selectionOverlay.style.display = 'none';
      }
    } else {
      this.element.classList.remove('wbe-passthrough-mode');
      this.element.style.opacity = '';
      // Restore selection overlay if object is selected
      if (this._selectionOverlay && this._selectionOverlaySelectedId) {
        this._selectionOverlay.style.display = '';
        this.updateSelectionOverlay();
      }
    }
  }

  /**
   * Apply styles to the element (public wrapper for _applyElementStyles)
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/applyElementStyles")
   */
  applyElementStyles(element, styles) {
    this._applyElementStyles(element, styles);
  }

  /**
   * Set pointer-events for all objects (bulk operation)
   * Tools can find all usages via find_referencing_symbols("WhiteboardLayer/setAllObjectsPointerEvents")
   */
  setAllObjectsPointerEvents(enabled) {
    if (!this.element) return;
    const val = enabled ? 'auto' : 'none';
    // Unification: disable pointer-events on containers AND click-target elements
    // This allows pan and zoom to work through all objects (texts, images, and custom types)
    const containers = this.element.querySelectorAll(Whiteboard.getAllContainerSelectors());
    containers.forEach(el => {
      this._applyElementStyles(el, {
        pointerEvents: val
      });
      // Also disable click-target elements (they can block events even if the container has pointer-events: none)
      const clickTarget = el.querySelector('[class*="-click-target"]');
      if (clickTarget) {
        this._applyElementStyles(clickTarget, {
          pointerEvents: val
        });
      }
    });
  }

  // ========== SELECTION OVERLAY ==========
  // Renders selection border AND resize handle ABOVE all objects (z-index: 999)
  // Similar to mass-selection bounding box but for single object
  // DRY: Both selection border and gizmo in one SVG layer

  /**
   * Show selection overlay for object (SVG-based for crisp rendering)
   * Includes: selection border (rect) + resize handle (circle)
   * @param {string} objectId - ID of selected object
   */
  showSelectionOverlay(objectId) {
    if (!this.element) return;
    
    // Create SVG overlay if not exists
    if (!this._selectionOverlay) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'wbe-selection-overlay');
      svg.style.cssText = `
        position: absolute;
        pointer-events: none;
        z-index: 999;
        display: none;
        overflow: visible;
      `;
      
      // Selection border (rect) - always rectangular for all objects
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '0');
      rect.setAttribute('y', '0');
      rect.setAttribute('stroke', '#1c86ff');
      rect.setAttribute('stroke-width', '1');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('vector-effect', 'non-scaling-stroke');
      
      // Scale handle (circle) - SVG gizmo for proportional scale resize
      // DRY: Unified gizmo in overlay layer instead of per-object DOM elements
      const scaleHandle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      scaleHandle.setAttribute('class', 'wbe-selection-overlay-handle wbe-scale-handle');
      scaleHandle.setAttribute('r', '6');
      scaleHandle.setAttribute('fill', '#4a9eff');
      scaleHandle.setAttribute('stroke', 'white');
      scaleHandle.setAttribute('stroke-width', '2');
      scaleHandle.setAttribute('cursor', 'nwse-resize');
      scaleHandle.style.pointerEvents = 'auto';
      
      // Stretch handles (squares) - for width/height resize
      // Created once, visibility controlled by object capabilities
      const stretchHandles = {};
      const stretchDirs = [
        { name: 'left', cursor: 'ew-resize' },
        { name: 'right', cursor: 'ew-resize' },
        { name: 'top', cursor: 'ns-resize' },
        { name: 'bottom', cursor: 'ns-resize' }
      ];
      
      // Add rect FIRST (lowest z-order in SVG)
      svg.appendChild(rect);
      
      // Add stretch handles AFTER rect (above selection border)
      stretchDirs.forEach(({ name, cursor }) => {
        const h = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        h.setAttribute('class', `wbe-selection-overlay-handle wbe-stretch-handle wbe-stretch-${name}`);
        h.setAttribute('width', '8');
        h.setAttribute('height', '8');
        h.setAttribute('fill', '#4a9eff');
        h.setAttribute('stroke', 'white');
        h.setAttribute('stroke-width', '1.5');
        h.setAttribute('cursor', cursor);
        h.setAttribute('data-stretch-direction', name);
        h.style.pointerEvents = 'auto';
        h.style.display = 'none'; // Hidden by default, shown based on capabilities
        svg.appendChild(h);
        stretchHandles[name] = h;
      });
      
      // Add scale handle LAST (highest z-order)
      svg.appendChild(scaleHandle);
      this.element.appendChild(svg);
      this._selectionOverlay = svg;
      this._selectionOverlayRect = rect;
      this._selectionOverlayHandle = scaleHandle; // Keep for backward compatibility
      this._stretchHandles = stretchHandles;
    }
    
    this._selectionOverlaySelectedId = objectId;
    this._observeSelectedSize(objectId);
    this.updateSelectionOverlay();
  }

  /**
   * Keep the selection overlay in step with the selected object's size. Content-sized objects
   * change size without a registry change that would refresh the overlay: a Fate card entering
   * or leaving edit mode, a portrait that finishes loading, a text growing as it is typed.
   * Before this, the overlay kept the previous size until the next unrelated refresh.
   * @param {string} objectId
   */
  _observeSelectedSize(objectId) {
    this._selectionResizeObserver?.disconnect();
    this._selectionResizeObserver = null;
    const container = this.getObjectContainer(objectId);
    if (!container || typeof ResizeObserver === 'undefined') return;
    this._selectionResizeObserver = new ResizeObserver(() => {
      if (this._selectionOverlaySelectedId === objectId) this.updateSelectionOverlay();
    });
    this._selectionResizeObserver.observe(container);
  }

  /**
   * Update selection overlay position based on selected object
   * @param {number} [overrideScale] - Optional scale override (used during scale resize when Registry not yet updated)
   */
  updateSelectionOverlay(overrideScale) {
    if (!this._selectionOverlay || !this._selectionOverlaySelectedId) return;
    
    const container = this.getObjectContainer(this._selectionOverlaySelectedId);
    if (!container) {
      this.hideSelectionOverlay();
      return;
    }
    
    const obj = this.registry.get(this._selectionOverlaySelectedId);
    if (!obj) {
      this.hideSelectionOverlay();
      return;
    }
    
    // Get container position (already in layer coordinates)
    const x = parseFloat(container.style.left) || 0;
    const y = parseFloat(container.style.top) || 0;
    
    // OPTIMIZATION: During drag, only update position (dimensions don't change)
    // This avoids expensive offsetWidth/offsetHeight reflow on every mousemove
    const isDragging = this._interactionManager?.isDragging(this._selectionOverlaySelectedId);
    if (isDragging && this._selectionOverlay.style.width) {
      // Just update position - dimensions are cached from before drag
      // Use cached overlay dimensions to calculate center-aligned position
      const overlayWidth = parseFloat(this._selectionOverlay.style.width) || 0;
      const overlayHeight = parseFloat(this._selectionOverlay.style.height) || 0;
      // CRITICAL: For text with auto-width, container.style.width may be empty - use offsetWidth as fallback
      const containerWidth = parseFloat(container.style.width) || container.offsetWidth || 0;
      const containerHeight = parseFloat(container.style.height) || container.offsetHeight || 0;
      
      // CRITICAL: For transformOrigin: center, the visual center is at (x + baseWidth/2, y + baseHeight/2)
      // NOT at (x + scaledWidth/2) - because transform scales around the BASE center
      const containerCenterX = x + containerWidth / 2;
      const containerCenterY = y + containerHeight / 2;
      this._selectionOverlay.style.left = `${containerCenterX - overlayWidth / 2}px`;
      this._selectionOverlay.style.top = `${containerCenterY - overlayHeight / 2}px`;
      return;
    }
    
    // Get base dimensions and apply scale
    // Container may use transform: scale() so we need to account for it
    const baseWidth = parseFloat(container.style.width) || container.offsetWidth;
    const baseHeight = parseFloat(container.style.height) || container.offsetHeight;
    // Use override scale if provided (during scale resize), otherwise from Registry
    const scale = overrideScale !== undefined ? overrideScale : (obj.scale !== undefined ? obj.scale : 1);
    
    // For objects using transform: scale(), multiply dimensions by scale
    // For images, dimensions are already scaled via width/height style
    let width, height;
    
    // Types that use transform: scale() for scaling
    const usesTransformScale = obj.usesTransformScale?.() ?? (obj.type === 'text');
    
    if (usesTransformScale) {
      width = baseWidth * scale;
      height = baseHeight * scale;
    } else {
      // Images (all mask types): container dimensions are already correct
      // For circle mask: container is sized to circle diameter
      // For rect mask: container is sized to visible area
      width = baseWidth;
      height = baseHeight;
    }
    
    // Account for borderWidth - selection overlay should be OUTSIDE permanent border
    // For transform:scale() types (text): border is scaled, need to add it
    // For images: border is drawn OUTSIDE container, need to add it
    const borderWidth = obj.borderWidth || 0;
    const borderPadding = usesTransformScale ? borderWidth * scale : borderWidth;
    
    // Fixed 1px padding around selection overlay (in world coordinates, independent of canvas scale)
    const SELECTION_PADDING = 0;
    
    // Calculate final dimensions (no rounding needed for SVG - it handles subpixels well)
    const finalWidth = width + 2 * borderPadding + 2 * SELECTION_PADDING;
    const finalHeight = height + 2 * borderPadding + 2 * SELECTION_PADDING;
    
    // CRITICAL: Position overlay so its CENTER matches container's visual CENTER
    // For transformOrigin: center, the visual center is at (x + baseWidth/2, y + baseHeight/2)
    // NOT at (x + scaledWidth/2) - because transform scales around the BASE center
    const containerCenterX = x + baseWidth / 2;
    const containerCenterY = y + baseHeight / 2;
    const left = containerCenterX - finalWidth / 2;
    const top = containerCenterY - finalHeight / 2;
    
    // Position SVG overlay
    this._selectionOverlay.style.left = `${left}px`;
    this._selectionOverlay.style.top = `${top}px`;
    this._selectionOverlay.style.width = `${finalWidth}px`;
    this._selectionOverlay.style.height = `${finalHeight}px`;
    this._selectionOverlay.setAttribute('viewBox', `0 0 ${finalWidth} ${finalHeight}`);
    
    // Apply rotation to match object rotation
    const rotation = obj.rotation || 0;
    this._selectionOverlay.style.transform = rotation !== 0 ? `rotate(${rotation}deg)` : '';
    this._selectionOverlay.style.transformOrigin = 'center';
    
    // Update rect dimensions (selection overlay is always rectangular)
    // Hide selection rect in crop mode - purple crop border is shown instead
    const showSelectionRect = !obj.isCropping;
    this._selectionOverlayRect.style.display = showSelectionRect ? 'block' : 'none';
    
    if (showSelectionRect) {
      this._selectionOverlayRect.setAttribute('x', '0.5');
      this._selectionOverlayRect.setAttribute('y', '0.5');
      this._selectionOverlayRect.setAttribute('width', `${finalWidth - 1}`);
      this._selectionOverlayRect.setAttribute('height', `${finalHeight - 1}`);
    }
    
    // Update scale handle position (bottom-right corner with offset)
    // Handle is positioned at corner + small offset for better UX
    const canvasScale = getCanvasScale();
    if (this._selectionOverlayHandle) {
      const handleOffset = 4; // Offset from corner (same as old RESIZE_HANDLE_OFFSET)
      const handleX = finalWidth + handleOffset;
      const handleY = finalHeight + handleOffset;
      this._selectionOverlayHandle.setAttribute('cx', `${handleX}`);
      this._selectionOverlayHandle.setAttribute('cy', `${handleY}`);
      // Compensate for canvas zoom so handle stays same visual size
      // Base radius is 6, divide by canvasScale to keep constant screen size
      const compensatedRadius = 6 / canvasScale;
      const compensatedStroke = 2 / canvasScale;
      this._selectionOverlayHandle.setAttribute('r', `${compensatedRadius}`);
      this._selectionOverlayHandle.setAttribute('stroke-width', `${compensatedStroke}`);
      
      // Show/hide handle based on object state (frozen objects cannot be scaled)
      const isFrozen = obj.isFrozen?.() ?? false;
      const caps = obj.getCapabilities?.() || {};
      const showHandle = !isFrozen && !obj.isCropping && caps.scalable !== false;
      this._selectionOverlayHandle.style.display = showHandle ? 'block' : 'none';
    }
    
    // Update stretch handles position and visibility
    if (this._stretchHandles) {
      const isFrozen = obj.isFrozen?.() ?? false;
      const caps = obj.getCapabilities?.() || {};
      const showStretchX = !isFrozen && !obj.isCropping && caps.stretchX === true;
      const showStretchY = !isFrozen && !obj.isCropping && caps.stretchY === true;
      
      // Compensate handle size for canvas zoom
      const handleSize = 8 / canvasScale;
      const handleStroke = 1.5 / canvasScale;
      
      // Left handle (center of left edge)
      const leftH = this._stretchHandles.left;
      leftH.setAttribute('x', `${-handleSize / 2}`);
      leftH.setAttribute('y', `${finalHeight / 2 - handleSize / 2}`);
      leftH.setAttribute('width', `${handleSize}`);
      leftH.setAttribute('height', `${handleSize}`);
      leftH.setAttribute('stroke-width', `${handleStroke}`);
      leftH.style.display = showStretchX ? 'block' : 'none';
      
      // Right handle (center of right edge)
      const rightH = this._stretchHandles.right;
      rightH.setAttribute('x', `${finalWidth - handleSize / 2}`);
      rightH.setAttribute('y', `${finalHeight / 2 - handleSize / 2}`);
      rightH.setAttribute('width', `${handleSize}`);
      rightH.setAttribute('height', `${handleSize}`);
      rightH.setAttribute('stroke-width', `${handleStroke}`);
      rightH.style.display = showStretchX ? 'block' : 'none';
      
      // Top handle (center of top edge)
      const topH = this._stretchHandles.top;
      topH.setAttribute('x', `${finalWidth / 2 - handleSize / 2}`);
      topH.setAttribute('y', `${-handleSize / 2}`);
      topH.setAttribute('width', `${handleSize}`);
      topH.setAttribute('height', `${handleSize}`);
      topH.setAttribute('stroke-width', `${handleStroke}`);
      topH.style.display = showStretchY ? 'block' : 'none';
      
      // Bottom handle (center of bottom edge)
      const bottomH = this._stretchHandles.bottom;
      bottomH.setAttribute('x', `${finalWidth / 2 - handleSize / 2}`);
      bottomH.setAttribute('y', `${finalHeight - handleSize / 2}`);
      bottomH.setAttribute('width', `${handleSize}`);
      bottomH.setAttribute('height', `${handleSize}`);
      bottomH.setAttribute('stroke-width', `${handleStroke}`);
      bottomH.style.display = showStretchY ? 'block' : 'none';
    }
    
    this._selectionOverlay.style.display = 'block';
  }

  /**
   * Hide selection overlay
   */
  hideSelectionOverlay() {
    if (this._selectionOverlay) {
      this._selectionOverlay.style.display = 'none';
    }
    this._selectionOverlaySelectedId = null;
    this._selectionResizeObserver?.disconnect();
    this._selectionResizeObserver = null;
  }

  // ========== MASS SELECTION OVERLAYS ==========
  // SVG overlays for mass-selected objects (no resize handles, just borders)
  
  /**
   * Show mass selection overlays for multiple objects
   * @param {Set<string>} objectIds - Set of object IDs to show overlays for
   */
  showMassSelectionOverlays(objectIds) {
    if (!this.element) return;
    
    // Create container SVG if not exists
    if (!this._massSelectionOverlay) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'wbe-mass-selection-overlay');
      svg.style.cssText = `
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 998;
        overflow: visible;
      `;
      this.element.appendChild(svg);
      this._massSelectionOverlay = svg;
      this._massSelectionRects = new Map(); // objectId -> rect element
    }
    
    // Remove rects for objects no longer selected
    for (const [id, rect] of this._massSelectionRects) {
      if (!objectIds.has(id)) {
        rect.remove();
        this._massSelectionRects.delete(id);
      }
    }
    
    // Add/update rects for selected objects
    for (const id of objectIds) {
      if (!this._massSelectionRects.has(id)) {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('stroke', '#1c86ff');
        rect.setAttribute('stroke-width', '1');
        rect.setAttribute('fill', 'none');
        rect.setAttribute('vector-effect', 'non-scaling-stroke');
        rect.dataset.objectId = id;
        this._massSelectionOverlay.appendChild(rect);
        this._massSelectionRects.set(id, rect);
      }
    }
    
    this.updateMassSelectionOverlays();
    this._massSelectionOverlay.style.display = 'block';
  }
  
  /**
   * Update positions of all mass selection overlays
   * Uses same logic as updateSelectionOverlay for single selection
   */
  updateMassSelectionOverlays() {
    if (!this._massSelectionOverlay || !this._massSelectionRects) return;
    
    for (const [id, rect] of this._massSelectionRects) {
      const container = this.getObjectContainer(id);
      const obj = this.registry.get(id);
      if (!container || !obj) {
        rect.style.display = 'none';
        continue;
      }
      
      // Same logic as updateSelectionOverlay - container.style.left/top are in layer coordinates
      const x = parseFloat(container.style.left) || 0;
      const y = parseFloat(container.style.top) || 0;
      
      // Get dimensions - same logic as updateSelectionOverlay
      const baseWidth = parseFloat(container.style.width) || container.offsetWidth;
      const baseHeight = parseFloat(container.style.height) || container.offsetHeight;
      // Read scale from DOM transform (more accurate during operations)
      const transformMatch = container.style.transform?.match(/scale\(([^)]+)\)/);
      const scale = transformMatch ? parseFloat(transformMatch[1]) : (obj.scale !== undefined ? obj.scale : 1);
      
      // Types that use transform: scale() for scaling
      const usesTransformScale = obj.usesTransformScale?.() ?? (obj.type === 'text');
      
      let width, height;
      if (usesTransformScale) {
        // Text uses transform: scale()
        width = baseWidth * scale;
        height = baseHeight * scale;
      } else {
        // Images: container dimensions are already correct
        width = baseWidth;
        height = baseHeight;
      }
      
      // Account for border
      const borderWidth = obj.borderWidth || 0;
      const scaledBorderWidth = usesTransformScale ? borderWidth * scale : borderWidth;
      
      const finalWidth = width + 2 * scaledBorderWidth;
      const finalHeight = height + 2 * scaledBorderWidth;
      
      // CRITICAL: Position overlay so its CENTER matches container's visual CENTER
      // For transformOrigin: center, the visual center is at (x + baseWidth/2, y + baseHeight/2)
      const containerCenterX = x + baseWidth / 2;
      const containerCenterY = y + baseHeight / 2;
      const left = containerCenterX - finalWidth / 2;
      const top = containerCenterY - finalHeight / 2;
      
      rect.setAttribute('x', `${left}`);
      rect.setAttribute('y', `${top}`);
      rect.setAttribute('width', `${finalWidth}`);
      rect.setAttribute('height', `${finalHeight}`);
      
      // Apply rotation to match object rotation
      const rotation = obj.rotation || 0;
      if (rotation !== 0) {
        // SVG transform rotates around center of the rect
        const centerX = left + finalWidth / 2;
        const centerY = top + finalHeight / 2;
        rect.setAttribute('transform', `rotate(${rotation} ${centerX} ${centerY})`);
      } else {
        rect.removeAttribute('transform');
      }
      
      rect.style.display = 'block';
    }
  }
  
  /**
   * Hide all mass selection overlays
   */
  hideMassSelectionOverlays() {
    if (this._massSelectionOverlay) {
      this._massSelectionOverlay.style.display = 'none';
    }
    if (this._massSelectionRects) {
      for (const rect of this._massSelectionRects.values()) {
        rect.remove();
      }
      this._massSelectionRects.clear();
    }
  }

  init() {
    // Store bound callbacks for cleanup
    this._hookCallbacks.canvasReady = async () => {
      // Hide "no scene" panel when scene becomes active
      this._hideNoScenePanel();
      
      this._createLayer();
      this._startContinuousSync();
      
      // Load objects for the new scene (only if not first load - that's handled by Whiteboard.init)
      if (this._hasLoadedInitialScene && window.Whiteboard?.persistence) {
        await window.Whiteboard.persistence.loadAll();
      }
      this._hasLoadedInitialScene = true;
    };
    this._hookCallbacks.canvasTearDown = () => {
      this._stopContinuousSync();

      // Release every authoritative lock this client holds, and clear local edit/crop
      // runtime state, BEFORE the registry (and its objects) are torn down below.
      // Otherwise the requester-side renew heartbeat (lock-manager.mjs _onGranted's
      // setInterval) keeps running across the scene switch and, since the GM is both
      // requester and sole arbiter, keeps re-granting the lock to itself in the
      // arbiter's own table forever - it never reaches its TTL/reap sweep. Mirrors the
      // isHeldBySelf-based release already used on the GM-hide path (~4476-4482
      // ish, drifts with edits) instead of relying on _endEditText/_deselect, whose
      // DOM/registry lookups no longer resolve once the scene has torn down.
      const lockManager = this._interactionManager?.socketController?.lockManager;
      if (lockManager?.heldObjectIds) {
        for (const heldId of lockManager.heldObjectIds()) {
          lockManager.releaseLock(heldId);
        }
      }
      if (this._interactionManager) {
        this._interactionManager.editingId = null;
      }
      // Exit crop state: drop stale handle-DOM references for the outgoing scene so a
      // later canvasPan doesn't try to reposition handles whose containers are gone.
      this._cropHandles.clear();

      // Clear registry WITHOUT socket events (data is already saved in scene flags)
      // This prevents old scene objects from appearing on new scene
      this._clearRegistryForSceneChange();
      // Review finding 7 (3rd bullet): pending-type queue entries are per-id snapshots with no
      // scene of their own (see `PersistenceController.clearAllPending`'s doc comment) - drop
      // them here too, or a pending entry queued on the outgoing scene would still be sitting
      // around to load onto the incoming one once its type registers.
      window.Whiteboard?.persistence?.clearAllPending();

      this._destroyLayer();
    };
    Hooks.on("canvasReady", this._hookCallbacks.canvasReady);
    Hooks.on("canvasTearDown", this._hookCallbacks.canvasTearDown);

    // Crop handles counter-scale by 1/canvasScale to keep a constant on-screen size;
    // recompute them on pan/zoom, otherwise they grow and shrink with the camera.
    // Deferred one frame: getCanvasScale() reads stage.worldTransform, which PIXI updates on render.
    this._hookCallbacks.canvasPanCrop = () => {
      if (!this._cropHandles.size) return;
      requestAnimationFrame(() => {
        for (const imageId of this._cropHandles.keys()) this.updateCropHandlesPosition(imageId);
      });
    };
    Hooks.on("canvasPan", this._hookCallbacks.canvasPanCrop);

    // Fallback: ensure layer exists when canvas is ready
    // This handles edge cases like scene deletion where canvasReady might not fire
    this._hookCallbacks.renderSceneNavigation = () => {
      if (canvas?.ready && !this.element) {
        console.log('[WBE Layer] Fallback: recreating layer after scene navigation');
        this._hideNoScenePanel();
        this._createLayer();
        this._startContinuousSync();
        if (window.Whiteboard?.persistence) {
          window.Whiteboard.persistence.loadAll();
        }
      }
    };
    Hooks.on("renderSceneNavigation", this._hookCallbacks.renderSceneNavigation);
    
    // Handle scene deletion - auto-activate another scene if current is deleted
    this._hookCallbacks.deleteScene = (scene) => {
      // Check if deleted scene was the active one and there are other scenes
      if (canvas?.scene?.id === scene.id && game.scenes.size > 0) {
        const remainingScene = game.scenes.find(s => s.id !== scene.id);
        if (remainingScene) {
          console.log(`[WBE] Active scene deleted, auto-activating: ${remainingScene.name}`);
          // Small delay to let Foundry finish cleanup
          setTimeout(async () => {
            // activate() sets scene.active = true, view() loads the canvas
            await remainingScene.activate();
            remainingScene.view();
          }, 100);
        }
      } else if (game.scenes.size === 0) {
        // No scenes left - show notification and panel
        ui.notifications?.warn('Whiteboard Experience: No scenes available. Create a scene to continue.');
        this._showNoScenePanel();
      }
    };
    Hooks.on("deleteScene", this._hookCallbacks.deleteScene);
    
    if (canvas.ready) {
      this._createLayer();
      this._startContinuousSync();
      // Mark initial scene as loaded (Whiteboard.init will call persistence.loadAll)
      this._hasLoadedInitialScene = true;
    } else if (!canvas.scene && game.scenes.size > 0) {
      // No active scene but scenes exist - auto-activate first one
      const firstScene = game.scenes.contents[0];
      if (firstScene) {
        console.log(`[WBE] No active scene on startup, auto-activating: ${firstScene.name}`);
        ui.notifications?.info(`Whiteboard Experience: Auto-activating scene "${firstScene.name}"`);
        // Small delay to ensure Foundry is ready
        setTimeout(async () => {
          // activate() sets scene.active = true, view() loads the canvas
          await firstScene.activate();
          firstScene.view();
        }, 500);
      }
    } else if (!canvas.scene && game.scenes.size === 0) {
      // No scenes at all
      ui.notifications?.warn('Whiteboard Experience: No scenes available. Create a scene to start.');
      this._showNoScenePanel();
    }
  }
  
  /**
   * Show "no scene" notification and overlay panel
   */
  /**
   * Show "no scene" notification and overlay panel
   */
  _showNoSceneNotification() {
    // Use Foundry's built-in notification system
    ui.notifications?.info('Whiteboard Experience: Please select a scene to start drawing.');
    
    // Also show overlay panel on the board
    this._showNoScenePanel();
  }
  
  /**
   * Show overlay panel when no scene is active
   */
  _showNoScenePanel() {
    // Don't create duplicate
    if (document.getElementById('wbe-no-scene-panel')) return;
    
    const board = document.getElementById('board');
    if (!board) return;
    
    const panel = document.createElement('div');
    panel.id = 'wbe-no-scene-panel';
    panel.innerHTML = `
      <div class="wbe-no-scene-icon">🎨</div>
      <div class="wbe-no-scene-title">Please select a scene</div>
      <div class="wbe-no-scene-subtitle">Activate a scene from the navigation bar to start drawing</div>
    `;
    
    // Inline styles for the panel
    Object.assign(panel.style, {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'rgba(30, 30, 40, 0.95)',
      border: '2px solid rgba(100, 100, 120, 0.5)',
      borderRadius: '12px',
      padding: '40px 60px',
      textAlign: 'center',
      zIndex: '10000',
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
      backdropFilter: 'blur(8px)',
      color: '#e0e0e0',
      fontFamily: 'var(--font-primary, "Signika", sans-serif)'
    });
    
    // Style the icon
    const icon = panel.querySelector('.wbe-no-scene-icon');
    Object.assign(icon.style, {
      fontSize: '48px',
      marginBottom: '16px'
    });
    
    // Style the title
    const title = panel.querySelector('.wbe-no-scene-title');
    Object.assign(title.style, {
      fontSize: '24px',
      fontWeight: '600',
      marginBottom: '8px',
      color: '#ffffff'
    });
    
    // Style the subtitle
    const subtitle = panel.querySelector('.wbe-no-scene-subtitle');
    Object.assign(subtitle.style, {
      fontSize: '14px',
      color: '#a0a0a0'
    });
    
    document.body.appendChild(panel);
  }
  
  /**
   * Hide no-scene panel
   */
  _hideNoScenePanel() {
    const panel = document.getElementById('wbe-no-scene-panel');
    if (panel) panel.remove();
  }
  
  /**
   * Clear registry when switching scenes
   * Does NOT emit socket events - just clears local state
   * Data is already persisted in scene flags
   */
  _clearRegistryForSceneChange() {
    if (!this.registry) return;
    
    const count = this.registry.objects.size;
    if (count === 0) return;
    
    // Clear all objects from registry without triggering socket events
    // Use 'sceneChange' source to distinguish from normal deletions
    const allIds = this.registry.getAllIds();
    allIds.forEach(id => {
      // Remove from registry map directly to avoid socket notifications
      this.registry.objects.delete(id);
      this.registry.zIndexModel.remove(id);
    });
    
    // Clear z-index model
    this.registry.zIndexModel.clear();
    
    console.log(`[WBE Layer] Cleared ${count} objects for scene change`);
  }
  _createLayer() {
    if (document.getElementById(LAYER_ID)) return;
    const board = document.getElementById("board");
    if (!board) return;
    this.element = document.createElement("div");
    this.element.id = LAYER_ID;
    // playersCanEdit: the layer is rebuilt on scene change - re-apply the lock to the new element
    // through the one function that owns that state (it is null-safe before init completes).
    applyBoardAccess();
    // Initial styles - will be synced by _sync()
    // CRITICAL: isolation: isolate creates stacking context, allowing unlimited objects
    // with z-index 0, 1, 2... inside layer, while layer itself has z-index 45
    // (between FoundryVTT app: 30 and UI: 60)
    this.element.style.cssText = `
            position: fixed;
            pointer-events: none;
            z-index: 29;
            transform-origin: 0 0;
            overflow: visible;
            isolation: isolate;
        `;
    // WBE layer is above canvas (z-index: 0) but below UI elements
    // Foundry drawings/tokens are inside PIXI canvas, not DOM - can't interleave
    board.parentElement.insertBefore(this.element, board.nextSibling);
    
    // Initialize global styles for whiteboard (text mode cursor, etc.)
    this._initializeGlobalStyles();
    
    this._sync();
    this._renderAll(); // Initial render of anything in registry
  }
  
  /**
   * Initialize global CSS styles for whiteboard features
   */
  _initializeGlobalStyles() {
    if (document.getElementById('wbe-global-styles')) return;
    const style = document.createElement('style');
    style.id = 'wbe-global-styles';
    style.textContent = `
      /* Smooth image downscaling. Only "auto": Chrome ignores "smooth" and reads
         "-webkit-optimize-contrast" as nearest-neighbour, which made big images shrunk on the
         board look jagged, worst after a reload (owner report 2026-10-11). */
      .wbe-canvas-image {
        image-rendering: auto;
      }

      /* Empty text placeholder (wbe-text-corner-font-size, design D8): in the text's own font and
         size, takes layout width so an empty box is as wide as the placeholder, never content.
         After the content so the caret stays at the start; the empty line's <br> is hidden. */
      .${TEXT_EMPTY_CLASS}::after {
        content: "Type something";
        color: rgba(128, 128, 128, 0.85);
        pointer-events: none;
      }
      .${TEXT_EMPTY_CLASS} br {
        display: none;
      }
      
      /* Text mode cursor - must override all child elements including inline styles */
      /* Apply to both board AND whiteboard layer (layer is sibling of board, not child) */
      #board.wbe-text-mode,
      #board.wbe-text-mode *,
      #${LAYER_ID}.wbe-text-mode,
      #${LAYER_ID}.wbe-text-mode *,
      #${LAYER_ID}.wbe-text-mode .wbe-text-container,
      #${LAYER_ID}.wbe-text-mode .wbe-image-container,
      #${LAYER_ID}.wbe-text-mode .wbe-canvas-text,
      #${LAYER_ID}.wbe-text-mode .wbe-canvas-image,
      #${LAYER_ID}.wbe-text-mode [style*="cursor"] {
        cursor: text !important;
      }
      
      /* WBE Mass Selection tool icon with text overlay */
      [data-tool="wbeMassSelection"]::after {
        content: "wbe";
        position: absolute;
        font-size: 8px;
        font-weight: normal;
        color: #fff;
        bottom: -2px;
        right: 2px;
        line-height: 1;
        pointer-events: none;
      }
      [data-tool="wbeMassSelection"] {
        position: relative;
      }
      
      /* playersCanEdit: a locked-out player's layer is display-only. Every descendant
         too, because pointer-events: none on a parent does not stop a child that sets its
         own 'auto' (every object container does). Same rule as .wbe-passthrough-mode, minus
         the opacity - the board stays fully visible. */
      #${LAYER_ID}.wbe-read-only,
      #${LAYER_ID}.wbe-read-only * {
        pointer-events: none !important;
      }

      /* Hidden Objects - GM-only visibility (reduced opacity + dashed outline) */
      .wbe-object-hidden {
        opacity: 0.5 !important;
        outline: 2px dashed rgba(255, 100, 100, 0.6) !important;
        outline-offset: 2px;
      }
      
      /* Hidden indicator icon (positioned in top-right corner, like freeze is on left) */
      .wbe-hidden-indicator {
        position: absolute;
        top: -20px;
        right: -5px;
        width: 20px;
        height: 20px;
        background: rgba(255, 100, 100, 0.85);
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        color: white;
        pointer-events: none;
        z-index: 1000;
        box-shadow: 0 1px 3px rgba(0,0,0,0.3);
      }
      
      /* Hide button in panels (GM only) */
      .wbe-hide-btn {
        all: unset;
        width: 28px;
        height: 28px;
        border-radius: 6px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f5f5f5;
        border: 1px solid #ddd;
        transition: background 0.15s, border-color 0.15s;
      }
      .wbe-hide-btn:hover {
        background: #eee;
        border-color: #ccc;
      }
      .wbe-hide-btn.wbe-hidden-active {
        background: rgba(255, 100, 100, 0.15);
        border-color: rgba(255, 100, 100, 0.4);
      }
      .wbe-hide-btn i {
        font-size: 12px;
        color: #666;
      }
      .wbe-hide-btn.wbe-hidden-active i {
        color: rgb(200, 80, 80);
      }
    `;
    document.head.appendChild(style);
  }
  _destroyLayer() {
    // NOTE: Do NOT remove hooks here - they are needed for scene changes
    // Hooks are only removed in full cleanup (Whiteboard.destroy)

    // Stop continuous sync
    this._stopContinuousSync();

    // Remove DOM element (this also removes all child object elements)
    if (this.element) {
      this.element.remove();
      this.element = null;
    }
    
    // Clear selection overlay reference
    this._selectionOverlay = null;
    this._selectionOverlayRect = null;
    this._selectionOverlaySelectedId = null;
  }
  
  /**
   * Full cleanup - removes hooks too (called from Whiteboard.destroy)
   */
  _fullCleanup() {
    // Remove hooks
    if (this._hookCallbacks.canvasReady) {
      Hooks.off("canvasReady", this._hookCallbacks.canvasReady);
      this._hookCallbacks.canvasReady = null;
    }
    if (this._hookCallbacks.canvasTearDown) {
      Hooks.off("canvasTearDown", this._hookCallbacks.canvasTearDown);
      this._hookCallbacks.canvasTearDown = null;
    }
    if (this._hookCallbacks.canvasPanCrop) {
      Hooks.off("canvasPan", this._hookCallbacks.canvasPanCrop);
      this._hookCallbacks.canvasPanCrop = null;
    }
    if (this._hookCallbacks.renderSceneNavigation) {
      Hooks.off("renderSceneNavigation", this._hookCallbacks.renderSceneNavigation);
      this._hookCallbacks.renderSceneNavigation = null;
    }
    if (this._hookCallbacks.deleteScene) {
      Hooks.off("deleteScene", this._hookCallbacks.deleteScene);
      this._hookCallbacks.deleteScene = null;
    }
    
    this._destroyLayer();
  }
  _sync() {
    if (!this.element || !canvas.ready || !canvas.stage) return;
    const board = document.getElementById("board");
    if (!board) return;
    const boardRect = board.getBoundingClientRect();
    const transform = canvas.stage.worldTransform;
    const {
      a: scale,
      tx,
      ty
    } = transform;

    // Position layer exactly over board using fixed positioning
    // Fixed positioning ensures layer stays aligned with board even during scroll
    // Use centralized method to maintain Single Source of Truth
    this._applyElementStyles(this.element, {
      left: `${boardRect.left}px`,
      top: `${boardRect.top}px`,
      width: `${boardRect.width}px`,
      height: `${boardRect.height}px`,
      transform: `translate(${tx}px, ${ty}px) scale(${scale})`
    });
  }
  _startContinuousSync() {
    if (this._syncAnimationId) return;
    const tick = () => {
      this._sync();
      this._syncAnimationId = requestAnimationFrame(tick);
    };
    this._syncAnimationId = requestAnimationFrame(tick);
  }
  _stopContinuousSync() {
    if (this._syncAnimationId) {
      cancelAnimationFrame(this._syncAnimationId);
      this._syncAnimationId = null;
    }
  }
  _handleRegistryChange({
    id,
    type,
    data,
    changes
  }) {
    if (!this.element) {
      // Try to recover: if element exists in DOM but not in memory, restore it
      const domElement = document.getElementById(LAYER_ID);
      
      if (domElement) {
        this.element = domElement;
      } else {
        // Element doesn't exist in DOM either - create it
        this._createLayer();
      }
      
      if (!this.element) {
        console.error('[Layer] CRITICAL: Cannot render object - element still missing after all recovery attempts', { id, type });
        // Don't return - try to render anyway, object should stay in Registry
        // The object will be rendered later when element is available
      } else {
        // If element was recovered, render all objects to catch up
    if (type === 'created') {
          this._renderAll();
          return; // Already rendered via _renderAll
        }
      }
    }
    if (type === 'created') {
      if (this.element) {
      this._renderObject(data);
      }
    } else if (type === 'deleted') {
      const el = document.getElementById(id);
      if (el) el.remove();
      
      // CRITICAL: Deselect if deleted object was selected
      // This cleans up: selection overlay, panels, and interaction state
      // Handles remote deletion (via socket) where InteractionManager doesn't know about deletion
      if (this._interactionManager?.selectedId === id) {
        this._interactionManager._deselect();
      }
    } else if (type === 'updated') {
      this._updateObjectElement(id, data, changes);
      // Update selection overlay if this object is selected
      if (this._selectionOverlaySelectedId === id) {
        this.updateSelectionOverlay();
      }
      // Keep crop handles on the crop edges when a cropping image changes from outside the
      // crop drag itself (undo/redo, remote update, scale change).
      if (data?.type === 'image' && data.isCropping && this._cropHandles.has(id)) {
        this.updateCropHandlesPosition(id);
      }
      // Keep active panels in sync with object geometry after model updates (e.g. undo/redo)
      this._interactionManager?.handleRegistryObjectUpdate(id, changes);
    } else if (type === 'zIndexBatchUpdate') {
      // CRITICAL: Update ALL objects' z-index in DOM (not just changed ones)
      // With fractional indexing, moving one object shifts z-index of others
      // Uses requestAnimationFrame for batching DOM updates (like old code)
      this._syncAllZIndexes();
    }
  }

  /**
   * Batch update z-index for ALL objects using requestAnimationFrame
   * This is the ONLY place where DOM z-index should be updated in batch
   * Uses requestAnimationFrame to batch DOM updates and prevent multiple reflows
   * Based on old code approach (scripts/modules/compact-zindex-manager.mjs)
   * 
   * CRITICAL: Updates ALL objects, not just changed ones, because with fractional
   * indexing, moving one object can shift z-index of others. This ensures DOM
   * always matches the model state.
   * 
   * @returns {Promise} Promise that resolves when DOM updates are complete
   */
  _syncAllZIndexes() {
    // CRITICAL: Update ALL objects' z-index in DOM, not just changed ones
    // With fractional indexing, moving one object shifts z-index of others
    // This matches old code behavior: always update all objects for consistency
    
    // Batch all DOM updates into single reflow using requestAnimationFrame
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        // Get all objects from Registry and sort by z-index (like old code)
        const allObjects = this.registry.getAll();
        const sorted = allObjects.slice().sort((a, b) => {
          const zA = a.zIndex !== undefined ? a.zIndex : 0;
          const zB = b.zIndex !== undefined ? b.zIndex : 0;
          return zA - zB;
        });
        
        // Update all objects' z-index in DOM
        sorted.forEach(obj => {
          const container = document.getElementById(obj.id);
          if (container) {
            // CRITICAL: Update z-index from model (SSOT: model is source of truth)
            container.style.zIndex = String(obj.zIndex !== undefined ? obj.zIndex : 0);
          }
        });
        resolve();
      });
    });
  }

  _renderAll() {
    this.registry.getAll().forEach(obj => this._renderObject(obj));
  }
  _renderObject(obj) {
    // Skip rendering hidden objects for Players (GM can see them)
    const isGM = game.user?.isGM;
    if (obj.hidden && !isGM) {
      return; // Don't render for players
    }
    
    if (!this.element || document.getElementById(obj.id)) {
      return;
    }
    const el = obj.render();
    this.element.appendChild(el);

    // Polymorphic call: update click-target after rendering
    // Each object type knows how to update its click-target
    const container = document.getElementById(obj.id);
    if (container) {
      obj.updateClickTarget(container);
    }

    // CRITICAL: Sync z-index and other styles immediately after render
    // This ensures DOM matches Registry state, especially for z-index
    // Use requestAnimationFrame to ensure DOM is fully ready
    requestAnimationFrame(() => {
      // Update z-index, position, scale and rotation to match Registry (SSOT)
      this._updateObjectElement(obj.id, obj, {
        zIndex: obj.zIndex,
        x: obj.x,
        y: obj.y,
        scale: obj.scale,
        rotation: obj.rotation
      });

    // Apply outline immediately if object is selected
    if (obj.selected) {
        this._updateObjectElement(obj.id, obj, {
          selected: true
      });
    }
    
    // CRITICAL: Restore frozen state after render (for F5 refresh)
    // This ensures unfreeze icon is shown for frozen objects loaded from DB
    if (obj.isFrozen?.()) {
        this._updateObjectElement(obj.id, obj, {
          frozen: true
        });
      }
    
    // CRITICAL: Apply hidden styling after render (for objects created with hidden=true)
    // This ensures red border and eye-slash icon are shown for hidden objects (GM only)
    if (obj.hidden && game.user?.isGM) {
        this._updateObjectElement(obj.id, obj, {
          hidden: true
        });
      }
      });
  }
  /**
   * OPTIMIZATION: Update DOM directly during drag (no Registry update)
   * Used to prevent multiple Registry updates during drag operation
   */
  _updateDOMDuringDrag(objectId, newX, newY) {
    const container = document.getElementById(objectId);
    if (!container) return;

    // For images with crop, container position must account for crop offset
    const obj = this.registry.get(objectId);
    if (obj && obj.type === 'image' && obj.crop) {
      const imageElement = container.querySelector('.wbe-canvas-image');
      if (imageElement) {
        const dims = this._calculateImageVisibleDimensions(imageElement, objectId);
        // Round to prevent subpixel jittering
        container.style.left = `${Math.round(newX + (dims.left || 0))}px`;
        container.style.top = `${Math.round(newY + (dims.top || 0))}px`;
      return;
    }
    }
    
    // Default: position at newX, newY
    // Round to prevent subpixel jittering during drag
    // Final position will be saved with full precision in _endDrag
    container.style.left = `${Math.round(newX)}px`;
    container.style.top = `${Math.round(newY)}px`;
    
    // NOTE: Text resize handle is now SVG-based (selection overlay)
    // No DOM handle updates needed during drag - overlay is updated via updateSelectionOverlay()
  }

  /**
   * OPTIMIZATION: Update DOM directly during stretch resize (no Registry update)
   * Used to prevent jitter from multiple Registry updates during stretch operation
   * @param {string} objectId - Object ID
   * @param {number} newX - New X position
   * @param {number} newWidth - New width (or textWidth for texts)
   * @param {number} newY - New Y position (optional)
   * @param {number} newHeight - New height (optional)
   * @param {boolean} isText - Whether object is text
   */
  _updateDOMDuringStretch(objectId, newX, newWidth, newY, newHeight, isText, objScale = 1) {
    const container = document.getElementById(objectId);
    if (!container) return;

    // Update position - use subpixel values for smooth animation
    if (newX !== undefined) container.style.left = `${newX}px`;
    if (newY !== undefined) container.style.top = `${newY}px`;
    
    // Update size (base dimensions, before scale)
    // For texts: ensure container is never smaller than min-content (longest word)
    let finalWidth = newWidth;
    if (isText && newWidth !== undefined) {
      const textSpan = container.querySelector('.wbe-text-background-span');
      if (textSpan) {
        const minContentWidth = this._getTextMinContentWidth(textSpan);
        if (minContentWidth > newWidth) {
          finalWidth = minContentWidth;
        }
      }
    }
    
    if (finalWidth !== undefined) container.style.width = `${finalWidth}px`;
    if (newHeight !== undefined) container.style.height = `${newHeight}px`;
    
    // For texts, also update the text element width
    if (isText && finalWidth !== undefined) {
      const textElement = container.querySelector('.wbe-canvas-text');
      if (textElement) {
        textElement.style.width = `${finalWidth}px`;
      }
    }
    
    // For shapes, update SVG element
    if (!isText && (newWidth !== undefined || newHeight !== undefined)) {
      const svgElement = container.querySelector('svg');
      if (svgElement) {
        // Get current dimensions for viewBox update
        const currentWidth = newWidth !== undefined ? newWidth : parseFloat(svgElement.getAttribute('width')) || parseFloat(container.style.width) || 100;
        const currentHeight = newHeight !== undefined ? newHeight : parseFloat(svgElement.getAttribute('height')) || parseFloat(container.style.height) || 100;
        
        // Update SVG viewBox (CRITICAL: must match width/height for proper scaling)
        svgElement.setAttribute('viewBox', `0 0 ${currentWidth} ${currentHeight}`);
        
        if (newWidth !== undefined) svgElement.setAttribute('width', newWidth);
        if (newHeight !== undefined) svgElement.setAttribute('height', newHeight);
        
        // Update rect/ellipse inside SVG
        const rect = svgElement.querySelector('rect');
        if (rect) {
          if (newWidth !== undefined) rect.setAttribute('width', newWidth);
          if (newHeight !== undefined) rect.setAttribute('height', newHeight);
        }
        const ellipse = svgElement.querySelector('ellipse');
        if (ellipse) {
          if (newWidth !== undefined) {
            ellipse.setAttribute('cx', newWidth / 2);
            ellipse.setAttribute('rx', newWidth / 2);
          }
          if (newHeight !== undefined) {
            ellipse.setAttribute('cy', newHeight / 2);
            ellipse.setAttribute('ry', newHeight / 2);
          }
        }
      }
    }
    
    // Update selection overlay - use standard method which reads from DOM
    // Since we just updated container.style.width/height/left/top, updateSelectionOverlay will use correct values
    this.updateSelectionOverlay();
  }

  /**
   * Get min-content width for text (width of longest word)
   * Uses clone with display: inline-block + width: min-content
   * This preserves original inline display while measuring true minimum
   * @param {HTMLElement} textSpan - Text span element
   * @returns {number} Minimum content width in pixels
   */
  _getTextMinContentWidth(textSpan) {
    const clone = textSpan.cloneNode(true);
    Object.assign(clone.style, {
      position: 'fixed',
      visibility: 'hidden',
      top: '-9999px',
      left: '-9999px',
      display: 'inline-block',
      width: 'min-content',
      whiteSpace: 'pre-wrap'
    });
    
    document.body.appendChild(clone);
    const width = clone.getBoundingClientRect().width;
    clone.remove();
    
    return Math.ceil(width);
  }

  /**
   * OPTIMIZATION: Update DOM directly during crop drag (no Registry update)
   * Used to prevent 60+ Registry updates per second during crop operation
   * @param {string} imageId - Image ID
   * @param {Object} obj - Image object (with updated crop data applied in-memory)
   * @param {Object} cropData - { crop?, circleRadius?, circleOffset? }
   */
  _updateDOMDuringCropDrag(imageId, obj, cropData) {
    const container = this.getObjectContainer(imageId);
    const imageElement = this.getImageElement(imageId);
    if (!container || !imageElement) return;

    const scale = obj.scale || 1;
    const baseWidth = obj.baseWidth || (imageElement.naturalWidth > 0 ? imageElement.naturalWidth : 200);
    const baseHeight = obj.baseHeight || (imageElement.naturalHeight > 0 ? imageElement.naturalHeight : 200);
    const maskType = obj.maskType || 'rect';

    // Apply cropData to obj temporarily for calculations
    if (cropData.crop) obj.crop = cropData.crop;
    if (cropData.circleRadius !== undefined) obj.circleRadius = cropData.circleRadius;
    if (cropData.circleOffset) obj.circleOffset = cropData.circleOffset;

    if (maskType === 'rect' && cropData.crop) {
      // Rect crop: update container dimensions (visible area) and image position
      // CRITICAL: Calculate dims directly from cropData.crop, NOT from Registry!
      // Registry is not updated during drag (only on drag end), so we must use passed crop values
      const crop = cropData.crop;
      const visibleWidth = (baseWidth - crop.left - crop.right) * scale;
      const visibleHeight = (baseHeight - crop.top - crop.bottom) * scale;
      const cropLeftPx = crop.left * scale;
      const cropTopPx = crop.top * scale;
      
      // Round all dimensions to prevent subpixel jittering
      const roundedWidth = Math.round(visibleWidth);
      const roundedHeight = Math.round(visibleHeight);
      const roundedLeft = Math.round(cropLeftPx);
      const roundedTop = Math.round(cropTopPx);
      
      // CRITICAL: Image must stay FULL size (baseWidth * scale, baseHeight * scale)
      // Container shrinks to visible area, image is offset inside
      const fullWidth = Math.round(baseWidth * scale);
      const fullHeight = Math.round(baseHeight * scale);
      
      if (roundedWidth > 0 && roundedHeight > 0) {
        // Container = visible area size, positioned to compensate for left/top crop
        // This keeps the VISIBLE part of the image in the same screen position
        container.style.width = `${roundedWidth}px`;
        container.style.height = `${roundedHeight}px`;
        container.style.left = `${Math.round(obj.x) + roundedLeft}px`;
        container.style.top = `${Math.round(obj.y) + roundedTop}px`;
        
        // Image = FULL size, shifted negatively so the cropped portion is outside wrapper
        imageElement.style.width = `${fullWidth}px`;
        imageElement.style.height = `${fullHeight}px`;
        imageElement.style.maxWidth = `${fullWidth}px`;
        imageElement.style.maxHeight = `${fullHeight}px`;
        imageElement.style.left = `${-roundedLeft}px`;
        imageElement.style.top = `${-roundedTop}px`;
        imageElement.style.opacity = '1'; // Fully opaque for rect crop (no cropPreview needed)
        
        // Wrapper = visible area size (clips the image), always at origin
        const imageWrapper = container.querySelector('.wbe-image-wrapper');
        if (imageWrapper) {
          imageWrapper.style.width = `${roundedWidth}px`;
          imageWrapper.style.height = `${roundedHeight}px`;
          imageWrapper.style.left = '0px';
          imageWrapper.style.top = '0px';
          imageWrapper.style.overflow = 'hidden'; // Ensure clipping
        }
        
        const selectionBorder = container.querySelector('.wbe-image-selection-border');
        if (selectionBorder) {
          selectionBorder.style.width = `${roundedWidth}px`;
          selectionBorder.style.height = `${roundedHeight}px`;
          // Container is shrunk to visible area, so selectionBorder is at origin
          selectionBorder.style.left = '0px';
          selectionBorder.style.top = '0px';
        }
        
        const clickTarget = container.querySelector('.wbe-image-click-target');
        if (clickTarget) {
          clickTarget.style.width = `${roundedWidth}px`;
          clickTarget.style.height = `${roundedHeight}px`;
        }
        
      }
      
      // Update rect handles position
      // CRITICAL: Pass left: 0, top: 0 because container is already shifted by roundedLeft/roundedTop
      // Gizmos are inside container, so they don't need additional offset
      const canvasScale = getCanvasScale();
      const handles = this._cropHandles.get(imageId);
      if (handles && (handles.top || handles.right || handles.bottom || handles.left)) {
        CropGizmoManager.updateRectHandlesPosition(handles, { width: roundedWidth, height: roundedHeight, left: 0, top: 0 }, canvasScale);
      }
    } else if (maskType === 'circle') {
      // Circle crop: update clip-path and handle position
      const circleOffset = obj.circleOffset || { x: 0, y: 0 };
      const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
      const centerX = baseWidth / 2 + circleOffset.x;
      const centerY = baseHeight / 2 + circleOffset.y;
      // Round all dimensions to prevent subpixel jittering
      const scaledRadius = Math.round(circleRadius * scale);
      const scaledCenterX = Math.round(centerX * scale);
      const scaledCenterY = Math.round(centerY * scale);
      const clipPath = `circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px)`;
      
      // Update cropPreview clip-path (main image stays semi-transparent)
      const cropPreview = container.querySelector('.wbe-crop-preview');
      if (cropPreview) {
        cropPreview.style.clipPath = clipPath;
      }
      
      // Update circle overlay position
      const circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
      if (circleOverlay) {
        const diameter = scaledRadius * 2;
        circleOverlay.style.left = `${scaledCenterX - scaledRadius}px`;
        circleOverlay.style.top = `${scaledCenterY - scaledRadius}px`;
        circleOverlay.style.width = `${diameter}px`;
        circleOverlay.style.height = `${diameter}px`;
      }
      
      // Update circle resize handle position
      const canvasScale = getCanvasScale();
      const handles = this._cropHandles.get(imageId);
      if (handles && handles.circleResize) {
        const handleX = Math.round(scaledCenterX + scaledRadius * 0.707);
        const handleY = Math.round(scaledCenterY + scaledRadius * 0.707);
        const halfHandleSize = CropGizmoManager.HANDLE_SIZE / 2;
        handles.circleResize.style.left = `${handleX - halfHandleSize}px`;
        handles.circleResize.style.top = `${handleY - halfHandleSize}px`;
        // Compensate for canvas zoom
        handles.circleResize.style.transform = `scale(${1 / canvasScale})`;
      }
    }
  }

  /**
   * OPTIMIZATION: Update DOM directly during scale resize (no Registry update)
   * Used to prevent multiple Registry updates during scale resize operation
   * This is the same logic as _updateObjectElement.isScaleResizing block
   * @param {number} startDimsLeft - Starting crop left offset (to keep container stable)
   * @param {number} startDimsTop - Starting crop top offset (to keep container stable)
   */
  _updateDOMDuringScaleResize(objectId, obj, scale, newX, newY, _startDimsLeft = 0, _startDimsTop = 0) {
    const container = document.getElementById(objectId);
    if (!container) return;
    
    // Update position first (may change during scale resize for centering)
    // Round to prevent subpixel jittering
    container.style.left = `${Math.round(newX)}px`;
    container.style.top = `${Math.round(newY)}px`;
      
    // Polymorphic call: apply scale transform
    // Each object type knows how to apply its own scale transform
    obj.applyScaleTransform(container, scale);
    
    // NOTE: Old DOM resize handle (.wbe-text-resize-handle) is deprecated and hidden
    // SVG selection overlay handle is updated separately via updateSelectionOverlay()
          
    // For images, update all dimensions, borders and gizmo
          if (obj.type === 'image') {
            const imageElement = container.querySelector('.wbe-canvas-image');
            if (imageElement) {
        const maskType = obj.maskType || 'rect';
        const baseWidth = obj.baseWidth || (imageElement.naturalWidth > 0 ? imageElement.naturalWidth : 200);
        const baseHeight = obj.baseHeight || (imageElement.naturalHeight > 0 ? imageElement.naturalHeight : 200);
        
        // SPECIAL CASE: Circle mask in crop mode - container stays full size
        if (maskType === 'circle' && obj.isCropping) {
          // Round all dimensions to prevent subpixel jittering
          const fullWidth = Math.round(baseWidth * scale);
          const fullHeight = Math.round(baseHeight * scale);
          const circleOffset = obj.circleOffset || { x: 0, y: 0 };
          const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
          const centerX = baseWidth / 2 + circleOffset.x;
          const centerY = baseHeight / 2 + circleOffset.y;
          const scaledRadius = Math.round(circleRadius * scale);
          const scaledCenterX = Math.round(centerX * scale);
          const scaledCenterY = Math.round(centerY * scale);
          const clipPath = `circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px)`;
          
          // Container = full size, at newX/newY (NO dims offset!)
          container.style.width = `${fullWidth}px`;
          container.style.height = `${fullHeight}px`;
          container.style.left = `${Math.round(newX)}px`;
          container.style.top = `${Math.round(newY)}px`;
          
          // imageElement = full size, semi-transparent, no clip-path
          imageElement.style.left = '0px';
          imageElement.style.top = '0px';
          imageElement.style.opacity = '0.15';
          imageElement.style.clipPath = 'none';
          
          // cropPreview = full size, bright, with clip-path
          const cropPreview = container.querySelector('.wbe-crop-preview');
          if (cropPreview) {
            cropPreview.style.width = `${fullWidth}px`;
            cropPreview.style.height = `${fullHeight}px`;
            cropPreview.style.clipPath = clipPath;
          }
          
          // imageWrapper = full size
          const imageWrapper = container.querySelector('.wbe-image-wrapper');
          if (imageWrapper) {
            imageWrapper.style.width = `${fullWidth}px`;
            imageWrapper.style.height = `${fullHeight}px`;
          }
          
          // selectionBorder = full size (blue frame)
          const selectionBorder = container.querySelector('.wbe-image-selection-border');
          if (selectionBorder) {
            selectionBorder.style.width = `${fullWidth}px`;
            selectionBorder.style.height = `${fullHeight}px`;
          }
          
          // clickTarget = full size
          const clickTarget = container.querySelector('.wbe-image-click-target');
          if (clickTarget) {
            clickTarget.style.width = `${fullWidth}px`;
            clickTarget.style.height = `${fullHeight}px`;
          }
          
          // circleOverlay = purple border around mask
          const circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
          if (circleOverlay) {
            const diameter = scaledRadius * 2;
            circleOverlay.style.left = `${scaledCenterX - scaledRadius}px`;
            circleOverlay.style.top = `${scaledCenterY - scaledRadius}px`;
            circleOverlay.style.width = `${diameter}px`;
            circleOverlay.style.height = `${diameter}px`;
          }
          
          return; // DONE for circle crop mode
        }
        
        // NORMAL MODE: Container shrinks to visible area (dims)
        const dims = this._calculateImageVisibleDimensions(imageElement, obj.id, scale);
        // Round all dimensions to prevent subpixel jittering
        const roundedWidth = Math.round(dims.width);
        const roundedHeight = Math.round(dims.height);
        const roundedLeft = Math.round(dims.left || 0);
        const roundedTop = Math.round(dims.top || 0);
              
        if (roundedWidth > 0 && roundedHeight > 0) {
          container.style.width = `${roundedWidth}px`;
          container.style.height = `${roundedHeight}px`;
        }
              
        container.style.left = `${Math.round(newX) + roundedLeft}px`;
        container.style.top = `${Math.round(newY) + roundedTop}px`;
        
        imageElement.style.left = `${-roundedLeft}px`;
        imageElement.style.top = `${-roundedTop}px`;
        
        // Calculate border dimensions (needed for imageWrapper, permanentBorder and selectionBorder)
        // CRITICAL: borderWidth should NOT scale with image - it's a visual constant
        // borderRadius DOES scale because it's relative to image dimensions
        const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
        const baseBorderRadius = obj.borderRadius !== undefined ? obj.borderRadius : DEFAULT_BORDER_RADIUS;
        const scaledBorderRadius = Math.round(baseBorderRadius * scale);
        
        const imageWrapper = container.querySelector('.wbe-image-wrapper');
        if (imageWrapper && roundedWidth > 0 && roundedHeight > 0) {
          imageWrapper.style.width = `${roundedWidth}px`;
          imageWrapper.style.height = `${roundedHeight}px`;
          imageWrapper.style.left = `0px`;
          imageWrapper.style.top = `0px`;
          // Circle mask uses 50% border-radius, BUT NOT in crop mode (show full image)
          // CRITICAL: imageWrapper radius must be INNER radius (proportionally scaled)
          const innerRadius = calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth);
          imageWrapper.style.borderRadius = (!obj.isCropping && obj.maskType === 'circle') ? '50%' : `${innerRadius}px`;
        }
              
        // Update SVG permanentBorder
        const permanentBorder = container.querySelector('.wbe-image-permanent-border');
        if (permanentBorder) {
          const borderRgba = baseBorderWidth > 0 
            ? hexToRgba(obj.borderHex || DEFAULT_BORDER_HEX, obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY) 
            : null;
          const isCircleMask = obj.maskType === 'circle';
          this._updateSvgPermanentBorder(permanentBorder, roundedWidth, roundedHeight, baseBorderWidth, borderRgba, scaledBorderRadius, isCircleMask);
        }
              
        // selectionBorder must be OUTSIDE permanentBorder (box-shadow)
        // BUT in crop mode, permanentBorder is hidden, so no offset needed
        const selectionBorder = container.querySelector('.wbe-image-selection-border');
        if (selectionBorder && roundedWidth > 0 && roundedHeight > 0) {
          if (obj.isCropping) {
            // In crop mode: no offset
            selectionBorder.style.width = `${roundedWidth}px`;
            selectionBorder.style.height = `${roundedHeight}px`;
            selectionBorder.style.left = `0px`;
            selectionBorder.style.top = `0px`;
          } else {
            // Normal mode: expand by borderWidth (not scaled - border is visual constant)
            selectionBorder.style.width = `${roundedWidth + 2 * baseBorderWidth}px`;
            selectionBorder.style.height = `${roundedHeight + 2 * baseBorderWidth}px`;
            selectionBorder.style.left = `-${baseBorderWidth}px`;
            selectionBorder.style.top = `-${baseBorderWidth}px`;
          }
        }
              
        const clickTarget = container.querySelector('.wbe-image-click-target');
        if (clickTarget && roundedWidth > 0 && roundedHeight > 0) {
          clickTarget.style.width = `${roundedWidth}px`;
          clickTarget.style.height = `${roundedHeight}px`;
          clickTarget.style.left = `0px`;
          clickTarget.style.top = `0px`;
        }
              
        const resizeHandle = container.querySelector('.wbe-image-resize-handle');
        if (resizeHandle && obj.selected) {
          // In crop mode: no borderWidth offset (permanentBorder is hidden)
          // In normal mode: add borderWidth offset to match selectionBorder corner
          const borderOffset = obj.isCropping ? 0 : baseBorderWidth;
          resizeHandle.style.left = `${roundedWidth + RESIZE_HANDLE_OFFSET_X + borderOffset}px`;
          resizeHandle.style.top = `${roundedHeight + RESIZE_HANDLE_OFFSET_Y + borderOffset}px`;
          resizeHandle.style.transform = 'none';
          resizeHandle.style.transformOrigin = '';
        }
              
        // Update clip-path for circle mask (not in crop mode)
        if (maskType === 'circle') {
          const circleOffset = obj.circleOffset || { x: 0, y: 0 };
          const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
          const baseCenterX = baseWidth / 2 + circleOffset.x;
          const baseCenterY = baseHeight / 2 + circleOffset.y;
          const scaledRadius = Math.round(circleRadius * scale);
          const scaledCenterX = Math.round(baseCenterX * scale);
          const scaledCenterY = Math.round(baseCenterY * scale);
          const clipPath = `circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px)`;
          imageElement.style.clipPath = clipPath;
        }
      }
    }
  }

  _updateObjectElement(id, obj, changes = null) {
    let container = document.getElementById(id);
    
    // === HIDDEN OBJECTS HANDLING ===
    // Hidden objects are completely removed from Player's DOM (not just invisible)
    const isGM = game.user?.isGM;
    
    if (obj.hidden && !isGM) {
      // Player: completely remove hidden object from DOM
      if (container) {
        container.remove();
      }
      // Also remove from mass selection if selected (socket update from GM hiding object)
      if (this._interactionManager?.massSelection?.selectedIds?.has(id)) {
        this._interactionManager.massSelection.selectedIds.delete(id);
        this._interactionManager.massSelection.view?.updateIndicator(
          this._interactionManager.massSelection.selectedIds.size
        );
        this._interactionManager.massSelection._updateBoundingBox?.();
      }
      // Also clear single selection if this was the selected object (socket update
      // from GM hiding object) - mirrors the mass-selection cleanup just above,
      // since from this client's perspective a hidden object is gone just like a
      // deleted one. Cleared directly (not via _deselect(), which would call
      // registry.update() on this same still-registered-but-hidden object and
      // recursively re-enter this method through _handleRegistryChange).
      // CRITICAL: clear selectedId BEFORE the registry.update() below. registry.update()
      // re-enters this method (via _handleRegistryChange), and that re-entrant call must
      // see selectedId !== id so it returns early instead of looping. `selected` itself is
      // a UI-only field (see UI_ONLY_PROPS in _handleLocalChange) and never reaches the
      // socket, so setting it false here is safe and purely local: without it, if the GM
      // later unhides the object, _renderObject (~3922) would re-render it as selected
      // (handles/border) even though this client deselected it.
      if (this._interactionManager?.selectedId === id) {
        this._interactionManager.selectedId = null;
        this.registry.update(id, { selected: false }, 'local');
        this._interactionManager.layer?.hideSelectionOverlay?.();
        this._interactionManager._hideAllPanels?.();
        // Reset the board cursor the way _deselect() does (~15851): this is WhiteboardLayer
        // itself, so call applyBoardCursor directly rather than through interactionManager.layer.
        this.applyBoardCursor?.('');
      }
      // If the player was editing this text when the GM hid it, editing state and the
      // authoritative text lock would otherwise stay stuck forever: _endEditText (~16141)
      // returns early because getTextSpan/getObjectContainer can't find the (now-removed)
      // DOM container. Clear editingId and release the lock directly instead.
      //
      // NOTE: editingId can no longer be trusted to detect "was editing" at this point -
      // the container.remove() above, if the textSpan was focused/contentEditable, already
      // fired a synchronous native 'blur' event (see WhiteboardText's textSpan blur
      // listener, ~6225), whose handler clears editingId via _editEndCallback but does NOT
      // release the authoritative lock. So release based on isHeldBySelf (unaffected by
      // that blur side effect) rather than editingId, and clear editingId defensively in
      // case that blur didn't fire (e.g. text wasn't actually contentEditable yet).
      if (this._interactionManager?.editingId === id) {
        this._interactionManager.editingId = null;
      }
      const lockManager = this._interactionManager?.socketController?.lockManager;
      if (lockManager?.isHeldBySelf?.(id)) {
        lockManager.releaseLock(id);
      }
      return; // Don't render for players
    }
    
    // If object was just unhidden and container doesn't exist (Player side), create it
    // obj.hidden is the NEW value (already updated), so if it's false and 'hidden' was changed,
    // the object was just unhidden
    if (!container && changes && 'hidden' in changes && !obj.hidden) {
      // Object was unhidden - need to render it for Player
      this._renderObject(obj);
      container = document.getElementById(id);
    }
    
    if (!container) return;
    
    // GM: Handle hidden state styling (reduced opacity + indicator icon)
    if (changes === null || 'hidden' in changes) {
      if (obj.hidden && isGM) {
        container.classList.add('wbe-object-hidden');
        this._ensureHiddenIndicator(container);
      } else {
        container.classList.remove('wbe-object-hidden');
        this._removeHiddenIndicator(container);
      }
    }

    // Check if object can be updated - protect DOM from style changes during drag/edit/resize
    // This check must be BEFORE position update to prevent layout recalculation from changing width
    const canUpdateStyles = this._interactionManager?.canUpdateStyles(id) ?? true;
    const isDragging = this._interactionManager?.isDragging(id) || false;
    const isScaleResizing = this._interactionManager?.scaleResizeState?.id === id;
    const isStretchResizing = this._interactionManager?.stretchResizeState?.id === id;

    // CRITICAL: During drag, skip DOM update - it's already updated directly in _updateDrag
    // Registry may have stale values during drag, but DOM is current
    // Registry will be synced in _endDrag() with final position
    if (isDragging) {
      // OPTIMIZATION: DOM already updated directly in _updateDrag()
      // Skip DOM update here to prevent redundant operations
      // Registry will be synced with DOM in _endDrag()
      return;
    }

    // CRITICAL: During scale resize, skip DOM update - it's already updated directly in _updateScaleResize
    // Registry may have stale values during resize, but DOM is current
    // Registry will be synced in _endScaleResize() with final scale
    if (isScaleResizing) {
      // OPTIMIZATION: DOM already updated directly in _updateScaleResize()
      // Skip DOM update here to prevent redundant operations
      // Registry will be synced with DOM in _endScaleResize()
      return;
    }

    // CRITICAL: During stretch resize, skip DOM update - it's already updated directly in _updateStretchResize
    // Registry may have stale values during resize, but DOM is current
    // Registry will be synced in _endStretchResize() with final width/height
    if (isStretchResizing) {
      // OPTIMIZATION: DOM already updated directly in _updateStretchResize()
      // Skip DOM update here to prevent redundant operations
      // Registry will be synced with DOM in _endStretchResize()
      return;
    }

    // Update position (when not dragging)
    // Use centralized method to maintain Single Source of Truth
    if (!changes || 'x' in changes || 'y' in changes) {
      this._applyElementStyles(container, {
        left: `${obj.x}px`,
        top: `${obj.y}px`
      });
    }

    // Update z-index from model (SSOT: model is source of truth, DOM is synchronized)
    if (!changes || 'zIndex' in changes) {
      this._applyElementStyles(container, {
        zIndex: obj.zIndex !== undefined ? obj.zIndex : 0
      });
    }

    // Handle text objects
    if (obj.type === 'text') {
      // Cache DOM element once to avoid multiple queries (DRY optimization)
      const textElement = container.querySelector('.wbe-canvas-text');
      if (!textElement) return;

      // Update selection border (separate div with inverse transform to avoid scaling)
      // Container has transform: scale(), so selection border uses inverse transform
      // This keeps outline visually 1px regardless of scale
      const selectionBorder = container.querySelector('.wbe-text-selection-border');
      if (selectionBorder) {
        this._updateTextSelectionBorder(selectionBorder, obj, changes);
      }

      // Update resize handle
      // NOTE: Old DOM resize handle removed - SVG selection overlay handle is used instead

      if (!canUpdateStyles) {
        // During edit/resize: protect DOM from style changes (lock mode for DOM)
        // Only allow position updates (x/y) and textWidth sync to prevent browser auto-resize
        // This complements Registry lock mode which protects the model

        // CRITICAL: Apply textWidth from model to DOM, per width mode (text-width.mjs).
        // While editing, an auto-width text grows with what is typed.
        const isEditingText = textElement.querySelector('.wbe-text-background-span')?.contentEditable === 'true';
        applyTextWidthStyles(textElement, obj, isEditingText);

        // CRITICAL: Force sync styles from model to DOM to prevent external DOM manipulation
        // This overwrites any direct DOM changes (like from console attacks)
        // Style updates are needed during edit/resize to prevent browser auto-changes
        const textColorRgba = hexToRgba(obj.color || DEFAULT_TEXT_COLOR, obj.colorOpacity !== undefined ? obj.colorOpacity : 100);
        textElement.style.color = textColorRgba || obj.color || DEFAULT_TEXT_COLOR;
        textElement.style.fontSize = `${obj.fontSize || DEFAULT_FONT_SIZE}px`;
        textElement.style.fontFamily = obj.fontFamily || DEFAULT_FONT_FAMILY;
        textElement.style.fontWeight = obj.fontWeight || DEFAULT_FONT_WEIGHT;
        textElement.style.fontStyle = obj.fontStyle || DEFAULT_FONT_STYLE;
        textElement.style.textAlign = obj.textAlign || DEFAULT_TEXT_ALIGN;
        textElement.style.lineHeight = obj.lineHeight !== undefined ? obj.lineHeight : 1.2;

        // CRITICAL: Update scale even during resize for smooth scaling
        // Scale must be updated during resize, otherwise scaling will be jerky
        // Unification: transform on container (like images) for consistent DOM structure
        if (!changes || 'scale' in changes || 'rotation' in changes) {
          const scale = obj.scale !== undefined ? obj.scale : 1;
          const rotation = obj.rotation || 0;
          container.style.transform = `scale(${scale}) rotate(${rotation}deg)`;
          container.style.transformOrigin = 'center';
        }

        // Exit early - don't apply any other styles during edit/resize
        return;
      }

      // Normal update (not dragging/edit/resize) - apply all styles for text objects
      if (canUpdateStyles) {
        // Reuse textElement from above (already queried in text block)
        const textSpan = container.querySelector('.wbe-text-background-span');

      // CRITICAL: Update text in DOM if it has changed
      // This is necessary for text synchronization via socket (objects are created/updated remotely)
      if (!changes || 'text' in changes) {
        if (textSpan) {
          // If text contains HTML tags - use innerHTML, otherwise use textContent for security
          if (obj.text && /<[a-z][\s\S]*>/i.test(obj.text)) {
            // HTML markup detected - using innerHTML with sanitization
            textSpan.innerHTML = sanitizeHtml(obj.text);
          } else {
            // Plain text - using textContent for safety
            textSpan.textContent = obj.text || '';
          }
          syncEmptyTextClass(textSpan);
        }
      }

      // Partial updates: update ONLY the styles that changed
      // If changes = null → full update (all styles)
      // If changes = {color: ...} → update only color
      // Elegant: use field-to-style mapping instead of many ifs
      
      // Determine which fields correspond to text styles
      const textStyleFields = new Set(['color', 'colorOpacity', 'fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'textAlign', 'textWidth', 'textWidthMode', 'lineHeight', 'backgroundColor', 'backgroundColorOpacity', 'borderColor', 'borderOpacity', 'borderWidth']);
      
      // Check if changes contain at least one style field (or changes = null for full update)
      const hasStyleChanges = !changes || Object.keys(changes).some(key => textStyleFields.has(key));
      
      const allTextElementStyles = {};
      const textSpanStyles = {};
      
      if (hasStyleChanges) {
        // Update only styles present in changes (or all if changes = null)
        const shouldUpdate = (field) => !changes || field in changes;
        
        // Text width (depends only on textWidth)
        if (shouldUpdate('textWidth') || shouldUpdate('textWidthMode')) {
          Object.assign(allTextElementStyles, textWidthStyles(obj, false));
        }
        
        // Color (depends on color and colorOpacity)
        if (shouldUpdate('color') || shouldUpdate('colorOpacity')) {
          const textColorRgba = hexToRgba(obj.color || DEFAULT_TEXT_COLOR, obj.colorOpacity !== undefined ? obj.colorOpacity : 100);
          allTextElementStyles.color = textColorRgba || obj.color || DEFAULT_TEXT_COLOR;
        }
        
        // Font properties (each field is independent)
        if (shouldUpdate('fontSize')) {
          allTextElementStyles.fontSize = `${obj.fontSize || DEFAULT_FONT_SIZE}px`;
        }
        if (shouldUpdate('fontFamily')) {
          allTextElementStyles.fontFamily = obj.fontFamily || DEFAULT_FONT_FAMILY;
        }
        if (shouldUpdate('fontWeight')) {
          allTextElementStyles.fontWeight = obj.fontWeight || DEFAULT_FONT_WEIGHT;
        }
        if (shouldUpdate('fontStyle')) {
          allTextElementStyles.fontStyle = obj.fontStyle || DEFAULT_FONT_STYLE;
        }
        if (shouldUpdate('textAlign')) {
          allTextElementStyles.textAlign = obj.textAlign || DEFAULT_TEXT_ALIGN;
        }
        if (shouldUpdate('lineHeight')) {
          allTextElementStyles.lineHeight = obj.lineHeight !== undefined ? obj.lineHeight : 1.2;
        }
        
        // Border (depends on borderWidth, borderColor, and borderOpacity)
        // Update permanentBorder (box-shadow based, like images)
        if (shouldUpdate('borderWidth') || shouldUpdate('borderColor') || shouldUpdate('borderOpacity') || shouldUpdate('scale')) {
          const permanentBorder = container.querySelector('.wbe-text-permanent-border');
          if (permanentBorder) {
            const borderWidth = obj.borderWidth || 0;
            const borderRgba = borderWidth > 0 ? hexToRgba(obj.borderColor || DEFAULT_BORDER_HEX, obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY) : null;
            permanentBorder.style.boxShadow = borderWidth > 0 && borderRgba ? `0 0 0 ${borderWidth}px ${borderRgba}` : "none";
          }
        }
        
        // Background color (depends on backgroundColor and backgroundColorOpacity)
        if (textSpan && (shouldUpdate('backgroundColor') || shouldUpdate('backgroundColorOpacity'))) {
          if (obj.backgroundColor === "transparent") {
            textSpanStyles.backgroundColor = "transparent";
          } else {
            const bgColorHex = obj.backgroundColor && obj.backgroundColor !== DEFAULT_BACKGROUND_COLOR ? obj.backgroundColor : DEFAULT_SPAN_BACKGROUND_COLOR;
            const bgColorRgba = hexToRgba(bgColorHex, obj.backgroundColorOpacity !== undefined ? obj.backgroundColorOpacity : 100);
            textSpanStyles.backgroundColor = bgColorRgba || bgColorHex;
          }
        }
      }
      
      // Apply span styles if any
      if (Object.keys(textSpanStyles).length > 0) {
        this._applyElementStyles(textSpan, textSpanStyles);
      }

      // Unification: transform on container (like images) for consistent DOM structure
      // Do NOT apply scale to textElement - scale is now on container
      if (!changes || 'scale' in changes || 'rotation' in changes) {
        const scale = obj.scale !== undefined ? obj.scale : 1;
        const rotation = obj.rotation || 0;
        container.style.transform = `scale(${scale}) rotate(${rotation}deg)`;
        container.style.transformOrigin = 'center';
      }

      // Note: outline is applied to container (above) to prevent scaling with transform
      // Outline should always be 1px regardless of object scale

      // Apply ALL textElement styles in ONE batch (dramatic performance improvement)
      this._applyElementStyles(textElement, allTextElementStyles);
      }
    } else if (obj.type === 'image') {
      // DRY: similar logic for images
      const imageElement = container.querySelector('.wbe-canvas-image');
      if (!imageElement) return;

      // Update frozen state: class, pointer-events, and unfreeze icon
      // CRITICAL: Always check frozen state (not just when 'frozen' in changes)
      // This ensures icon is restored after F5 refresh even if changes doesn't include 'frozen'
      if (!changes || 'frozen' in changes) {
        if (obj.frozen) {
          container.classList.add('wbe-image-frozen');
          // Frozen images allow pan/zoom through them (pointer-events: none)
          container.style.pointerEvents = 'none';
          const clickTarget = container.querySelector('.wbe-image-click-target');
          if (clickTarget) {
            clickTarget.style.pointerEvents = 'none';
          }
          // Deselect frozen image (frozen images cannot be selected)
          // Update Registry to set selected=false, then deselect through InteractionManager
          if (obj.selected) {
            this.registry.update(id, {
              selected: false
            }, 'local');
            if (this._interactionManager) {
              this._interactionManager._deselect();
            }
          }
          // Show unfreeze icon
          this._showUnfreezeIcon(container, obj);
        } else {
          container.classList.remove('wbe-image-frozen');
          // Hide unfreeze icon
          this._hideUnfreezeIcon(container);
          // Restore pointer-events (will be set by selection state)
          if (!obj.selected) {
            container.style.pointerEvents = 'none';
            const clickTarget = container.querySelector('.wbe-image-click-target');
            if (clickTarget) {
              clickTarget.style.pointerEvents = 'none';
            }
          } else {
            container.style.pointerEvents = 'auto';
            const clickTarget = container.querySelector('.wbe-image-click-target');
            if (clickTarget) {
              clickTarget.style.pointerEvents = 'auto';
            }
          }
        }
      } else {
        // No changes or frozen not in changes, but we still need to sync frozen state
        // This handles F5 refresh case where changes might be null or empty
        if (obj.frozen) {
          // Ensure frozen class and icon are present
          if (!container.classList.contains('wbe-image-frozen')) {
            container.classList.add('wbe-image-frozen');
          }
          // CRITICAL: Ensure pointer-events: none for frozen images
          // This is needed when other changes (like selected: false) trigger update
          container.style.pointerEvents = 'none';
          const clickTarget = container.querySelector('.wbe-image-click-target');
          if (clickTarget) {
            clickTarget.style.pointerEvents = 'none';
          }
          // Ensure icon exists
          const existingIcon = container._unfreezeIcon || container.querySelector('.wbe-unfreeze-icon');
          if (!existingIcon) {
            this._showUnfreezeIcon(container, obj);
          }
        } else {
          // Ensure frozen class and icon are removed
          if (container.classList.contains('wbe-image-frozen')) {
            container.classList.remove('wbe-image-frozen');
          }
          this._hideUnfreezeIcon(container);
        }
      }

      // Update unfreeze icon position if frozen (when scale or dimensions change)
      // CRITICAL: Also update position after F5 refresh (when changes is null/empty)
      // This ensures icon position is correct even if no changes were detected
      if (obj.frozen) {
        if (!changes || 'scale' in changes || 'baseWidth' in changes || 'baseHeight' in changes) {
          this._updateUnfreezeIconPosition(container, obj);
        } else {
          // After F5 refresh, ensure icon position is updated even if no changes
          const existingIcon = container._unfreezeIcon || container.querySelector('.wbe-unfreeze-icon');
          if (existingIcon) {
        this._updateUnfreezeIconPosition(container, obj);
          }
        }
      }

      // ALTERNATIVE 1: Use width/height instead of transform: scale()
      const scale = obj.scale !== undefined ? obj.scale : 1;
      
      // CRITICAL: Calculate visible dimensions FIRST to account for crop
      // This must be done BEFORE setting imageElement dimensions
      const dims = this._calculateImageVisibleDimensions(imageElement, id);
      
      if (!changes || 'scale' in changes || 'baseWidth' in changes || 'baseHeight' in changes) {
        if (imageElement) {
          // Update width/height directly instead of using transform: scale()
          const baseWidth = obj.baseWidth || imageElement.naturalWidth || obj.width || 200;
          const baseHeight = obj.baseHeight || imageElement.naturalHeight || obj.height || 200;
          
          // CRITICAL: imageElement always needs full size (baseWidth * scale) for clip-path to work correctly
          // The visible area is controlled by imageWrapper dimensions and clip-path
          // clip-path operates on base pixels, so imageElement must have full scaled size
          // Round to prevent subpixel jittering
          const displayWidth = Math.round(baseWidth * scale);
          const displayHeight = Math.round(baseHeight * scale);
          imageElement.style.width = `${displayWidth}px`;
          imageElement.style.height = `${displayHeight}px`;
          imageElement.style.maxWidth = `${displayWidth}px`;
          imageElement.style.maxHeight = `${displayHeight}px`;
        }
      }
      
      // Update sizes and position of borders and clickTarget
      // dims now correctly accounts for crop in visible dimensions
      
      // CRITICAL: Set explicit container sizes for correct getBoundingClientRect()
      // Container must have size for clicks to work correctly
      if (dims.width > 0 && dims.height > 0) {
        container.style.width = `${dims.width}px`;
        container.style.height = `${dims.height}px`;
      }
      
      // CRITICAL: For images, container position must account for crop offset
      // Container shows VISIBLE area, which starts at obj.x + dims.left, obj.y + dims.top
      // This ensures: top gizmo drag moves TOP border (not bottom), left gizmo drag moves LEFT border (not right)
      // CRITICAL: Also update on 'scale' changes because dims.left/top depend on scale!
      // Round to prevent subpixel jittering
      if (!changes || 'x' in changes || 'y' in changes || 'crop' in changes || 'scale' in changes) {
        container.style.left = `${Math.round(obj.x) + (dims.left || 0)}px`;
        container.style.top = `${Math.round(obj.y) + (dims.top || 0)}px`;
      }
      
      // Apply rotation to container (scale is applied via width/height, not transform)
      // CRITICAL: Must update rotation when it changes
      if (!changes || 'rotation' in changes) {
        const rotation = obj.rotation || 0;
        container.style.transform = rotation !== 0 ? `rotate(${rotation}deg)` : '';
        container.style.transformOrigin = 'center';
      }
      
      // Update imageWrapper size and border-radius to clip the image
      // CRITICAL: imageWrapper must match container size (visible area) to prevent clicking outside crop
      // clip-path on imageElement already clips the image, so imageWrapper should match visible area
      const imageWrapper = container.querySelector('.wbe-image-wrapper');
      if (imageWrapper && dims.width > 0 && dims.height > 0) {
        const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
        const baseBorderRadius = obj.borderRadius !== undefined ? obj.borderRadius : DEFAULT_BORDER_RADIUS;
        // Scale borderRadius proportionally - round to prevent subpixel jittering
        const scaledBorderRadius = Math.round(baseBorderRadius * scale);
        imageWrapper.style.width = `${dims.width}px`;
        imageWrapper.style.height = `${dims.height}px`;
        imageWrapper.style.left = `0px`;  // Always at container origin
        imageWrapper.style.top = `0px`;    // Always at container origin
        // Circle mask uses 50% border-radius, BUT NOT in crop mode (show full image)
        // CRITICAL: imageWrapper radius must be INNER radius (proportionally scaled)
        const innerRadius = calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth);
        imageWrapper.style.borderRadius = (!obj.isCropping && obj.maskType === 'circle') ? '50%' : `${innerRadius}px`;
      }
      
      // permanentBorder uses inset: 0 - automatically matches container size
      // No explicit width/height needed (prevents subpixel gaps)
      
      // Update selectionBorder size and position
      const selectionBorder = container.querySelector('.wbe-image-selection-border');
      if (selectionBorder) {
        // Apply outline styles to selectionBorder div
        // CRITICAL: Also update if isCropping changed (to restore border color after crop mode)
        if (!changes || 'selected' in changes || (changes && 'isCropping' in changes && !obj.isCropping)) {
          const borderStyles = {};
          if (obj.selected) {
            // In crop mode: keep purple outline for rect, blue for circle
            // Outside crop mode: selection overlay handles visual border
            if (obj.isCropping) {
              const isCircleMask = obj.maskType === 'circle';
              borderStyles.outline = isCircleMask ? "1px solid #1c86ff" : "1px solid rgba(128, 0, 255, 0.9)";
              borderStyles.border = "none";
              borderStyles.display = "block";
              borderStyles.zIndex = "1000";
              borderStyles.borderRadius = "0";
            } else {
              // Selection overlay now handles visual border (z-index: 999, always on top)
              // Keep selectionBorder element for gizmo positioning but hide its outline
              borderStyles.outline = "none";
              borderStyles.border = "none";
              borderStyles.display = "block"; // Keep visible for gizmo positioning
              borderStyles.zIndex = "1000"; // Above permanent border (999)
              borderStyles.borderRadius = "0";
            }
          } else {
            borderStyles.outline = "none";
            borderStyles.border = "none";
            borderStyles.display = "none";
          }
          this._applyElementStyles(selectionBorder, borderStyles);
        }
        
        // Update size and position (as in old code via updateImageBorder)
        // CRITICAL: selectionBorder must be OUTSIDE permanentBorder (box-shadow)
        // BUT in crop mode, permanentBorder is hidden, so no offset needed
        if (dims.width > 0 && dims.height > 0) {
          if (obj.isCropping) {
            // In crop mode: container is full size, selection border shows crop boundaries
            selectionBorder.style.width = `${dims.width}px`;
            selectionBorder.style.height = `${dims.height}px`;
            selectionBorder.style.left = `${dims.left || 0}px`;
            selectionBorder.style.top = `${dims.top || 0}px`;
          } else {
            // Normal mode: expand by borderWidth to be outside permanentBorder
            // borderWidth is NOT scaled - it's a visual constant
            const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
            selectionBorder.style.width = `${dims.width + 2 * baseBorderWidth}px`;
            selectionBorder.style.height = `${dims.height + 2 * baseBorderWidth}px`;
            selectionBorder.style.left = `-${baseBorderWidth}px`;
            selectionBorder.style.top = `-${baseBorderWidth}px`;
          }
        }
      }
      
      // Update clickTarget size and position (as in old code via updateClickTarget)
      // CRITICAL: clickTarget must match container size (visible area) and be at container origin
      // Position dims.left/top is only for imageElement inside imageWrapper, not for clickTarget
      const clickTarget = container.querySelector('.wbe-image-click-target');
      if (clickTarget && dims.width > 0 && dims.height > 0) {
        clickTarget.style.width = `${dims.width}px`;
        clickTarget.style.height = `${dims.height}px`;
        clickTarget.style.left = `0px`;  // Always at container origin
        clickTarget.style.top = `0px`;    // Always at container origin
      }
      
      // CRITICAL: If crop is applied, ensure clip-path is updated after dimensions are set
      // This ensures clip-path is applied correctly after imageElement dimensions are updated
      if (obj.crop && obj.type === 'image') {
        const maskType = obj.maskType || 'rect';
        if (maskType === 'rect' || maskType === 'circle') {
          this.updateImageClipPath(id);
        }
      }

      // Update resize handle (same logic as text)
      // DRY: use unified _updateResizeHandle method
      // For images: position relative to scaled image
      // ALTERNATIVE 1: scale via width/height, so gizmo does not scale automatically
      this._updateResizeHandle(container, '.wbe-image-resize-handle', obj, id, (handle) => {
        // Position gizmo relative to visible image area
        // dims now simply returns current imageElement size (already scaled via width/height)
        // CRITICAL: Pass imageId to account for crop in visible dimensions
        const dims = this._calculateImageVisibleDimensions(imageElement, id);
        // In crop mode: no borderWidth offset (permanentBorder is hidden)
        // In normal mode: add borderWidth offset to match selectionBorder corner
        // selectionBorder: left=-bw, width=dims.width+2*bw => right corner at dims.width+bw
        const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
        const borderOffset = obj.isCropping ? 0 : baseBorderWidth * scale;
        // dims.left/top is container offset from obj.x/y - inside container everything starts at 0,0
        handle.style.left = `${dims.width + RESIZE_HANDLE_OFFSET_X + borderOffset}px`;
        handle.style.top = `${dims.height + RESIZE_HANDLE_OFFSET_Y + borderOffset}px`;
        // Explicitly remove transform so gizmo does not scale
        handle.style.transform = 'none';
        handle.style.transformOrigin = '';
      });
      
      if (!canUpdateStyles) {
        return;
      }

      // Border and shadow styles (architecturally aligned with text)
      // Structure as in the old code: container (shadow, overflow) > permanentBorder (border) > clickTarget > img
      const imageStyleFields = new Set(['borderHex', 'borderOpacity', 'borderWidth', 'borderRadius', 'shadowHex', 'shadowOpacity', 'shadowOffsetX', 'shadowOffsetY']);
      const hasStyleChanges = !changes || Object.keys(changes).some(key => imageStyleFields.has(key) || key === 'scale');
      
      if (hasStyleChanges) {
        const shouldUpdate = (field) => !changes || field in changes;
        
        // Permanent border as SVG (prevents subpixel gaps)
        let permanentBorder = container.querySelector('.wbe-image-permanent-border');
        if (!permanentBorder) {
          // Create SVG permanent border if not exists
          permanentBorder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          permanentBorder.setAttribute("class", "wbe-image-permanent-border");
          permanentBorder.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            display: block;
            z-index: 999;
            overflow: visible;
          `;
          // Insert after imageWrapper
          const imageWrapper = container.querySelector('.wbe-image-wrapper');
          if (imageWrapper && imageWrapper.nextSibling) {
            container.insertBefore(permanentBorder, imageWrapper.nextSibling);
          } else {
            container.appendChild(permanentBorder);
          }
        }
        
        // Update SVG permanentBorder (depends on borderWidth, borderHex, borderOpacity, borderRadius, scale, maskType)
        if (shouldUpdate('borderWidth') || shouldUpdate('borderHex') || shouldUpdate('borderOpacity') || shouldUpdate('borderRadius') || shouldUpdate('scale') || shouldUpdate('maskType') || shouldUpdate('isCropping')) {
          const baseBorderWidth = obj.borderWidth !== undefined ? obj.borderWidth : DEFAULT_BORDER_WIDTH;
          const baseBorderRadius = obj.borderRadius !== undefined ? obj.borderRadius : DEFAULT_BORDER_RADIUS;
          // borderWidth is NOT scaled - it's a visual constant
          // borderRadius IS scaled - it's relative to image dimensions
          const scaledBorderRadius = Math.round(baseBorderRadius * scale);
          const borderRgba = baseBorderWidth > 0 
            ? hexToRgba(obj.borderHex || DEFAULT_BORDER_HEX, obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY) 
            : null;
          const isCircleMask = obj.maskType === 'circle';
          
          // Update SVG border
          this._updateSvgPermanentBorder(permanentBorder, dims.width, dims.height, baseBorderWidth, borderRgba, scaledBorderRadius, isCircleMask);
          
          // Save the original borderRadius in dataset for persistence
          permanentBorder.dataset.borderRadius = `${baseBorderRadius}`;
          
          // Update imageWrapper border-radius to clip the image
          // For circle mask: use 50% to make wrapper circular, BUT NOT in crop mode
          // CRITICAL: imageWrapper radius must be INNER radius (proportionally scaled)
          // This ensures image is clipped correctly inside the border
          const imageWrapper = container.querySelector('.wbe-image-wrapper');
          if (imageWrapper) {
            const innerRadius = calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth);
            imageWrapper.style.borderRadius = (!obj.isCropping && isCircleMask) ? '50%' : `${innerRadius}px`;
          }
          
          // CRITICAL: Update selectionBorder size/position when borderWidth changes
          // selectionBorder must be OUTSIDE permanentBorder (box-shadow)
          const selectionBorderForStyle = container.querySelector('.wbe-image-selection-border');
          if (selectionBorderForStyle && dims.width > 0 && dims.height > 0) {
            selectionBorderForStyle.style.width = `${dims.width + 2 * baseBorderWidth}px`;
            selectionBorderForStyle.style.height = `${dims.height + 2 * baseBorderWidth}px`;
            selectionBorderForStyle.style.left = `-${baseBorderWidth}px`;
            selectionBorderForStyle.style.top = `-${baseBorderWidth}px`;
          }
        }
        
        // Apply shadow to container (as in old code - using filter: drop-shadow)
        // Old code has NO border-radius on container for shadow
        if (shouldUpdate('shadowHex') || shouldUpdate('shadowOpacity') || shouldUpdate('shadowOffsetX') || shouldUpdate('shadowOffsetY')) {
          const shadowRgba = hexToRgba(obj.shadowHex || DEFAULT_SHADOW_HEX, obj.shadowOpacity !== undefined ? obj.shadowOpacity : DEFAULT_SHADOW_OPACITY);
          const offsetX = obj.shadowOffsetX ?? 4;
          const offsetY = obj.shadowOffsetY ?? 4;
          container.style.filter = shadowRgba 
            ? `drop-shadow(${offsetX}px ${offsetY}px 8px ${shadowRgba})` 
            : "none";
        }
      }
    } else {
      // Custom types (registered via Whiteboard.registerObjectType)
      // Position and z-index are already updated above
      // Call polymorphic updateElement method if available
      if (obj.updateElement && typeof obj.updateElement === 'function') {
        obj.updateElement(container, changes);
      }
      
      // Update selection border if object has one
      const selectionBorder = container.querySelector('[class*="-selection-border"]');
      if (selectionBorder) {
        selectionBorder.style.display = obj.selected ? 'block' : 'none';
      }
    }
  }

  /**
   * Update SVG permanent border for image
   * @param {Element} permanentBorder - SVG element
   * @param {number} width - container width
   * @param {number} height - container height
   * @param {number} borderWidth - border width in pixels
   * @param {string} borderColor - border color (rgba string)
   * @param {number} borderRadius - border radius for rect
   * @param {boolean} isCircle - true for circle mask
   */
  _updateSvgPermanentBorder(permanentBorder, width, height, borderWidth, borderColor, borderRadius, isCircle) {
    if (!permanentBorder) return;
    
    // Border is drawn OUTSIDE the image area
    // Expand viewBox by borderWidth on each side, position SVG with negative offset
    const totalWidth = width + 2 * borderWidth;
    const totalHeight = height + 2 * borderWidth;
    
    permanentBorder.setAttribute("viewBox", `0 0 ${totalWidth} ${totalHeight}`);
    permanentBorder.style.width = `${totalWidth}px`;
    permanentBorder.style.height = `${totalHeight}px`;
    permanentBorder.style.left = `-${borderWidth}px`;
    permanentBorder.style.top = `-${borderWidth}px`;
    
    // Get or create shape
    let borderShape = permanentBorder.querySelector('.wbe-permanent-border-shape');
    const needsRecreate = borderShape && ((isCircle && borderShape.tagName !== 'circle') || (!isCircle && borderShape.tagName !== 'rect'));
    
    if (!borderShape || needsRecreate) {
      if (borderShape) borderShape.remove();
      if (isCircle) {
        borderShape = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      } else {
        borderShape = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      }
      borderShape.setAttribute("class", "wbe-permanent-border-shape");
      borderShape.setAttribute("fill", "none");
      permanentBorder.appendChild(borderShape);
    }
    
    // Update shape attributes - rect is centered in expanded viewBox
    // Stroke is drawn centered on the line, so offset by borderWidth/2 from edge
    if (isCircle) {
      const radius = Math.min(width, height) / 2 + borderWidth / 2;
      borderShape.setAttribute("cx", `${totalWidth / 2}`);
      borderShape.setAttribute("cy", `${totalHeight / 2}`);
      borderShape.setAttribute("r", `${radius}`);
    } else {
      // Rect is inset by 1px to ensure stroke overlaps wrapper edge (prevents subpixel gaps)
      const inset = 1;
      borderShape.setAttribute("x", `${borderWidth / 2 + inset}`);
      borderShape.setAttribute("y", `${borderWidth / 2 + inset}`);
      borderShape.setAttribute("width", `${width + borderWidth - 2 * inset}`);
      borderShape.setAttribute("height", `${height + borderWidth - 2 * inset}`);
      // rx adjusted for inset
      const svgRx = borderRadius > 0 ? Math.max(0, borderRadius + borderWidth / 2 - inset) : 0;
      borderShape.setAttribute("rx", `${svgRx}`);
      borderShape.setAttribute("ry", `${svgRx}`);
    }
    borderShape.setAttribute("stroke", borderColor || "transparent");
    borderShape.setAttribute("stroke-width", `${borderWidth}`);
  }

  /**
   * Update resize handle for object (unified logic for text and image) (Below selection border (outline) and resizeHandle image)
   * DRY: DRY: extracted common handle update logic from _updateObjectElement _updateObjectElement
   */
  _updateResizeHandle(container, handleSelector, obj, id, getPositionFn) {
    const resizeHandle = container.querySelector(handleSelector);
    if (!resizeHandle) return;
    
    // DEPRECATED: Old DOM handles are now replaced by SVG overlay handle
    // Always hide old DOM handles - SVG overlay handle is used instead
    // This keeps backward compatibility while transitioning to new system
    resizeHandle.style.display = 'none';
  }

  /**
   * Update outline for element with scale compensation scale
   * DRY: DRY: extracted common outline update logic from _updateObjectElement _updateObjectElement
   * Outline Outline should always be visually 1px regardless of object scale, regardless of the object's scale
   * Use a separate div .wbe-image-selection-border (rectangular) for images div .wbe-image-selection-border (rectangular)
   */
  _updateOutline(element, obj, changes) {
    if (!element || !changes && changes !== null) return;
    if (!changes || 'selected' in changes || 'scale' in changes) {
      const elementStyles = {};
      // Selection overlay now handles visual border (z-index: 999, always on top)
      // Remove outline from text element - it was causing duplicate borders
      elementStyles.outline = "none";
      this._applyElementStyles(element, elementStyles);
    }
  }
  /**
   * Update text selection border with inverse transform to avoid scaling
   * Container has transform: scale(), so selection border uses inverse transform
   * This keeps outline visually 1px regardless of scale
   * CRITICAL: Account for textSpan padding (4px top, 2px left) to encompass all content
   */
  _updateTextSelectionBorder(selectionBorder, obj, changes) {
    if (!selectionBorder || (!changes && changes !== null)) return;
    if (!changes || 'selected' in changes || 'scale' in changes || 'borderWidth' in changes) {
      const scale = obj.scale !== undefined ? obj.scale : 1;
      const borderWidth = obj.borderWidth || 0;
      
      if (obj.selected) {
        // Selection overlay now handles visual border (z-index: 999, always on top)
        // Keep selectionBorder element for gizmo positioning but hide its visual border
        
        // Clear any previous transform/width/height/outline
        selectionBorder.style.transform = '';
        selectionBorder.style.width = '';
        selectionBorder.style.height = '';
        selectionBorder.style.outline = 'none';
        selectionBorder.style.boxShadow = 'none'; // No visual border - overlay handles it
        
        // Position outside permanent border (for gizmo positioning)
        selectionBorder.style.left = `-${borderWidth}px`;
        selectionBorder.style.top = `-${borderWidth}px`;
        selectionBorder.style.right = `-${borderWidth}px`;
        selectionBorder.style.bottom = `-${borderWidth}px`;
        selectionBorder.style.display = "block"; // Keep visible for gizmo positioning
      } else {
        selectionBorder.style.outline = "none";
        selectionBorder.style.boxShadow = "none";
        selectionBorder.style.display = "none";
      }
    }
  }

  /**
   * Compensate width for scale (to keep visual width constant) scale (to keep the visual width constant)
   * DRY: reuse compensation logic for border, outline, borderRadius and other properties
   * Used for properties, that should not scale with the object
   * 
   * @param {number} width - Original width in pixels
   * @param {number} scale - Object scale
   * @returns {number} Compensated width (width / scale)
   */
  _compensateWidthForScale(width, scale) {
    if (!width || width <= 0) return width;
    if (!scale || scale <= 0) return width;
    return width / scale;
  }

  /**
   * Calculate visible image dimensions
   * ALTERNATIVE 1: Use width/height instead of transform: scale()
   * Now simply return the current imageElement dimensions (already scaled via width/height) imageElement (already scaled via width/height)
   * CRITICAL: Must account for crop to calculate actual visible area after clip-path is applied
   * @param {HTMLElement} imageElement - Image element
   * @param {string} imageId - Image ID for getting crop data from Registry
   * @returns {Object} { width, height, left, top } - Visible area size and position
   */
  _calculateImageVisibleDimensions(imageElement, imageId = null, overrideScale = null) {
    // CRITICAL: Account for crop to calculate actual visible area
    // If crop is applied via clip-path, the visible area is smaller than imageElement dimensions
    // overrideScale: optional scale value to use instead of reading from Registry (for real-time updates during scale resize)
    if (imageId && this.registry) {
      const obj = this.registry.get(imageId);
      if (obj && obj.type === 'image' && obj.crop) {
        const crop = obj.crop || { top: 0, right: 0, bottom: 0, left: 0 };
        const maskType = obj.maskType || 'rect';
        // Use overrideScale if provided (for real-time updates during scale resize), otherwise read from Registry
        const scale = overrideScale !== null ? overrideScale : (obj.scale !== undefined ? obj.scale : 1);
        
        // CRITICAL: Use BASE dimensions, not scaled!
        // Fallback chain: obj.baseWidth → imageElement.naturalWidth → calculate from offsetWidth/scale → 200
        const baseWidth = obj.baseWidth || 
                         (imageElement.naturalWidth > 0 ? imageElement.naturalWidth : 
                          (imageElement.offsetWidth > 0 && scale > 0 ? imageElement.offsetWidth / scale : 200));
        const baseHeight = obj.baseHeight || 
                           (imageElement.naturalHeight > 0 ? imageElement.naturalHeight : 
                            (imageElement.offsetHeight > 0 && scale > 0 ? imageElement.offsetHeight / scale : 200));
        
        if (baseWidth === 0 || baseHeight === 0) {
          return { width: 0, height: 0, left: 0, top: 0 };
        }
        
        if (maskType === 'rect') {
          // Rect mask: first subtract crop from BASE dimensions, then scale
          const croppedBaseWidth = baseWidth - crop.left - crop.right;
          const croppedBaseHeight = baseHeight - crop.top - crop.bottom;
          const visibleWidth = croppedBaseWidth * scale;
          const visibleHeight = croppedBaseHeight * scale;
          
          // Round all dimensions to prevent subpixel jittering
          return {
            width: Math.round(Math.max(0, visibleWidth)),
            height: Math.round(Math.max(0, visibleHeight)),
            left: Math.round(crop.left * scale),
            top: Math.round(crop.top * scale)
          };
        } else if (maskType === 'circle') {
          // Circle mask: use base dimensions for radius calculation, then scale
          const circleRadius = obj.circleRadius !== null ? obj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
          const circleOffset = obj.circleOffset || { x: 0, y: 0 };
          const diameter = circleRadius * 2;
          const scaledDiameter = diameter * scale;
          
          // Calculate center position in base coordinates, then scale
          const centerX = baseWidth / 2 + circleOffset.x;
          const centerY = baseHeight / 2 + circleOffset.y;
          const offsetLeft = (centerX - circleRadius) * scale;
          const offsetTop = (centerY - circleRadius) * scale;
          
          // Round all dimensions to prevent subpixel jittering
          return {
            width: Math.round(scaledDiameter),
            height: Math.round(scaledDiameter),
            left: Math.round(offsetLeft),
            top: Math.round(offsetTop)
          };
        }
      }
    }
    
    // No crop: use current imageElement dimensions (already scaled via width/height)
    // Round to prevent subpixel jittering
    const width = Math.round(imageElement.offsetWidth || 0);
    const height = Math.round(imageElement.offsetHeight || 0);
    
    if (width === 0 || height === 0) {
      return { width: 0, height: 0, left: 0, top: 0 };
    }
    
    return {
      width: width,
      height: height,
      left: 0,
      top: 0
    };
  }


  /**
   * Show unlock icon for frozen image
   * @param {HTMLElement} container - @param {HTMLElement} container - Image container
   * @param {Object} obj - @param {Object} obj - Image object from Registry Registry
   */
  _showUnfreezeIcon(container, obj) {
    if (!container || !obj || obj.type !== 'image' || !obj.frozen) return;

    // Remove existing icon if present
    this._hideUnfreezeIcon(container);

    const imageElement = container.querySelector('.wbe-canvas-image');
    if (!imageElement) return;

    // Create unfreeze icon element
    const icon = document.createElement('div');
    icon.className = 'wbe-unfreeze-icon';
    icon.style.cssText = `
      position: absolute;
      background: rgba(255, 255, 255, 0.9);
      border: none;
      border-radius: 2px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 1002;
      pointer-events: auto !important;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
      transition: all 0.2s ease;
      opacity: .5;
    `;

    // Create unlock icon
    const unlockIcon = document.createElement('i');
    unlockIcon.className = 'fas fa-unlock';
    unlockIcon.style.cssText = 'color: #666666;';
    icon.appendChild(unlockIcon);

    // Create progress ring (hidden initially)
    const progressRing = document.createElement('div');
    progressRing.className = 'wbe-unfreeze-progress';
    progressRing.style.cssText = `
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-90deg);
      border: 3px solid transparent;
      border-top-color: #4a9eff;
      border-radius: 50%;
      opacity: 0;
      transition: opacity 0.2s ease;
      pointer-events: none;
    `;
    icon.appendChild(progressRing);

    // CSS animation for progress ring (only create styles, no event listeners)
    if (!document.getElementById('wbe-unfreeze-styles')) {
      const style = document.createElement('style');
      style.id = 'wbe-unfreeze-styles';
      style.textContent = `
        @keyframes wbe-unfreeze-rotate {
          0% { transform: translate(-50%, -50%) rotate(-90deg); }
          100% { transform: translate(-50%, -50%) rotate(270deg); }
        }
        .wbe-unfreeze-icon.active .wbe-unfreeze-progress {
          animation: wbe-unfreeze-rotate 1s linear forwards;
        }
      `;
      document.head.appendChild(style);
    }

    // Store cleanup function (no event listeners to clean up - handled by InteractionManager)
    icon.cleanup = () => {
      icon.remove();
    };

    container.appendChild(icon);
    container._unfreezeIcon = icon;

    // Update position (includes scale compensation)
    this._updateUnfreezeIconPosition(container, obj);
  }

  /**
   * Hide unlock icon
   * @param {HTMLElement} container - @param {HTMLElement} container - Image container
   */
  _hideUnfreezeIcon(container) {
    if (!container) return;

    const icon = container._unfreezeIcon || container.querySelector('.wbe-unfreeze-icon');
    if (icon) {
      if (typeof icon.cleanup === 'function') {
        icon.cleanup();
      } else {
        icon.remove();
      }
      container._unfreezeIcon = null;
    }
  }

  /**
   * Update unlock icon position
   * @param {HTMLElement} container - @param {HTMLElement} container - Image container
   * @param {Object} obj - Image object from Registry
   */
  _updateUnfreezeIconPosition(container, obj) {
    if (!container || !obj) return;

    const icon = container._unfreezeIcon || container.querySelector('.wbe-unfreeze-icon');
    if (!icon) return;

    const imageElement = container.querySelector('.wbe-canvas-image');
    if (!imageElement) return;

    // CRITICAL: Pass imageId to account for crop in visible dimensions
    const dims = this._calculateImageVisibleDimensions(imageElement, obj.id);
    if (dims.width === 0 || dims.height === 0) return;

    const iconSize = 12;
    const iconOffset = 8;

    // Position at top-left of visible area (inside container, starts at 0,0)
    icon.style.left = `${-iconOffset}px`;
    icon.style.top = `${-iconOffset}px`;
    icon.style.width = `${iconSize}px`;
    icon.style.height = `${iconSize}px`;
    
    // CRITICAL: Images use width/height instead of transform: scale()
    // So NO scale compensation needed - icon stays fixed size naturally
    icon.style.transform = '';
    icon.style.transformOrigin = '';

    const unlockIcon = icon.querySelector('.fas.fa-unlock');
    if (unlockIcon) {
      unlockIcon.style.fontSize = `${iconSize * 0.67}px`;
    }

    const progressRing = icon.querySelector('.wbe-unfreeze-progress');
    if (progressRing) {
      progressRing.style.width = `${iconSize * 1.25}px`;
      progressRing.style.height = `${iconSize * 1.25}px`;
    }
  }

  /**
   * Set active state of unlock icon (for hold-to-activate)
   * Architecturally correct: Layer controls only the visual state, handles events InteractionManager
   * @param {HTMLElement} iconElement - Icon element
   * @param {boolean} active - Whether the state is active hold
   */
  _setUnfreezeIconActive(iconElement, active) {
    if (!iconElement) return;

    const progressRing = iconElement.querySelector('.wbe-unfreeze-progress');
    if (!progressRing) return;

    if (active) {
      iconElement.classList.add('active');
      progressRing.style.opacity = '1';
    } else {
      iconElement.classList.remove('active');
      progressRing.style.opacity = '0';
      progressRing.style.animation = 'none';
      void progressRing.offsetWidth; // Force reflow
      progressRing.style.animation = '';
    }
  }

  /**
   * Set hover state of unlock icon
   * Architecturally correct: Layer controls only the visual state, handles events InteractionManager
   * @param {HTMLElement} iconElement - Icon element
   * @param {boolean} hovered - Whether the mouse is over the icon
   * @param {boolean} isHolding - Whether hold is active hold
   */
  _setUnfreezeIconHover(iconElement, hovered, isHolding) {
    if (!iconElement) return;

    const unlockIcon = iconElement.querySelector('.fas.fa-unlock');
    if (!unlockIcon) return;

    if (hovered && !isHolding) {
      iconElement.style.background = 'rgba(255, 255, 255, 1)';
      unlockIcon.style.color = '#4a9eff';
    } else if (!isHolding) {
      iconElement.style.background = 'rgba(255, 255, 255, 0.9)';
      unlockIcon.style.color = '#666666';
    }
  }

  /**
   * Handle unlock action
   * @param {HTMLElement} container - Image container
   * @param {string} id - ID images
   */
  _handleUnfreezeAction(container, id) {
    if (!container || !id) return;

    // Hide unfreeze icon (universal - works for any object type)
    const unfreezeIcon = container?.querySelector('.wbe-unfreeze-icon');
    if (unfreezeIcon) {
      unfreezeIcon.remove();
      container._unfreezeIcon = null;
    }

    // Unfreeze object through Registry (works for any type)
    if (this.registry) {
      this.registry.update(id, {
        frozen: false
      }, 'local');

      // Select object after unfreezing
      setTimeout(() => {
        if (this._interactionManager) {
          this._interactionManager._select(id);
        }
      }, 50);
    }
  }

  /**
   * Unified method for positioning resize handle
   * DRY: DRY: code reuse for all object types (texts and images) (texts and images)
   * @param {HTMLElement} container - Object container
   * @param {HTMLElement} element - Element for measuring size (textElement or imageElement)
   * @param {HTMLElement} handle - Resize handle element
   * @param {number} scale - Object scale
   * @param {boolean} shouldCompensate - Whether to compensate scale (true for texts, false for images)
   */
  _updateResizeHandlePosition(container, element, handle, scale, shouldCompensate = true) {
    // CRITICAL: Position gizmo at the right-bottom corner of the actual content
    // Use getBoundingClientRect() for stable dimensions that don't change with reflow
    // Convert to container's coordinate system for consistent positioning
    let contentWidth, contentHeight;
    
    // CRITICAL: getBoundingClientRect() returns screen pixels which include canvas zoom
    // Must divide by canvas zoom to get world coordinates
    const canvasScale = canvas?.stage?.worldTransform?.a || 1;
    
    if (shouldCompensate) {
      // For texts: element is textElement, container has transform: scale()
      // getBoundingClientRect() returns: baseWidth * objectScale * canvasScale
      // Divide by BOTH to get base dimensions in container's coordinate system
      const rect = element.getBoundingClientRect();
      const totalScale = (scale > 0 ? scale : 1) * canvasScale;
      contentWidth = (rect.width / totalScale) || 0;
      contentHeight = (rect.height / totalScale) || 0;
    } else {
      // For images: scale is on imageElement, container doesn't have transform: scale()
      // getBoundingClientRect() returns: visibleWidth * canvasScale
      // Divide by canvasScale to get world coordinates
      const rect = container.getBoundingClientRect();
      contentWidth = (rect.width / canvasScale) || 0;
      contentHeight = (rect.height / canvasScale) || 0;
    }
    
    // Position gizmo CENTER at right-bottom corner of content
    // No offset needed - translate(-50%, -50%) centers the gizmo on the point
    handle.style.left = `${contentWidth}px`;
    handle.style.top = `${contentHeight}px`;
    
    // Compensate scale only if needed (for texts scale is on container, for images - on imageElement)
    if (shouldCompensate) {
      // For texts: container has transform: scale(), so gizmo would scale with it
      // Apply translate first (to center), then scale (to compensate container scale)
      // Order matters! translate(-50%, -50%) must be applied to the SCALED element
      const handleScale = scale > 0 ? 1 / scale : 1;
      handle.style.transform = `translate(-50%, -50%) scale(${handleScale})`;
      handle.style.transformOrigin = 'center';
    } else {
      // For images: scale on imageElement, not on container, so the gizmo does not scale
      // Just center the gizmo on the corner point
      handle.style.transform = 'translate(-50%, -50%)';
      handle.style.transformOrigin = 'center';
    }
  }

  /**
   * Update resize handle position for text objects
  // REMOVED: _updateTextResizeHandlePosition() - was updating deprecated DOM handle
  // SVG selection overlay handle is now used instead (updated via updateSelectionOverlay)

  /**
   * Ensure hidden indicator icon exists on container (GM only)
   * Positioned in top-right corner (freeze icon is on left)
   * @param {HTMLElement} container - Object container element
   */
  _ensureHiddenIndicator(container) {
    if (!container || container.querySelector('.wbe-hidden-indicator')) return;
    
    const indicator = document.createElement('div');
    indicator.className = 'wbe-hidden-indicator';
    indicator.innerHTML = '<i class="fas fa-eye-slash"></i>';
    indicator.title = 'Hidden from players';
    container.appendChild(indicator);
  }

  /**
   * Remove hidden indicator icon from container
   * @param {HTMLElement} container - Object container element
   */
  _removeHiddenIndicator(container) {
    if (!container) return;
    const indicator = container.querySelector('.wbe-hidden-indicator');
    if (indicator) indicator.remove();
  }

  /**
   * Centralized method for applying styles to DOM elements
   * This helps maintain Single Source of Truth by centralizing style updates
   */
  _applyElementStyles(element, styles) {
    if (!element || !styles || Object.keys(styles).length === 0) return;
    Object.assign(element.style, styles);
  }
}

// ==========================================
// 3. Interactive Objects (Entities)
// ==========================================
class WhiteboardObject {
  constructor(data) {
    this.id = data.id || `wbe-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    this.x = data.x || 0;
    this.y = data.y || 0;
    this.selected = data.selected !== undefined ? data.selected : false;
    this.massSelected = data.massSelected !== undefined ? data.massSelected : false; // Mass selection (no gizmos)
    this.type = data.type || 'base';
    this.zIndex = data.zIndex !== undefined ? data.zIndex : 0; // SSOT: zIndex stored in model, not DOM
    this.rank = data.rank || ''; // Fractional index for z-order (set by Registry)
    // Timestamp to prevent race conditions during concurrent updates
    this._lastModified = data._lastModified || wbeSyncNow(); // Server-synchronized clock (see wbeSyncNow)
    this._lastModifiedSource = data._lastModifiedSource || 'local'; // For debugging
    // Hidden state - GM-only visibility control
    // Coerce to boolean to handle legacy data, string values, null, undefined
    this.hidden = this._coerceBoolean(data.hidden, false);
    // Frozen state - prevents interaction with the object
    this.frozen = this._coerceBoolean(data.frozen, false);
  }

  /**
   * Coerce value to boolean with default fallback
   * Handles: undefined, null, "true"/"false" strings, numbers
   * @param {any} value - Value to coerce
   * @param {boolean} defaultValue - Default if value is undefined/null
   * @returns {boolean}
   */
  _coerceBoolean(value, defaultValue) {
    if (value === undefined || value === null) return defaultValue;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value === 'true') return true;
      if (value === 'false') return false;
    }
    return Boolean(value);
  }
  /**
   * Polymorphic methods for generic object handling
   * Each subclass overrides methods for its specific logic
   */

  /**
   * Update click-target after rendering
   * Overridden in WhiteboardImage to update click-target size click-target
   * @param {HTMLElement} container - Object container
   */
  updateClickTarget(_container) {
    // Base implementation does nothing
    // Overridden in WhiteboardImage
  }

  /**
   * Apply scale transform to the container
   * Overridden in WhiteboardImage for specific logic
   * @param {HTMLElement} container - Object container
   * @param {number} scale - Object scale
   */
  applyScaleTransform(container, scale) {
    // Base implementation - applies transform: scale() and rotate()
    const rotation = this.rotation || 0;
    container.style.transform = `scale(${scale}) rotate(${rotation}deg)`;
    container.style.transformOrigin = 'center';
  }

  /**
   * Whether the object is editable
   * Overridden in WhiteboardText (returns true) WhiteboardText (returns true)
   * @returns {boolean}
   */
  canEdit() {
    return false; // return false; // Not editable by default
  }

  /**
   * Get element for hit-testing hit-testing
   * Overridden in WhiteboardText and WhiteboardImage
   * @param {WhiteboardLayer} layer - Layer to get elements
   * @returns {HTMLElement|null}
   */
  getElementForHitTest(_layer) {
    // Base implementation - returns container
    // Overridden in WhiteboardText and WhiteboardImage
    return null; // Will be overridden in subclasses
  }

  /**
   * Get data for copying
   * Overridden in WhiteboardText to get HTML/text HTML/text
   * @param {WhiteboardLayer} layer - Layer to get elements
   * @returns {Object|null} - Data for copying or null null
   */
  getCopyData(_layer) {
    // Base implementation - returns null
    // Overridden in WhiteboardText and WhiteboardImage
    return null;
  }

  /**
   * Get image element for copying (images only) (images only)
   * Overridden in WhiteboardImage
   * @param {WhiteboardLayer} _layer - Layer to get elements from
   * @returns {HTMLImageElement|null}
   */
  getImageElementForCopy(_layer) {
    // Base implementation returns null
    // Overridden in WhiteboardImage
    return null;
  }

  /**
   * Get key for serialization (for grouping in PersistenceController) (for grouping in PersistenceController PersistenceController)
   * @returns {string}
   */
  getSerializationKey() {
    // Base implementation returns type
    return this.type;
  }

  /**
   * Get object capabilities for generic handling
   * Override in subclasses to specify what the object supports
   * @returns {Object} { scalable, draggable, freezable, movable }
   */
  getCapabilities() {
    return {
      scalable: false,
      draggable: true,
      freezable: false,
      // movable: false lets an object type refuse repositioning (drag, mass-drag,
      // scale-resize) while staying selectable and click-through-free, unlike freeze.
      // See whiteboard-experience/docs/object-type-api.md.
      movable: true
    };
  }

  /**
   * Check if this object type is enabled (feature flag)
   * Override in subclasses that have feature flags
   * @returns {boolean}
   */
  isEnabled() {
    return true; // Enabled by default
  }

  /**
   * Get CSS selector for this object's container
   * Used for hit-testing and DOM queries
   * @returns {string}
   */
  getContainerSelector() {
    return `.wbe-${this.type}-container`;
  }

  /**
   * Whether this object uses transform: scale() for scaling
   * (vs width/height like images)
   * @returns {boolean}
   */
  usesTransformScale() {
    return true; // Default: use transform
  }

  /**
   * Apply group scale transformation (for mass selection scaling)
   * Default implementation works for transform:scale() objects with transform-origin: center
   * 
   * CRITICAL: Objects with transform-origin: center scale from their visual center,
   * not from CSS left/top. We must:
   * 1. Calculate visual center (x + width/2, y + height/2)
   * 2. Scale the visual center position relative to group pivot
   * 3. Calculate new CSS left/top from the new visual center
   * 
   * @param {number} scaleFactor - Scale multiplier (1.0 = no change, 1.1 = +10%)
   * @param {number} pivotX - X coordinate of scale pivot point (group center)
   * @param {number} pivotY - Y coordinate of scale pivot point (group center)
   * @param {Object} startData - Original object data { x, y, scale, width, height }
   * @returns {Object} New values { x, y, scale }
   */
  applyGroupScale(scaleFactor, pivotX, pivotY, startData) {
    // Get base dimensions (unscaled)
    const baseWidth = startData.width ?? 100;
    const baseHeight = startData.height ?? 100;
    
    // Visual center of the object (CSS left/top + half of base size)
    const visualCenterX = startData.x + baseWidth / 2;
    const visualCenterY = startData.y + baseHeight / 2;
    
    // Scale the visual center position relative to group pivot
    const dx = visualCenterX - pivotX;
    const dy = visualCenterY - pivotY;
    const newVisualCenterX = pivotX + dx * scaleFactor;
    const newVisualCenterY = pivotY + dy * scaleFactor;
    
    // Calculate new CSS left/top from new visual center
    const newX = newVisualCenterX - baseWidth / 2;
    const newY = newVisualCenterY - baseHeight / 2;
    
    const newScale = startData.scale * scaleFactor;
    
    return { x: newX, y: newY, scale: newScale };
  }

  /**
   * Check if object is frozen (cannot be selected/dragged)
   * @returns {boolean}
   */
  isFrozen() {
    return false; // Not frozen by default
  }

  /**
   * Post-creation object handling
   * Overridden in WhiteboardText to show panel and start editing
   * @param {InteractionManager} interactionManager - Interaction manager
   * @param {Object} options - Creation options (autoEdit and so on.d.)
   */
  onCreated(_interactionManager, _options) {
    // Base implementation - does nothing
    // Overridden in WhiteboardText and WhiteboardImage
  }

  /**
   * Unified method for creating resize handle resize handle
   * DRY: DRY: code reuse instead of duplication in WhiteboardText and WhiteboardImage WhiteboardImage
   */
  static createResizeHandle(className) {
    const resizeHandle = document.createElement("div");
    resizeHandle.className = className;
    resizeHandle.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      width: 12px;
      height: 12px;
      display: none;
      background: #4a9eff;
      border: 2px solid white;
      border-radius: 50%;
      cursor: nwse-resize;
      pointer-events: auto;
      user-select: none;
      z-index: 1001;
    `;
    return resizeHandle;
  }

  /**
   * Create permanent border element (box-shadow based, draws outside content)
   * Used by both WhiteboardText and WhiteboardImage for consistent border rendering
   */
  static createPermanentBorder(borderWidth, borderColor, borderOpacity) {
    const border = document.createElement("div");
    border.className = "wbe-permanent-border";
    const borderRgba = borderWidth > 0 ? hexToRgba(borderColor, borderOpacity) : null;
    border.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 999;
      box-shadow: ${borderWidth > 0 && borderRgba ? `0 0 0 ${borderWidth}px ${borderRgba}` : 'none'};
    `;
    return border;
  }

  /**
   * Create selection border element (outline based)
   * Used by both WhiteboardText and WhiteboardImage
   */
  static createSelectionBorder() {
    const border = document.createElement("div");
    border.className = "wbe-selection-border";
    border.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      outline: none;
      pointer-events: none;
      display: none;
      z-index: 1000;
    `;
    return border;
  }

  /**
   * Create click target element (transparent overlay for event handling)
   * Used by both WhiteboardText and WhiteboardImage
   */
  static createClickTarget() {
    const target = document.createElement("div");
    target.className = "wbe-click-target";
    target.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      background: transparent;
      pointer-events: none;
    `;
    return target;
  }

  /**
   * Create content wrapper element (clips content, applies overflow:hidden)
   * Used by both WhiteboardText and WhiteboardImage
   */
  static createContentWrapper() {
    const wrapper = document.createElement("div");
    wrapper.className = "wbe-content-wrapper";
    wrapper.style.cssText = `
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      pointer-events: none;
    `;
    return wrapper;
  }

  render() {
    throw new Error("Must implement render");
  }
  toJSON() {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      type: this.type,
      zIndex: this.zIndex,
      rank: this.rank, // Fractional index for z-order (saved to DB)
      hidden: this.hidden, // GM-only visibility control
      frozen: this.frozen, // Lock state - prevents interaction
      _lastModified: this._lastModified,
      _lastModifiedSource: this._lastModifiedSource
    };
  }
}
class WhiteboardText extends WhiteboardObject {
  constructor(data) {
    super({
      ...data,
      type: 'text'
    });
    // Override zIndex for text objects - default 2000
    if (data.zIndex === undefined) {
      this.zIndex = 2000;
    }
    this.text = data.text || "";
    this.color = data.color || DEFAULT_TEXT_COLOR;
    this.colorOpacity = data.colorOpacity !== undefined ? data.colorOpacity : 100;
    this.fontSize = data.fontSize || DEFAULT_FONT_SIZE;
    // Default to white background with 100% opacity for new text objects
    // Only use "transparent" if explicitly set
    this.backgroundColor = data.backgroundColor !== undefined ? data.backgroundColor : DEFAULT_SPAN_BACKGROUND_COLOR;
    this.backgroundColorOpacity = data.backgroundColorOpacity !== undefined ? data.backgroundColorOpacity : data.backgroundColor === "transparent" ? 0 : 100;
    this.fontFamily = data.fontFamily || DEFAULT_FONT_FAMILY;
    this.fontWeight = data.fontWeight || DEFAULT_FONT_WEIGHT;
    this.fontStyle = data.fontStyle || DEFAULT_FONT_STYLE;
    this.textAlign = data.textAlign || DEFAULT_TEXT_ALIGN;
    this.borderColor = data.borderColor || DEFAULT_BORDER_HEX;
    this.borderOpacity = data.borderOpacity !== undefined ? data.borderOpacity : DEFAULT_BORDER_OPACITY;
    this.borderWidth = data.borderWidth !== undefined ? data.borderWidth : DEFAULT_BORDER_WIDTH;
    this.textWidth = data.textWidth || null; // null = auto width, number = fixed width in px
    // 'auto': width fits the content (refitted on content/font changes, stored in textWidth so
    // every client breaks lines the same way). 'fixed': width set by a width/stretch handle.
    // null: saved before modes existed - rendered as before (with or without a stored width) and
    // resolved on the first width-affecting change. New texts are created with 'auto' explicitly
    // (_createTextAt, _createTextAtScreenCenter, Whiteboard.createText): a missing mode must not
    // turn a legacy text into an unwrapped one-line auto text on load (owner report 2026-10-11).
    this.textWidthMode = data.textWidthMode === 'auto' || data.textWidthMode === 'fixed'
      ? data.textWidthMode
      : null;
    this.lineHeight = data.lineHeight !== undefined ? data.lineHeight : 1.2; // Default line-height
    this.scale = data.scale !== undefined ? data.scale : 1;
    this.rotation = data.rotation || 0;

    // Callback for updating registry (set by Registry when object is registered)
    this._updateCallback = null;
  }
  setUpdateCallback(callback) {
    this._updateCallback = callback;
  }
  setEditEndCallback(callback) {
    this._editEndCallback = callback;
  }
  _notifyUpdate(changes) {
    if (this._updateCallback) {
      this._updateCallback(this.id, changes);
    }
  }

  /**
   * Put focus back in the text being edited and restore the selection remembered before a
   * panel field took focus. Falls back to a caret at the end when the remembered range no
   * longer lies inside the text (for example after a re-render). No-op outside edit mode.
   * @returns {boolean} true if a selection was restored
   */
  restoreSavedSelection() {
    const textSpan = document.getElementById(this.id)?.querySelector('.wbe-text-background-span');
    if (!textSpan || textSpan.contentEditable !== "true") return false;
    if (document.activeElement !== textSpan) {
      this._caretFromClick = false;
      textSpan.focus({ preventScroll: true });
    }
    const sel = window.getSelection();
    if (!sel) return false;
    const range = this._savedSelection;
    const usable = range && textSpan.contains(range.startContainer) && textSpan.contains(range.endContainer);
    sel.removeAllRanges();
    if (usable) {
      sel.addRange(range);
      return true;
    }
    const end = document.createRange();
    end.selectNodeContents(textSpan);
    end.collapse(false);
    sel.addRange(end);
    return false;
  }

  /**
   * Overriding polymorphic methods for WhiteboardText
   */

  canEdit() {
    return true; // Texts are editable
  }

  getElementForHitTest(layer) {
    // Use click-target for texts (same as images) - it has pointer-events: auto
    const container = layer.getObjectContainer(this.id);
    return container?.querySelector('.wbe-text-click-target') || layer.getTextElement(this.id) || container;
  }

  getCopyData(layer) {
    const textSpan = layer.getTextSpan(this.id);
    if (!textSpan) return null;
    return {
      type: 'text',
      html: textSpan.innerHTML || textSpan.textContent || '',
      text: textSpan.textContent || ''
    };
  }

  getSerializationKey() {
    return 'text';
  }

  onCreated(interactionManager, options) {
    // Show styling panel for text (after DOM element creation)
    requestAnimationFrame(() => {
      if (interactionManager.selectedId === this.id) {
        interactionManager._showPanelForObject(this);
      }
    });

    // Start editing immediately if autoEdit = true
    if (options && options.autoEdit) {
      requestAnimationFrame(() => {
        const container = interactionManager.layer?.getObjectContainer(this.id);
        if (container) {
          interactionManager._startEditText(this.id);
        }
      });
    }
  }

  render() {
    const container = document.createElement("div");
    container.id = this.id;
    container.className = "wbe-text-container";
    container.dataset.id = this.id;
    // Unify: apply transform to container (like images) for consistent DOM structure
    const scale = this.scale !== undefined ? this.scale : 1;
    container.style.cssText = `
            position: absolute;
            left: ${this.x}px;
            top: ${this.y}px;
            transform: scale(${scale}) rotate(${this.rotation || 0}deg);
            transform-origin: center center;
            cursor: inherit;
            user-select: none;
            width: max-content;
        `;

    // Text element for content (no border - border is handled by permanentBorder)
    const textElement = document.createElement("div");
    textElement.className = "wbe-canvas-text";
    textElement.contentEditable = "false";
    const textColorRgba = hexToRgba(this.color, this.colorOpacity);
    // For fixed width, use explicit px value
    // For auto-width, use max-content but limit to reasonable max-width (400px default)
    const widthStyle = this.textWidth && this.textWidth > 0 
      ? `width: ${this.textWidth}px;` 
      : 'width: auto; max-width: 400px;';
    textElement.style.cssText = `
            background: transparent;
            color: ${textColorRgba || this.color};
            padding: 0;
            margin: 0 !important;
            font-size: ${this.fontSize}px;
            font-family: ${this.fontFamily};
            font-weight: ${this.fontWeight};
            font-style: ${this.fontStyle};
            text-align: ${this.textAlign};
            user-select: none;
            min-height: 1em; /* keeps an empty text clickable; em follows later font size changes */
            ${widthStyle}
            overflow-wrap: normal;
            word-break: normal;
            overflow: hidden;
            line-height: ${this.lineHeight};
        `;

    // Editable span (like in old code - contentEditable for editing)
    const textSpan = document.createElement("span");
    textSpan.className = "wbe-text-background-span";
    // Support HTML markup (like in Miro): use innerHTML to preserve formatting
    // If text contains HTML tags - use innerHTML, otherwise textContent for safety
    if (this.text && /<[a-z][\s\S]*>/i.test(this.text)) {
      // HTML markup detected - use innerHTML with sanitization
      textSpan.innerHTML = sanitizeHtml(this.text);
    } else if (this.text) {
      // Plain text - use textContent for safety
      textSpan.textContent = this.text;
    } else {
      // Empty text - add <br> so caret is visible when editing
      textSpan.innerHTML = '<br>';
    }
    textSpan.contentEditable = "false";
    let spanBgColor;
    if (this.backgroundColor === "transparent") {
      spanBgColor = "transparent";
    } else {
      const bgColorHex = this.backgroundColor && this.backgroundColor !== DEFAULT_BACKGROUND_COLOR ? this.backgroundColor : DEFAULT_SPAN_BACKGROUND_COLOR;
      const bgColorRgba = hexToRgba(bgColorHex, this.backgroundColorOpacity);
      spanBgColor = bgColorRgba || bgColorHex;
    }
    textSpan.style.cssText = `
            display: inline;
            outline: none;
            background-color: ${spanBgColor};
            padding: 0;
            margin:0 !important;
            box-decoration-break: clone;
            -webkit-box-decoration-break: clone;
            line-height: inherit;
            vertical-align: top;
            resize: none;
            user-select: none;
            caret-color: currentColor;
            min-height: 1em;
        `;
    // An empty text shows a grey placeholder instead of a minimum width (design D8).
    syncEmptyTextClass(textSpan);
    textElement.appendChild(textSpan);
    // Width and wrapping per width mode (text-width.mjs); overrides the base cssText above.
    applyTextWidthStyles(textElement, this, false);

    // Input handler to update outline and handle on text size change
    // Use Registry update to trigger Layer update (architecture intact)
    textSpan.addEventListener('input', () => {
      syncEmptyTextClass(textSpan);
      if (textSpan.contentEditable === "true" && this.selected) {
        // Trigger Registry update to update outline and handle via Layer
        // This maintains architecture: Entity -> Registry -> Layer -> DOM
        // Layer will update outline and handle position automatically
        if (this._updateCallback) {
          // Trigger update with empty changes to force Layer refresh
          // Layer will read current state and update outline/handle
          this._updateCallback(this.id, {});
        }
      }
    });

    // CRITICAL: Handle Enter key to prevent event bubbling to global handlers
    // This prevents "Uncaught (in promise) undefined" errors from other modules
    // (e.g., useKeyboardSelection.ts in FoundryVTT quick search)
    textSpan.addEventListener('keydown', (e) => {
      if (textSpan.contentEditable === "true") {
        // Enter without Shift: finish editing
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation(); // CRITICAL: Prevent bubbling to global handlers
          e.stopImmediatePropagation(); // CRITICAL: Prevent other handlers on same element
          
          // Blur the element to trigger blur handler (which finishes editing)
          // Wrap in try-catch to prevent "Uncaught (in promise) undefined" errors
          try {
            textSpan.blur();
          } catch (error) {
            console.error('[WhiteboardText] Error during blur:', error);
            // Blur handler should still fire, but if it doesn't, the error is logged
            // The blur handler will handle finishing editing
          }
          return false;
        }
        // Shift+Enter: new line (let browser handle it, but prevent bubbling)
        if (e.key === 'Enter' && e.shiftKey) {
          e.stopPropagation(); // Prevent bubbling to global handlers
          e.stopImmediatePropagation(); // CRITICAL: Prevent other handlers on same element
          // Don't preventDefault - let browser insert newline
          return true;
        }
      }
    }, true); // Use capture phase to handle before other handlers

    // Remember the text selection while editing, so a trip to a panel field (which takes
    // focus and with it the document selection) does not lose it. Restored by
    // restoreSavedSelection() before B/I/clear, and on returning to the text by keyboard.
    const rememberSelection = () => {
      if (textSpan.contentEditable !== "true") return;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && textSpan.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        this._savedSelection = sel.getRangeAt(0).cloneRange();
      }
    };
    textSpan.addEventListener('mouseup', rememberSelection);
    textSpan.addEventListener('keyup', rememberSelection);
    // A click inside the text places its own caret: do not restore the old selection over it.
    textSpan.addEventListener('mousedown', () => { this._caretFromClick = true; });
    textSpan.addEventListener('focus', () => {
      if (textSpan.contentEditable === "true" && !this._caretFromClick) this.restoreSavedSelection();
      this._caretFromClick = false;
    });

    // Blur handler to finish editing
    // CRITICAL: Don't finish editing if blur was caused by clicking on panel
    textSpan.addEventListener('blur', (e) => {
      if (textSpan.contentEditable === "true") {
        // Check if blur was caused by clicking on styling panel
        const relatedTarget = e.relatedTarget || document.activeElement;
        const isPanelClick = relatedTarget && (
          relatedTarget.closest('.wbe-text-styling-panel') ||
          relatedTarget.closest('.wbe-image-control-panel') ||
          relatedTarget.closest('.wbe-color-subpanel') ||
          relatedTarget.closest('.wbe-rotation-subpanel')
        );

        // Owner report 2026-10-03: a panel field (font size, line height, opacity, a
        // dropdown) needs to keep the focus it was given, or typed digits land in the text
        // and dropdowns close at once. Stay in edit mode, but leave focus where it went.
        const isPanelFormControl = isPanelClick && (
          relatedTarget.matches('input, select, textarea, color-picker') ||
          !!relatedTarget.closest('color-picker')
        );
        if (isPanelFormControl) {
          rememberSelection();
          return; // Don't finish editing, don't refocus
        }

        // If blur was caused by panel click, restore focus and don't finish editing
        if (isPanelClick) {
          // Restore focus after a short delay to allow panel interaction
          setTimeout(() => {
            if (textSpan.contentEditable === "true") {
              textSpan.focus();
            }
          }, 0);
          return; // Don't finish editing
        }
        
        // Route every blur-driven end of editing (Enter, or a click InteractionManager
        // itself doesn't intercept) through the SAME end-of-edit path as a normal
        // deselect-driven end of edit: InteractionManager._endEditText, wired in via
        // setEditEndCallback (see _startEditText, ~16123-16131). Do NOT duplicate the
        // save/cleanup logic here - a second, independent copy of it is what let lock
        // release, data-editing/lockedBy, empty-text deletion and the undo diff's
        // captured "old" text drift out of sync with _endEditText (see
        // docs/known-bugs.md "Text editing"). _endEditText reads textSpan directly
        // while contentEditable is still "true" (nothing here flips it before the
        // callback runs), so it sees exactly the same live content this listener used
        // to save itself, and only then releases the lock / clears the DOM flags /
        // deletes an emptied object / updates the registry.
        if (this._editEndCallback) {
          this._editEndCallback(this.id);
        }
      }
    });

    // DRY: Use unified static methods for common elements
    // Content wrapper clips content with overflow:hidden
    // Permanent border (box-shadow based, draws OUTSIDE content - like images)
    // For text: permanentBorder overlays textElement, box-shadow draws border OUTSIDE (no inset)
    const permanentBorder = document.createElement("div");
    permanentBorder.className = "wbe-text-permanent-border";
    const borderWidth = this.borderWidth || 0;
    const borderRgba = borderWidth > 0 ? hexToRgba(this.borderColor || DEFAULT_BORDER_HEX, this.borderOpacity !== undefined ? this.borderOpacity : DEFAULT_BORDER_OPACITY) : null;
    permanentBorder.style.cssText = `
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 999;
      box-shadow: ${borderWidth > 0 && borderRgba ? `0 0 0 ${borderWidth}px ${borderRgba}` : 'none'};
    `;

    // Selection border (outline based)
    // CRITICAL: selectionBorder must be OUTSIDE permanentBorder, so expand by borderWidth
    const selectionBorder = document.createElement("div");
    selectionBorder.className = "wbe-text-selection-border";
    selectionBorder.style.cssText = `
      position: absolute;
      left: -${borderWidth}px;
      top: -${borderWidth}px;
      right: -${borderWidth}px;
      bottom: -${borderWidth}px;
      outline: none;
      pointer-events: none;
      display: none;
      z-index: 1000;
    `;

    // Click target for event interception
    const clickTarget = document.createElement("div");
    clickTarget.className = "wbe-text-click-target";
    clickTarget.style.cssText = `
      position: absolute;
      inset: 0;
      background: transparent;
      pointer-events: auto;
      cursor: inherit;
    `;

    // NOTE: Old DOM resize handle removed - SVG selection overlay handle is used instead

    // Assemble DOM structure: textElement first (defines size), then overlays
    container.appendChild(textElement);
    container.appendChild(permanentBorder);
    container.appendChild(selectionBorder);
    container.appendChild(clickTarget);

    // textElement must have pointer-events: none to avoid blocking events
    textElement.style.pointerEvents = "none";
    return container;
  }
  toJSON() {
    return {
      ...super.toJSON(),
      text: this.text,
      color: this.color,
      colorOpacity: this.colorOpacity,
      fontSize: this.fontSize,
      backgroundColor: this.backgroundColor,
      backgroundColorOpacity: this.backgroundColorOpacity,
      fontFamily: this.fontFamily,
      fontWeight: this.fontWeight,
      fontStyle: this.fontStyle,
      textAlign: this.textAlign,
      borderColor: this.borderColor,
      borderOpacity: this.borderOpacity,
      borderWidth: this.borderWidth,
      textWidth: this.textWidth,
      textWidthMode: this.textWidthMode,
      lineHeight: this.lineHeight,
      scale: this.scale,
      rotation: this.rotation
    };
  }

  // ==========================================
  // Capabilities Interface
  // ==========================================

  getCapabilities() {
    return {
      scalable: true,
      draggable: true,
      freezable: false,
      stretchX: true,  // Text can be stretched horizontally (width)
      stretchY: false  // Text height is auto-calculated
    };
  }

  isEnabled() {
    return !window.WBE_isFeatureEnabled || window.WBE_isFeatureEnabled('texts');
  }

  getContainerSelector() {
    return '.wbe-text-container';
  }

  usesTransformScale() {
    return true;
  }

  /**
   * Apply group scale transformation (for mass selection scaling)
   * 
   * CRITICAL: Text uses transform: scale() with transform-origin: center,
   * so we must scale the visual center position, not the CSS left/top.
   * 
   * @param {number} scaleFactor - Scale multiplier (1.0 = no change, 1.1 = +10%)
   * @param {number} pivotX - X coordinate of scale pivot point (group center)
   * @param {number} pivotY - Y coordinate of scale pivot point (group center)
   * @param {Object} startData - Original object data { x, y, scale, width, height }
   * @returns {Object} New values { x, y, scale }
   */
  applyGroupScale(scaleFactor, pivotX, pivotY, startData) {
    // Get base dimensions (unscaled container size)
    const baseWidth = startData.width ?? 100;
    const baseHeight = startData.height ?? 100;
    
    // Visual center of the object (CSS left/top + half of base size)
    const visualCenterX = startData.x + baseWidth / 2;
    const visualCenterY = startData.y + baseHeight / 2;
    
    // Scale the visual center position relative to group pivot
    const dx = visualCenterX - pivotX;
    const dy = visualCenterY - pivotY;
    const newVisualCenterX = pivotX + dx * scaleFactor;
    const newVisualCenterY = pivotY + dy * scaleFactor;
    
    // Calculate new CSS left/top from new visual center
    const newX = newVisualCenterX - baseWidth / 2;
    const newY = newVisualCenterY - baseHeight / 2;
    
    const newScale = startData.scale * scaleFactor;
    
    return { x: newX, y: newY, scale: newScale };
  }

  isFrozen() {
    return false;
  }
}
class WhiteboardImage extends WhiteboardObject {
  constructor(data) {
    super({
      ...data,
      type: 'image'
    });
    this.src = data.src || "icons/svg/mystery-man.svg"; // Default Foundry icon
    // Base dimensions (natural image size without scale)
    // Used to calculate displayed sizes when scale changes
    this.baseWidth = data.baseWidth || data.width || 200;
    this.baseHeight = data.baseHeight || data.height || 200;
    // Preserve width/height for backward compatibility (used as initial values)
    this.width = data.width || 200;
    this.height = data.height || 200;
    this.rotation = data.rotation || 0;
    this.scale = data.scale !== undefined ? data.scale : 1; // DRY: common scale for all objects
    // 🔍 SCALE DEBUG: Log initial scale on creation
    if (this.scale !== undefined) {
      console.log(`[SCALE DEBUG] WhiteboardImage constructor: id=${this.id?.slice(-6)}, scale=${this.scale}, baseWidth=${this.baseWidth}, baseHeight=${this.baseHeight}`, {
        timestamp: Date.now(),
        scale: this.scale,
        baseWidth: this.baseWidth,
        baseHeight: this.baseHeight,
        source: 'constructor'
      });
    }
    // Crop properties
    this.crop = data.crop || { top: 0, right: 0, bottom: 0, left: 0 };
    this.maskType = data.maskType || 'rect'; // 'rect' or 'circle'
    this.circleOffset = data.circleOffset || { x: 0, y: 0 };
    this.circleRadius = data.circleRadius !== undefined ? data.circleRadius : null; // null = auto (min(width, height) / 2)
    this.isCropping = false; // Cropping mode state (not saved to DB, runtime only)
    // Border properties (architecturally aligned with WhiteboardText)
    this.borderHex = data.borderHex || DEFAULT_BORDER_HEX;
    this.borderOpacity = data.borderOpacity !== undefined ? data.borderOpacity : DEFAULT_BORDER_OPACITY;
    this.borderWidth = data.borderWidth !== undefined ? data.borderWidth : DEFAULT_BORDER_WIDTH;
    this.borderRadius = data.borderRadius !== undefined ? data.borderRadius : DEFAULT_BORDER_RADIUS;
    // Shadow properties
    this.shadowHex = data.shadowHex || DEFAULT_SHADOW_HEX;
    this.shadowOpacity = data.shadowOpacity !== undefined ? data.shadowOpacity : DEFAULT_SHADOW_OPACITY;
    this.shadowOffsetX = data.shadowOffsetX !== undefined ? data.shadowOffsetX : 4;
    this.shadowOffsetY = data.shadowOffsetY !== undefined ? data.shadowOffsetY : 4;
    // NOTE: frozen is inherited from WhiteboardObject base class
  }

  /**
   * Override polymorphic methods for WhiteboardImage WhiteboardImage
   */

  /**
   * Calculate dimensions considering crop
   * @param {HTMLElement} imageElement - Image element
   * @returns {Object} {width, height, left, top}
   */
  _calculateCroppedDimensions(imageElement) {
    const baseWidth = this.baseWidth || (imageElement?.naturalWidth || 0);
    const baseHeight = this.baseHeight || (imageElement?.naturalHeight || 0);
    const currentScale = this.scale !== undefined ? this.scale : 1;
    const maskType = this.maskType || 'rect';
    const crop = this.crop || { top: 0, right: 0, bottom: 0, left: 0 };
    const circleOffset = this.circleOffset || { x: 0, y: 0 };
    const circleRadius = this.circleRadius;

    if (baseWidth === 0 || baseHeight === 0) {
      return { width: 0, height: 0, left: 0, top: 0 };
    }

    if (maskType === 'rect') {
      // Rect mask: account for crop offsets
      const croppedWidth = baseWidth - crop.left - crop.right;
      const croppedHeight = baseHeight - crop.top - crop.bottom;
      const scaledWidth = croppedWidth * currentScale;
      const scaledHeight = croppedHeight * currentScale;
      const offsetLeft = crop.left * currentScale;
      const offsetTop = crop.top * currentScale;

      return {
        width: scaledWidth,
        height: scaledHeight,
        left: offsetLeft,
        top: offsetTop
      };
    } else if (maskType === 'circle') {
      // // Circle mask: consider circle radius and offset
      const fallback = Math.min(baseWidth, baseHeight) / 2;
      const currentRadius = (circleRadius == null) ? fallback : circleRadius;
      const diameter = currentRadius * 2;
      const scaledDiameter = diameter * currentScale;
      const centerX = baseWidth / 2 + circleOffset.x;
      const centerY = baseHeight / 2 + circleOffset.y;
      const offsetLeft = (centerX - currentRadius) * currentScale;
      const offsetTop = (centerY - currentRadius) * currentScale;

      return {
        width: scaledDiameter,
        height: scaledDiameter,
        left: offsetLeft,
        top: offsetTop
      };
    }

    // // Fallback: no crop
    return {
      width: baseWidth * currentScale,
      height: baseHeight * currentScale,
      left: 0,
      top: 0
    };
  }

  updateClickTarget(container) {
    // // Image-specific logic - update click-target size considering crop
    const imageElement = container.querySelector('.wbe-canvas-image');
    const clickTarget = container.querySelector('.wbe-image-click-target');
    
    if (!clickTarget || !imageElement) return;
    
    // // Get base dimensions
    const baseWidth = this.baseWidth || (imageElement.naturalWidth || 0);
    const baseHeight = this.baseHeight || (imageElement.naturalHeight || 0);
    
    // // Skip update if dimensions are invalid (0 or placeholder)
    if (baseWidth === 0 || baseHeight === 0) {
      return; // Skip update until image loads
    }
    
    // // Also skip if dimensions are placeholder (200px max-width/height from loading state)
    if (baseWidth === 200 && baseHeight === 200 && !imageElement.complete) {
      return; // Skip update until image loads (will be called again after load event)
    }
    
    // // Calculate dimensions considering crop
    const dims = this._calculateCroppedDimensions(imageElement);
    
    // // Set click-target size and position
    // CRITICAL: clickTarget must match container size (visible area) and be at container origin
    // Position dims.left/top is only for imageElement inside imageWrapper, not for clickTarget
    clickTarget.style.width = `${dims.width}px`;
    clickTarget.style.height = `${dims.height}px`;
    clickTarget.style.left = `0px`;  // Always at container origin
    clickTarget.style.top = `0px`;    // Always at container origin
    clickTarget.style.borderRadius = (this.maskType === 'circle') ? "50%" : "0";
    
      // // If dimensions are unknown, wait for image load
    if (dims.width === 0 && dims.height === 0 && imageElement) {
      requestAnimationFrame(() => {
        if (imageElement.complete && imageElement.naturalWidth > 0) {
          const finalDims = this._calculateCroppedDimensions(imageElement);
          if (clickTarget && finalDims.width > 0 && finalDims.height > 0) {
            clickTarget.style.width = `${finalDims.width}px`;
            clickTarget.style.height = `${finalDims.height}px`;
            clickTarget.style.left = `0px`;  // Always at container origin
            clickTarget.style.top = `0px`;    // Always at container origin
            clickTarget.style.borderRadius = (this.maskType === 'circle') ? "50%" : "0";
          }
        }
      });
    }
  }

  applyScaleTransform(container, scale) {
    // // Image-specific logic
    container.style.transform = `rotate(${this.rotation || 0}deg)`;
    container.style.transformOrigin = 'center';
    const imageElement = container.querySelector('.wbe-canvas-image');
    if (imageElement) {
      // Round to prevent subpixel jittering
      const displayWidth = Math.round(this.baseWidth * scale);
      const displayHeight = Math.round(this.baseHeight * scale);
      imageElement.style.width = `${displayWidth}px`;
      imageElement.style.height = `${displayHeight}px`;
      imageElement.style.maxWidth = `${displayWidth}px`;
      imageElement.style.maxHeight = `${displayHeight}px`;
    }
  }

  getElementForHitTest(layer) {
    // For images, use click-target
    return layer.getImageClickTarget(this.id) || layer.getObjectContainer(this.id);
  }

  getSerializationKey() {
    return 'image';
  }

  getImageElementForCopy(layer) {
    // For images, return imageElement for copying
    return layer.getImageElement(this.id);
  }

  onCreated(interactionManager, _options) {
    // Show image control panel after creation
    requestAnimationFrame(() => {
      if (interactionManager.selectedId === this.id) {
        interactionManager._showPanelForObject(this);
      }
    });
  }

  render() {
    const container = document.createElement("div");
    container.id = this.id;
    container.className = "wbe-image-container";
    container.dataset.id = this.id;
    
    // As in old code: container only for positioning, shadow via filter
    const scale = this.scale !== undefined ? this.scale : 1;
    const shadowRgba = this.shadowHex && this.shadowOpacity !== undefined && this.shadowOpacity > 0
      ? hexToRgba(this.shadowHex, this.shadowOpacity)
      : null;
    const shadowOffsetX = this.shadowOffsetX ?? 4;
    const shadowOffsetY = this.shadowOffsetY ?? 4;
    
    // Calculate display dimensions - round to prevent subpixel jittering
    const displayWidth = Math.round(this.baseWidth * scale);
    const displayHeight = Math.round(this.baseHeight * scale);
    
    // Container styles - MUST have explicit width/height for correct stacking context
    // CRITICAL: Use this.zIndex from model, not hardcoded 1000
    // If zIndex not set yet (shouldn't happen, but fallback for safety), use 1000
    const zIndex = this.zIndex !== undefined ? this.zIndex : 1000;
    // Frozen images must have pointer-events: none to allow clicks through them
    const pointerEvents = this.frozen ? 'none' : 'auto';
    // Round position to prevent subpixel jittering
    container.style.cssText = `
            position: absolute;
            left: ${Math.round(this.x)}px;
            top: ${Math.round(this.y)}px;
            width: ${displayWidth}px;
            height: ${displayHeight}px;
            z-index: ${zIndex};
            filter: ${shadowRgba ? `drop-shadow(${shadowOffsetX}px ${shadowOffsetY}px 8px ${shadowRgba})` : 'none'};
            pointer-events: ${pointerEvents};
        `;
    // No "will-change: transform" here: it made Chrome rasterize each image once at the board
    // zoom of the moment and stretch that bitmap on every later zoom, so images (big ones shrunk
    // on the board most of all) went blurry and blocky, worst after a reload (owner 2026-10-11).
    // Images move with left/top, not transform, so the hint bought nothing.

    // Image wrapper for clipping by border-radius (overflow: hidden + border-radius)
    // Needed to clip the image by border-radius so the image does not overflow the rounding
    const imageWrapper = document.createElement("div");
    imageWrapper.className = "wbe-image-wrapper";
    const baseBorderRadius = this.borderRadius !== undefined ? this.borderRadius : DEFAULT_BORDER_RADIUS;
    const baseBorderWidth = this.borderWidth !== undefined ? this.borderWidth : DEFAULT_BORDER_WIDTH;
    // borderRadius IS scaled (relative to image dimensions), borderWidth is NOT (visual constant)
    const scaledBorderRadius = Math.round(baseBorderRadius * scale);
    // CRITICAL: imageWrapper radius must match SVG inner edge
    // This ensures image is clipped correctly inside the border
    const innerRadius = calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth);
    // imageWrapper = same size as image, border is drawn OUTSIDE via negative offset
    imageWrapper.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            width: ${displayWidth}px;
            height: ${displayHeight}px;
            overflow: hidden;
            border-radius: ${innerRadius}px;
            pointer-events: none;
        `;
    
    // Image element (added inside wrapper for border-radius clipping)
    // ALTERNATIVE 1: Use width/height instead of transform: scale()
    // This avoids compensation for borderWidth and borderRadius
    const img = document.createElement("img");
    img.className = "wbe-canvas-image"; // DRY: needed for Layer.getImageElement()
    img.src = this.src;
    
    // Use width/height directly instead of transform: scale()
    // Dimensions will be updated after image load and on scale change
    // NOTE: NO object-fit! We control size explicitly via width/height
    img.style.cssText = `
            position: absolute;
            left: 0px;
            top: 0px;
            width: ${displayWidth}px;
            height: ${displayHeight}px;
            max-width: none;
            max-height: none;
            display: block;
            border: none !important;
            pointer-events: none;
        `;
    
    // Update base dimensions after image load
    // Borders and wrapper sizes will be updated automatically via _updateObjectElement on next Registry update
    img.addEventListener('load', () => {
      const naturalWidth = img.naturalWidth || 0;
      const naturalHeight = img.naturalHeight || 0;
      if (naturalWidth > 0 && naturalHeight > 0) {
        // Store natural dimensions in the object for further calculations
        this.baseWidth = naturalWidth;
        this.baseHeight = naturalHeight;
        // Update displayed dimensions according to current scale
        const currentScale = this.scale !== undefined ? this.scale : 1;
        // 🔍 SCALE DEBUG: Log scale on image load
        console.log(`[SCALE DEBUG] img.onload: id=${this.id?.slice(-6)}, scale=${currentScale}, naturalWidth=${naturalWidth}, naturalHeight=${naturalHeight}`, {
          timestamp: Date.now(),
          scale: currentScale,
          naturalWidth,
          naturalHeight
        });
        // Round to prevent subpixel jittering
        const scaledWidth = Math.round(naturalWidth * currentScale);
        const scaledHeight = Math.round(naturalHeight * currentScale);
        img.style.width = `${scaledWidth}px`;
        img.style.height = `${scaledHeight}px`;
        img.style.maxWidth = `${scaledWidth}px`;
        img.style.maxHeight = `${scaledHeight}px`;
        // Notify Registry about baseWidth/baseHeight update for synchronization
        if (this._updateCallback) {
          this._notifyUpdate({ baseWidth: naturalWidth, baseHeight: naturalHeight });
        }
      }
      // Wrapper dimensions will be updated automatically via _updateObjectElement on the next Registry update
    }, { once: true });
    
    imageWrapper.appendChild(img);
    container.appendChild(imageWrapper);  // ← FIRST element (wrapper with image)

    // Permanent border as SVG (prevents subpixel gaps between border and image)
    // SVG renders as single composited layer, avoiding browser rounding issues
    const borderWidth = this.borderWidth !== undefined ? this.borderWidth : DEFAULT_BORDER_WIDTH;
    const borderRadius = this.borderRadius !== undefined ? this.borderRadius : DEFAULT_BORDER_RADIUS;
    const borderRgba = borderWidth > 0 
      ? hexToRgba(this.borderHex || DEFAULT_BORDER_HEX, this.borderOpacity !== undefined ? this.borderOpacity : DEFAULT_BORDER_OPACITY) 
      : null;
    
    const permanentBorder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    permanentBorder.setAttribute("class", "wbe-image-permanent-border");
    permanentBorder.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            display: block;
            z-index: 999;
            overflow: visible;
        `;
    permanentBorder.setAttribute("viewBox", `0 0 ${displayWidth} ${displayHeight}`);
    
    // Create rect or circle based on mask type
    const isCircle = this.maskType === 'circle';
    let borderShape;
    if (isCircle) {
      borderShape = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      const radius = Math.min(displayWidth, displayHeight) / 2;
      borderShape.setAttribute("cx", `${displayWidth / 2}`);
      borderShape.setAttribute("cy", `${displayHeight / 2}`);
      borderShape.setAttribute("r", `${radius - borderWidth / 2}`);
    } else {
      borderShape = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      borderShape.setAttribute("x", `${borderWidth / 2}`);
      borderShape.setAttribute("y", `${borderWidth / 2}`);
      borderShape.setAttribute("width", `${displayWidth - borderWidth}`);
      borderShape.setAttribute("height", `${displayHeight - borderWidth}`);
      borderShape.setAttribute("rx", `${borderRadius}`);
      borderShape.setAttribute("ry", `${borderRadius}`);
    }
    borderShape.setAttribute("fill", "none");
    borderShape.setAttribute("stroke", borderRgba || "transparent");
    borderShape.setAttribute("stroke-width", `${borderWidth}`);
    borderShape.setAttribute("class", "wbe-permanent-border-shape");
    
    permanentBorder.appendChild(borderShape);
    // Save borderRadius in dataset for persistence
    permanentBorder.dataset.borderRadius = `${borderRadius}`;
    container.appendChild(permanentBorder);  // ← SECOND element

    // Selection border (added as THIRD element)
    // Used for crop mode purple outline and gizmo positioning
    const selectionBorder = document.createElement("div");
    selectionBorder.className = "wbe-image-selection-border";
    selectionBorder.style.cssText = `
            position: absolute;
            left: -${borderWidth}px;
            top: -${borderWidth}px;
            width: ${displayWidth + 2 * borderWidth}px;
            height: ${displayHeight + 2 * borderWidth}px;
            outline: none;
            pointer-events: none;
            display: none;
            z-index: 1000;
        `;
    container.appendChild(selectionBorder);  // ← THIRD element

    // Click target (added as the FOURTH element, as in the old code)
    const clickTarget = document.createElement("div");
    clickTarget.className = "wbe-image-click-target";
    // Frozen images must have pointer-events: none to allow clicks through them
    clickTarget.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            background: transparent;
            pointer-events: none;
        `;
    // Sizes and position will be set via updateClickTarget after the image loads
    container.appendChild(clickTarget);  // ← FOURTH element

    // Resize handle for scale (hidden by default, shown when selected)
    // DRY: reuse of gizmo creation method
    const resizeHandle = WhiteboardObject.createResizeHandle("wbe-image-resize-handle");
    container.appendChild(resizeHandle);
    return container;
  }
  toJSON() {
    return {
      ...super.toJSON(),
      src: this.src,
      width: this.width,
      height: this.height,
      rotation: this.rotation,
      scale: this.scale, // scale: this.scale, // DRY: common scale for all objects
      // Crop properties (saved in DB)
      crop: this.crop,
      maskType: this.maskType,
      circleOffset: this.circleOffset,
      circleRadius: this.circleRadius,
      // Border properties
      borderHex: this.borderHex,
      borderOpacity: this.borderOpacity,
      borderWidth: this.borderWidth,
          borderRadius: this.borderRadius,
      // Shadow properties
          shadowHex: this.shadowHex,
          shadowOpacity: this.shadowOpacity,
          shadowOffsetX: this.shadowOffsetX,
          shadowOffsetY: this.shadowOffsetY,
      // NOTE: frozen is included via super.toJSON()
      // Base dimensions
          baseWidth: this.baseWidth,
          baseHeight: this.baseHeight
      // NOTE: isCropping is NOT saved - this is a runtime state
    };
  }

  /**
   * Enter crop mode
   * @param {WhiteboardLayer} layer - * @param {WhiteboardLayer} layer - Layer for DOM manipulation DOM
   * @param {Registry} registry - Registry of objects
   * @param {SocketController} socketController - Socket controller (optional, for locking)
   * @returns {Promise<void>}
   */
  async enterCropMode(layer, registry, socketController = null) {
    if (!layer || !registry) {
      console.error('[WhiteboardImage] enterCropMode: layer and registry required');
      return;
    }

    const container = layer.getObjectContainer(this.id);
    if (!container) {
      console.warn(`[WhiteboardImage] enterCropMode: container not found for ${this.id}`);
      return;
    }

    // Check if the image is locked by another user
    if (container.dataset.lockedBy && container.dataset.lockedBy !== game.user.id) {
      console.warn(`[WhiteboardImage] enterCropMode: image locked by ${container.dataset.lockedBy}`);
      return;
    }

    // Acquire an authoritative lock BEFORE mutating anything. Abort if denied/timed out.
    // (When there is no active GM, requestLock resolves true immediately — lock-free editing.)
    if (socketController?.lockManager) {
      const granted = await socketController.lockManager.requestLock(this.id, 'image');
      if (!granted) {
        console.warn(`[WhiteboardImage] enterCropMode: lock denied for ${this.id}`);
        ui?.notifications?.info?.('This image is being edited by another user.');
        return;
      }
    }

    // Reset rotation before entering crop mode (crop doesn't support rotated images)
    // This is KISS approach - crop always works in non-rotated coordinate system
    if (this.rotation && this.rotation !== 0) {
      registry.update(this.id, {
        rotation: 0
      }, 'local');
      this.rotation = 0;
    }

    // Set crop state via Registry
    registry.update(this.id, {
      isCropping: true
    }, 'local');

    // Mark container as cropping
    container.setAttribute('data-cropping', 'true');
    container.dataset.lockedBy = game.user.id;

    // Allow UI clicks inside container during cropping
    container.style.setProperty("pointer-events", "auto", "important");

    // Hide resize handle and permanent border
    const resizeHandle = container.querySelector('.wbe-image-resize-handle');
    if (resizeHandle) {
      resizeHandle.style.display = "none";
    }
    const permanentBorder = container.querySelector('.wbe-image-permanent-border');
    if (permanentBorder) {
      permanentBorder.style.display = "none";
    }

    // Disable click target during crop mode to allow deselection
    const clickTarget = layer.getImageClickTarget(this.id);
    if (clickTarget) {
      clickTarget.style.pointerEvents = "none";
    }

    // // Change cursor to default (not move) during crop mode
    container.style.setProperty("cursor", "default", "important");

    // // Show purple border for crop mode
    const selectionBorder = container.querySelector('.wbe-image-selection-border');
    if (selectionBorder) {
      selectionBorder.style.display = "block";
      // CRITICAL: Reset offset in crop mode (permanentBorder is hidden)
      selectionBorder.style.left = "0px";
      selectionBorder.style.top = "0px";
      // For rect mask: purple outline around cropped area
      // For circle mask: purple will be shown via separate circle element, selection border stays blue
      if (this.maskType === 'circle') {
        selectionBorder.style.outline = "1px solid #1c86ff"; // Blue outline - full image bounds
        selectionBorder.style.borderRadius = "0";
      } else {
        selectionBorder.style.outline = "1px solid rgba(128, 0, 255, 0.9)"; // Purple outline for rect crop
        selectionBorder.style.borderRadius = "0";
      }
    }

    // // Create gizmos depending on mask type
    // NOTE: gizmos are positioned further below, AFTER the container has been expanded to
    // full image size by the mask-type block. Positioning them here used the container's
    // pre-crop (shrunk-to-visible) size from a previous crop session and left them stranded
    // crop-offset pixels away from the edges once the container grew to full size.
    const handles = layer.createCropHandles(this.id, this.maskType || 'rect');

    // // Update clip-path
    layer.updateImageClipPath(this.id);
    
    // CRITICAL: For circle mask in crop mode - show full image with preview overlay
    // User sees: semi-transparent full image + bright circle mask area
    if (this.maskType === 'circle') {
      const imageElement = layer.getImageElement(this.id);
      if (imageElement) {
        const scale = this.scale || 1;
        const baseWidth = this.baseWidth || imageElement.naturalWidth || 200;
        const baseHeight = this.baseHeight || imageElement.naturalHeight || 200;
        // Round all dimensions to prevent subpixel jittering
        const fullWidth = Math.round(baseWidth * scale);
        const fullHeight = Math.round(baseHeight * scale);
        
        // 1. Container = full image size, positioned at obj.x/y
        container.style.width = `${fullWidth}px`;
        container.style.height = `${fullHeight}px`;
        container.style.left = `${Math.round(this.x)}px`;
        container.style.top = `${Math.round(this.y)}px`;
        
        // 2. imageElement = full size, semi-transparent, NO clip-path
        imageElement.style.left = '0px';
        imageElement.style.top = '0px';
        imageElement.style.opacity = '0.15';
        imageElement.style.clipPath = 'none';
        
        // 3. imageWrapper = full size
        const imageWrapper = container.querySelector('.wbe-image-wrapper');
        if (imageWrapper) {
          imageWrapper.style.width = `${fullWidth}px`;
          imageWrapper.style.height = `${fullHeight}px`;
        }
        
        // 4. Create cropPreview - bright circle mask area
        let cropPreview = container.querySelector('.wbe-crop-preview');
        if (!cropPreview) {
          cropPreview = document.createElement('img');
          cropPreview.className = 'wbe-crop-preview';
          cropPreview.src = imageElement.src;
          imageWrapper.appendChild(cropPreview);
        }
        
        // Calculate circle clip-path - round to prevent subpixel jittering
        const circleOffset = this.circleOffset || { x: 0, y: 0 };
        const circleRadius = this.circleRadius !== null ? this.circleRadius : Math.min(baseWidth, baseHeight) / 2;
        const centerX = baseWidth / 2 + circleOffset.x;
        const centerY = baseHeight / 2 + circleOffset.y;
        const scaledRadius = Math.round(circleRadius * scale);
        const scaledCenterX = Math.round(centerX * scale);
        const scaledCenterY = Math.round(centerY * scale);
        
        cropPreview.style.cssText = `
          position: absolute;
          left: 0px;
          top: 0px;
          width: ${fullWidth}px;
          height: ${fullHeight}px;
          opacity: 1;
          clip-path: circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px);
          pointer-events: none;
          z-index: 1;
        `;
        
        // 5. Selection border = full size (blue frame around full image)
        if (selectionBorder) {
          selectionBorder.style.width = `${fullWidth}px`;
          selectionBorder.style.height = `${fullHeight}px`;
          selectionBorder.style.left = '0px';
          selectionBorder.style.top = '0px';
        }
        
        // 6. Click target = full size
        const clickTarget = container.querySelector('.wbe-image-click-target');
        if (clickTarget) {
          clickTarget.style.width = `${fullWidth}px`;
          clickTarget.style.height = `${fullHeight}px`;
        }
        
        // 7. Purple circle overlay (border around mask)
        let circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
        if (!circleOverlay) {
          circleOverlay = document.createElement('div');
          circleOverlay.className = 'wbe-crop-circle-overlay';
          container.appendChild(circleOverlay);
        }
        
        const diameter = scaledRadius * 2;
        circleOverlay.style.cssText = `
          position: absolute;
          left: ${scaledCenterX - scaledRadius}px;
          top: ${scaledCenterY - scaledRadius}px;
          width: ${diameter}px;
          height: ${diameter}px;
          border-radius: 50%;
          border: 2px solid rgba(128, 0, 255, 0.9);
          pointer-events: none;
          z-index: 1002;
        `;
      }
    } else {
      // RECT mask in crop mode - show full image with current crop area highlighted
      const imageElement = layer.getImageElement(this.id);
      if (imageElement) {
        const scale = this.scale || 1;
        const baseWidth = this.baseWidth || imageElement.naturalWidth || 200;
        const baseHeight = this.baseHeight || imageElement.naturalHeight || 200;
        const fullWidth = Math.round(baseWidth * scale);
        const fullHeight = Math.round(baseHeight * scale);
        const crop = this.crop || { top: 0, right: 0, bottom: 0, left: 0 };
        
        // 1. Container = full image size
        container.style.width = `${fullWidth}px`;
        container.style.height = `${fullHeight}px`;
        container.style.left = `${Math.round(this.x)}px`;
        container.style.top = `${Math.round(this.y)}px`;
        
        // 2. imageElement = full size, fully opaque (no cropPreview needed for rect crop)
        imageElement.style.left = '0px';
        imageElement.style.top = '0px';
        imageElement.style.width = `${fullWidth}px`;
        imageElement.style.height = `${fullHeight}px`;
        imageElement.style.opacity = '1';
        imageElement.style.clipPath = 'none';
        
        // 3. imageWrapper = full size
        const imageWrapper = container.querySelector('.wbe-image-wrapper');
        if (imageWrapper) {
          imageWrapper.style.width = `${fullWidth}px`;
          imageWrapper.style.height = `${fullHeight}px`;
          imageWrapper.style.borderRadius = '0';
        }
        
        // 4. Remove cropPreview if exists (not needed for rect crop)
        const cropPreview = container.querySelector('.wbe-crop-preview');
        if (cropPreview) {
          cropPreview.remove();
        }
        
        // 5. Selection border = cropped area with purple outline (shows current crop boundaries)
        if (selectionBorder) {
          const croppedWidth = Math.round((baseWidth - crop.left - crop.right) * scale);
          const croppedHeight = Math.round((baseHeight - crop.top - crop.bottom) * scale);
          const cropLeft = Math.round(crop.left * scale);
          const cropTop = Math.round(crop.top * scale);
          selectionBorder.style.width = `${croppedWidth}px`;
          selectionBorder.style.height = `${croppedHeight}px`;
          selectionBorder.style.left = `${cropLeft}px`;
          selectionBorder.style.top = `${cropTop}px`;
        }
        
        // 6. Click target = full size
        const clickTarget = container.querySelector('.wbe-image-click-target');
        if (clickTarget) {
          clickTarget.style.width = `${fullWidth}px`;
          clickTarget.style.height = `${fullHeight}px`;
        }
      }
    }

    // // Update gizmo positions now that the container is at its final crop-mode size
    if (handles) {
      layer.updateCropHandlesPosition(this.id);
    }

    // // Update panel position after updating border in crop mode
    if (window.wbeImageControlPanelUpdate) {
      window.wbeImageControlPanelUpdate();
    }
  }

  /**
   * * Exit crop mode
   * @param {WhiteboardLayer} layer - * @param {WhiteboardLayer} layer - Layer for DOM operations DOM
   * @param {Registry} registry - * @param {Registry} registry - Object registry
   * @param {PersistenceController} persistenceController - Persistence controller (optional)
   * @param {SocketController} socketController - Socket controller (optional, for unlocking)
   * @returns {Promise<void>}
   */
  async exitCropMode(layer, registry, socketController = null) {
    if (!layer || !registry) {
      console.error('[WhiteboardImage] exitCropMode: layer and registry required');
      return;
    }

    const container = layer.getObjectContainer(this.id);
    if (!container) {
      console.warn(`[WhiteboardImage] exitCropMode: container not found for ${this.id}`);
      return;
    }

    // Set crop state via Registry
    registry.update(this.id, {
      isCropping: false
    }, 'local');

    // Close subpanel if open
    if (window.wbeImageControlPanel?.closeSubpanel) {
      window.wbeImageControlPanel.closeSubpanel();
    }

    // Saving occurs automatically via Registry:
    // registry.update() → _handleRegistryChange() → _scheduleSave() → _saveAll()
    // All crop data is already included in toJSON() and will be saved automatically

    // Release the authoritative lock (arbiter broadcasts lockReleased to all clients).
    socketController?.lockManager?.releaseLock(this.id);

    // Remove cropping flags
    container.removeAttribute('data-cropping');
    delete container.dataset.lockedBy;

    // Revert to clickTarget-only interactions outside crop mode
    container.style.setProperty("pointer-events", "none", "important");

    // Removing crop gizmos
    layer.removeCropHandles(this.id);
    
    // Remove circle overlay (for circle mask crop mode)
    const circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
    if (circleOverlay) {
      circleOverlay.remove();
    }
    
    // Remove cropPreview and restore imageElement opacity (for circle mask crop mode)
    const cropPreview = container.querySelector('.wbe-crop-preview');
    if (cropPreview) {
      cropPreview.remove();
    }
    const imageElement = layer.getImageElement(this.id);
    if (imageElement) {
      imageElement.style.opacity = '1';
      // clip-path will be restored by updateImageClipPath below
    }

    // Showing resize handle and restoring cursor (if image is selected)
    const resizeHandle = container.querySelector('.wbe-image-resize-handle');
    
    // CRITICAL: Restore permanentBorder visibility (was hidden in enterCropMode)
    const permanentBorder = container.querySelector('.wbe-image-permanent-border');
    if (permanentBorder) {
      permanentBorder.style.display = "block";
    }
    
    // Checking if image is selected (via InteractionManager)
    const isSelected = container.classList.contains('wbe-selected');
    
    // CRITICAL: Always restore border color if image is selected (regardless of frozen state)
    // The border color should reflect selection state, not frozen state
    // NOTE: _updateObjectElement will be called automatically via registry.update() callback
    // and will restore border color because we added 'isCropping' check in _updateObjectElement
    if (isSelected) {
      if (resizeHandle && !this.frozen) {
        resizeHandle.style.display = "flex";
      }
      
      // Border color will be restored by _updateObjectElement when registry.update() triggers callback
      // The check 'isCropping' in changes ensures border color is restored
    }

    // Restoring click target after crop mode
    const clickTarget = layer.getImageClickTarget(this.id);
    if (clickTarget) {
      clickTarget.style.pointerEvents = "auto";
    }

    // Updating clip-path (removing crop)
    layer.updateImageClipPath(this.id);
  }

  // ==========================================
  // Capabilities Interface
  // ==========================================

  getCapabilities() {
    return {
      scalable: true,
      draggable: true,
      freezable: true
    };
  }

  isEnabled() {
    return !window.WBE_isFeatureEnabled || window.WBE_isFeatureEnabled('images');
  }

  getContainerSelector() {
    return '.wbe-image-container';
  }

  usesTransformScale() {
    return false; // Images use width/height for scaling
  }

  /**
   * Apply group scale transformation (for mass selection scaling)
   * 
   * CRITICAL: Images use width/height for scaling (not transform: scale()),
   * so the container grows from top-left corner, NOT from center.
   * However, we want group scaling to work as if objects scale from their centers.
   * 
   * Algorithm:
   * 1. Calculate visual center of the image (x + displayWidth/2, y + displayHeight/2)
   * 2. Scale the visual center position relative to group pivot
   * 3. Calculate new CSS left/top so that the new visual center is correct
   * 
   * @param {number} scaleFactor - Scale multiplier (1.0 = no change, 1.1 = +10%)
   * @param {number} pivotX - X coordinate of scale pivot point (group center)
   * @param {number} pivotY - Y coordinate of scale pivot point (group center)
   * @param {Object} startData - Original object data { x, y, scale, width, height }
   * @returns {Object} New values { x, y, scale }
   */
  applyGroupScale(scaleFactor, pivotX, pivotY, startData) {
    // Get displayed dimensions at start (baseWidth * startScale)
    const baseWidth = startData.width ?? this.baseWidth ?? 200;
    const baseHeight = startData.height ?? this.baseHeight ?? 200;
    const startScale = startData.scale;
    const startDisplayWidth = baseWidth * startScale;
    const startDisplayHeight = baseHeight * startScale;
    
    // Visual center of the image at start
    const visualCenterX = startData.x + startDisplayWidth / 2;
    const visualCenterY = startData.y + startDisplayHeight / 2;
    
    // Scale the visual center position relative to group pivot
    const dx = visualCenterX - pivotX;
    const dy = visualCenterY - pivotY;
    const newVisualCenterX = pivotX + dx * scaleFactor;
    const newVisualCenterY = pivotY + dy * scaleFactor;
    
    // New scale and new displayed dimensions
    const newScale = startScale * scaleFactor;
    const newDisplayWidth = baseWidth * newScale;
    const newDisplayHeight = baseHeight * newScale;
    
    // Calculate new CSS left/top from new visual center and new dimensions
    const newX = newVisualCenterX - newDisplayWidth / 2;
    const newY = newVisualCenterY - newDisplayHeight / 2;
    
    return { x: newX, y: newY, scale: newScale };
  }

  isFrozen() {
    return this.frozen === true;
  }

  /**
   * Check if image is locked (e.g., in crop mode by another user)
   * @returns {boolean}
   */
  isLocked() {
    return this.type === 'image'; // Images can be locked
  }
}

/**
 * CropGizmoManager - * CropGizmoManager - Crop gizmo management
 * 
 * * Responsibility::
 * - * - Creating DOM elements for gizmos (rect and circle) (rect and circle)
 * - * - Positioning gizmos
 * - Removing gizmos
 * 
 * Does NOT handle events - InteractionManager does that - InteractionManager does that InteractionManager
 */
class CropGizmoManager {
  static CROP_HANDLE_Z_INDEX = 10102; // z-index for crop gizmos
  static HANDLE_SIZE = 12; // Handle size in pixels

  /**
   * Create 4 rect gizmos (top, right, bottom, left) (top, right, bottom, left)
   * @param {HTMLElement} container - @param {HTMLElement} container - Image container
   * @returns {Object} @returns {Object} Object with gizmos {top, right, bottom, left} {top, right, bottom, left}
   */
  static createRectHandles(container) {
    const handles = {};
    const baseStyle = `
      position: absolute;
      width: ${this.HANDLE_SIZE}px;
      height: ${this.HANDLE_SIZE}px;
      background: rgba(128, 0, 255, 0.9);
      border: 2px solid white;
      border-radius: 50%;
      cursor: pointer;
      z-index: ${this.CROP_HANDLE_Z_INDEX};
      pointer-events: auto;
    `;

    const gizmoId = `gizmo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    // Top handle
    handles.top = document.createElement("div");
    handles.top.className = "wbe-crop-handle-top";
    handles.top.style.cssText = baseStyle + `cursor: ns-resize;`;
    handles.top.dataset.gizmoId = `${gizmoId}-top`;
    handles.top.dataset.handleType = 'crop-rect-top';
    container.appendChild(handles.top);

    // Right handle
    handles.right = document.createElement("div");
    handles.right.className = "wbe-crop-handle-right";
    handles.right.style.cssText = baseStyle + `cursor: ew-resize;`;
    handles.right.dataset.gizmoId = `${gizmoId}-right`;
    handles.right.dataset.handleType = 'crop-rect-right';
    container.appendChild(handles.right);

    // Bottom handle
    handles.bottom = document.createElement("div");
    handles.bottom.className = "wbe-crop-handle-bottom";
    handles.bottom.style.cssText = baseStyle + `cursor: ns-resize;`;
    handles.bottom.dataset.gizmoId = `${gizmoId}-bottom`;
    handles.bottom.dataset.handleType = 'crop-rect-bottom';
    container.appendChild(handles.bottom);

    // Left handle
    handles.left = document.createElement("div");
    handles.left.className = "wbe-crop-handle-left";
    handles.left.style.cssText = baseStyle + `cursor: ew-resize;`;
    handles.left.dataset.gizmoId = `${gizmoId}-left`;
    handles.left.dataset.handleType = 'crop-rect-left';
    container.appendChild(handles.left);

    return handles;
  }

  /**
   * Create circle gizmo for radius adjustment
   * @param {HTMLElement} container - @param {HTMLElement} container - Image container
   * @returns {HTMLElement} @returns {HTMLElement} Circle radius adjustment gizmo
   */
  static createCircleHandle(container) {
    const baseStyle = `
      position: absolute;
      width: ${this.HANDLE_SIZE}px;
      height: ${this.HANDLE_SIZE}px;
      background: rgba(128, 0, 255, 0.9);
      border: 2px solid white;
      border-radius: 50%;
      cursor: pointer;
      z-index: ${this.CROP_HANDLE_Z_INDEX};
      pointer-events: auto;
    `;

    const gizmoId = `gizmo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const handle = document.createElement("div");
    handle.className = "wbe-crop-handle-circle-resize";
    handle.style.cssText = baseStyle + `cursor: nw-resize;`;
    handle.dataset.gizmoId = `${gizmoId}-circle`;
    handle.dataset.handleType = 'crop-circle-resize';
    container.appendChild(handle);

    return handle;
  }

  /**
   * Update rect positions of handles
   * @param {Object} handles - Object with handles {top, right, bottom, left}
   * @param {Object} dims - Visible dimensions {width, height, left, top} from _calculateImageVisibleDimensions
   * @param {number} [canvasScale=1] - Canvas zoom level for size compensation
   */
  static updateRectHandlesPosition(handles, dims, canvasScale = 1) {
    if (!handles || !dims) return;
    if (dims.width === 0 || dims.height === 0) return;

    // CRITICAL: Handles are positioned relative to visible area
    // dims.left/top are offsets when container is full-size (crop mode)
    // dims.left/top are 0 when container is shrunk to visible area (normal mode)
    const halfHandleSize = this.HANDLE_SIZE / 2;
    const offsetLeft = dims.left || 0;
    const offsetTop = dims.top || 0;
    
    // Compensate for canvas zoom so handles stay same visual size
    const scaleCompensation = canvasScale > 0 ? `scale(${1 / canvasScale})` : '';

    // Top handle: center of top edge
    if (handles.top) {
      handles.top.style.left = `${offsetLeft + dims.width / 2 - halfHandleSize}px`;
      handles.top.style.top = `${offsetTop - halfHandleSize}px`; // Half outside for better visibility
      handles.top.style.transform = scaleCompensation;
    }

    // Right handle: center of right edge
    if (handles.right) {
      handles.right.style.left = `${offsetLeft + dims.width - halfHandleSize}px`; // Half outside for better visibility
      handles.right.style.top = `${offsetTop + dims.height / 2 - halfHandleSize}px`;
      handles.right.style.transform = scaleCompensation;
    }

    // Bottom handle: center of bottom edge
    if (handles.bottom) {
      handles.bottom.style.left = `${offsetLeft + dims.width / 2 - halfHandleSize}px`;
      handles.bottom.style.top = `${offsetTop + dims.height - halfHandleSize}px`; // Half outside for better visibility
      handles.bottom.style.transform = scaleCompensation;
    }

    // Left handle: center of left edge
    if (handles.left) {
      handles.left.style.left = `${offsetLeft - halfHandleSize}px`; // Half outside for better visibility
      handles.left.style.top = `${offsetTop + dims.height / 2 - halfHandleSize}px`;
      handles.left.style.transform = scaleCompensation;
    }
  }

  /**
   * Update circle handle position
   * @param {HTMLElement} handle - Handle for radius adjustment
   * @param {HTMLElement} imageElement - Image element (unused, kept for API compatibility)
   * @param {Object} circleOffset - Object {x, y} in base coordinates (unused, kept for API compatibility)
   * @param {number} circleRadius - Circle radius in base coordinates (unused, kept for API compatibility)
   * @param {Object} dims - Visible dimensions {width, height, left, top} from _calculateImageVisibleDimensions
   * @param {number} [canvasScale=1] - Canvas zoom level for size compensation
   */
  static updateCircleHandlePosition(handle, imageElement, circleOffset, circleRadius, dims, canvasScale = 1) {
    if (!handle || !dims) return;
    if (dims.width === 0 || dims.height === 0) return;

    // CRITICAL: For circle mask, dims already represents the visible circle bounds
    // dims.width = dims.height = circle diameter (already scaled)
    // Circle center is at the center of visible area
    const visibleCenterX = dims.width / 2;
    const visibleCenterY = dims.height / 2;
    const visibleRadius = dims.width / 2; // Circle: width = height = diameter
    
    // Position gizmo at edge of circle (45 degrees, right-bottom) relative to visible area center
    // Handles are positioned relative to container, which has dimensions dims.width × dims.height
    const handleX = visibleCenterX + visibleRadius * 0.707; // cos(45°) ≈ 0.707
    const handleY = visibleCenterY + visibleRadius * 0.707; // sin(45°) ≈ 0.707

    const halfHandleSize = this.HANDLE_SIZE / 2;
    handle.style.left = `${handleX - halfHandleSize}px`;
    handle.style.top = `${handleY - halfHandleSize}px`;
    
    // Compensate for canvas zoom so handle stays same visual size
    if (canvasScale > 0) {
      handle.style.transform = `scale(${1 / canvasScale})`;
    }
  }

  /**
   * Remove all rect handles
   * @param {Object} handles - Object with handles {top, right, bottom, left}
   */
  static removeRectHandles(handles) {
    if (!handles) return;
    ["top", "right", "bottom", "left"].forEach(key => {
      if (handles[key] && handles[key].parentNode) {
        handles[key].parentNode.removeChild(handles[key]);
      }
      handles[key] = null;
    });
  }

  /**
   * Remove circle handle
   * @param {HTMLElement} handle - Handle to remove
   */
  static removeCircleHandle(handle) {
    if (handle && handle.parentNode) {
      handle.parentNode.removeChild(handle);
    }
  }

  /**
   * Remove all handles (rect and circle) (rect and circle)
   * @param {Object} handles - Object with handles {top, right, bottom, left, circleResize}
   */
  static removeAllHandles(handles) {
    if (!handles) return;
    this.removeRectHandles(handles);
    if (handles.circleResize) {
      this.removeCircleHandle(handles.circleResize);
      handles.circleResize = null;
    }
      }
}

// ==========================================
// 4. Text Styling Panel
// ==========================================
// TextStylingPanelView - Handles DOM creation and manipulation
// ==========================================
class TextStylingPanelView {
  constructor() {
    this.panel = null;
    this.toolbar = null;
    this.activeSubpanel = null;
    this.activeButton = null;
    this.onOutside = null;
    this.onKey = null;
  }

  // UI Helper Methods
  makeSwatch(hex, size = 30) {
    const swatch = document.createElement("div");
    swatch.style.cssText = `
                width: ${size}px;
                height: ${size}px;
                border-radius: 8px;
                border: 1px solid #d0d0d0;
                box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
                cursor: pointer;
                background: ${hex};
                position: relative;
                overflow: hidden;
            `;
    return swatch;
  }
  createSlider(value, {
    min,
    max,
    step = 1,
    format = v => `${Math.round(v)}%`
  }) {
    const wrapper = document.createElement("div");
    wrapper.style.cssText = `
                display: flex;
                align-items: center;
                gap: 10px;
                width: 100%;
            `;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    slider.style.cssText = `
                flex: 1;
                height: 6px;
            `;
    const label = document.createElement("span");
    label.textContent = format(Number(value));
    label.style.cssText = `
                font-size: 12px;
                color: #555;
                width: 48px;
                text-align: right;
            `;
    wrapper.appendChild(slider);
    wrapper.appendChild(label);
    return {
      wrapper,
      slider,
      label,
      update: v => {
        label.textContent = format(Number(v));
      }
    };
  }
  createDropdownInput(value, {
    min,
    max,
    step = 1,
    format = v => `${Math.round(v)}%`,
    presetValues = null, // Array of preset values, e.g. [0, 25, 50, 75, 100]
    onChange = null // Optional callback when value changes
  }) {
    const wrapper = document.createElement("div");
    wrapper.style.cssText = `
                display: flex;
                align-items: center;
                gap: 6px;
            `;
    
    // Generate preset values if not provided
    let presets = presetValues;
    if (!presets) {
      // Default: 4 steps for opacity (0%, 25%, 50%, 75%, 100%)
      if (min === 0 && max === 100 && step === 1) {
        presets = [0, 25, 50, 75, 100];
      } else {
        // Generate presets based on min/max/step
        presets = [];
        const stepCount = Math.min(5, Math.floor((max - min) / step) + 1);
        for (let i = 0; i < stepCount; i++) {
          const val = min + (max - min) * (i / (stepCount - 1));
          presets.push(Math.round(val / step) * step);
        }
      }
    }
    
    // Dropdown
    const dropdown = document.createElement("select");
    dropdown.style.cssText = `
                padding: 4px 8px;
                border: 1px solid #d0d0d0;
                border-radius: 6px;
                background: white;
                font-size: 12px;
                color: #333;
                cursor: pointer;
                min-width: 60px;
            `;
    presets.forEach(preset => {
      const option = document.createElement("option");
      option.value = String(preset);
      option.textContent = format(preset);
      if (Math.abs(Number(value) - preset) < step / 2) {
        option.selected = true;
      }
      dropdown.appendChild(option);
    });
    
    // Input for exact value
    const input = document.createElement("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.cssText = `
                width: 50px;
                padding: 4px 6px;
                border: 1px solid #d0d0d0;
                border-radius: 6px;
                background: white;
                font-size: 12px;
                color: #333;
                text-align: center;
            `;
    
    wrapper.appendChild(dropdown);
    wrapper.appendChild(input);
    
    // The value last set from outside or applied through onChange; what an emptied field goes
    // back to (typing only previews in the field, see the "input" handler).
    let committed = Number(value);

    // Sync functions
    const updateValue = (v) => {
      const numVal = Number(v);
      input.value = String(numVal);
      // Update dropdown to closest preset
      let closestPreset = presets[0];
      let minDiff = Math.abs(numVal - closestPreset);
      presets.forEach(preset => {
        const diff = Math.abs(numVal - preset);
        if (diff < minDiff) {
          minDiff = diff;
          closestPreset = preset;
        }
      });
      dropdown.value = String(closestPreset);
    };
    
    // Initialize value
    updateValue(value);
    
    // Event handlers
    const triggerChange = (val) => {
      // Call onChange callback if provided
      if (onChange && typeof onChange === 'function') {
        onChange(val);
      }
    };
    
    dropdown.addEventListener("change", (e) => {
      const val = Number(e.target.value);
      committed = val;
      updateValue(val);
      triggerChange(val);
    });
    
    input.addEventListener("change", (e) => {
      // An emptied field (a number input also reports text it cannot read as empty) is not a
      // value: Number('') is 0, which the clamp would turn into the minimum (a 1px font).
      if (String(e.target.value).trim() === '' || !Number.isFinite(Number(e.target.value))) {
        updateValue(committed);
        return;
      }
      let val = Number(e.target.value);
      val = Math.max(min, Math.min(max, val)); // Clamp
      val = Math.round(val / step) * step; // Snap to step
      committed = val;
      updateValue(val);
      triggerChange(val);
    });
    
    input.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      if (!isNaN(val) && val >= min && val <= max) {
        updateValue(val);
      }
    });
    
    return {
      wrapper,
      dropdown,
      input,
      update: (v) => { committed = Number(v); updateValue(v); },
      getValue: () => Number(input.value)
    };
  }
  makeMiniButton(text, iconClass = null) {
    const button = document.createElement("button");
    if (iconClass) {
      const icon = document.createElement("i");
      icon.className = iconClass;
      icon.style.cssText = "font-size: 12px;";
      button.appendChild(icon);
    } else {
      button.textContent = text;
    }
    button.style.cssText = `
                width: 24px;
                height: 24px;
                border: 1px solid #666;
                background: #f0f0f0;
                color: #333;
                font-size: 12px;
                font-weight: bold;
                cursor: pointer;
                border-radius: 3px;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.2s ease;
            `;
    return button;
  }
  setMiniActive(button, isActive) {
    if (isActive) {
      button.style.background = "#4a9eff";
      button.style.color = "white";
      button.style.borderColor = "#4a9eff";
    } else {
      button.style.background = "#f0f0f0";
      button.style.color = "#333";
      button.style.borderColor = "#666";
    }
  }
  setButtonActive(button, isActive) {
    if (!button) return;
    if (isActive) {
      button.dataset.active = "1";
      button.style.background = "#e0ebff";
      button.style.borderColor = "#4d8dff";
      button.style.color = "#1a3f8b";
    } else {
      button.dataset.active = "0";
      button.style.background = "#f5f5f7";
      button.style.borderColor = "#d2d2d8";
      button.style.color = "#333";
    }
  }
  makeToolbarButton(label, iconClass, onButtonClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wbe-color-toolbar-btn";
    btn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 44px;
            height: 40px;
            padding: 0;
            border-radius: 10px;
            border: 1px solid #d2d2d8;
            background: #f5f5f7;
            font-size: 16px;
            cursor: pointer;
            transition: all 0.15s ease;
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
        `;
    btn.dataset.active = "0";
    btn.title = label;
    if (iconClass) {
      const icon = document.createElement("i");
      icon.className = iconClass;
      // Universal solution: explicitly set icon color to inherit from button
      icon.style.cssText = "font-size: 18px; color: inherit;";
      btn.appendChild(icon);
    }
    // Universal solution: automatically set initial inactive state
    // This ensures the correct icon color from the start
    this.setButtonActive(btn, false);
    btn.addEventListener("mouseenter", () => {
      if (btn.dataset.active === "1") return;
      btn.style.background = "#ededf8";
    });
    btn.addEventListener("mouseleave", () => {
      if (btn.dataset.active === "1") return;
      this.setButtonActive(btn, false);
    });
    if (onButtonClick) {
      btn.addEventListener("click", onButtonClick);
    }
    return btn;
  }
  render(data, onSubpanelOpen) {
    // Create panel DOM structure
    const panel = document.createElement("div");
    panel.className = "wbe-text-styling-panel";
    panel.style.cssText = `
            position: fixed;
            background: white;
            border: 1px solid #d7d7d7;
            border-radius: 14px;
            box-shadow: 0 12px 28px rgba(0, 0, 0, 0.22);
            padding: 6px;
            z-index: ${ZINDEX_TEXT_COLOR_PICKER};
            pointer-events: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            transform: translateX(-50%) scale(0.9) translateY(12px);
            opacity: 0;
            transition: all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        `;

    // IMPORTANT: Add stopPropagation to prevent Foundry from handling panel clicks
    // CRITICAL: Also prevent blur on textSpan when clicking panel buttons (but NOT sliders!)
    panel.addEventListener("mousedown", ev => {
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      
      // Only preventDefault for buttons, not for sliders/inputs
      // Sliders need mousedown to work properly
      const target = ev.target;
      const isSlider = target.tagName === 'INPUT' && target.type === 'range';
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
      
      if (!isSlider && !isInput) {
        // Prevent blur on textSpan - keep editing mode active
        // This allows formatting selected text without losing focus
        ev.preventDefault();
      }
    }, true); // Use capture phase to intercept before blur
    const toolbar = document.createElement("div");
    toolbar.style.cssText = `
            display: flex;
            gap: 12px;
            position: relative;
        `;

    // Create toolbar buttons
    if (onSubpanelOpen) {
      const textBtn = this.makeToolbarButton("Text", "fas fa-font", () => onSubpanelOpen("text", textBtn));
      const bgBtn = this.makeToolbarButton("Background", "fas fa-fill", () => onSubpanelOpen("background", bgBtn));
      const borderBtn = this.makeToolbarButton("Border", "fas fa-border-all", () => onSubpanelOpen("border", borderBtn));
      const rotateBtn = this.makeToolbarButton("Rotate", "fas fa-sync-alt", () => onSubpanelOpen("rotation", rotateBtn));
      
      // Copy/Apply Style buttons
      const copyStyleBtn = this.makeToolbarButton("Copy Style", "fas fa-eye-dropper", () => {
        window.Whiteboard?.interaction?.copyStyle(window.Whiteboard?.interaction?.selectedId);
      });
      const applyStyleBtn = this.makeToolbarButton("Apply Style", "fas fa-paint-roller", () => {
        window.Whiteboard?.interaction?.applyStyle(window.Whiteboard?.interaction?.selectedId);
      });
      
      toolbar.appendChild(textBtn);
      toolbar.appendChild(bgBtn);
      toolbar.appendChild(borderBtn);
      toolbar.appendChild(rotateBtn);
      toolbar.appendChild(copyStyleBtn);
      toolbar.appendChild(applyStyleBtn);
    }
    panel.appendChild(toolbar);
    this.panel = panel;
    this.toolbar = toolbar;
    return panel;
  }
  getUIHelpers() {
    return {
      makeSwatch: (hex, size) => this.makeSwatch(hex, size),
      createSlider: (value, options) => this.createSlider(value, options),
      createDropdownInput: (value, options) => this.createDropdownInput(value, options),
      makeMiniButton: (text, iconClass) => this.makeMiniButton(text, iconClass),
      setMiniActive: (button, isActive) => this.setMiniActive(button, isActive)
    };
  }
  bindEvents(controller, onOutsideCallback, onKeyCallback) {
    // Store callbacks for cleanup
    this.onOutside = onOutsideCallback;
    this.onKey = onKeyCallback;

    // Register global event listeners
    setTimeout(() => {
      document.addEventListener("mousedown", this.onOutside, true);
    }, 0);
    document.addEventListener("keydown", this.onKey);
  }
  positionSubpanel(_isPanelAbove = true) {
    // Subpanel ALWAYS goes BELOW the main panel, centered
    if (!this.activeSubpanel || !this.panel) return;
    
    // Center subpanel horizontally relative to panel center
    const panelWidth = this.panel.offsetWidth || 200;
    const subpanelWidth = this.activeSubpanel.offsetWidth || 200;
    const left = (panelWidth - subpanelWidth) / 2;
    this.activeSubpanel.style.left = `${left}px`;
    
    // Always position below panel
    const panelHeight = this.panel.offsetHeight || 50;
    this.activeSubpanel.style.top = `${panelHeight + 8}px`;
  }
  closeSubpanel(setButtonActiveFn) {
    // Close active subpanel and reset button state
    if (this.activeSubpanel) {
      this.activeSubpanel.remove();
      this.activeSubpanel = null;
    }
    if (this.activeButton && setButtonActiveFn) {
      setButtonActiveFn(this.activeButton, false);
      this.activeButton = null;
    }
  }
  isClickInside(ev) {
    if (!this.panel) return false;
    const path = ev.composedPath();
    // Check panel, subpanel, and color picker popups
    const isInPanel = path.includes(this.panel) || (this.activeSubpanel && path.includes(this.activeSubpanel));
    if (isInPanel) return true;
    // Check if click is on color picker elements
    const target = ev.target;
    if (target?.closest?.('.wbe-color-swatches-popup') || target?.closest?.('.pcr-app')) {
      return true;
    }
    return false;
  }
  destroy() {
    // Remove global event listeners
    if (this.onOutside) {
      try {
        document.removeEventListener("mousedown", this.onOutside, true);
      } catch {}
    }
    if (this.onKey) {
      document.removeEventListener("keydown", this.onKey);
    }

    // Remove DOM elements
    if (this.activeSubpanel) {
      this.activeSubpanel.remove();
      this.activeSubpanel = null;
    }
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
    }
    this.toolbar = null;
    this.activeButton = null;
    this.onOutside = null;
    this.onKey = null;
  }
}

// ==========================================
// TextStylingController - Handles registry updates
// ==========================================
class TextStylingController {
  constructor(registry, textId, layer) {
    this.registry = registry;
    this.textId = textId;
    this.layer = layer;
  }
  
  // Helper to update lastTextStyle in InteractionManager
  _updateLastTextStyle(changes) {
    const im = window.Whiteboard?.interaction;
    if (im?.lastTextStyle) {
      Object.assign(im.lastTextStyle, changes);
    }
  }
  
  handleColorChange(hex, opacity) {
    // Store hex + opacity separately (not rgba string)
    this.registry.update(this.textId, {
      color: hex,
      colorOpacity: opacity
    }, 'local');
    this._updateLastTextStyle({ color: hex, colorOpacity: opacity });
  }
  handleBackgroundColorChange(hex, opacity) {
    this.registry.update(this.textId, {
      backgroundColor: hex,
      backgroundColorOpacity: opacity
    }, 'local');
    this._updateLastTextStyle({ backgroundColor: hex, backgroundColorOpacity: opacity });
  }
  handleFontChange(fontFamily, fontSize, fontWeight, fontStyle) {
    const obj = this.registry.get(this.textId);
    const textElement = this.layer?.getTextElement(this.textId);
    // A text saved with `scale` is converted in the same update (wbe-text-corner-font-size, D6):
    // the panel shows and sets its visible size, so fold the scale into the font, the inline
    // sizes and a fixed width first, then apply the new font with `scale` 1.
    // The position goes with it (_scaledTextConversion): a scaled text is drawn around its centre,
    // so without a new x, y the converted text would jump right and down.
    const conversion = obj && obj.scale > 0 && obj.scale !== 1 && textElement
      ? (window.Whiteboard?.interaction?._scaledTextConversion?.(obj)
        ?? scaledTextChanges(obj, 1, domTextMeasure(textElement, obj.lineHeight ?? 1.2)))
      : {};
    // An auto-width text refits to the new font in the same update (one undo step); a
    // fixed-width text keeps its width and wraps.
    const widthChanges = widthUpdateFor(
      { ...obj, ...conversion },
      textElement,
      { fontFamily, fontSize, fontWeight, fontStyle, ...(conversion.text !== undefined ? { html: conversion.text } : {}) }
    );
    this.registry.update(this.textId, {
      ...conversion,
      fontFamily,
      fontSize,
      fontWeight,
      fontStyle,
      ...widthChanges
    }, 'local');
    // The remembered size is a size on screen (text-width.mjs, rememberedFontSize).
    this._updateLastTextStyle({
      fontFamily,
      fontSize: rememberedFontSize(fontSize, canvas?.stage?.scale?.x || 1),
      fontWeight,
      fontStyle
    });
  }
  handleAlignmentChange(textAlign) {
    this.registry.update(this.textId, {
      textAlign
    }, 'local');
    this._updateLastTextStyle({ textAlign });
  }
  handleLineHeightChange(lineHeight) {
    this.registry.update(this.textId, {
      lineHeight
    }, 'local');
    this._updateLastTextStyle({ lineHeight });
  }
  handleBorderChange(borderColor, borderOpacity, borderWidth) {
    this.registry.update(this.textId, {
      borderColor,
      borderOpacity,
      borderWidth
    }, 'local');
    // Border is not part of lastTextStyle (it's object-specific, not text formatting)
  }
  handleRotationChange(rotation) {
    this.registry.update(this.textId, {
      rotation
    }, 'local');
    // Rotation is not part of lastTextStyle (it's object-specific, not text formatting)
  }
}

// ==========================================
// PanelPositionManager - Handles panel positioning
// ==========================================
class PanelPositionManager {
  constructor(panelElement, containerElement, viewInstance) {
    this.panel = panelElement;
    this.container = containerElement;
    this.view = viewInstance;
    this.canvasObserver = null;
    this.lastContainerRect = null;
  }
  init() {
    // Initial position - wait for panel to be rendered
    requestAnimationFrame(() => {
      this.update();
      requestAnimationFrame(() => {
        // Apply transform after initial render
        this.panel.style.transform = "translateX(-50%) scale(.9) translateY(32px)";
        this.panel.style.opacity = "1";
        // Update position again after transform is applied
        this.update();
      });
    });

    // Listen to canvas pan/zoom events
    this.canvasObserver = () => {
      if (this.panel && this.container) {
        this.checkAndUpdatePosition();
      }
    };
    Hooks.on("canvasPan", this.canvasObserver);
    Hooks.on("canvasZoom", this.canvasObserver);
  }
  update() {
    if (!this.container || !this.panel) return;

    // Unification: use the content element for positioning (text or image)
    // For TEXT: use textElement (accounts for scale transform)
    // For IMAGE: use container (imageElement may be larger than visible area after crop)
    const textElement = this.container.querySelector('.wbe-canvas-text');
    const imageElement = this.container.querySelector('.wbe-canvas-image');
    // For images, always use container (visible area after crop)
    // For text, use textElement if available
    const targetElement = imageElement ? this.container : (textElement || this.container);
    const rect = targetElement.getBoundingClientRect();
    const panelRect = this.panel.getBoundingClientRect();
    const panelWidth = panelRect.width || 300;
    const minMargin = 10;
    const topThreshold = 150;

    // Center panel horizontally relative to object (unified for all types)
    let panelCenterX = rect.left + rect.width / 2;
    const halfPanelWidth = panelWidth / 2;

    // Check boundaries
    if (panelCenterX - halfPanelWidth < minMargin) {
      panelCenterX = minMargin + halfPanelWidth;
    }
    if (panelCenterX + halfPanelWidth > window.innerWidth - minMargin) {
      panelCenterX = window.innerWidth - minMargin - halfPanelWidth;
    }
    this.panel.style.left = `${panelCenterX}px`;

    // Vertical positioning (unified for all types)
    // When panel is above object, leave extra space for subpanel below it
    const isPanelAbove = rect.top >= topThreshold;
    const subpanelSpace = 45; // Space for subpanel below main panel
    if (isPanelAbove) {
      this.panel.style.top = `${rect.top - 110 - subpanelSpace}px`;
    } else {
      this.panel.style.top = `${rect.bottom + minMargin}px`;
    }
    
    // Store panel position info for subpanel positioning
    this.isPanelAbove = isPanelAbove;

    // Update subpanel position if view exists
    if (this.view && typeof this.view.positionSubpanel === 'function') {
      this.view.positionSubpanel(this.isPanelAbove);
    }
  }
  checkAndUpdatePosition() {
    if (!this.panel || !this.container) return;
    // Unification: use the content element for positioning (text or image)
    // For images, always use container (visible area after crop)
    const textElement = this.container.querySelector('.wbe-canvas-text');
    const imageElement = this.container.querySelector('.wbe-canvas-image');
    const targetElement = imageElement ? this.container : (textElement || this.container);
    const rect = targetElement.getBoundingClientRect();
    const rectKey = `${rect.left},${rect.top},${rect.width},${rect.height}`;

    // Only update if position actually changed
    if (rectKey !== this.lastContainerRect) {
      this.lastContainerRect = rectKey;
      this.update();
    }
  }
  destroy() {
    if (this.canvasObserver) {
      Hooks.off("canvasPan", this.canvasObserver);
      Hooks.off("canvasZoom", this.canvasObserver);
      this.canvasObserver = null;
    }
    this.view = null;
  }
}

// ==========================================
// Subpanel Classes
// ==========================================
class TextSubpanel {
  constructor(controller, stylingData, uiHelpers) {
    this.controller = controller;
    this.stylingData = stylingData; // { textColor: {hex, opacity}, fontFamily, fontSize, fontWeight, fontStyle, textAlign }
    this.uiHelpers = uiHelpers; // { makeSwatch, createSlider, makeMiniButton, setMiniActive }
    this.element = null;
  }
  async render() {
    const sub = document.createElement("div");
    sub.className = "wbe-color-subpanel";
    sub.style.cssText = `
                position: absolute;
                background: white;
                border: 1px solid #dcdcdc;
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
                padding: 10px 14px;
                display: flex;
                align-items: center;
                gap: 12px;
                pointer-events: auto;
            `;
    
    // Color controls (swatch + opacity slider)
    const colorGroup = document.createElement("div");
    colorGroup.style.cssText = "display: flex; align-items: center; gap: 6px;";
    sub.appendChild(colorGroup);
    const swatch = this.uiHelpers.makeSwatch(this.stylingData.textColor.hex);
    colorGroup.appendChild(swatch);
    
    // Use Vanilla Picker instead of native color input
    let currentTextColor = this.stylingData.textColor.hex;
    if (window.WBE_attachColorPicker) {
      window.WBE_attachColorPicker(swatch, currentTextColor, (hex) => {
        currentTextColor = hex;
        this.controller.handleColorChange(hex, Number(opacityInput.value));
      });
    }
    
    const {
      wrapper: opacityRow,
      input: opacityInput,
      update: updateOpacityLabel
    } = this.uiHelpers.createDropdownInput(this.stylingData.textColor.opacity, {
      min: 0,
      max: 100,
      step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: (opacity) => {
        this.controller.handleColorChange(currentTextColor, opacity);
      }
    });
    colorGroup.appendChild(opacityRow);
    
    // Font controls (buttons)
    const fontControls = document.createElement("div");
    fontControls.style.cssText = "display: flex; gap: 4px;";
    sub.appendChild(fontControls);
    const boldBtn = this.uiHelpers.makeMiniButton("B");
    const italicBtn = this.uiHelpers.makeMiniButton("I");
    const regularBtn = this.uiHelpers.makeMiniButton("Aa");
    const textAlignLeftBtn = this.uiHelpers.makeMiniButton("", "fas fa-align-left");
    const textAlignCenterBtn = this.uiHelpers.makeMiniButton("", "fas fa-align-center");
    const textAlignRightBtn = this.uiHelpers.makeMiniButton("", "fas fa-align-right");
    let isBold = normalizeFontWeight(this.stylingData.fontWeight) >= 600;
    let isItalic = normalizeFontStyle(this.stylingData.fontStyle) === "italic";
    let currentTextAlign = this.stylingData.textAlign || DEFAULT_TEXT_ALIGN;
    let currentFontFamily = this.stylingData.fontFamily || DEFAULT_FONT_FAMILY;
    let currentFontSize = this.stylingData.fontSize || DEFAULT_FONT_SIZE;
    const syncFontButtons = () => {
      this.uiHelpers.setMiniActive(boldBtn, isBold);
      this.uiHelpers.setMiniActive(italicBtn, isItalic);
      this.uiHelpers.setMiniActive(regularBtn, !isBold && !isItalic);
    };
    const syncAlignmentButtons = () => {
      this.uiHelpers.setMiniActive(textAlignLeftBtn, currentTextAlign === "left");
      this.uiHelpers.setMiniActive(textAlignCenterBtn, currentTextAlign === "center");
      this.uiHelpers.setMiniActive(textAlignRightBtn, currentTextAlign === "right");
    };
    const applyFontSelection = () => {
      const weight = isBold ? 700 : DEFAULT_FONT_WEIGHT;
      const style = isItalic ? "italic" : DEFAULT_FONT_STYLE;
      this.controller.handleFontChange(currentFontFamily, currentFontSize, weight, style);
      syncFontButtons();
    };
    const applyAlignmentSelection = alignment => {
      currentTextAlign = alignment;
      this.controller.handleAlignmentChange(alignment);
      syncAlignmentButtons();
    };
    const applyFontFamilySelection = fontFamily => {
      currentFontFamily = fontFamily;
      this.controller.handleFontChange(fontFamily, currentFontSize, isBold ? 700 : DEFAULT_FONT_WEIGHT, isItalic ? "italic" : DEFAULT_FONT_STYLE);
    };
    const applyFontSizeSelection = fontSize => {
      currentFontSize = fontSize;
      this.controller.handleFontChange(currentFontFamily, fontSize, isBold ? 700 : DEFAULT_FONT_WEIGHT, isItalic ? "italic" : DEFAULT_FONT_STYLE);
    };
    // Helper: check if there's an active selection inside the text span
    const hasInlineSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;
      
      // Check if selection is inside our text span
      const textSpan = this.controller.layer?.getTextSpan(this.controller.textId);
      if (!textSpan) return false;
      
      const range = selection.getRangeAt(0);
      return textSpan.contains(range.commonAncestorContainer);
    };
    
    // While a panel field has focus the document selection lives in that field. Before B/I/
    // clear decide between "selection" and "whole text", put the remembered text selection
    // back (see WhiteboardText.restoreSavedSelection).
    const restoreTextSelection = () => {
      const textSpan = this.controller.layer?.getTextSpan(this.controller.textId);
      if (!textSpan || textSpan.contentEditable !== "true" || document.activeElement === textSpan) return;
      this.controller.registry.get(this.controller.textId)?.restoreSavedSelection?.();
    };

    // Helper: apply inline formatting via execCommand
    const applyInlineFormat = (command) => {
      document.execCommand(command, false, null);
      // Trigger save of HTML content
      const textSpan = this.controller.layer?.getTextSpan(this.controller.textId);
      if (textSpan) {
        const content = textSpan.innerHTML.trim();
        this.controller.registry.update(this.controller.textId, { text: sanitizeHtml(content) }, 'local');
      }
    };
    
    boldBtn.addEventListener("click", () => {
      restoreTextSelection();
      if (hasInlineSelection()) {
        // Inline formatting for selection
        applyInlineFormat('bold');
      } else {
        // Whole block formatting
      isBold = !isBold;
      applyFontSelection();
      }
    });
    italicBtn.addEventListener("click", () => {
      restoreTextSelection();
      if (hasInlineSelection()) {
        // Inline formatting for selection
        applyInlineFormat('italic');
      } else {
        // Whole block formatting
      isItalic = !isItalic;
      applyFontSelection();
      }
    });
    regularBtn.addEventListener("click", () => {
      restoreTextSelection();
      if (hasInlineSelection()) {
        // Remove inline formatting from selection
        applyInlineFormat('removeFormat');
      } else {
        // Whole block formatting
      isBold = false;
      isItalic = false;
      applyFontSelection();
      }
    });
    textAlignLeftBtn.addEventListener("click", () => applyAlignmentSelection("left"));
    textAlignCenterBtn.addEventListener("click", () => applyAlignmentSelection("center"));
    textAlignRightBtn.addEventListener("click", () => applyAlignmentSelection("right"));
    fontControls.appendChild(regularBtn);
    fontControls.appendChild(boldBtn);
    fontControls.appendChild(italicBtn);
    fontControls.appendChild(textAlignLeftBtn);
    fontControls.appendChild(textAlignCenterBtn);
    fontControls.appendChild(textAlignRightBtn);
    syncFontButtons();
    syncAlignmentButtons();
    
    // Font family selector
    const fontFamilyGroup = document.createElement("div");
    fontFamilyGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";
    sub.appendChild(fontFamilyGroup);
    const fontLabel = document.createElement("span");
    fontLabel.textContent = "Font:";
    fontLabel.style.cssText = "font-size: 12px; color: #555; white-space: nowrap;";
    fontFamilyGroup.appendChild(fontLabel);
    const fontSelect = document.createElement("select");
    fontSelect.style.cssText = `
                min-width: 120px;
                padding: 6px 8px;
                border: 1px solid #d0d0d0;
                border-radius: 6px;
                background: white;
                font-size: 12px;
                color: #333;
                cursor: pointer;
            `;
    fontFamilyGroup.appendChild(fontSelect);
    const populateFontDropdown = async () => {
      const availableFonts = await getAvailableFonts();
      fontSelect.innerHTML = '';
      for (const font of availableFonts) {
        const option = document.createElement("option");
        option.value = font;
        option.textContent = font;
        option.style.fontFamily = font;
        if (font === currentFontFamily) {
          option.selected = true;
        }
        fontSelect.appendChild(option);
      }
    };
    fontSelect.value = currentFontFamily;
    await populateFontDropdown();
    fontSelect.addEventListener("change", e => {
      applyFontFamilySelection(e.target.value);
    });
    
    // Font size slider
    const fontSizeGroup = document.createElement("div");
    fontSizeGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";
    sub.appendChild(fontSizeGroup);
    const fontSizeLabel = document.createElement("span");
    fontSizeLabel.textContent = "Size:";
    fontSizeLabel.style.cssText = "font-size: 12px; color: #555; white-space: nowrap;";
    fontSizeGroup.appendChild(fontSizeLabel);
    const {
      wrapper: fontSizeRow
    } = this.uiHelpers.createDropdownInput(currentFontSize, {
      // The corner handle can make any size in this range (wbe-text-corner-font-size, D9).
      min: MIN_FONT_SIZE,
      max: MAX_FONT_SIZE,
      step: 1,
      format: v => `${Math.round(v)}px`,
      presetValues: [8, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72, 96, 128, 192, 256],
      onChange: (fontSize) => {
        applyFontSizeSelection(fontSize);
      }
    });
    fontSizeGroup.appendChild(fontSizeRow);
    // No extra listeners on the field: createDropdownInput keeps the field and the list in step.
    // An "input" echo here used to write Number('') = 0 into a field the user had just emptied,
    // and leaving the field then clamped that 0 to the smallest size.
    
    // Line height control
    let currentLineHeight = this.stylingData.lineHeight !== undefined ? this.stylingData.lineHeight : 1.2;
    const lineHeightGroup = document.createElement("div");
    lineHeightGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";
    sub.appendChild(lineHeightGroup);
    const lineHeightLabel = document.createElement("span");
    lineHeightLabel.textContent = "Line:";
    lineHeightLabel.style.cssText = "font-size: 12px; color: #555; white-space: nowrap;";
    lineHeightGroup.appendChild(lineHeightLabel);
    const {
      wrapper: lineHeightRow,
      input: lineHeightInput,
      update: updateLineHeightLabel
    } = this.uiHelpers.createDropdownInput(currentLineHeight, {
      min: 0.8,
      max: 3,
      step: 0.1,
      format: v => `${Number(v).toFixed(1)}`,
      presetValues: [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3],
      onChange: (lineHeight) => {
        currentLineHeight = lineHeight;
        this.controller.handleLineHeightChange(lineHeight);
      }
    });
    lineHeightGroup.appendChild(lineHeightRow);
    lineHeightInput.addEventListener("change", () => {
      updateLineHeightLabel(Number(lineHeightInput.value));
    });
    lineHeightInput.addEventListener("input", () => {
      updateLineHeightLabel(Number(lineHeightInput.value));
    });
    
    opacityInput.addEventListener("change", () => {
      updateOpacityLabel(Number(opacityInput.value));
    });
    opacityInput.addEventListener("input", () => {
      updateOpacityLabel(Number(opacityInput.value));
    });
    this.element = sub;
    return sub;
  }
}
class BackgroundSubpanel {
  constructor(controller, stylingData, uiHelpers) {
    this.controller = controller;
    this.stylingData = stylingData; // { backgroundColor: {hex, opacity} }
    this.uiHelpers = uiHelpers;
    this.element = null;
  }
  render() {
    const sub = document.createElement("div");
    sub.className = "wbe-color-subpanel";
    sub.style.cssText = `
                position: absolute;
                background: white;
                border: 1px solid #dcdcdc;
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
                padding: 10px 14px;
                display: flex;
                align-items: center;
                gap: 10px;
                pointer-events: auto;
            `;
    
    const swatch = this.uiHelpers.makeSwatch(this.stylingData.backgroundColor.hex, 26);
    sub.appendChild(swatch);
    
    // Use Vanilla Picker instead of native color input
    let currentBgColor = this.stylingData.backgroundColor.hex;
    if (window.WBE_attachColorPicker) {
      window.WBE_attachColorPicker(swatch, currentBgColor, (hex) => {
        currentBgColor = hex;
        this.controller.handleBackgroundColorChange(hex, Number(opacityInput.value));
      });
    }
    
    const {
      wrapper: opacityRow,
      input: opacityInput,
      update: updateOpacityLabel
    } = this.uiHelpers.createDropdownInput(this.stylingData.backgroundColor.opacity, {
      min: 0,
      max: 100,
      step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: (opacity) => {
        this.controller.handleBackgroundColorChange(currentBgColor, opacity);
      }
    });
    sub.appendChild(opacityRow);
    opacityInput.addEventListener("change", () => {
      updateOpacityLabel(Number(opacityInput.value));
    });
    opacityInput.addEventListener("input", () => {
      updateOpacityLabel(Number(opacityInput.value));
    });
    this.element = sub;
    return sub;
  }
}
class BorderSubpanel {
  constructor(controller, stylingData, uiHelpers) {
    this.controller = controller;
    this.stylingData = stylingData; // { borderColor: {hex, opacity}, borderWidth }
    this.uiHelpers = uiHelpers;
    this.element = null;
  }
  render() {
    const sub = document.createElement("div");
    sub.className = "wbe-color-subpanel";
    sub.style.cssText = `
                position: absolute;
                background: white;
                border: 1px solid #dcdcdc;
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
                padding: 10px 14px;
                display: flex;
                align-items: center;
                gap: 10px;
                pointer-events: auto;
            `;
    
    const currentBorderWidth = this.stylingData.borderWidth || DEFAULT_BORDER_WIDTH;
    const swatch = this.uiHelpers.makeSwatch(this.stylingData.borderColor.hex, 26);
    swatch.style.opacity = currentBorderWidth > 0 ? "1" : "0.45";
    sub.appendChild(swatch);
    
    // Use Vanilla Picker instead of native color input
    let currentBorderColor = this.stylingData.borderColor.hex;
    const sync = () => {
      const width = Number(borderWidthInput.value);
      const opacity = Number(borderOpacityInput.value);
      updateBorderOpacityLabel(opacity);
      updateBorderWidthLabel(width);
      swatch.style.opacity = width > 0 ? "1" : "0.45";
      this.controller.handleBorderChange(currentBorderColor, opacity, width);
    };
    
    if (window.WBE_attachColorPicker) {
      window.WBE_attachColorPicker(swatch, currentBorderColor, (hex) => {
        currentBorderColor = hex;
        sync();
      });
    }
    const {
      wrapper: borderOpacityRow,
      input: borderOpacityInput,
      update: updateBorderOpacityLabel
    } = this.uiHelpers.createDropdownInput(this.stylingData.borderColor.opacity, {
      min: 0,
      max: 100,
      step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: sync
    });
    sub.appendChild(borderOpacityRow);
    
    // Width label
    const widthLabel = document.createElement("span");
    widthLabel.textContent = "Width:";
    widthLabel.style.cssText = "font-size: 11px; color: #666; white-space: nowrap;";
    sub.appendChild(widthLabel);
    
    const {
      wrapper: borderWidthRow,
      input: borderWidthInput,
      update: updateBorderWidthLabel
    } = this.uiHelpers.createDropdownInput(currentBorderWidth, {
      min: 0,
      max: 12,
      step: 1,
      format: v => {
        const numeric = Number(v) || 0;
        return `${Math.round(numeric)}px`;
      },
      presetValues: [0, 1, 2, 4, 6, 8, 12],
      onChange: sync
    });
    sub.appendChild(borderWidthRow);
    borderOpacityInput.addEventListener("input", () => {
      updateBorderOpacityLabel(Number(borderOpacityInput.value));
      updateBorderWidthLabel(Number(borderWidthInput.value));
      swatch.style.opacity = Number(borderWidthInput.value) > 0 ? "1" : "0.45";
    });
    borderWidthInput.addEventListener("input", () => {
      updateBorderOpacityLabel(Number(borderOpacityInput.value));
      updateBorderWidthLabel(Number(borderWidthInput.value));
      swatch.style.opacity = Number(borderWidthInput.value) > 0 ? "1" : "0.45";
    });
    this.element = sub;
    return sub;
  }
}

// ==========================================
// RotationSubpanel - Shared subpanel for rotation (text and image)
// DRY: Single implementation for both object types
// KISS: One slider with center at 0°, drag left/right to rotate
// ==========================================
class RotationSubpanel {
  constructor(controller, currentRotation, uiHelpers) {
    this.controller = controller;
    this.currentRotation = currentRotation || 0;
    this.uiHelpers = uiHelpers;
    this.element = null;
  }
  render() {
    const sub = document.createElement("div");
    sub.className = "wbe-color-subpanel wbe-rotation-subpanel";
    sub.style.cssText = `
      position: absolute;
      background: white;
      border: 1px solid #dcdcdc;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      pointer-events: auto;
    `;

    // Left rotation button (-90°)
    const leftBtn = document.createElement("button");
    leftBtn.type = "button";
    leftBtn.title = "Rotate left 15°";
    leftBtn.style.cssText = `
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid #d0d0d0;
      background: #f5f5f7;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    `;
    const leftIcon = document.createElement("i");
    leftIcon.className = "fas fa-undo";
    leftIcon.style.cssText = "font-size: 14px; color: #333;";
    leftBtn.appendChild(leftIcon);
    sub.appendChild(leftBtn);

    // Single slider: -180 to +180, center is 0
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "-180";
    slider.max = "180";
    slider.step = "1";
    slider.value = String(Math.max(-180, Math.min(180, this.currentRotation)));
    slider.style.cssText = "width: 140px; height: 6px;";
    sub.appendChild(slider);

    // Input field for exact degrees
    const input = document.createElement("input");
    input.type = "number";
    input.min = "-360";
    input.max = "360";
    input.step = "1";
    input.value = String(this.currentRotation);
    input.style.cssText = `
      width: 55px;
      padding: 5px 6px;
      border: 1px solid #d0d0d0;
      border-radius: 6px;
      background: white;
      font-size: 12px;
      color: #333;
      text-align: center;
    `;
    sub.appendChild(input);

    const degLabel = document.createElement("span");
    degLabel.textContent = "°";
    degLabel.style.cssText = "font-size: 12px; color: #666; margin-left: -6px;";
    sub.appendChild(degLabel);

    // Right rotation button (+90°)
    const rightBtn = document.createElement("button");
    rightBtn.type = "button";
    rightBtn.title = "Rotate right 15°";
    rightBtn.style.cssText = `
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid #d0d0d0;
      background: #f5f5f7;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    `;
    const rightIcon = document.createElement("i");
    rightIcon.className = "fas fa-redo";
    rightIcon.style.cssText = "font-size: 14px; color: #333;";
    rightBtn.appendChild(rightIcon);
    sub.appendChild(rightBtn);

    // Reset button (0°)
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.title = "Reset rotation (0°)";
    resetBtn.style.cssText = `
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid #d0d0d0;
      background: #f5f5f7;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
      margin-left: 4px;
    `;
    const resetIcon = document.createElement("i");
    resetIcon.className = "fas fa-refresh";
    resetIcon.style.cssText = "font-size: 14px; color: #333;";
    resetBtn.appendChild(resetIcon);
    sub.appendChild(resetBtn);

    // Sync function
    const sync = (newRotation) => {
      let rotation = Number(newRotation) || 0;
      rotation = Math.max(-360, Math.min(360, rotation));
      
      input.value = String(rotation);
      slider.value = String(Math.max(-180, Math.min(180, rotation)));
      
      this.controller.handleRotationChange(rotation);
    };

    // Event handlers
    leftBtn.addEventListener("click", () => sync((Number(input.value) || 0) - 15));
    leftBtn.addEventListener("mouseenter", () => { leftBtn.style.background = "#e0ebff"; });
    leftBtn.addEventListener("mouseleave", () => { leftBtn.style.background = "#f5f5f7"; });

    rightBtn.addEventListener("click", () => sync((Number(input.value) || 0) + 15));
    rightBtn.addEventListener("mouseenter", () => { rightBtn.style.background = "#e0ebff"; });
    rightBtn.addEventListener("mouseleave", () => { rightBtn.style.background = "#f5f5f7"; });

    resetBtn.addEventListener("click", () => sync(0));
    resetBtn.addEventListener("mouseenter", () => { resetBtn.style.background = "#ffe0e0"; });
    resetBtn.addEventListener("mouseleave", () => { resetBtn.style.background = "#f5f5f7"; });

    slider.addEventListener("input", () => sync(Number(slider.value) || 0));
    input.addEventListener("change", () => sync(Number(input.value) || 0));

    this.element = sub;
    return sub;
  }
}

// ==========================================
class TextStylingPanel {
  constructor(registry, layer) {
    this.registry = registry;
    this.layer = layer;
    this.currentTextId = null;
    this.view = null;
    this.controller = null;
    this.positionManager = null;
  }
  show(textId) {
    const obj = this.registry.get(textId);
    if (!obj || obj.type !== 'text') return;
    this.hide();
    this.currentTextId = textId;
    const container = this.layer?.getObjectContainer(textId);
    if (!container) return;

    // 1. Create controller (handles registry updates)
    this.controller = new TextStylingController(this.registry, textId, this.layer);

    // 2. Read from Registry (hex + opacity format) - single source of truth
    const textColorInfo = {
      hex: obj.color || DEFAULT_TEXT_COLOR,
      opacity: obj.colorOpacity !== undefined ? obj.colorOpacity : 100
    };
    const backgroundColorInfo = {
      hex: obj.backgroundColor && obj.backgroundColor !== "transparent" ? obj.backgroundColor : DEFAULT_SPAN_BACKGROUND_COLOR,
      opacity: obj.backgroundColorOpacity !== undefined ? obj.backgroundColorOpacity : 100
    };
    const borderColorInfo = {
      hex: obj.borderColor || DEFAULT_BORDER_HEX,
      opacity: obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY
    };

    // 3. Create view (handles DOM) with toolbar buttons
    this.view = new TextStylingPanelView();

    // Define openSubpanel callback before render (needed for toolbar buttons)
    const openSubpanel = async (type, button) => {
      if (this.view.activeButton === button) {
        this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
        return;
      }
      this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
      let subpanelElement = null;
      const uiHelpers = this.view.getUIHelpers();
      if (type === "text") {
        const textSubpanel = new TextSubpanel(this.controller, {
          textColor: textColorInfo,
          fontFamily: obj.fontFamily || DEFAULT_FONT_FAMILY,
          // A text saved with `scale` shows its visible size (design D6).
          fontSize: Math.round((obj.fontSize || DEFAULT_FONT_SIZE) * (obj.scale > 0 ? obj.scale : 1)),
          fontWeight: obj.fontWeight || DEFAULT_FONT_WEIGHT,
          fontStyle: obj.fontStyle || DEFAULT_FONT_STYLE,
          textAlign: obj.textAlign || DEFAULT_TEXT_ALIGN,
          lineHeight: obj.lineHeight !== undefined ? obj.lineHeight : 1.2
        }, uiHelpers);
        subpanelElement = await textSubpanel.render();
      } else if (type === "background") {
        const backgroundSubpanel = new BackgroundSubpanel(this.controller, {
          backgroundColor: backgroundColorInfo
        }, uiHelpers);
        subpanelElement = backgroundSubpanel.render();
      } else if (type === "border") {
        const borderSubpanel = new BorderSubpanel(this.controller, {
          borderColor: borderColorInfo,
          borderWidth: obj.borderWidth || DEFAULT_BORDER_WIDTH
        }, uiHelpers);
        subpanelElement = borderSubpanel.render();
      } else if (type === "rotation") {
        const rotationSubpanel = new RotationSubpanel(this.controller, obj.rotation || 0, uiHelpers);
        subpanelElement = rotationSubpanel.render();
      }
      if (!subpanelElement) return;
      subpanelElement.style.opacity = "0";
      subpanelElement.style.transform = "translateX(-8px)";
      this.view.panel.appendChild(subpanelElement);
      this.view.activeSubpanel = subpanelElement;
      this.view.activeButton = button;
      this.view.setButtonActive(button, true);
      // Position subpanel based on main panel position
      const isPanelAbove = this.positionManager?.isPanelAbove ?? true;
      this.view.positionSubpanel(isPanelAbove);
      requestAnimationFrame(() => {
        if (!this.view.activeSubpanel) return;
        this.view.activeSubpanel.style.transition = "opacity 0.16s ease, transform 0.16s ease";
        this.view.activeSubpanel.style.opacity = "1";
        this.view.activeSubpanel.style.transform = "translateX(0)";
      });
    };
    const panel = this.view.render(null, openSubpanel);
    
    // Add hide button (GM only) - allows GM to hide objects from players
    if (game.user?.isGM) {
      const hideBtn = BasePanelView.makeHideButton(obj.hidden, (updateBtn) => {
        const currentObj = this.registry.get(textId);
        if (!currentObj) return;
        const newHidden = !currentObj.hidden;
        this.registry.update(textId, { hidden: newHidden }, 'local');
        updateBtn(newHidden);
      });
      this.view.toolbar.appendChild(hideBtn);
    }
    
    document.body.appendChild(panel);

    // 4. Setup position manager (with direct view reference)
    this.positionManager = new PanelPositionManager(panel, container, this.view);
    this.positionManager.init();

    // 5. Bind events (controller handles updates)
    const onOutside = ev => {
      const path = ev.composedPath();
      const isInsidePanel = this.view.isClickInside(ev);
      if (isInsidePanel) return;
      const activeContainer = textId ? this.layer?.getObjectContainer(textId) : null;
      const clickedInsideText = activeContainer && path.includes(activeContainer);
      if (this.view.activeSubpanel) {
        this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
      }
      if (clickedInsideText) return;
      this.hide();
    };
    // Note: Escape is captured by Foundry, panels close on deselect
    this.view.bindEvents(this.controller, onOutside, null);
  }
  hide() {
    if (this.positionManager) {
      this.positionManager.destroy();
      this.positionManager = null;
    }
    if (this.view) {
      this.view.destroy();
      this.view = null;
    }
    this.controller = null;
    this.currentTextId = null;
  }

  updatePosition() {
    if (this.positionManager) {
      this.positionManager.update();
    }
  }

  // Check if click is inside panel or subpanel (for use by InteractionManager)
  isClickInside(ev) {
    return this.view?.isClickInside(ev) || false;
  }

  // Get the text container ID for this panel (for use by InteractionManager)
  getTextId() {
    return this.currentTextId;
  }

  // Close subpanel (for use by InteractionManager)
  closeSubpanel() {
    if (this.view && this.view.setButtonActive) {
      this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
    } else if (this.view) {
      this.view.closeSubpanel();
    }
  }
}

// ==========================================
// BasePanelView - Base class for all WBE panels
// Provides common UI helpers: buttons, subpanels, positioning
// ==========================================
class BasePanelView {
  constructor() {
    this.panel = null;
    this.toolbar = null;
    this.activeSubpanel = null;
    this.activeButton = null;
    this.onOutside = null;
    this.onKey = null;
  }

  // Panel styles constant (same as TextStylingPanelView/ImageControlPanelView)
  static get PANEL_STYLES() {
    return `
      position: fixed;
      background: white;
      border: 1px solid #d7d7d7;
      border-radius: 14px;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.22);
      padding: 6px;
      z-index: 20100;
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      transform: translateX(-50%) scale(0.9);
    `;
  }

  // Subpanel styles constant (horizontal layout like existing subpanels)
  static get SUBPANEL_STYLES() {
    return `
      position: absolute;
      background: white;
      border: 1px solid #dcdcdc;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      gap: 12px;
      pointer-events: auto;
    `;
  }

  /**
   * Create the base panel element
   * @returns {HTMLElement}
   */
  createPanel() {
    const panel = document.createElement('div');
    panel.className = 'wbe-panel';
    panel.style.cssText = BasePanelView.PANEL_STYLES;

    // Prevent clicks from propagating to canvas
    panel.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.stopImmediatePropagation();
    });

    this.panel = panel;

    // Create toolbar container (same gap as TextStylingPanelView/ImageControlPanelView)
    this.toolbar = document.createElement('div');
    this.toolbar.style.cssText = 'display: flex; gap: 12px; position: relative;';
    panel.appendChild(this.toolbar);

    return panel;
  }

  /**
   * Create a toolbar button with icon
   * @param {string} label - Button title/tooltip
   * @param {string} iconClass - FontAwesome icon class
   * @param {Function} onClick - Click handler
   * @returns {HTMLElement}
   */
  makeToolbarButton(label, iconClass, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wbe-panel-btn';
    btn.title = label;
    btn.dataset.active = '0';
    btn.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 40px;
      padding: 0;
      border-radius: 10px;
      border: 1px solid #d2d2d8;
      background: #f5f5f7;
      font-size: 16px;
      cursor: pointer;
      transition: all 0.15s ease;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
      color: #333;
    `;

    if (iconClass) {
      const icon = document.createElement('i');
      icon.className = iconClass;
      // Universal solution: explicitly set icon color to inherit from button
      icon.style.cssText = 'font-size: 18px; color: inherit;';
      btn.appendChild(icon);
    }

    // Universal solution: automatically set initial inactive state
    // This ensures the correct icon color from the start
    this.setButtonActive(btn, false);

    btn.addEventListener('mouseenter', () => {
      if (btn.dataset.active === '1') return;
      btn.style.background = '#ededf8';
    });

    btn.addEventListener('mouseleave', () => {
      if (btn.dataset.active === '1') return;
      this.setButtonActive(btn, false);
    });

    if (onClick) {
      btn.addEventListener('click', onClick);
    }

    return btn;
  }

  /**
   * Create a color picker button
   * @param {string} label - Button title
   * @param {string} color - Initial color hex
   * @param {Function} onChange - Color change handler
   * @returns {HTMLElement}
   */
  makeColorButton(label, color, onChange) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = label;
    btn.style.cssText = `
      width: 44px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid #d2d2d8;
      cursor: pointer;
      position: relative;
      padding: 4px;
      background: #f5f5f7;
    `;

    const swatch = document.createElement('div');
    swatch.style.cssText = `
      width: 100%;
      height: 100%;
      border-radius: 6px;
      background: ${color};
      border: 1px solid rgba(0,0,0,0.1);
    `;
    btn.appendChild(swatch);

    // Use Vanilla Picker instead of native color input
    if (window.WBE_attachColorPicker) {
      window.WBE_attachColorPicker(swatch, color, onChange);
    }

    return btn;
  }

  /**
   * Set button active/inactive state
   * @param {HTMLElement} button
   * @param {boolean} isActive
   */
  setButtonActive(button, isActive) {
    if (!button) return;
    if (isActive) {
      button.dataset.active = '1';
      button.style.background = '#e0ebff';
      button.style.borderColor = '#4d8dff';
      button.style.color = '#1a3f8b';
    } else {
      button.dataset.active = '0';
      button.style.background = '#f5f5f7';
      button.style.borderColor = '#d2d2d8';
      button.style.color = '#333';
    }
  }

  /**
   * Create a subpanel container
   * @returns {HTMLElement}
   */
  createSubpanel() {
    const sub = document.createElement('div');
    sub.className = 'wbe-subpanel';
    sub.style.cssText = BasePanelView.SUBPANEL_STYLES;
    return sub;
  }

  /**
   * Create a slider row for subpanel (vertical layout: label + slider)
   * @param {string} label - Label text
   * @param {number} value - Initial value
   * @param {number} min - Min value
   * @param {number} max - Max value
   * @param {string} unit - Unit suffix (e.g., 'px', '°')
   * @param {Function} onChange - Change handler
   * @returns {HTMLElement}
   */
  createSliderRow(label, value, min, max, unit, onChange) {
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';

    const labelEl = document.createElement('div');
    labelEl.style.cssText = 'font-size: 12px; color: #666; font-weight: 500;';
    labelEl.textContent = `${label}: ${value}${unit}`;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = min;
    slider.max = max;
    slider.value = value;
    slider.style.cssText = 'width: 100%; accent-color: #4d8dff;';

    slider.addEventListener('input', () => {
      labelEl.textContent = `${label}: ${slider.value}${unit}`;
      onChange(Number(slider.value));
    });

    row.appendChild(labelEl);
    row.appendChild(slider);
    row._label = labelEl;
    row._slider = slider;
    return row;
  }

  /**
   * Create a dropdown input with presets (compact, horizontal)
   * @param {number} value - Initial value
   * @param {Object} options - { min, max, step, format, presetValues, onChange }
   * @returns {Object} { wrapper, input, update }
   */
  createDropdownInput(value, { min, max, step = 1, format = v => `${Math.round(v)}%`, presetValues = null, onChange = null }) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display: flex; align-items: center; gap: 6px;';

    // Generate preset values if not provided
    let presets = presetValues;
    if (!presets) {
      if (min === 0 && max === 100 && step === 1) {
        presets = [0, 25, 50, 75, 100];
      } else {
        presets = [];
        const stepCount = Math.min(5, Math.floor((max - min) / step) + 1);
        for (let i = 0; i < stepCount; i++) {
          const val = min + (max - min) * (i / (stepCount - 1));
          presets.push(Math.round(val / step) * step);
        }
      }
    }

    // Dropdown
    const dropdown = document.createElement('select');
    dropdown.style.cssText = `
      padding: 4px 8px; border: 1px solid #d0d0d0; border-radius: 6px;
      background: white; font-size: 12px; color: #333; cursor: pointer; min-width: 70px;
    `;
    presets.forEach(preset => {
      const option = document.createElement('option');
      option.value = String(preset);
      option.textContent = format(preset);
      if (Math.abs(Number(value) - preset) < step / 2) option.selected = true;
      dropdown.appendChild(option);
    });

    // Input for exact value
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.cssText = `
      width: 50px; padding: 4px 6px; border: 1px solid #d0d0d0;
      border-radius: 6px; background: white; font-size: 12px; color: #333; text-align: center;
    `;

    wrapper.appendChild(dropdown);
    wrapper.appendChild(input);

    const updateValue = (v) => {
      const numVal = Number(v);
      input.value = String(numVal);
      let closestPreset = presets[0];
      let minDiff = Math.abs(numVal - closestPreset);
      presets.forEach(preset => {
        const diff = Math.abs(numVal - preset);
        if (diff < minDiff) { minDiff = diff; closestPreset = preset; }
      });
      dropdown.value = String(closestPreset);
    };

    updateValue(value);

    const triggerChange = (val) => { if (onChange) onChange(val); };

    dropdown.addEventListener('change', (e) => {
      const val = Number(e.target.value);
      updateValue(val);
      triggerChange(val);
    });

    input.addEventListener('change', (e) => {
      let val = Math.max(min, Math.min(max, Number(e.target.value)));
      val = Math.round(val / step) * step;
      updateValue(val);
      triggerChange(val);
    });

    return { wrapper, input, update: updateValue };
  }

  /**
   * Create a compact horizontal slider with label (no number input)
   * @param {string} label - Short label (e.g., 'X', 'Y')
   * @param {number} value - Initial value
   * @param {Object} options - { min, max, step, onChange }
   * @returns {Object} { wrapper, slider }
   */
  createCompactSlider(label, value, { min, max, step = 1, onChange = null }) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display: flex; align-items: center; gap: 4px;';

    // Label
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    labelEl.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    wrapper.appendChild(labelEl);

    // Slider
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    slider.style.cssText = 'width: 60px; height: 4px; cursor: pointer;';
    wrapper.appendChild(slider);

    slider.addEventListener('input', () => {
      if (onChange) onChange(Number(slider.value));
    });

    return { wrapper, slider, input: slider, setValue: (val) => { slider.value = String(val); } };
  }

  /**
   * Open a subpanel attached to a button
   * @param {HTMLElement} button - The button that triggered the subpanel
   * @param {HTMLElement} content - Subpanel content
   */
  openSubpanel(button, content) {
    this.closeSubpanel();

    this.activeButton = button;
    this.setButtonActive(button, true);

    const sub = this.createSubpanel();
    sub.appendChild(content);

    // Append to panel (not toolbar) for correct positioning
    this.panel.appendChild(sub);
    this.activeSubpanel = sub;

    // Position subpanel below panel, centered
    requestAnimationFrame(() => {
      if (!this.panel || !sub) return;
      const panelWidth = this.panel.offsetWidth || 200;
      const subpanelWidth = sub.offsetWidth || 200;
      const left = (panelWidth - subpanelWidth) / 2;
      sub.style.left = `${left}px`;

      const panelHeight = this.panel.offsetHeight || 50;
      sub.style.top = `${panelHeight + 8}px`;
    });
  }

  /**
   * Close active subpanel
   */
  closeSubpanel() {
    if (this.activeSubpanel) {
      this.activeSubpanel.remove();
      this.activeSubpanel = null;
    }
    if (this.activeButton) {
      this.setButtonActive(this.activeButton, false);
      this.activeButton = null;
    }
  }

  /**
   * Position panel relative to an element (same as PanelPositionManager.update)
   * @param {HTMLElement} targetElement - Element to position relative to
   */
  positionNear(targetElement) {
    if (!this.panel || !targetElement) return;

    const rect = targetElement.getBoundingClientRect();
    const panelRect = this.panel.getBoundingClientRect();
    const panelWidth = panelRect.width || 300;
    const minMargin = 10;
    const topThreshold = 150; // Same as PanelPositionManager
    const subpanelSpace = 45; // Space for subpanel below main panel

    // Center panel horizontally relative to object (same as PanelPositionManager)
    let panelCenterX = rect.left + rect.width / 2;
    const halfPanelWidth = panelWidth / 2;

    // Check boundaries
    if (panelCenterX - halfPanelWidth < minMargin) {
      panelCenterX = minMargin + halfPanelWidth;
    }
    if (panelCenterX + halfPanelWidth > window.innerWidth - minMargin) {
      panelCenterX = window.innerWidth - minMargin - halfPanelWidth;
    }
    this.panel.style.left = `${panelCenterX}px`;

    // Vertical positioning (same as PanelPositionManager)
    this.isPanelAbove = rect.top >= topThreshold;
    if (this.isPanelAbove) {
      // Position above object: rect.top - 110 - subpanelSpace (same as PanelPositionManager)
      this.panel.style.top = `${rect.top - 110 - subpanelSpace}px`;
    } else {
      // Position below object
      this.panel.style.top = `${rect.bottom + minMargin}px`;
    }
  }

  /**
   * Check if click is inside panel or subpanel
   * @param {Event} ev
   * @returns {boolean}
   */
  isClickInside(ev) {
    if (!this.panel) return false;
    const path = ev.composedPath();
    const isInPanel = path.includes(this.panel) || (this.activeSubpanel && path.includes(this.activeSubpanel));
    if (isInPanel) return true;
    // Check if click is on color picker elements
    const target = ev.target;
    if (target?.closest?.('.wbe-color-swatches-popup') || target?.closest?.('.pcr-app')) {
      return true;
    }
    return false;
  }

  // ==========================================
  // Ready-to-use Subpanel Methods
  // ==========================================

  /**
   * Open rotation subpanel with full controls
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {number} currentRotation - Current rotation in degrees
   * @param {Function} onChange - Callback (rotation) => void
   * @param {{onGestureStart?: Function, onGestureEnd?: Function}} [gesture] - Slider drag bracket
   *   (start on the first input of a drag, end on change/pointerup), so a drag can be one undo step
   */
  openRotationSubpanel(button, currentRotation, onChange, gesture = {}) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    content.style.cssText = 'display: flex; align-items: center; gap: 10px;';

    let rotation = currentRotation || 0;

    // Helper to create icon button
    const makeIconBtn = (icon, title, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = title;
      btn.style.cssText = `
        width: 32px; height: 32px; border-radius: 8px;
        border: 1px solid #d0d0d0; background: #f5f5f7;
        cursor: pointer; display: flex; align-items: center;
        justify-content: center; transition: all 0.15s ease;
      `;
      const i = document.createElement('i');
      i.className = icon;
      i.style.cssText = 'font-size: 14px; color: #333;';
      btn.appendChild(i);
      btn.addEventListener('click', onClick);
      btn.addEventListener('mouseenter', () => { btn.style.background = '#e0ebff'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = '#f5f5f7'; });
      return btn;
    };

    // Left button (-15°)
    const leftBtn = makeIconBtn('fas fa-undo', 'Rotate left 15°', () => sync(rotation - 15));
    content.appendChild(leftBtn);

    // Slider
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '-180';
    slider.max = '180';
    slider.step = '1';
    slider.value = String(Math.max(-180, Math.min(180, rotation)));
    slider.style.cssText = 'width: 140px; height: 6px;';
    content.appendChild(slider);

    // Number input
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '-360';
    input.max = '360';
    input.step = '1';
    input.value = String(rotation);
    input.style.cssText = `
      width: 55px; padding: 5px 6px; border: 1px solid #d0d0d0;
      border-radius: 6px; background: white; font-size: 12px;
      color: #333; text-align: center;
    `;
    content.appendChild(input);

    // Degree label
    const degLabel = document.createElement('span');
    degLabel.textContent = '°';
    degLabel.style.cssText = 'font-size: 12px; color: #666; margin-left: -6px;';
    content.appendChild(degLabel);

    // Right button (+15°)
    const rightBtn = makeIconBtn('fas fa-redo', 'Rotate right 15°', () => sync(rotation + 15));
    content.appendChild(rightBtn);

    // Reset button
    const resetBtn = makeIconBtn('fas fa-refresh', 'Reset to 0°', () => sync(0));
    resetBtn.style.marginLeft = '4px';
    resetBtn.addEventListener('mouseenter', () => { resetBtn.style.background = '#ffe0e0'; });
    resetBtn.addEventListener('mouseleave', () => { resetBtn.style.background = '#f5f5f7'; });
    content.appendChild(resetBtn);

    // Sync function
    const sync = (newRotation) => {
      rotation = Math.max(-360, Math.min(360, Number(newRotation) || 0));
      input.value = String(rotation);
      slider.value = String(Math.max(-180, Math.min(180, rotation)));
      onChange(rotation);
    };

    let dragging = false;
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      gesture.onGestureEnd?.();
    };
    slider.addEventListener('input', () => {
      if (!dragging) {
        dragging = true;
        gesture.onGestureStart?.();
      }
      sync(Number(slider.value));
    });
    slider.addEventListener('change', endDrag);
    slider.addEventListener('pointerup', endDrag);
    slider.addEventListener('pointercancel', endDrag);
    input.addEventListener('change', () => sync(Number(input.value)));

    // The board's rotation changed behind the subpanel's back (undo/redo): show it
    content.wbeSetRotation = (value) => {
      rotation = Number(value) || 0;
      input.value = String(rotation);
      slider.value = String(Math.max(-180, Math.min(180, rotation)));
    };

    this.openSubpanel(button, content);
  }

  /**
   * Open stroke width subpanel (for shapes)
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {number} currentWidth - Current stroke width
   * @param {Function} onChange - Callback (width) => void
   */
  openStrokeWidthSubpanel(button, currentWidth, onChange) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    const row = this.createSliderRow('Width', currentWidth || 2, 1, 20, 'px', onChange);
    content.appendChild(row);

    this.openSubpanel(button, content);
  }

  /**
   * Open background color subpanel with color and opacity
   * Same as BackgroundSubpanel class but as method
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {Object} bgData - { color, opacity }
   * @param {Function} onChange - Callback (color, opacity) => void
   */
  openBackgroundSubpanel(button, bgData, onChange) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    content.style.cssText = 'display: flex; align-items: center; gap: 10px;';

    let { color = '#ffffff', opacity = 100 } = bgData || {};

    // Color swatch with Vanilla Picker
    const swatch = this.makeColorSwatchWithPicker(color, 26, (hex) => {
      color = hex;
      onChange(hex, opacity);
    });
    content.appendChild(swatch);

    // Opacity dropdown
    const { wrapper: opacityRow, input: opacityInput, update: updateOpacityLabel } = this.createDropdownInput(opacity, {
      min: 0, max: 100, step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: (val) => {
        opacity = val;
        onChange(color, opacity);
      }
    });
    content.appendChild(opacityRow);

    this.openSubpanel(button, content);
  }

  /**
   * Open border subpanel with color, opacity, width
   * Same as BorderSubpanel class but as method
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {Object} borderData - { color, opacity, width }
   * @param {Function} onChange - Callback (color, opacity, width) => void
   */
  openBorderSubpanel(button, borderData, onChange) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    content.style.cssText = 'display: flex; align-items: center; gap: 10px;';

    let { color = '#000000', opacity = 100, width = 0 } = borderData || {};

    // Color swatch with Vanilla Picker
    const swatch = this.makeColorSwatchWithPicker(color, 26, (hex) => {
      color = hex;
      sync();
    });
    swatch.style.opacity = width > 0 ? '1' : '0.45';
    content.appendChild(swatch);

    const sync = () => {
      const w = Number(borderWidthInput.value);
      const o = Number(borderOpacityInput.value);
      updateBorderOpacityLabel(o);
      updateBorderWidthLabel(w);
      swatch.style.opacity = w > 0 ? '1' : '0.45';
      onChange(color, o, w);
    };

    // Opacity dropdown
    const { wrapper: borderOpacityRow, input: borderOpacityInput, update: updateBorderOpacityLabel } = this.createDropdownInput(opacity, {
      min: 0, max: 100, step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: sync
    });
    content.appendChild(borderOpacityRow);

    // Width label
    const widthLabel = document.createElement('span');
    widthLabel.textContent = 'Width:';
    widthLabel.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    content.appendChild(widthLabel);

    // Width dropdown
    const { wrapper: borderWidthRow, input: borderWidthInput, update: updateBorderWidthLabel } = this.createDropdownInput(width, {
      min: 0, max: 12, step: 1,
      format: v => `${Math.round(Number(v) || 0)}px`,
      presetValues: [0, 1, 2, 4, 6, 8, 12],
      onChange: sync
    });
    content.appendChild(borderWidthRow);

    this.openSubpanel(button, content);
  }

  /**
   * Open border subpanel with shadow controls (like ImageControlPanelView.buildBorderSubpanel)
   * Border: color, opacity, width + Shadow: color, opacity
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {Object} data - { borderColor, borderOpacity, borderWidth, shadowColor, shadowOpacity }
   * @param {Function} onChange - Callback (borderColor, borderOpacity, borderWidth, shadowColor, shadowOpacity) => void
   */
  openBorderWithShadowSubpanel(button, data, onChange) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    content.style.cssText = 'display: flex; align-items: center; gap: 10px;';

    let {
      borderColor = '#000000',
      borderOpacity = 100,
      borderWidth = 0,
      shadowColor = '#000000',
      shadowOpacity = 0,
      shadowOffsetX = 4,
      shadowOffsetY = 4
    } = data || {};

    // Border color swatch
    const borderSwatch = this.makeColorSwatchWithPicker(borderColor, 26, (hex) => {
      borderColor = hex;
      sync();
    });
    borderSwatch.style.opacity = borderWidth > 0 ? '1' : '0.45';
    content.appendChild(borderSwatch);

    const sync = () => {
      const bw = Number(borderWidthInput.value);
      const bo = Number(borderOpacityInput.value);
      const so = Number(shadowOpacityInput.value);
      const sox = Number(shadowOffsetXInput.value);
      const soy = Number(shadowOffsetYInput.value);
      borderSwatch.style.opacity = bw > 0 ? '1' : '0.45';
      shadowSwatch.style.opacity = so > 0 ? '1' : '0.45';
      onChange(borderColor, bo, bw, shadowColor, so, sox, soy);
    };

    // Border opacity dropdown
    const { wrapper: borderOpacityRow, input: borderOpacityInput } = this.createDropdownInput(borderOpacity, {
      min: 0, max: 100, step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100],
      onChange: sync
    });
    content.appendChild(borderOpacityRow);

    // Width label
    const widthLabel = document.createElement('span');
    widthLabel.textContent = 'Width:';
    widthLabel.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    content.appendChild(widthLabel);

    // Border width dropdown
    const { wrapper: borderWidthRow, input: borderWidthInput } = this.createDropdownInput(borderWidth, {
      min: 0, max: 12, step: 1,
      format: v => `${Math.round(Number(v) || 0)}px`,
      presetValues: [0, 1, 2, 4, 6, 8, 12],
      onChange: sync
    });
    content.appendChild(borderWidthRow);

    // Separator
    const sep = document.createElement('div');
    sep.style.cssText = 'width: 1px; height: 20px; background: #e0e0e0;';
    content.appendChild(sep);

    // Shadow label
    const shadowLabel = document.createElement('span');
    shadowLabel.textContent = 'Shadow';
    shadowLabel.style.cssText = 'font-size: 11px; font-weight: 600; color: #444; white-space: nowrap;';
    content.appendChild(shadowLabel);

    // Shadow color swatch
    const shadowSwatch = this.makeColorSwatchWithPicker(shadowColor, 26, (hex) => {
      shadowColor = hex;
      sync();
    });
    shadowSwatch.style.opacity = shadowOpacity > 0 ? '1' : '0.45';
    content.appendChild(shadowSwatch);

    // Shadow opacity slider
    const { wrapper: shadowOpacityRow, input: shadowOpacityInput } = this.createCompactSlider('%:', shadowOpacity, {
      min: 0, max: 100, step: 5,
      onChange: (val) => {
        shadowSwatch.style.opacity = val > 0 ? '1' : '0.45';
        sync();
      }
    });
    content.appendChild(shadowOpacityRow);

    // Shadow offset X slider
    const { wrapper: shadowOffsetXRow, input: shadowOffsetXInput } = this.createCompactSlider('X:', shadowOffsetX, {
      min: -20, max: 20, step: 1,
      onChange: sync
    });
    content.appendChild(shadowOffsetXRow);

    // Shadow offset Y slider
    const { wrapper: shadowOffsetYRow, input: shadowOffsetYInput } = this.createCompactSlider('Y:', shadowOffsetY, {
      min: -20, max: 20, step: 1,
      onChange: sync
    });
    content.appendChild(shadowOffsetYRow);

    this.openSubpanel(button, content);
  }

  /**
   * Open text formatting subpanel (color, size, align, bold/italic, font family)
   * Same as TextSubpanel but as method for shapes
   * @param {HTMLElement} button - Button that triggered the subpanel
   * @param {Object} textData - { textColor, textSize, textAlign, fontWeight, fontStyle, fontFamily }
   * @param {Function} onChange - Callback (changes) => void
   */
  openTextSubpanel(button, textData, onChange) {
    if (this.activeButton === button) {
      this.closeSubpanel();
      return;
    }

    const content = document.createElement('div');
    content.style.cssText = 'display: flex; align-items: center; gap: 12px;';

    let {
      textColor = '#ffffff',
      textSize = 16,
      textAlign = 'center',
      fontWeight = 'normal',
      fontStyle = 'normal',
      fontFamily = DEFAULT_FONT_FAMILY
    } = textData || {};

    // Color swatch with Vanilla Picker
    const swatch = this.makeColorSwatchWithPicker(textColor, 26, (hex) => {
      textColor = hex;
      onChange({ textColor: hex });
    });
    content.appendChild(swatch);

    // Font family dropdown (same style as TextSubpanel)
    const fontFamilyGroup = document.createElement('div');
    fontFamilyGroup.style.cssText = 'display: flex; align-items: center; gap: 4px;';
    content.appendChild(fontFamilyGroup);

    const fontLabel = document.createElement('span');
    fontLabel.textContent = 'Font:';
    fontLabel.style.cssText = 'font-size: 12px; color: #555; white-space: nowrap;';
    fontFamilyGroup.appendChild(fontLabel);

    const fontSelect = document.createElement('select');
    fontSelect.style.cssText = `
      min-width: 120px;
      padding: 6px 8px;
      border: 1px solid #d0d0d0;
      border-radius: 6px;
      background: white;
      font-size: 12px;
      color: #333;
      cursor: pointer;
    `;
    fontFamilyGroup.appendChild(fontSelect);

    // Populate with available fonts
    const populateFonts = async () => {
      const fonts = await getAvailableFonts();
      fontSelect.innerHTML = '';
      for (const font of fonts) {
        const option = document.createElement('option');
        option.value = font;
        option.textContent = font;
        option.style.fontFamily = font;
        if (font === fontFamily) option.selected = true;
        fontSelect.appendChild(option);
      }
    };
    populateFonts();
    fontSelect.addEventListener('change', () => {
      fontFamily = fontSelect.value;
      onChange({ fontFamily });
    });

    // Font size dropdown
    const sizeLabel = document.createElement('span');
    sizeLabel.textContent = 'Size:';
    sizeLabel.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    content.appendChild(sizeLabel);

    const { wrapper: sizeRow, input: sizeInput } = this.createDropdownInput(textSize, {
      min: 8, max: 72, step: 1,
      format: v => `${Math.round(v)}px`,
      presetValues: [8, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72],
      onChange: (val) => {
        textSize = val;
        onChange({ textSize: val });
      }
    });
    content.appendChild(sizeRow);

    // Line height dropdown
    let { lineHeight = 1.2 } = textData || {};
    const lineLabel = document.createElement('span');
    lineLabel.textContent = 'Line:';
    lineLabel.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    content.appendChild(lineLabel);

    const { wrapper: lineRow, input: lineInput } = this.createDropdownInput(lineHeight, {
      min: 0.8, max: 3, step: 0.1,
      format: v => `${Number(v).toFixed(1)}`,
      presetValues: [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3],
      onChange: (val) => {
        lineHeight = val;
        onChange({ lineHeight: val });
      }
    });
    content.appendChild(lineRow);

    // Bold/Italic buttons
    const styleGroup = document.createElement('div');
    styleGroup.style.cssText = 'display: flex; gap: 2px;';
    content.appendChild(styleGroup);

    const makeMiniBtn = (icon, isActive, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = `<i class="${icon}" style="font-size: 12px; color: #333;"></i>`;
      btn.style.cssText = `
        all: unset;
        width: 26px; height: 26px; border: 1px solid #ccc; border-radius: 4px;
        background: ${isActive ? '#e0ebff' : '#fff'}; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        box-sizing: border-box;
      `;
      btn.addEventListener('click', onClick);
      return btn;
    };

    const boldBtn = makeMiniBtn('fas fa-bold', fontWeight === 'bold', () => {
      fontWeight = fontWeight === 'bold' ? 'normal' : 'bold';
      boldBtn.style.background = fontWeight === 'bold' ? '#e0ebff' : '#fff';
      onChange({ fontWeight });
    });
    styleGroup.appendChild(boldBtn);

    const italicBtn = makeMiniBtn('fas fa-italic', fontStyle === 'italic', () => {
      fontStyle = fontStyle === 'italic' ? 'normal' : 'italic';
      italicBtn.style.background = fontStyle === 'italic' ? '#e0ebff' : '#fff';
      onChange({ fontStyle });
    });
    styleGroup.appendChild(italicBtn);

    // Alignment buttons
    const alignGroup = document.createElement('div');
    alignGroup.style.cssText = 'display: flex; gap: 2px;';
    content.appendChild(alignGroup);

    const alignBtns = {};
    ['left', 'center', 'right'].forEach(align => {
      const btn = makeMiniBtn(`fas fa-align-${align}`, textAlign === align, () => {
        textAlign = align;
        Object.entries(alignBtns).forEach(([a, b]) => {
          b.style.background = a === align ? '#e0ebff' : '#fff';
        });
        onChange({ textAlign: align });
      });
      alignBtns[align] = btn;
      alignGroup.appendChild(btn);
    });

    this.openSubpanel(button, content);
  }

  /**
   * Helper: create color swatch element (same as TextStylingPanelView.makeSwatch)
   * @private
   */
  _makeColorSwatch(color, size = 26) {
    const swatch = document.createElement('div');
    swatch.style.cssText = `
      width: ${size}px;
      height: ${size}px;
      border-radius: 8px;
      border: 1px solid #d0d0d0;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
      cursor: pointer;
      background: ${color};
      position: relative;
      overflow: hidden;
    `;
    return swatch;
  }

  /**
   * Create a color swatch with Vanilla Picker attached
   * @param {string} color - Initial color hex
   * @param {number} size - Swatch size in px
   * @param {Function} onChange - Callback (hexColor) => void
   * @returns {HTMLElement} Swatch element with picker attached
   */
  makeColorSwatchWithPicker(color, size, onChange) {
    const swatch = this._makeColorSwatch(color, size);
    
    // Use global attachColorPicker (two-level picker with swatches)
    if (window.WBE_attachColorPicker) {
      const pickerApi = window.WBE_attachColorPicker(swatch, color, onChange);
      swatch._updateColor = pickerApi.setColor;
    }
    
    return swatch;
  }

  /**
   * Create a lock/freeze toggle button (same icon as ImageControlPanelView)
   * @param {boolean} isFrozen - Current frozen state
   * @param {Function} onToggle - Callback (newFrozenState) => void
   * @returns {HTMLElement} Button element
   */
  makeLockButton(isFrozen, onToggle) {
    const btn = this.makeToolbarButton('Lock', 'fas fa-lock', () => {
      const newState = !isFrozen;
      onToggle(newState);
    });
    if (isFrozen) {
      this.setButtonActive(btn, true);
    }
    return btn;
  }

  /**
   * Create hide/show toggle button for GM (hidden objects feature)
   * Static method - can be used by any panel without view instance
   * @param {boolean} isHidden - Current hidden state
   * @param {Function} onToggle - Callback when toggled, receives (updateButtonFn)
   * @returns {HTMLElement} Button element
   */
  static makeHideButton(isHidden, onToggle) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wbe-hide-btn';
    
    // Helper to update button state
    const updateButton = (hidden) => {
      btn.title = hidden ? 'Show to players' : 'Hide from players';
      btn.innerHTML = hidden 
        ? '<i class="fas fa-eye"></i>' 
        : '<i class="fas fa-eye-slash"></i>';
      btn.classList.toggle('wbe-hidden-active', hidden);
    };
    
    // Set initial state
    updateButton(isHidden);
    
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggle(updateButton);
    });
    
    return btn;
  }

  /**
   * Destroy panel and cleanup
   */
  destroy() {
    this.closeSubpanel();
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
    }
    this.toolbar = null;
  }
}

// ==========================================
// MassSelectionPanel - Panel for mass selection operations
// Uses BasePanelView and PanelPositionManager like other panels
// ==========================================
class MassSelectionPanel {
  constructor(massSelectionController) {
    this.massSelection = massSelectionController;
    this.registry = massSelectionController.registry;
    this.layer = massSelectionController.layer;
    this.view = null;
    this.positionManager = null;
    this.isVisible = false;
  }

  /**
   * Show panel for mass selection
   */
  show() {
    if (this.massSelection.selectedIds.size < 2) return;
    
    // Create panel only once (lazy initialization)
    if (!this.view) {
      this._createPanel();
    }
    
    // Just show existing panel
    if (this.view?.panel) {
      this.view.panel.style.display = '';
      this.isVisible = true;
      
      // Update position
      this.updatePosition();
    }
  }
  
  /**
   * Create panel (called once)
   */
  _createPanel() {
    // Create view - use BasePanelView directly (no custom subclass needed)
    this.view = new BasePanelView();
    
    // Create panel with rotate button
    const panel = this.view.createPanel();
    panel.className = 'wbe-panel wbe-mass-selection-panel';
    
    // Rotate button
    const rotateBtn = this.view.makeToolbarButton('Rotate group', 'fas fa-sync-alt', () => {
      this._toggleRotationSubpanel(rotateBtn);
    });
    this.view.toolbar.appendChild(rotateBtn);
    this.rotateBtn = rotateBtn;

    document.body.appendChild(panel);

    // Position manager - use bounding box as reference
    const boundingBox = this.massSelection.view.boundingBox;
    if (boundingBox) {
      this.positionManager = new PanelPositionManager(panel, boundingBox, this.view);
      this.positionManager.init();
    }

    // Animate in
    requestAnimationFrame(() => {
      panel.style.opacity = '1';
      panel.style.transform = 'translateX(-50%) scale(1)';
    });
  }

  /**
   * Hide panel (just hide, don't destroy)
   */
  hide() {
    this.massSelection.endRotationGesture();
    if (this.view?.activeSubpanel) {
      this.view.closeSubpanel();
    }
    if (this.view?.panel) {
      this.view.panel.style.display = 'none';
    }
    this.isVisible = false;
  }
  
  /**
   * Destroy panel completely (called when mass selection is cleared)
   */
  destroy() {
    this.massSelection.endRotationGesture();
    if (this.view?.activeSubpanel) {
      this.view.closeSubpanel();
    }
    if (this.view?.panel) {
      this.view.panel.remove();
    }
    this.view = null;
    this.positionManager = null;
    this.isVisible = false;
  }

  /**
   * Update panel position (called when bounding box moves)
   */
  updatePosition() {
    if (this.positionManager) {
      this.positionManager.update();
    }
  }

  /**
   * Toggle rotation subpanel
   */
  _toggleRotationSubpanel(button) {
    if (!this.view) return;

    // If already open, close it
    if (this.view.activeSubpanel && this.view.activeButton === button) {
      this.view.closeSubpanel();
      return;
    }

    // Close any existing subpanel
    this.view.closeSubpanel();

    // Current group angle: a rotation made before this selection is recovered here
    this.massSelection._initRotationState();
    const currentRotation = this.massSelection.getGroupRotation();

    // Open rotation subpanel using BasePanelView method
    // Subpanel positioning is handled by openSubpanel() - relative to panel
    this.view.openRotationSubpanel(button, currentRotation, (rotation) => {
      if (rotation === 0) {
        // Reset = remove all rotation from objects
        this.massSelection.resetRotation();
      } else {
        this.massSelection.setGroupRotation(rotation);
      }
    }, {
      // Slider drag: all ticks of one drag are one undo step
      onGestureStart: () => this.massSelection.beginRotationGesture(),
      onGestureEnd: () => this.massSelection.endRotationGesture()
    });
  }
}

// ==========================================
// Image Control Panel (similar to TextStylingPanel)
// ==========================================
// ImageControlPanelView - Handles DOM creation and manipulation
// ==========================================
class ImageControlPanelView {
  constructor() {
    this.panel = null;
    this.toolbar = null;
    this.activeSubpanel = null;
    this.activeButton = null;
    this.onOutside = null;
    this.onKey = null;
  }

  // UI Helper Methods (reused from TextStylingPanelView)
  makeSwatch(hex, size = 30) {
    const swatch = document.createElement("div");
    swatch.style.cssText = `
                width: ${size}px;
                height: ${size}px;
                border-radius: 8px;
                border: 1px solid #d0d0d0;
                box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
                cursor: pointer;
                background: ${hex};
                position: relative;
                overflow: hidden;
            `;
    return swatch;
  }
  createSlider(value, {
    min,
    max,
    step = 1,
    format = v => `${Math.round(v)}%`
  }) {
    const wrapper = document.createElement("div");
    wrapper.style.cssText = `
                display: flex;
                align-items: center;
                gap: 10px;
                width: 100%;
            `;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    slider.style.cssText = `
                flex: 1;
                height: 6px;
            `;
    const label = document.createElement("span");
    label.textContent = format(Number(value));
    label.style.cssText = `
                font-size: 12px;
                color: #555;
                width: 48px;
                text-align: right;
            `;
    wrapper.appendChild(slider);
    wrapper.appendChild(label);
    return {
      wrapper,
      slider,
      label,
      update: v => {
        label.textContent = format(Number(v));
      }
    };
  }
  createDropdownInput(value, {
    min,
    max,
    step = 1,
    format = v => `${Math.round(v)}%`,
    presetValues = null, // Array of preset values, e.g. [0, 25, 50, 75, 100]
    onChange = null // Optional callback when value changes
  }) {
    const wrapper = document.createElement("div");
    wrapper.style.cssText = `
                display: flex;
                align-items: center;
                gap: 6px;
            `;
    
    // Generate preset values if not provided
    let presets = presetValues;
    if (!presets) {
      // Default: 4 steps for opacity (0%, 25%, 50%, 75%, 100%)
      if (min === 0 && max === 100 && step === 1) {
        presets = [0, 25, 50, 75, 100];
      } else {
        // Generate presets based on min/max/step
        presets = [];
        const stepCount = Math.min(5, Math.floor((max - min) / step) + 1);
        for (let i = 0; i < stepCount; i++) {
          const val = min + (max - min) * (i / (stepCount - 1));
          presets.push(Math.round(val / step) * step);
        }
      }
    }
    
    // Dropdown
    const dropdown = document.createElement("select");
    dropdown.style.cssText = `
                padding: 4px 8px;
                border: 1px solid #d0d0d0;
                border-radius: 6px;
                background: white;
                font-size: 12px;
                color: #333;
                cursor: pointer;
                min-width: 60px;
            `;
    presets.forEach(preset => {
      const option = document.createElement("option");
      option.value = String(preset);
      option.textContent = format(preset);
      if (Math.abs(Number(value) - preset) < step / 2) {
        option.selected = true;
      }
      dropdown.appendChild(option);
    });
    
    // Input for exact value
    const input = document.createElement("input");
    input.type = "number";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.cssText = `
                width: 50px;
                padding: 4px 6px;
                border: 1px solid #d0d0d0;
                border-radius: 6px;
                background: white;
                font-size: 12px;
                color: #333;
                text-align: center;
            `;
    
    wrapper.appendChild(dropdown);
    wrapper.appendChild(input);
    
    // Sync functions
    const updateValue = (v) => {
      const numVal = Number(v);
      input.value = String(numVal);
      // Update dropdown to closest preset
      let closestPreset = presets[0];
      let minDiff = Math.abs(numVal - closestPreset);
      presets.forEach(preset => {
        const diff = Math.abs(numVal - preset);
        if (diff < minDiff) {
          minDiff = diff;
          closestPreset = preset;
        }
      });
      dropdown.value = String(closestPreset);
    };
    
    // Initialize value
    updateValue(value);
    
    // Event handlers
    const triggerChange = (val) => {
      // Call onChange callback if provided
      if (onChange && typeof onChange === 'function') {
        onChange(val);
      }
    };
    
    dropdown.addEventListener("change", (e) => {
      const val = Number(e.target.value);
      updateValue(val);
      triggerChange(val);
    });
    
    input.addEventListener("change", (e) => {
      let val = Number(e.target.value);
      val = Math.max(min, Math.min(max, val)); // Clamp
      val = Math.round(val / step) * step; // Snap to step
      updateValue(val);
      triggerChange(val);
    });
    
    input.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      if (!isNaN(val) && val >= min && val <= max) {
        updateValue(val);
      }
    });
    
    return {
      wrapper,
      dropdown,
      input,
      update: updateValue,
      getValue: () => Number(input.value)
    };
  }
  
  /**
   * Create a compact horizontal slider with label (no number input)
   */
  createCompactSlider(label, value, { min, max, step = 1, onChange = null }) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display: flex; align-items: center; gap: 4px;';

    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    labelEl.style.cssText = 'font-size: 11px; color: #666; white-space: nowrap;';
    wrapper.appendChild(labelEl);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    slider.style.cssText = 'width: 60px; height: 4px; cursor: pointer;';
    wrapper.appendChild(slider);

    slider.addEventListener('input', () => {
      if (onChange) onChange(Number(slider.value));
    });

    return { wrapper, slider, input: slider, setValue: (val) => { slider.value = String(val); } };
  }
  
  setButtonActive(button, isActive) {
    if (!button) return;
    if (isActive) {
      button.dataset.active = "1";
      button.style.background = "#e0ebff";
      button.style.borderColor = "#4d8dff";
      button.style.color = "#1a3f8b";
    } else {
      button.dataset.active = "0";
      button.style.background = "#f5f5f7";
      button.style.borderColor = "#d2d2d8";
      button.style.color = "#333";
    }
  }
  
  makeToolbarButton(label, iconClass, onButtonClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wbe-color-toolbar-btn";
    btn.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            width: 44px;
            height: 40px;
            padding: 0;
            border-radius: 10px;
            border: 1px solid #d2d2d8;
            background: #f5f5f7;
            font-size: 16px;
            cursor: pointer;
            transition: all 0.15s ease;
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
        `;
    btn.dataset.active = "0";
    btn.title = label;
    if (iconClass) {
      const icon = document.createElement("i");
      icon.className = iconClass;
      // Universal solution: explicitly set icon color to inherit from button
      icon.style.cssText = "font-size: 18px; color: inherit;";
      btn.appendChild(icon);
    }
    // Universal solution: automatically set initial inactive state
    // This ensures the correct icon color from the start
    this.setButtonActive(btn, false);
    btn.addEventListener("mouseenter", () => {
      if (btn.dataset.active === "1") return;
      btn.style.background = "#ededf8";
    });
    btn.addEventListener("mouseleave", () => {
      if (btn.dataset.active === "1") return;
      this.setButtonActive(btn, false);
    });
    if (onButtonClick) {
      btn.addEventListener("click", onButtonClick);
    }
    return btn;
  }

  // Build Border subpanel (similar to BorderSubpanel for text)
  // Compact horizontal layout - all controls in one row
  buildBorderSubpanel(controller, stylingData, uiHelpers) {
    const sub = document.createElement("div");
    sub.className = "wbe-color-subpanel";
    sub.style.cssText = `
                position: absolute;
                background: white;
                border: 1px solid #dcdcdc;
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
                padding: 10px 14px;
                display: flex;
                align-items: center;
                gap: 16px;
                pointer-events: auto;
            `;
    
    // Border Color swatch
    const currentBorderWidth = stylingData.borderWidth || DEFAULT_BORDER_WIDTH;
    const swatch = uiHelpers.makeSwatch(stylingData.borderColor.hex, 26);
    swatch.style.opacity = currentBorderWidth > 0 ? "1" : "0.45";
    sub.appendChild(swatch);
    
    // Use Vanilla Picker instead of native color input
    let currentBorderColor = stylingData.borderColor.hex;
    
    // Border Opacity
    const {
      wrapper: borderOpacityRow,
      input: borderOpacityInput,
      update: updateBorderOpacityLabel
    } = uiHelpers.createDropdownInput(stylingData.borderColor.opacity, {
      min: 0,
      max: 100,
      step: 1,
      format: v => `${Math.round(v)}%`,
      presetValues: [0, 25, 50, 75, 100]
    });
    sub.appendChild(borderOpacityRow);

    // Separator
    const sep1 = document.createElement("div");
    sep1.style.cssText = "width: 1px; height: 20px; background: #e0e0e0;";
    sub.appendChild(sep1);

    // Border Width
    const borderWidthGroup = document.createElement("div");
    borderWidthGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";
    sub.appendChild(borderWidthGroup);
    const borderWidthLabel = document.createElement("span");
    borderWidthLabel.textContent = "Width:";
    borderWidthLabel.style.cssText = "font-size: 11px; color: #666; white-space: nowrap;";
    borderWidthGroup.appendChild(borderWidthLabel);
    const {
      wrapper: borderWidthRow,
      input: borderWidthInput,
      update: updateBorderWidthLabel
    } = uiHelpers.createDropdownInput(currentBorderWidth, {
      min: 0,
      max: 12,
      step: 1,
      format: v => `${Math.round(v)}px`,
      presetValues: [0, 1, 2, 4, 6, 8, 12]
    });
    borderWidthGroup.appendChild(borderWidthRow);

    // Border Radius
    const borderRadiusGroup = document.createElement("div");
    borderRadiusGroup.style.cssText = "display: flex; align-items: center; gap: 4px;";
    sub.appendChild(borderRadiusGroup);
    const borderRadiusLabel = document.createElement("span");
    borderRadiusLabel.textContent = "Radius:";
    borderRadiusLabel.style.cssText = "font-size: 11px; color: #666; white-space: nowrap;";
    borderRadiusGroup.appendChild(borderRadiusLabel);
    const {
      wrapper: borderRadiusRow,
      input: borderRadiusInput,
      update: updateBorderRadiusLabel
    } = uiHelpers.createDropdownInput(stylingData.borderRadius || DEFAULT_BORDER_RADIUS, {
      min: 0,
      max: 50,
      step: 1,
      format: v => `${Math.round(v)}px`,
      presetValues: [0, 5, 10, 15, 20, 25, 50]
    });
    borderRadiusGroup.appendChild(borderRadiusRow);

    // Separator before Shadow
    const sep2 = document.createElement("div");
    sep2.style.cssText = "width: 1px; height: 20px; background: #e0e0e0;";
    sub.appendChild(sep2);

    // Shadow label
    const shadowLabel = document.createElement("span");
    shadowLabel.textContent = "Shadow";
    shadowLabel.style.cssText = "font-size: 11px; font-weight: 600; color: #444; white-space: nowrap;";
    sub.appendChild(shadowLabel);
    
    // Shadow Color swatch
    const shadowSwatch = uiHelpers.makeSwatch(stylingData.shadowColor.hex, 26);
    shadowSwatch.style.opacity = stylingData.shadowColor.opacity > 0 ? "1" : "0.45";
    sub.appendChild(shadowSwatch);
    
    // Use Vanilla Picker instead of native color input
    let currentShadowColor = stylingData.shadowColor.hex;
    
    // Shadow Opacity slider
    const {
      wrapper: shadowOpacityRow,
      input: shadowOpacityInput
    } = uiHelpers.createCompactSlider('%:', stylingData.shadowColor.opacity, {
      min: 0,
      max: 100,
      step: 5
    });
    sub.appendChild(shadowOpacityRow);

    // Shadow offset X slider
    const {
      wrapper: shadowOffsetXRow,
      input: shadowOffsetXInput
    } = uiHelpers.createCompactSlider('X:', stylingData.shadowOffsetX ?? 4, {
      min: -20,
      max: 20,
      step: 1
    });
    sub.appendChild(shadowOffsetXRow);

    // Shadow offset Y slider
    const {
      wrapper: shadowOffsetYRow,
      input: shadowOffsetYInput
    } = uiHelpers.createCompactSlider('Y:', stylingData.shadowOffsetY ?? 4, {
      min: -20,
      max: 20,
      step: 1
    });
    sub.appendChild(shadowOffsetYRow);

    // Sync function
    const sync = () => {
      const borderWidth = Number(borderWidthInput.value);
      const borderOpacity = Number(borderOpacityInput.value);
      const borderRadius = Number(borderRadiusInput.value);
      const shadowOpacity = Number(shadowOpacityInput.value);
      const shadowOffsetX = Number(shadowOffsetXInput.value);
      const shadowOffsetY = Number(shadowOffsetYInput.value);
      updateBorderOpacityLabel(borderOpacity);
      updateBorderWidthLabel(borderWidth);
      updateBorderRadiusLabel(borderRadius);
      swatch.style.opacity = borderWidth > 0 ? "1" : "0.45";
      shadowSwatch.style.opacity = shadowOpacity > 0 ? "1" : "0.45";
      controller.handleBorderChange(
        currentBorderColor,
        borderOpacity,
        borderWidth,
        borderRadius,
        currentShadowColor,
        shadowOpacity,
        shadowOffsetX,
        shadowOffsetY
      );
    };

    // Attach Vanilla Picker to swatches
    if (window.WBE_attachColorPicker) {
      window.WBE_attachColorPicker(swatch, currentBorderColor, (hex) => {
        currentBorderColor = hex;
        sync();
      });
      window.WBE_attachColorPicker(shadowSwatch, currentShadowColor, (hex) => {
        currentShadowColor = hex;
        sync();
      });
    }
    
    borderOpacityInput.addEventListener("input", () => {
      updateBorderOpacityLabel(Number(borderOpacityInput.value));
      updateBorderWidthLabel(Number(borderWidthInput.value));
      swatch.style.opacity = Number(borderWidthInput.value) > 0 ? "1" : "0.45";
    });
    borderWidthInput.addEventListener("input", () => {
      updateBorderWidthLabel(Number(borderWidthInput.value));
      swatch.style.opacity = Number(borderWidthInput.value) > 0 ? "1" : "0.45";
    });
    borderRadiusInput.addEventListener("input", () => {
      updateBorderRadiusLabel(Number(borderRadiusInput.value));
    });
    borderOpacityInput.addEventListener("change", sync);
    borderWidthInput.addEventListener("change", sync);
    borderRadiusInput.addEventListener("change", sync);
    
    // Also sync on dropdown change (dropdown is sibling of input in wrapper)
    const borderOpacityDropdown = borderOpacityRow.querySelector("select");
    const borderWidthDropdown = borderWidthRow.querySelector("select");
    const borderRadiusDropdown = borderRadiusRow.querySelector("select");
    if (borderOpacityDropdown) borderOpacityDropdown.addEventListener("change", sync);
    if (borderWidthDropdown) borderWidthDropdown.addEventListener("change", sync);
    if (borderRadiusDropdown) borderRadiusDropdown.addEventListener("change", sync);
    
    // Sync on slider input for shadow controls
    const shadowOpacitySlider = shadowOpacityRow.querySelector('input[type="range"]');
    const shadowOffsetXSlider = shadowOffsetXRow.querySelector('input[type="range"]');
    const shadowOffsetYSlider = shadowOffsetYRow.querySelector('input[type="range"]');
    if (shadowOpacitySlider) shadowOpacitySlider.addEventListener("input", () => {
      shadowSwatch.style.opacity = Number(shadowOpacityInput.value) > 0 ? "1" : "0.45";
      sync();
    });
    if (shadowOffsetXSlider) shadowOffsetXSlider.addEventListener("input", sync);
    if (shadowOffsetYSlider) shadowOffsetYSlider.addEventListener("input", sync);

    return sub;
  }

  /**
   * Build Crop subpanel with mask type selection (rect/circle)
   * @param {ImageControlController} controller - Controller for handling changes
   * @param {string} currentMaskType - Current mask type ('rect' or 'circle')
   * @param {WhiteboardLayer} layer - Layer for gizmo updates
   * @returns {HTMLElement} Subpanel element
   */
  buildCropSubpanel(controller, currentMaskType, layer) {
    const sub = document.createElement("div");
    sub.className = "wbe-crop-subpanel";
    sub.style.cssText = `
      position: absolute;
      background: white;
      border: 1px solid #dcdcdc;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      gap: 8px;
      pointer-events: auto;
    `;

    // Label
    const maskLabel = document.createElement("span");
    maskLabel.textContent = "Mask:";
    maskLabel.style.cssText = "font-size: 11px; color: #666; font-weight: 500; white-space: nowrap;";
    sub.appendChild(maskLabel);

    // Track current mask type in panel state
    let panelCurrentMaskType = currentMaskType || 'rect';

    // Create compact mask type button (icon only, horizontal)
    const makeMaskButton = (label, iconClass, maskType) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText = `
        width: 36px;
        height: 36px;
        border-radius: 8px;
        border: 2px solid #d0d0d0;
        background: white;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.15s ease;
      `;
      btn.title = label;

      const icon = document.createElement("i");
      icon.className = iconClass;
      icon.style.cssText = "font-size: 16px; color: #333;";
      btn.appendChild(icon);

      // Set active state
      const updateActiveState = (isActive) => {
        if (isActive) {
          btn.style.background = "#e0ebff";
          btn.style.borderColor = "#4d8dff";
          icon.style.color = "#1a3f8b";
        } else {
          btn.style.background = "white";
          btn.style.borderColor = "#d0d0d0";
          icon.style.color = "#333";
        }
      };

      // Initial state
      updateActiveState(maskType === panelCurrentMaskType);

      // Click handler
      btn.addEventListener("click", () => {
        if (panelCurrentMaskType === maskType) return; // Already active

        panelCurrentMaskType = maskType;

        // Update both buttons in subpanel
        sub.querySelectorAll("button").forEach((b) => {
          const btnMaskType = b.dataset.maskType;
          const btnIcon = b.querySelector("i");
          const isActive = btnMaskType === maskType;
          
          if (isActive) {
            b.style.background = "#e0ebff";
            b.style.borderColor = "#4d8dff";
            if (btnIcon) btnIcon.style.color = "#1a3f8b";
          } else {
            b.style.background = "white";
            b.style.borderColor = "#d0d0d0";
            if (btnIcon) btnIcon.style.color = "#333";
          }
        });

        // Call controller to update mask type
        if (controller && controller.handleMaskTypeChange) {
          controller.handleMaskTypeChange(maskType, layer);
        }
      });

      btn.addEventListener("mouseenter", () => {
        if (maskType !== panelCurrentMaskType) {
          btn.style.background = "#f5f5f7";
        }
      });
      btn.addEventListener("mouseleave", () => {
        if (maskType !== panelCurrentMaskType) {
          btn.style.background = "white";
        }
      });

      // Store mask type for external reference
      btn.dataset.maskType = maskType;

      return btn;
    };

    const rectBtn = makeMaskButton("Rectangle", "fas fa-square", "rect");
    const circleBtn = makeMaskButton("Circle", "fas fa-circle", "circle");

    sub.appendChild(rectBtn);
    sub.appendChild(circleBtn);

    // Store button references on subpanel for external updates
    sub.rectBtn = rectBtn;
    sub.circleBtn = circleBtn;

    return sub;
  }

  positionSubpanel(_isPanelAbove = true) {
    // Subpanel ALWAYS goes BELOW the main panel, centered
    if (!this.activeSubpanel || !this.panel) return;
    
    // Center subpanel horizontally relative to panel center
    const panelWidth = this.panel.offsetWidth || 200;
    const subpanelWidth = this.activeSubpanel.offsetWidth || 200;
    const left = (panelWidth - subpanelWidth) / 2;
    this.activeSubpanel.style.left = `${left}px`;
    
    // Always position below panel
    const panelHeight = this.panel.offsetHeight || 50;
    this.activeSubpanel.style.top = `${panelHeight + 8}px`;
  }

  updatePanelPosition() {
    // Position will be managed by PanelPositionManager
  }

  render(openSubpanelFn) {
    // Unification: use the same styles as the text panel
    const panel = document.createElement("div");
    panel.className = "wbe-image-control-panel";
    panel.style.cssText = `
            position: fixed;
            background: white;
            border: 1px solid #d7d7d7;
            border-radius: 14px;
            box-shadow: 0 12px 28px rgba(0, 0, 0, 0.22);
            padding: 6px;
            z-index: ${ZINDEX_TEXT_COLOR_PICKER};
            pointer-events: auto;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            transform: translateX(-50%) scale(0.9) translateY(12px);
            opacity: 0;
            transition: all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        `;

    // IMPORTANT: Add stopPropagation to prevent Foundry from handling panel clicks
    panel.addEventListener("mousedown", ev => {
      ev.stopPropagation();
      ev.stopImmediatePropagation();
    });

    this.panel = panel;
    const toolbar = document.createElement("div");
    toolbar.style.cssText = `
            display: flex;
            gap: 12px;
            position: relative;
        `;
    this.toolbar = toolbar;

    // Crop button - universal pattern via openSubpanelFn
    const cropBtn = this.makeToolbarButton("Crop", "fas fa-crop", () => {
      if (openSubpanelFn) openSubpanelFn("crop", cropBtn);
    });
    toolbar.appendChild(cropBtn);

    // Border button - icon from legacy code
    const borderBtn = this.makeToolbarButton("Border", "fas fa-border-all", () => {
      if (openSubpanelFn) openSubpanelFn("border", borderBtn);
    });
    toolbar.appendChild(borderBtn);

    // Rotate button - same icon as text panel for consistency
    const rotateBtn = this.makeToolbarButton("Rotate", "fas fa-sync-alt", () => {
      if (openSubpanelFn) openSubpanelFn("rotation", rotateBtn);
    });
    toolbar.appendChild(rotateBtn);

    // Lock button - icon from legacy code
    // Get frozen state from registry if available (passed via openSubpanelFn context)
    const lockBtn = this.makeToolbarButton("Lock", "fas fa-lock", () => {
      if (openSubpanelFn) openSubpanelFn("lock", lockBtn);
    });
    toolbar.appendChild(lockBtn);

    // Copy/Apply Style buttons
    const copyStyleBtn = this.makeToolbarButton("Copy Style", "fas fa-eye-dropper", () => {
      window.Whiteboard?.interaction?.copyStyle(window.Whiteboard?.interaction?.selectedId);
    });
    toolbar.appendChild(copyStyleBtn);
    
    const applyStyleBtn = this.makeToolbarButton("Apply Style", "fas fa-paint-roller", () => {
      window.Whiteboard?.interaction?.applyStyle(window.Whiteboard?.interaction?.selectedId);
    });
    toolbar.appendChild(applyStyleBtn);

    panel.appendChild(toolbar);
    return panel;
  }

  closeSubpanel(setButtonActiveFn) {
    if (this.activeSubpanel) {
      this.activeSubpanel.remove();
      this.activeSubpanel = null;
    }
    if (this.activeButton && setButtonActiveFn) {
      setButtonActiveFn(this.activeButton, false);
      this.activeButton = null;
    }
  }

  isClickInside(ev) {
    if (!this.panel) return false;
    const path = ev.composedPath();
    const isInPanel = path.includes(this.panel) || (this.activeSubpanel && path.includes(this.activeSubpanel));
    if (isInPanel) return true;
    // Check if click is on color picker elements
    const target = ev.target;
    if (target?.closest?.('.wbe-color-swatches-popup') || target?.closest?.('.pcr-app')) {
      return true;
    }
    return false;
  }

  bindEvents(controller, onOutside, onKey) {
    this.onOutside = onOutside;
    this.onKey = onKey;
    if (onKey) {
      document.addEventListener("keydown", onKey);
    }
  }

  destroy() {
    if (this.onKey) {
      document.removeEventListener("keydown", this.onKey);
    }
    this.closeSubpanel();
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
    }
    this.toolbar = null;
    this.activeSubpanel = null;
    this.activeButton = null;
    this.onOutside = null;
    this.onKey = null;
  }

  getUIHelpers() {
    return {
      makeSwatch: this.makeSwatch.bind(this),
      createSlider: this.createSlider.bind(this),
      createDropdownInput: this.createDropdownInput.bind(this),
      createCompactSlider: this.createCompactSlider.bind(this),
      setButtonActive: this.setButtonActive.bind(this)
    };
  }
}

// ==========================================
class ImageControlController {
  constructor(registry, imageId) {
    this.registry = registry;
    this.imageId = imageId;
  }
  handleBorderChange(borderHex, borderOpacity, borderWidth, borderRadius, shadowHex, shadowOpacity, shadowOffsetX, shadowOffsetY) {
    this.registry.update(this.imageId, {
      borderHex,
      borderOpacity,
      borderWidth,
      borderRadius,
      shadowHex,
      shadowOpacity,
      shadowOffsetX: shadowOffsetX ?? 4,
      shadowOffsetY: shadowOffsetY ?? 4
    }, 'local');
  }
  handleLockChange(frozen) {
    this.registry.update(this.imageId, {
      frozen
    }, 'local');
  }
  handleRotationChange(rotation) {
    this.registry.update(this.imageId, {
      rotation
    }, 'local');
  }
  
  /**
   * Handle mask type change (rect/circle)
   * @param {string} newMaskType - 'rect' or 'circle'
   * @param {WhiteboardLayer} layer - Layer for gizmo updates
   */
  handleMaskTypeChange(newMaskType, layer) {
    const obj = this.registry.get(this.imageId);
    if (!obj || obj.maskType === newMaskType) return;
    
    const container = layer?.getObjectContainer(this.imageId);
    const imageElement = layer?.getImageElement(this.imageId);
    if (!container || !imageElement) return;
    
    // 1. Update Registry (SSOT)
    this.registry.update(this.imageId, { maskType: newMaskType }, 'local');
    
    // 2. Handle cropPreview for circle mask
    if (newMaskType === 'circle' && obj.isCropping) {
      // Get dimensions for calculations
      const updatedObj = this.registry.get(this.imageId);
      const scale = updatedObj?.scale || 1;
      const baseWidth = updatedObj?.baseWidth || 200;
      const baseHeight = updatedObj?.baseHeight || 200;
      // Round all dimensions to prevent subpixel jittering
      const fullWidth = Math.round(baseWidth * scale);
      const fullHeight = Math.round(baseHeight * scale);
      const circleRadius = updatedObj?.circleRadius !== null ? updatedObj.circleRadius : Math.min(baseWidth, baseHeight) / 2;
      const circleOffset = updatedObj?.circleOffset || { x: 0, y: 0 };
      const scaledRadius = Math.round(circleRadius * scale);
      const scaledCenterX = Math.round((baseWidth / 2 + circleOffset.x) * scale);
      const scaledCenterY = Math.round((baseHeight / 2 + circleOffset.y) * scale);
      
      // CRITICAL: Expand container and imageWrapper to full image size (same as enterCropMode)
      container.style.width = `${fullWidth}px`;
      container.style.height = `${fullHeight}px`;
      
      const imageWrapper = container.querySelector('.wbe-image-wrapper');
      if (imageWrapper) {
        imageWrapper.style.width = `${fullWidth}px`;
        imageWrapper.style.height = `${fullHeight}px`;
      }
      
      // imageElement = full size, positioned at origin
      imageElement.style.left = '0px';
      imageElement.style.top = '0px';
      imageElement.style.width = `${fullWidth}px`;
      imageElement.style.height = `${fullHeight}px`;
      
      // Create cropPreview if switching TO circle in crop mode
      let cropPreview = container.querySelector('.wbe-crop-preview');
      if (!cropPreview && imageWrapper) {
        cropPreview = document.createElement('img');
        cropPreview.className = 'wbe-crop-preview';
        cropPreview.src = imageElement.src;
        imageWrapper.appendChild(cropPreview);
      }
      
      // Apply cropPreview styles (bright circle area with clip-path)
      if (cropPreview) {
        cropPreview.style.cssText = `
          position: absolute;
          left: 0px;
          top: 0px;
          width: ${fullWidth}px;
          height: ${fullHeight}px;
          opacity: 1;
          clip-path: circle(${scaledRadius}px at ${scaledCenterX}px ${scaledCenterY}px);
          pointer-events: none;
          z-index: 1;
        `;
      }
      
      // Make imageElement semi-transparent
      imageElement.style.opacity = '0.15';
      imageElement.style.clipPath = 'none';
      
      // Create circleOverlay if not exists and apply styles (purple border)
      let circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
      if (!circleOverlay) {
        circleOverlay = document.createElement('div');
        circleOverlay.className = 'wbe-crop-circle-overlay';
        container.appendChild(circleOverlay);
      }
      
      const diameter = scaledRadius * 2;
      circleOverlay.style.cssText = `
        position: absolute;
        left: ${scaledCenterX - scaledRadius}px;
        top: ${scaledCenterY - scaledRadius}px;
        width: ${diameter}px;
        height: ${diameter}px;
        border-radius: 50%;
        border: 2px solid rgba(128, 0, 255, 0.9);
        pointer-events: none;
        z-index: 1002;
      `;
    } else if (newMaskType === 'rect' && obj.isCropping) {
      // Remove cropPreview and circleOverlay when switching TO rect
      const cropPreview = container.querySelector('.wbe-crop-preview');
      if (cropPreview) cropPreview.remove();
      const circleOverlay = container.querySelector('.wbe-crop-circle-overlay');
      if (circleOverlay) circleOverlay.remove();
      // Restore imageElement opacity
      imageElement.style.opacity = '1';
    }
    
    // CRITICAL: Reset crop when switching mask type
    // Don't try to preserve two different crop formats - just reset to defaults
    const scale = obj.scale || 1;
    const baseWidth = obj.baseWidth || 200;
    const baseHeight = obj.baseHeight || 200;
    const fullWidth = Math.round(baseWidth * scale);
    const fullHeight = Math.round(baseHeight * scale);
    
    // Reset crop data in registry
    this.registry.update(this.imageId, {
      crop: { top: 0, right: 0, bottom: 0, left: 0 },
      circleOffset: { x: 0, y: 0 },
      circleRadius: null // auto = min(width, height) / 2
    }, 'local');
    
    // Reset container to full size (crop mode shows full image)
    container.style.width = `${fullWidth}px`;
    container.style.height = `${fullHeight}px`;
    
    const imageWrapper = container.querySelector('.wbe-image-wrapper');
    if (imageWrapper) {
      imageWrapper.style.width = `${fullWidth}px`;
      imageWrapper.style.height = `${fullHeight}px`;
    }
    
    // Reset imageElement to origin
    imageElement.style.width = `${fullWidth}px`;
    imageElement.style.height = `${fullHeight}px`;
    imageElement.style.left = '0px';
    imageElement.style.top = '0px';
    
    // 3. Recreate gizmos for new mask type
    layer.removeCropHandles(this.imageId);
    layer.createCropHandles(this.imageId, newMaskType);
    
    // 4. Update clip-path and dimensions
    layer.updateImageClipPath(this.imageId);
    
    // 5. Update gizmo positions
    layer.updateCropHandlesPosition(this.imageId);
    
    // 6. Update SVG permanent border for new mask type
    const permanentBorder = container.querySelector('.wbe-image-permanent-border');
    if (permanentBorder && layer) {
      const updatedObj = this.registry.get(this.imageId);
      const isCircleMask = newMaskType === 'circle';
      const scale = updatedObj?.scale || 1;
      const baseBorderWidth = updatedObj?.borderWidth !== undefined ? updatedObj.borderWidth : DEFAULT_BORDER_WIDTH;
      const baseBorderRadius = updatedObj?.borderRadius !== undefined ? updatedObj.borderRadius : DEFAULT_BORDER_RADIUS;
      // borderWidth is NOT scaled - it's a visual constant
      // borderRadius IS scaled - it's relative to image dimensions
      const scaledBorderRadius = Math.round(baseBorderRadius * scale);
      const borderRgba = baseBorderWidth > 0 
        ? hexToRgba(updatedObj?.borderHex || DEFAULT_BORDER_HEX, updatedObj?.borderOpacity !== undefined ? updatedObj.borderOpacity : DEFAULT_BORDER_OPACITY) 
        : null;
      const containerWidth = parseFloat(container.style.width) || 0;
      const containerHeight = parseFloat(container.style.height) || 0;
      layer._updateSvgPermanentBorder(permanentBorder, containerWidth, containerHeight, baseBorderWidth, borderRgba, scaledBorderRadius, isCircleMask);
      
      // Also update imageWrapper border-radius
      // BUT NOT in crop mode - imageWrapper shows full image (rectangular)
      // CRITICAL: imageWrapper radius must be INNER radius (proportionally scaled)
      const imageWrapper = container.querySelector('.wbe-image-wrapper');
      if (imageWrapper) {
        const isCropping = updatedObj?.isCropping;
        const innerRadius = calcInnerBorderRadius(scaledBorderRadius, baseBorderWidth);
        imageWrapper.style.borderRadius = (!isCropping && isCircleMask) ? '50%' : `${innerRadius}px`;
      }
    }
    
    // 7. Update selection border (blue for circle in crop mode, purple for rect)
    const selectionBorder = container.querySelector('.wbe-image-selection-border');
    if (selectionBorder) {
      if (newMaskType === 'circle') {
        selectionBorder.style.borderRadius = '0'; // Blue frame is rectangular
        selectionBorder.style.outline = '1px solid #1c86ff';
      } else {
        selectionBorder.style.borderRadius = '0';
        selectionBorder.style.outline = '1px solid rgba(128, 0, 255, 0.9)';
      }
    }
  }
}

// ==========================================
class ImageControlPanel {
  constructor(registry, layer, interactionManager, socketController = null) {
    this.registry = registry;
    this.layer = layer;
    this.interactionManager = interactionManager;
    this.socketController = socketController; // For sending socket messages during cropping
    this.currentImageId = null;
    this.view = null;
    this.controller = null;
    this.positionManager = null;
  }
  show(imageId) {
    const obj = this.registry.get(imageId);
    if (!obj || obj.type !== 'image') return;
    
    // Don't show panel for frozen images
    if (obj.frozen) {
      this.hide();
      return;
    }
    
    this.hide();
    this.currentImageId = imageId;
    const container = this.layer?.getObjectContainer(imageId);
    if (!container) return;

    // 1. Create controller (handles registry updates)
    this.controller = new ImageControlController(this.registry, imageId);

    // 2. Read from Registry (hex + opacity format) - single source of truth
    const borderColorInfo = {
      hex: obj.borderHex || DEFAULT_BORDER_HEX,
      opacity: obj.borderOpacity !== undefined ? obj.borderOpacity : DEFAULT_BORDER_OPACITY
    };
    const shadowColorInfo = {
      hex: obj.shadowHex || DEFAULT_SHADOW_HEX,
      opacity: obj.shadowOpacity !== undefined ? obj.shadowOpacity : DEFAULT_SHADOW_OPACITY
    };

    // 3. Create view (handles DOM) with toolbar buttons
    this.view = new ImageControlPanelView();

    // Define openSubpanel callback before render
    const openSubpanel = async (type, button) => {
      // Exit crop mode if opening other subpanels (border, lock) - MUST be done BEFORE closing subpanel
      // SSOT: Use Registry only, not DOM attributes
      // CRITICAL: This check must happen even if we're toggling (closing) the subpanel
      if (type !== "crop") {
        const currentObj = this.registry.get(imageId);
        if (currentObj && currentObj.type === 'image' && currentObj.isCropping) {
          await currentObj.exitCropMode(this.layer, this.registry, this.socketController);
          // Update crop button state
          const cropBtn = this.view.panel?.querySelector('.wbe-image-toolbar-btn[title="Crop"]');
          if (cropBtn) {
            this.view.setButtonActive(cropBtn, false);
          }
          // Update panel position after crop (container size changed)
          this.updatePosition();
        }
      }
      
      // Toggle subpanel: if already active, close it and return
      if (this.view.activeButton === button) {
        this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
        return;
      }
      this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
      
      let subpanelElement = null;
      const uiHelpers = this.view.getUIHelpers();
      if (type === "border") {
        const borderSubpanel = this.view.buildBorderSubpanel(this.controller, {
          borderColor: borderColorInfo,
          borderWidth: obj.borderWidth || DEFAULT_BORDER_WIDTH,
          borderRadius: obj.borderRadius || DEFAULT_BORDER_RADIUS,
          shadowColor: shadowColorInfo,
          shadowOffsetX: obj.shadowOffsetX ?? 4,
          shadowOffsetY: obj.shadowOffsetY ?? 4
        }, uiHelpers);
        subpanelElement = borderSubpanel;
      } else if (type === "lock") {
        // Toggle frozen state
        const newFrozen = !obj.frozen;
        this.controller.handleLockChange(newFrozen);
        
        // Update button state only if view is initialized
        if (this.view) {
          this.view.setButtonActive(button, newFrozen);
        }
        
        // Update lock icon based on frozen state
        const icon = button.querySelector('i');
        if (icon) {
          if (newFrozen) {
            icon.className = 'fas fa-unlock';
            button.title = "Unfreeze image";
          } else {
            icon.className = 'fas fa-lock';
            button.title = "Lock image";
          }
        }
        return;
      } else if (type === "crop") {
        // Crop mode with mask type subpanel
        const currentObj = this.registry.get(imageId);
        if (!currentObj || currentObj.type !== 'image') return;
        
        // If subpanel already open for crop button - close it and exit crop mode
        if (this.view.activeButton === button) {
          // Exit crop mode when closing subpanel
          if (currentObj.isCropping) {
            await currentObj.exitCropMode(this.layer, this.registry, this.socketController);
            // Update panel position after crop (container size changed)
            this.updatePosition();
          }
          this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
          return;
        }
        
        // Enter crop mode if not already
        if (!currentObj.isCropping) {
          await currentObj.enterCropMode(this.layer, this.registry, this.socketController);
        }
        this.view.setButtonActive(button, true);
        
        // Build crop subpanel with mask type selection
        const cropSubpanel = this.view.buildCropSubpanel(
          this.controller,
          currentObj.maskType || 'rect',
          this.layer
        );
        subpanelElement = cropSubpanel;
      } else if (type === "rotation") {
        const rotationSubpanel = new RotationSubpanel(this.controller, obj.rotation || 0, uiHelpers);
        subpanelElement = rotationSubpanel.render();
      }
      if (!subpanelElement) return;
      subpanelElement.style.opacity = "0";
      subpanelElement.style.transform = "translateX(-8px)";
      this.view.panel.appendChild(subpanelElement);
      this.view.activeSubpanel = subpanelElement;
      this.view.activeButton = button;
      this.view.setButtonActive(button, true);
      // Position subpanel based on main panel position
      const isPanelAbove = this.positionManager?.isPanelAbove ?? true;
      this.view.positionSubpanel(isPanelAbove);
      requestAnimationFrame(() => {
        if (!this.view.activeSubpanel) return;
        this.view.activeSubpanel.style.transition = "opacity 0.16s ease, transform 0.16s ease";
        this.view.activeSubpanel.style.opacity = "1";
        this.view.activeSubpanel.style.transform = "translateX(0)";
      });
    };
    const panel = this.view.render(openSubpanel);
    
    // Add hide button (GM only) - allows GM to hide objects from players
    if (game.user?.isGM) {
      const hideBtn = BasePanelView.makeHideButton(obj.hidden, (updateBtn) => {
        const currentObj = this.registry.get(imageId);
        if (!currentObj) return;
        const newHidden = !currentObj.hidden;
        this.registry.update(imageId, { hidden: newHidden }, 'local');
        updateBtn(newHidden);
      });
      this.view.toolbar.appendChild(hideBtn);
    }
    
    document.body.appendChild(panel);

    // 4. Setup initial state for Lock button (icon and active state based on frozen)
    const lockBtn = panel.querySelector('.wbe-image-toolbar-btn[title="Lock"]');
    if (lockBtn) {
      const isFrozen = obj.frozen || false;
      this.view.setButtonActive(lockBtn, isFrozen);
      const icon = lockBtn.querySelector('i');
      if (icon) {
        if (isFrozen) {
          icon.className = 'fas fa-unlock';
          lockBtn.title = "Unfreeze image";
        } else {
          icon.className = 'fas fa-lock';
          lockBtn.title = "Lock image";
        }
      }
    }

    // 5. Setup initial state for Crop button (active state based on isCropping)
    const cropBtn = panel.querySelector('.wbe-image-toolbar-btn[title="Crop"]');
    if (cropBtn) {
      const isCropping = obj.isCropping || false;
      this.view.setButtonActive(cropBtn, isCropping);
    }

    // 7. Setup position manager (with direct view reference)
    this.positionManager = new PanelPositionManager(panel, container, this.view);
    this.positionManager.init();

    // 5. Bind events (controller handles updates)
    const onOutside = ev => {
      const path = ev.composedPath();
      const isInsidePanel = this.view.isClickInside(ev);
      if (isInsidePanel) return;
      const activeContainer = imageId ? this.layer?.getObjectContainer(imageId) : null;
      const clickedInsideImage = activeContainer && path.includes(activeContainer);
      if (this.view.activeSubpanel) {
        this.view.closeSubpanel(this.view.setButtonActive.bind(this.view));
      }
      if (clickedInsideImage) return;
      this.hide();
    };
    // Note: Escape is captured by Foundry, panels close on deselect
    this.view.bindEvents(this.controller, onOutside, null);
  }
  hide() {
    if (this.positionManager) {
      this.positionManager.destroy();
      this.positionManager = null;
    }
    if (this.view) {
      this.view.destroy();
      this.view = null;
    }
    this.controller = null;
    this.currentImageId = null;
  }
  updatePosition() {
    if (this.positionManager) {
      this.positionManager.update();
    }
  }
  cleanup() {
    this.hide();
  }
}

// ==========================================
// 4. Foundry API Adapter (Isolated Foundry API access)
// ==========================================
/**
 * Adapter for Foundry API calls.
 * Isolates all Foundry API access to make updates easier when API changes.
 */
class FoundryAPIAdapter {
  /**
   * Disable Foundry mass-select controls during drag operations
   * @returns {boolean} true if successfully disabled, false otherwise
   */
  static disableMassSelect() {
    try {
      // Foundry API: canvas.controls.select.visible
      // This disables the orange mass-select frame that appears during drag
      if (canvas?.controls?.select) {
        canvas.controls.select.visible = false;
        return true;
      }
    } catch (error) {
      console.warn(`${MODULE_ID} | Failed to disable Foundry mass-select:`, error);
    }
    return false;
  }

  /**
   * Enable Foundry mass-select controls after drag operations
   * @returns {boolean} true if successfully enabled, false otherwise
   */
  static enableMassSelect() {
    try {
      // Foundry API: canvas.controls.select.visible
      // Re-enable the mass-select controls after drag ends
      if (canvas?.controls?.select) {
        canvas.controls.select.visible = true;
        return true;
      }
    } catch (error) {
      console.warn(`${MODULE_ID} | Failed to enable Foundry mass-select:`, error);
    }
    return false;
  }
}

// ==========================================
// 4.5. Mass Selection (View + Controller)
// ==========================================

/**
 * CSS styles for mass selection UI elements
 */
const MASS_SELECTION_CSS = `
  /* Selection box - drawn while dragging to select */
  .wbe-mass-selection-box {
    position: fixed;
    border: 2px dashed #4a90d9;
    background: rgba(74, 144, 217, 0.1);
    pointer-events: none;
    z-index: 9999;
    display: none;
  }

  /* Bounding box - around all selected objects (dark blue like old code) */
  .wbe-mass-bounding-box {
    position: absolute;
    border: none;
    box-shadow: inset 0 0 0 1px #1a237e;
    background: rgba(26, 35, 126, 0.05);
    pointer-events: auto;
    z-index: 1000;
    display: none;
  }

  /* Scale handle for mass selection (bottom-right corner) */
  .wbe-mass-scale-handle {
    position: absolute;
    right: -8px;
    bottom: -8px;
    width: 14px;
    height: 14px;
    background: #4d8dff;
    border: 2px solid white;
    border-radius: 50%;
    cursor: nwse-resize;
    pointer-events: auto;
    box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    z-index: 1001;
  }
  .wbe-mass-scale-handle:hover {
    background: #3a7de8;
    transform: scale(1.1);
  }

  /* Selection count indicator */
  .wbe-mass-indicator {
    position: fixed;
    bottom: 80px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(0, 0, 0, 0.8);
    color: #fff;
    padding: 8px 16px;
    border-radius: 4px;
    font-size: 14px;
    z-index: 9999;
    display: none;
  }

`;

/**
 * MassSelectionView - DOM elements for mass selection
 * Handles all visual aspects: selection box, bounding box, indicators
 */
class MassSelectionView {
  constructor(layer) {
    this.layer = layer;
    this.selectionBox = null;
    this.boundingBox = null;
    this.indicator = null;
    this._stylesInjected = false;
  }

  /**
   * Create all DOM elements for mass selection
   */
  createElements() {
    this._injectStyles();

    // Selection box (fixed position - follows mouse during selection)
    this.selectionBox = document.createElement('div');
    this.selectionBox.className = 'wbe-mass-selection-box';
    document.body.appendChild(this.selectionBox);

    // Bounding box (absolute position in layer - around selected objects)
    this.boundingBox = document.createElement('div');
    this.boundingBox.className = 'wbe-mass-bounding-box';
    // Will be added to layer when first needed (layer might not exist yet)

    // Scale handle (inside bounding box)
    this.scaleHandle = document.createElement('div');
    this.scaleHandle.className = 'wbe-mass-scale-handle';
    this.boundingBox.appendChild(this.scaleHandle);

    // Indicator (fixed position - shows "N selected")
    this.indicator = document.createElement('div');
    this.indicator.className = 'wbe-mass-indicator';
    document.body.appendChild(this.indicator);
  }

  /**
   * Set layer reference (called when layer is ready)
   * @param {WhiteboardLayer} layer
   */
  setLayer(layer) {
    this.layer = layer;
  }

  /**
   * Inject CSS styles (once)
   */
  _injectStyles() {
    if (this._stylesInjected) return;
    const style = document.createElement('style');
    style.textContent = MASS_SELECTION_CSS;
    document.head.appendChild(style);
    this._stylesInjected = true;
  }

  /**
   * Update selection box position and size during drag
   * @param {Object} rect - {left, top, width, height} in screen coords
   */
  updateSelectionBox(rect) {
    if (!this.selectionBox) return;
    this.selectionBox.style.left = `${rect.left}px`;
    this.selectionBox.style.top = `${rect.top}px`;
    this.selectionBox.style.width = `${rect.width}px`;
    this.selectionBox.style.height = `${rect.height}px`;
  }

  showSelectionBox() {
    if (this.selectionBox) this.selectionBox.style.display = 'block';
  }

  hideSelectionBox() {
    if (this.selectionBox) this.selectionBox.style.display = 'none';
  }

  /**
   * Update bounding box to encompass all selected objects
   * @param {Array<HTMLElement>} containers - Array of selected object containers
   */
  updateBoundingBox(containers) {
    if (!this.boundingBox) {
      console.warn('[MassSelectionView] updateBoundingBox: no boundingBox element');
      return;
    }
    if (containers.length === 0) {
      this.hideBoundingBox();
      return;
    }

    // Ensure bounding box is in the layer DOM
    // WhiteboardLayer uses .element property (not .layerElement)
    if (!this.boundingBox.parentNode && this.layer?.element) {
      this.layer.element.appendChild(this.boundingBox);
      console.log('[MassSelectionView] Bounding box added to layer');
    }
    
    if (!this.boundingBox.parentNode) {
      console.warn('[MassSelectionView] Cannot show bounding box - no layer element');
      return;
    }

    // Calculate bounding rect of all selected containers
    // Use same logic as updateSelectionOverlay - container.style values are in layer coordinates
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    for (const container of containers) {
      const x = parseFloat(container.style.left) || 0;
      const y = parseFloat(container.style.top) || 0;
      
      // Get object from registry to check type
      const obj = this.layer?.registry?.get(container.id);
      // Read scale from DOM transform (more accurate during operations)
      const transformMatch = container.style.transform?.match(/scale\(([^)]+)\)/);
      const scale = transformMatch ? parseFloat(transformMatch[1]) : (obj?.scale !== undefined ? obj.scale : 1);
      const borderWidth = obj?.borderWidth || obj?.strokeWidth || 0;
      
      // Get base dimensions
      const baseWidth = parseFloat(container.style.width) || container.offsetWidth;
      const baseHeight = parseFloat(container.style.height) || container.offsetHeight;
      
      // Use polymorphic check for scale type
      const usesTransformScale = obj?.usesTransformScale?.() ?? (obj?.type === 'text' || obj?.type === 'shape' || obj?.type === 'fate-card');
      
      let width, height, borderPadding;
      if (usesTransformScale) {
        // transform: scale() objects - dimensions are scaled
        width = baseWidth * scale;
        height = baseHeight * scale;
        borderPadding = borderWidth * scale;
      } else {
        // Images: container dimensions are already correct
        width = baseWidth;
        height = baseHeight;
        borderPadding = borderWidth;
      }
      
      // Final dimensions with border
      const finalWidth = width + 2 * borderPadding;
      const finalHeight = height + 2 * borderPadding;
      
      // For transform-origin: center, calculate visual bounds
      // Center is at (x + baseWidth/2, y + baseHeight/2)
      const centerX = x + baseWidth / 2;
      const centerY = y + baseHeight / 2;
      const left = centerX - finalWidth / 2;
      const top = centerY - finalHeight / 2;

      minX = Math.min(minX, left);
      minY = Math.min(minY, top);
      maxX = Math.max(maxX, left + finalWidth);
      maxY = Math.max(maxY, top + finalHeight);
    }

    // Add padding
    const padding = 10;
    this.boundingBox.style.left = `${minX - padding}px`;
    this.boundingBox.style.top = `${minY - padding}px`;
    this.boundingBox.style.width = `${maxX - minX + padding * 2}px`;
    this.boundingBox.style.height = `${maxY - minY + padding * 2}px`;
    this.boundingBox.style.display = 'block';
    
    console.log('[MassSelectionView] updateBoundingBox:', {
      containers: containers.length,
      rect: { left: minX - padding, top: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2 }
    });
  }

  hideBoundingBox() {
    if (this.boundingBox) this.boundingBox.style.display = 'none';
  }

  /**
   * Update indicator text
   * @param {number} count - Number of selected objects
   */
  updateIndicator(count) {
    if (!this.indicator) return;
    if (count > 1) {
      this.indicator.textContent = `${count} selected`;
      this.indicator.style.display = 'block';
    } else {
      this.indicator.style.display = 'none';
    }
  }


  /**
   * Cleanup DOM elements
   */
  destroy() {
    this.selectionBox?.remove();
    this.boundingBox?.remove();
    this.indicator?.remove();
  }
}

/**
 * MassSelectionController - Logic for mass selection operations
 * Handles selection box, mass drag, keyboard shortcuts
 */
class MassSelectionController {
  constructor(registry, layer, view, interactionManager) {
    this.registry = registry;
    this.layer = layer;
    this.view = view;
    this.interactionManager = interactionManager;
    
    // Panel for group operations (created lazily when needed)
    this.panel = null;

    // State
    this.selectedIds = new Set();
    this.isSelecting = false;
    this.isDragging = false;
    this.isScaling = false;
    this.toggleMode = this._loadToggleMode(); // from localStorage
    this.selectionStart = { x: 0, y: 0 };
    this.dragStart = { x: 0, y: 0 };
    this.startPositions = new Map();
    this.clipboard = [];
    this.lastCopyWasMass = false; // Flag to track if last copy was mass selection (vs external copy)
    
    // Group scale state
    this.scaleState = null; // { startX, pivotX, pivotY, startData: Map<id, {x, y, scale}> }
    
    // Group rotation state
    this.groupRotation = 0; // Current rotation applied to group
    this.startRotations = new Map(); // Original rotations before group rotation
  }

  // ========== Toggle Mode ==========

  _loadToggleMode() {
    return localStorage.getItem('wbe-mass-selection-toggle') === 'true';
  }

  setToggleMode(enabled) {
    this.toggleMode = enabled;
    localStorage.setItem('wbe-mass-selection-toggle', enabled.toString());
  }

  // ========== Selection Box ==========

  /**
   * Check if selection should start based on event and mode
   * @param {MouseEvent} e
   * @returns {boolean} true if should start selection
   */
  _shouldStartSelection(e) {
    // toggleMode ON: always start selection on empty space
    // toggleMode OFF: only with Shift held
    if (this.toggleMode) {
      return true;
    }
    return e.shiftKey;
  }

  /**
   * Start selection box drawing
   * @param {MouseEvent} e
   * @returns {boolean} true if selection started
   */
  startSelection(e) {
    if (!this._shouldStartSelection(e)) return false;

    // CRITICAL: Don't start selection if clicking on Foundry UI elements
    // This prevents mass-select from interfering with sidebar, toolbar, etc.
    const target = e.target;
    if (target) {
      // Check if click is inside Foundry UI containers
      const foundryUI = target.closest('#ui-left, #ui-right, #ui-top, #ui-bottom, #sidebar, #controls, #navigation, #players, #hotbar, .app, .window-app, .dialog');
      if (foundryUI) return false;
      
      // Check if click is inside WBE panels/toolbar
      const wbeUI = target.closest('.wbe-panel, .wbe-toolbar, .wbe-subpanel');
      if (wbeUI) return false;
    }

    // Deselect single selection BEFORE hitTest (like Miro)
    // This ensures selection border doesn't interfere with hitTest
    if (this.interactionManager.selectedId) {
      this.interactionManager._deselect();
    }

    // Only start if clicked on empty space (not on object)
    const hitResult = this.interactionManager._hitTest(e.clientX, e.clientY);
    if (hitResult.type === 'object') return false;

    this.isSelecting = true;
    this.selectionStart = { x: e.clientX, y: e.clientY };
    this.view.showSelectionBox();
    this.view.updateSelectionBox({ left: e.clientX, top: e.clientY, width: 0, height: 0 });
    return true;
  }

  /**
   * Update selection box during drag
   * @param {MouseEvent} e
   */
  updateSelection(e) {
    if (!this.isSelecting) return;

    const rect = this._calculateRect(this.selectionStart, { x: e.clientX, y: e.clientY });
    this.view.updateSelectionBox(rect);
    this._updateSelectedFromRect(rect);
  }

  /**
   * End selection and finalize selected objects
   * @param {MouseEvent} _e - Mouse event (unused but kept for consistency)
   */
  endSelection(_e) {
    if (!this.isSelecting) return;

    this.isSelecting = false;
    this.view.hideSelectionBox();

    console.log('[MassSelection] endSelection: selectedIds.size =', this.selectedIds.size);

    // If only 1 object selected → convert to single select
    if (this.selectedIds.size === 1) {
      const id = [...this.selectedIds][0];
      this.clear();
      this.interactionManager._select(id);
    } else if (this.selectedIds.size > 1) {
      // Deselect single selection if any
      if (this.interactionManager.selectedId) {
        this.interactionManager._deselect();
      }
      console.log('[MassSelection] Showing bounding box for', this.selectedIds.size, 'objects');
      this._updateBoundingBox();
    } else {
      console.log('[MassSelection] No objects selected, hiding bounding box');
      this.view.hideBoundingBox();
    }
  }

  /**
   * Calculate rect from two points (handles negative width/height)
   */
  _calculateRect(start, end) {
    const left = Math.min(start.x, end.x);
    const top = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);
    return { left, top, width, height };
  }

  /**
   * Update selected objects based on selection rect
   */
  _updateSelectedFromRect(screenRect) {
    const newSelectedIds = new Set();

    // Get all objects and check intersection
    for (const obj of this.registry.getAll()) {
      // Skip locked or frozen objects
      if (obj.frozen) {
        console.log('[MassSelection] Skipping frozen object:', obj.id.slice(-8));
        continue;
      }

      const container = this.layer?.getObjectContainer(obj.id);
      if (!container) {
        console.log('[MassSelection] No container for object:', obj.id.slice(-8));
        continue;
      }

      const containerRect = container.getBoundingClientRect();
      
      // Debug: log container rect
      if (containerRect.width === 0 || containerRect.height === 0) {
        console.log('[MassSelection] Zero-size container:', obj.id.slice(-8), containerRect);
      }

      // Check if container intersects with selection rect
      if (this._rectsIntersect(screenRect, {
        left: containerRect.left,
        top: containerRect.top,
        width: containerRect.width,
        height: containerRect.height
      })) {
        newSelectedIds.add(obj.id);
      }
    }

    // Update visual selection through Registry (shows standard selection border)
    // Use massSelected: true to show selection border but hide gizmos
    for (const id of this.selectedIds) {
      if (!newSelectedIds.has(id)) {
        // Deselect objects no longer in selection
        this.registry.update(id, { selected: false, massSelected: false }, 'local');
      }
    }
    for (const id of newSelectedIds) {
      if (!this.selectedIds.has(id)) {
        // Select new objects (massSelected = no gizmos)
        this.registry.update(id, { selected: true, massSelected: true }, 'local');
      }
    }

    this.selectedIds = newSelectedIds;
    this._resetRotationState(); // a different selection: its rotation start is built again
    this.view.updateIndicator(this.selectedIds.size);

    // Show individual overlays immediately during selection (not just at end)
    if (this.selectedIds.size > 0) {
      this.layer?.showMassSelectionOverlays(this.selectedIds);
    } else {
      this.layer?.hideMassSelectionOverlays();
    }
  }

  /**
   * Check if two rects intersect
   */
  _rectsIntersect(r1, r2) {
    return !(r1.left > r2.left + r2.width ||
             r1.left + r1.width < r2.left ||
             r1.top > r2.top + r2.height ||
             r1.top + r1.height < r2.top);
  }

  // ========== Bounding Box & Drag ==========

  /**
   * Check if point is inside bounding box
   * @param {number} screenX
   * @param {number} screenY
   * @returns {boolean}
   */
  isPointInsideBoundingBox(screenX, screenY) {
    if (this.selectedIds.size === 0) {
      console.log('[MassSelection] isPointInsideBoundingBox: no selected objects');
      return false;
    }
    if (!this.view.boundingBox || this.view.boundingBox.style.display === 'none') {
      console.log('[MassSelection] isPointInsideBoundingBox: no boundingBox or hidden', 
        this.view.boundingBox?.style.display);
      return false;
    }

    const rect = this.view.boundingBox.getBoundingClientRect();
    const isInside = screenX >= rect.left && screenX <= rect.right &&
           screenY >= rect.top && screenY <= rect.bottom;
    console.log('[MassSelection] isPointInsideBoundingBox:', isInside, 
      { screenX, screenY, rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } });
    return isInside;
  }

  /**
   * Start mass drag operation
   * @param {MouseEvent} e
   */
  startMassDrag(e) {
    this.isDragging = true;
    this.dragStart = { x: e.clientX, y: e.clientY };

    // Save start positions from Registry (obj.x/obj.y)
    // These are the "base" positions that get saved to DB
    // Container position may differ (e.g. cropped images have offset)
    // Not-movable objects (getCapabilities().movable === false) are left out of
    // startPositions on purpose: updateMassDrag only repositions ids present here
    // (`if (!start) continue`), so they stay in place while the rest of the group moves.
    this.startPositions.clear();
    for (const id of this.selectedIds) {
      const obj = this.registry.get(id);
      if (obj && obj.getCapabilities?.().movable !== false) {
        this.startPositions.set(id, { x: obj.x, y: obj.y });
      }
    }

    // Disable Foundry select
    FoundryAPIAdapter.disableMassSelect();
  }

  /**
   * Update positions during mass drag
   * @param {MouseEvent} e
   */
  updateMassDrag(e) {
    if (!this.isDragging) return;

    // Calculate delta in world coordinates (accounting for zoom/pan)
    const delta = this._screenToWorldDelta(
      e.clientX - this.dragStart.x,
      e.clientY - this.dragStart.y
    );

    // Update DOM directly using Layer method (handles crop offset for images)
    for (const id of this.selectedIds) {
      const start = this.startPositions.get(id);
      if (!start) continue;

      const newX = start.x + delta.x;
      const newY = start.y + delta.y;
      
      // Use Layer's _updateDOMDuringDrag which handles crop offset correctly
      this.layer?._updateDOMDuringDrag(id, newX, newY);
    }

    this._updateBoundingBox();
  }

  /**
   * End mass drag and commit to Registry
   */
  endMassDrag() {
    if (!this.isDragging) return;

    this.isDragging = false;

    // UNDO-REDO: Start batch for mass operation (all updates = 1 undo step)
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.startBatch();
    }

    // Commit final positions to Registry
    // We saved start positions from Registry (obj.x/obj.y), so just add total delta
    let dragDeltaX = 0, dragDeltaY = 0;
    let deltaCalculated = false;
    
    for (const id of this.selectedIds) {
      const start = this.startPositions.get(id);
      if (!start) continue;
      
      const container = this.layer?.getObjectContainer(id);
      if (!container) continue;

      // Calculate total delta from container's current position vs start
      // For cropped images, container.style.left = obj.x + dims.left
      // So: currentContainerX - startContainerX = delta
      // And: newObjX = startObjX + delta
      const obj = this.registry.get(id);
      if (!obj) continue;
      
      // Get current container position
      const currentContainerX = parseFloat(container.style.left) || 0;
      const currentContainerY = parseFloat(container.style.top) || 0;
      
      // Calculate what the start container position was
      // For cropped images: startContainerX = startObjX + dims.left
      let startContainerX = start.x;
      let startContainerY = start.y;
      if (obj.type === 'image' && obj.crop) {
        const imageElement = container.querySelector('.wbe-canvas-image');
        if (imageElement) {
          const dims = this.layer?._calculateImageVisibleDimensions(imageElement, id);
          if (dims) {
            startContainerX = start.x + (dims.left || 0);
            startContainerY = start.y + (dims.top || 0);
          }
        }
      }
      
      // Delta = current - start (in container coordinates)
      const deltaX = currentContainerX - startContainerX;
      const deltaY = currentContainerY - startContainerY;
      
      // Save delta for pivot update (all objects move by same delta)
      if (!deltaCalculated) {
        dragDeltaX = deltaX;
        dragDeltaY = deltaY;
        deltaCalculated = true;
      }
      
      // New obj position = start obj position + delta
      const x = Math.round(start.x + deltaX);
      const y = Math.round(start.y + deltaY);

      this.registry.update(id, { x, y }, 'local');
      
      // Update startRotations if we have rotation state (so reset doesn't undo drag)
      // Add drag delta to the START positions, not replace with current positions
      // This way reset will return to "start position + drag offset" = correct place
      if (this.startRotations.has(id)) {
        const rotState = this.startRotations.get(id);
        rotState.x += deltaX;
        rotState.y += deltaY;
        rotState.centerX += deltaX;
        rotState.centerY += deltaY;
      }
    }

    // Update rotation pivot (group center moved with drag)
    if (this._rotationPivot && deltaCalculated) {
      this._rotationPivot.x += dragDeltaX;
      this._rotationPivot.y += dragDeltaY;
    }

    this.startPositions.clear();
    FoundryAPIAdapter.enableMassSelect();
    
    // UNDO-REDO: End batch
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.endBatch();
    }
  }

  // ========== Group Scale ==========

  /**
   * Start group scale operation
   * @param {MouseEvent} e
   */
  startGroupScale(e) {
    if (this.selectedIds.size === 0) return;

    this.isScaling = true;

    // Calculate group bounds to find pivot (center)
    const bounds = this._getGroupBounds();
    if (!bounds) {
      this.isScaling = false;
      return;
    }

    // Save start data for each object (including dimensions for transform-origin: center objects)
    const startData = new Map();
    for (const id of this.selectedIds) {
      const obj = this.registry.get(id);
      if (obj) {
        // fate-card-editing review fix 7: a mass-selection scale drag must respect the same
        // getCapabilities().scalable gate the single-object scale handle already enforces
        // (_startScaleResize, ~15610: `if (!capabilities.scalable) return;`) - this loop had no
        // such check at all, so e.g. a fate-card outside edit mode (scalable: false) got
        // resized by a group-scale drag even though its own corner handle never shows. Object
        // is simply left out of `startData` - updateGroupScale's own `if (!obj || !start)
        // continue` guard (below) already skips anything with no entry here, for free.
        const caps = obj.getCapabilities?.() || {};
        if (!caps.scalable) continue;
        // Get base dimensions - CRITICAL: use baseWidth for images, width for others
        // Images have baseWidth (natural size) and displayed size = baseWidth * scale
        // Text/Shapes have width (container size) and displayed size = width * scale (via transform)
        let baseWidth, baseHeight;
        
        if (obj.type === 'image') {
          // For images: use baseWidth/baseHeight (natural image dimensions)
          baseWidth = obj.baseWidth ?? obj.width ?? 200;
          baseHeight = obj.baseHeight ?? obj.height ?? 200;
        } else {
          // For text/shapes: use width/height (container dimensions, unscaled)
          const container = this.layer?.getObjectContainer(id);
          baseWidth = obj.width ?? (container ? parseFloat(container.style.width) || container.offsetWidth : 100);
          baseHeight = obj.height ?? (container ? parseFloat(container.style.height) || container.offsetHeight : 100);
        }
        
        startData.set(id, {
          x: obj.x,
          y: obj.y,
          scale: obj.scale !== undefined ? obj.scale : 1,
          width: baseWidth,
          height: baseHeight
        });
      }
    }

    this.scaleState = {
      startX: e.clientX,
      pivotX: bounds.centerX,
      pivotY: bounds.centerY,
      startData
    };

    // Disable Foundry select during scale
    FoundryAPIAdapter.disableMassSelect();
  }

  /**
   * Update group scale during drag
   * @param {MouseEvent} e
   */
  updateGroupScale(e) {
    if (!this.isScaling || !this.scaleState) return;

    const deltaX = e.clientX - this.scaleState.startX;
    const sensitivity = 0.005; // Adjustable sensitivity
    const scaleFactor = 1 + deltaX * sensitivity;
    const clampedFactor = Math.max(0.1, Math.min(10, scaleFactor));

    const { pivotX, pivotY, startData } = this.scaleState;

    // Store current values for commit in endGroupScale
    if (!this.scaleState.currentValues) {
      this.scaleState.currentValues = new Map();
    }

    // Update each object - DOM directly, no Registry during operation
    for (const id of this.selectedIds) {
      const obj = this.registry.get(id);
      const start = startData.get(id);
      if (!obj || !start) continue;

      // Use polymorphic method if available, otherwise default calculation
      let newValues;
      if (obj.applyGroupScale) {
        newValues = obj.applyGroupScale(clampedFactor, pivotX, pivotY, start);
      } else {
        // Default calculation for objects without applyGroupScale
        // Assumes transform-origin: center (scale visual center, not CSS left/top)
        const baseWidth = start.width ?? 100;
        const baseHeight = start.height ?? 100;
        const visualCenterX = start.x + baseWidth / 2;
        const visualCenterY = start.y + baseHeight / 2;
        const dx = visualCenterX - pivotX;
        const dy = visualCenterY - pivotY;
        const newVisualCenterX = pivotX + dx * clampedFactor;
        const newVisualCenterY = pivotY + dy * clampedFactor;
        newValues = {
          x: newVisualCenterX - baseWidth / 2,
          y: newVisualCenterY - baseHeight / 2,
          scale: start.scale * clampedFactor
        };
      }

      // Store for commit
      this.scaleState.currentValues.set(id, newValues);

      // Update DOM directly (no Registry during operation)
      const container = this.layer?.getObjectContainer(id);
      if (container) {
        const usesTransform = obj.usesTransformScale?.() ?? true;
        if (newValues.scale !== undefined && !usesTransform && this.layer?._updateDOMDuringScaleResize) {
          // Images scale by their size, not by a transform (an extra scale() shrank a token
          // stored at scale 0.1 a second time, and it stayed that way after release). Same
          // preview as the single-image corner resize: size, crop offset and rotation.
          this.layer._updateDOMDuringScaleResize(id, obj, newValues.scale, newValues.x, newValues.y);
        } else {
          container.style.left = `${newValues.x}px`;
          container.style.top = `${newValues.y}px`;
          if (newValues.scale !== undefined) {
            container.style.transform = `scale(${newValues.scale}) rotate(${obj.rotation || 0}deg)`;
          }
        }
      }
    }

    // Update bounding box
    this._updateBoundingBox();
  }

  /**
   * End group scale operation
   */
  endGroupScale() {
    if (!this.isScaling) return;

    const { currentValues, startData } = this.scaleState || {};

    this.isScaling = false;

    // Commit final values to Registry (batch for undo)
    if (currentValues && currentValues.size > 0) {
      if (window.Whiteboard?.undoRedo) {
        window.Whiteboard.undoRedo.startBatch();
      }

      try {
        for (const [id, values] of currentValues) {
          const obj = this.registry.get(id);
          const start = startData?.get(id);
          if (obj?.type === 'text' && start && values.scale !== undefined) {
            this._commitGroupScaledText(obj, values, start);
          } else {
            this.registry.update(id, values, 'local');
          }
        }
      } finally {
        // Always close the batch: an open one would swallow every later change into it.
        if (window.Whiteboard?.undoRedo) {
          window.Whiteboard.undoRedo.endBatch();
        }
      }
    }
    
    this.scaleState = null;
    FoundryAPIAdapter.enableMassSelect();
  }

  /**
   * Group scale of a text (openspec change wbe-text-corner-font-size, design D5): the text gets
   * a font and width instead of a `scale`, centred where the preview put its visual centre.
   * @param {object} obj  the text
   * @param {{x: number, y: number, scale: number}} values  the preview's position and scale
   * @param {{scale: number, width: number, height: number}} start  from startGroupScale
   */
  _commitGroupScaledText(obj, values, start) {
    const im = this.interactionManager;
    const factor = start.scale > 0 ? values.scale / start.scale : 1;
    const scaled = im?._scaledTextResize(obj, factor);
    if (!scaled) {
      this.registry.update(obj.id, values, 'local');
      return;
    }
    // The container is drawn scaled around its centre, so the preview's visual centre is the
    // start-size box centred at (values.x, values.y).
    const centerX = values.x + start.width / 2;
    const centerY = values.y + start.height / 2;
    this.registry.update(obj.id, {
      ...scaled.changes,
      x: centerX - scaled.size.width / 2,
      y: centerY - scaled.size.height / 2
    }, 'local');
    im._settleScaledText(obj.id);
  }

  /**
   * Get bounding box of all selected objects (in world coordinates)
   * @returns {{ minX, minY, maxX, maxY, centerX, centerY } | null}
   */
  _getGroupBounds() {
    if (this.selectedIds.size === 0) return null;
    return this._boundsOfBoxes(this._groupBoxes());
  }

  /**
   * Each selected object's box as the group bounds see it: its centre (transform-origin: center,
   * so x + baseWidth/2) and half its visible size (scale and border included), unrotated.
   * @returns {{id: string, obj: object, baseWidth: number, baseHeight: number,
   *   centerX: number, centerY: number, halfWidth: number, halfHeight: number}[]}
   */
  _groupBoxes() {
    const boxes = [];
    for (const id of this.selectedIds) {
      const obj = this.registry.get(id);
      const container = this.layer?.getObjectContainer(id);
      if (!obj || !container) continue;

      const scale = obj.scale !== undefined ? obj.scale : 1;
      const borderWidth = obj.borderWidth || obj.strokeWidth || 0;

      const baseWidth = parseFloat(container.style.width) || container.offsetWidth;
      const baseHeight = parseFloat(container.style.height) || container.offsetHeight;

      const usesTransformScale = obj.usesTransformScale?.() ?? (obj.type === 'text' || obj.type === 'shape' || obj.type === 'fate-card');
      const factor = usesTransformScale ? scale : 1;
      const finalWidth = baseWidth * factor + 2 * borderWidth * factor;
      const finalHeight = baseHeight * factor + 2 * borderWidth * factor;

      boxes.push({
        id,
        obj,
        baseWidth,
        baseHeight,
        centerX: obj.x + baseWidth / 2,
        centerY: obj.y + baseHeight / 2,
        halfWidth: finalWidth / 2,
        halfHeight: finalHeight / 2
      });
    }
    return boxes;
  }

  /**
   * Bounds of boxes from _groupBoxes(), optionally with other centres (same order).
   * @returns {{ minX, minY, maxX, maxY, centerX, centerY } | null}
   */
  _boundsOfBoxes(boxes, centers = null) {
    if (!boxes.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    boxes.forEach((b, i) => {
      const cx = centers ? centers[i].x : b.centerX;
      const cy = centers ? centers[i].y : b.centerY;
      minX = Math.min(minX, cx - b.halfWidth);
      minY = Math.min(minY, cy - b.halfHeight);
      maxX = Math.max(maxX, cx + b.halfWidth);
      maxY = Math.max(maxY, cy + b.halfHeight);
    });
    return {
      minX,
      minY,
      maxX,
      maxY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2
    };
  }

  /**
   * Convert screen delta to world delta (accounting for zoom/pan)
   */
  _screenToWorldDelta(screenDx, screenDy) {
    // Get canvas zoom for coordinate conversion
    const canvasScale = getCanvasScale();
    const sensitivity = InteractionManager.MASS_DRAG_SENSITIVITY;
    return {
      x: (screenDx / canvasScale) * sensitivity,
      y: (screenDy / canvasScale) * sensitivity
    };
  }

  /**
   * Update bounding box based on current selected containers
   */
  /**
   * @param {boolean} skipPanelReposition - Skip panel repositioning (during rotation to avoid slider jump)
   */
  _updateBoundingBox(skipPanelReposition = false) {
    const containers = [];
    for (const id of this.selectedIds) {
      const container = this.layer?.getObjectContainer(id);
      if (container) containers.push(container);
    }
    this.view.updateBoundingBox(containers);
    
    // Show/update panel
    if (this.selectedIds.size >= 2) {
      if (!this.panel) {
        this.panel = new MassSelectionPanel(this);
        // Register in InteractionManager.panels for unified hide/show behavior
        if (this.interactionManager?.panels) {
          this.interactionManager.panels.massSelection = this.panel;
        }
      }
      if (!this.panel.isVisible) {
        this.panel.show();
      } else if (!skipPanelReposition) {
        this.panel.updatePosition();
      }
    } else if (this.panel) {
      this.panel.hide();
    }
    
    // Show individual selection overlays for each mass-selected object
    if (this.selectedIds.size > 0) {
      this.layer?.showMassSelectionOverlays(this.selectedIds);
    } else {
      this.layer?.hideMassSelectionOverlays();
    }
  }

  // ========== Selection Management ==========

  /**
   * Toggle object selection
   * @param {string} id
   * @param {boolean} [forceState] - Force add (true) or remove (false)
   */
  toggleObject(id, forceState) {
    const shouldAdd = forceState !== undefined ? forceState : !this.selectedIds.has(id);

    if (shouldAdd) {
      this.selectedIds.add(id);
      this.registry.update(id, { selected: true, massSelected: true }, 'local');
    } else {
      this.selectedIds.delete(id);
      this.registry.update(id, { selected: false, massSelected: false }, 'local');
    }
    this._resetRotationState();

    this.view.updateIndicator(this.selectedIds.size);
    this._updateBoundingBox();
  }

  /**
   * Select all objects
   */
  selectAll() {
    // Clear single selection first
    if (this.interactionManager.selectedId) {
      this.interactionManager._deselect();
    }

    const isGM = game.user?.isGM;
    for (const obj of this.registry.getAll()) {
      if (obj.frozen) continue;
      // Players cannot select hidden objects (they don't exist in Player's DOM)
      if (obj.hidden && !isGM) continue;
      this.selectedIds.add(obj.id);
      this.registry.update(obj.id, { selected: true, massSelected: true }, 'local');
    }
    this._resetRotationState();

    this.view.updateIndicator(this.selectedIds.size);
    this._updateBoundingBox();
  }

  /**
   * Clear all selection
   */
  clear() {
    for (const id of this.selectedIds) {
      this.registry.update(id, { selected: false, massSelected: false }, 'local');
    }
    this.selectedIds.clear();
    this.view.hideBoundingBox();
    this.view.updateIndicator(0);
    // Destroy panel (not just hide - we're clearing selection)
    if (this.panel) {
      this.panel.destroy();
    }
    // Hide individual selection overlays
    this.layer?.hideMassSelectionOverlays();
    // Reset group rotation state
    this.endRotationGesture();
    this.groupRotation = 0;
    this.startRotations.clear();
    this._rotationPivot = null;
  }

  // ========== Group Rotation ==========

  /**
   * Get current group rotation delta
   * This is the rotation applied to the group since selection, not absolute rotation
   * @returns {number} Current group rotation delta in degrees
   */
  getGroupRotation() {
    return this.groupRotation;
  }
  
  /**
   * Group rotation start state for the current selection (start positions/angles + pivot), and
   * the panel's angle. Built once per selection, before the first rotation or when the panel
   * opens.
   *
   * When every selected object has the same non-zero angle θ, the selection is read as a group
   * rotated by θ from straight - including one rotated earlier, before a reselect, a reload or on
   * another client, and moved as a whole since (owner report 2026-10-06: the panel said 0° on a
   * rotated title and reset did nothing). The start layout is recovered exactly: the rotation
   * was around the centre of the unrotated group bounds P, so with K = the bounds centre of the
   * current centres rotated by -θ about the origin, P = R(θ)·K, and each start centre is
   * P + R(-θ)(c - P). The panel then shows θ, and reset / ±15 / the slider work from that start.
   * Mixed angles: the start is the current state and the panel starts at 0.
   */
  _initRotationState() {
    if (this.startRotations.size > 0) return true;
    const boxes = this._groupBoxes();
    if (!boxes.length) return false;

    const norm = (a) => { let d = ((a % 360) + 360) % 360; if (d > 180) d -= 360; return d; };
    const angles = boxes.map(b => norm(b.obj.rotation || 0));
    const common = angles.every(a => Math.abs(a - angles[0]) < 1e-6) ? angles[0] : 0;

    if (common !== 0) {
      const rad = (common * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // Current centres rotated by -θ about the origin.
      const back = boxes.map(b => ({ x: b.centerX * cos + b.centerY * sin, y: -b.centerX * sin + b.centerY * cos }));
      const k = this._boundsOfBoxes(boxes, back);
      const pivot = { x: k.centerX * cos - k.centerY * sin, y: k.centerX * sin + k.centerY * cos };
      this._rotationPivot = pivot;
      for (const b of boxes) {
        const dx = b.centerX - pivot.x;
        const dy = b.centerY - pivot.y;
        const centerX = pivot.x + dx * cos + dy * sin;
        const centerY = pivot.y - dx * sin + dy * cos;
        this.startRotations.set(b.id, {
          rotation: norm((b.obj.rotation || 0) - common),
          x: centerX - b.baseWidth / 2,
          y: centerY - b.baseHeight / 2,
          centerX,
          centerY
        });
      }
      this.groupRotation = common;
      return true;
    }

    const bounds = this._boundsOfBoxes(boxes);
    this._rotationPivot = { x: bounds.centerX, y: bounds.centerY };
    for (const b of boxes) {
      this.startRotations.set(b.id, {
        rotation: b.obj.rotation || 0,
        x: b.obj.x,
        y: b.obj.y,
        centerX: b.centerX,
        centerY: b.centerY
      });
    }
    this.groupRotation = 0;
    return true;
  }

  /** Forget the rotation start state: the selection changed, so it is built again when needed. */
  _resetRotationState() {
    this.endRotationGesture();
    this.groupRotation = 0;
    this.startRotations.clear();
    this._rotationPivot = null;
  }

  /**
   * Undo this selection's group rotation: the panel's 0° (reset button, typed 0, slider at 0).
   * The selection is temporary (like a Miro multi-select, not a group): 0° means the start
   * layout from _initRotationState(), so every object gets back its start position AND its own
   * start angle. A rotation made before a reselect or a reload is recovered there too, as long
   * as the objects still share one angle. Nothing to undo: nothing changes (it used to zero every
   * object's angle in place, scattering a rotated layout; owner report 2026-10-06).
   */
  resetRotation() {
    this._initRotationState();
    if (this.groupRotation !== 0 && this.startRotations.size > 0) {
      this._inUndoStep(() => {
        for (const [id, start] of this.startRotations) {
          this.registry.update(id, {
            x: start.x,
            y: start.y,
            rotation: start.rotation
          }, 'local');
        }
      });
    }

    // Clear group rotation state
    this.groupRotation = 0;
    this.startRotations.clear();
    this._rotationPivot = null;

    // Keep the panel where it is: the rotation subpanel is open under it
    this._updateBoundingBox(true);
  }

  /**
   * Run fn so that everything it writes to the registry is ONE undo step.
   * Joins the open rotation gesture (slider drag) or any outer batch instead of nesting.
   */
  _inUndoStep(fn) {
    const undo = window.Whiteboard?.undoRedo;
    const join = !undo || this._rotationGestureOpen || undo.isBatching?.();
    if (!join) undo.startBatch();
    this._suppressPanelReposition = true;
    try {
      fn();
    } finally {
      this._suppressPanelReposition = false;
      if (!join) undo.endBatch();
    }
  }

  /**
   * Start a multi-tick rotation gesture (slider drag): every setGroupRotation call until
   * endRotationGesture() lands in one undo step.
   */
  beginRotationGesture() {
    if (this._rotationGestureOpen) return;
    const undo = window.Whiteboard?.undoRedo;
    if (!undo || undo.isBatching?.()) return;
    undo.startBatch();
    this._rotationGestureOpen = true;
  }

  endRotationGesture() {
    if (!this._rotationGestureOpen) return;
    this._rotationGestureOpen = false;
    window.Whiteboard?.undoRedo?.endBatch();
  }

  /**
   * Where an object ends up when the group is rotated by `rotation` degrees from its start state.
   */
  _rotatedPlacement(start, rotation) {
    const pivotX = this._rotationPivot.x;
    const pivotY = this._rotationPivot.y;
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Rotate object's CENTER around group pivot
    const dx = start.centerX - pivotX;
    const dy = start.centerY - pivotY;
    const newCenterX = pivotX + dx * cos - dy * sin;
    const newCenterY = pivotY + dx * sin + dy * cos;

    // Convert back to top-left (x, y) position
    const offsetX = start.centerX - start.x;  // half width
    const offsetY = start.centerY - start.y;  // half height
    return {
      x: newCenterX - offsetX,
      y: newCenterY - offsetY,
      // New rotation = start rotation + group rotation delta
      rotation: (start.rotation + rotation) % 360
    };
  }

  /**
   * Called after undo/redo changed objects. The rotation state (start positions, pivot,
   * group angle) describes the objects as they were when the rotation began; if the objects
   * are still a rigid rotation of that start state, keep it and re-derive the group angle,
   * otherwise (undo of a drag, delete, ...) drop it so the next rotation starts from what
   * is on the board. The open rotation subpanel is told the new angle.
   */
  syncRotationStateAfterHistory() {
    if (this.startRotations.size > 0 && this._rotationPivot) {
      let angle = null;
      let consistent = true;
      for (const [id, start] of this.startRotations) {
        const obj = this.registry.get(id);
        if (!obj || !this.selectedIds.has(id)) { consistent = false; break; }
        if (angle === null) {
          let d = (((obj.rotation || 0) - start.rotation) % 360 + 360) % 360;
          if (d > 180) d -= 360;
          angle = d;
        }
        const want = this._rotatedPlacement(start, angle);
        const dRot = ((((obj.rotation || 0) - want.rotation) % 360) + 360) % 360;
        if (Math.abs(obj.x - want.x) > 0.01 || Math.abs(obj.y - want.y) > 0.01
          || (dRot > 0.01 && dRot < 359.99)) {
          consistent = false;
          break;
        }
      }
      if (consistent && angle !== null && angle !== 0) {
        this.groupRotation = angle;
      } else {
        this.groupRotation = 0;
        this.startRotations.clear();
        this._rotationPivot = null;
      }
    } else {
      this.groupRotation = 0;
    }
    // Dropped state: recover the group angle from the objects as they are now.
    if (this.startRotations.size === 0 && this.selectedIds.size > 0) this._initRotationState();
    this.panel?.view?.activeSubpanel?.firstElementChild?.wbeSetRotation?.(this.groupRotation);
  }

  /**
   * Set rotation for all selected objects
   * Rotates each object around the group center
   * @param {number} rotation - New rotation in degrees (absolute, not delta)
   */
  setGroupRotation(rotation) {
    if (this.selectedIds.size === 0) return;

    // Start state (positions, angles, pivot) before the first rotation of this selection
    if (!this._initRotationState()) return;

    // Apply absolute rotation from start positions (all objects = ONE undo step)
    this._inUndoStep(() => {
      for (const id of this.selectedIds) {
        const start = this.startRotations.get(id);
        if (!start) continue;
        this.registry.update(id, this._rotatedPlacement(start, rotation), 'local');
      }
    });

    this.groupRotation = rotation;
    
    // Reset start state when rotation returns to 0
    // This allows next rotation to start fresh from current positions
    if (rotation === 0) {
      this.startRotations.clear();
      this._rotationPivot = null;
    }
    
    // Update bounding box but don't reposition panel (would cause slider jump)
    this._updateBoundingBox(true);
  }

  /**
   * Delete all selected objects
   */
  deleteSelected() {
    if (this.selectedIds.size === 0) return;

    // Object types can veto deletion for the current user (e.g. fate-card: GM only)
    const allIds = [...this.selectedIds];
    const idsToDelete = allIds.filter(id => {
      const obj = this.registry.get(id);
      return !(obj?.canDelete && obj.canDelete(game.user) === false);
    });
    const vetoed = allIds.length - idsToDelete.length;
    if (vetoed > 0) {
      ui.notifications?.warn(`${vetoed} object(s) can only be deleted by a GM and were kept.`);
    }
    this.clear();

    // UNDO-REDO: Start batch for mass delete (all deletes = 1 undo step)
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.startBatch();
    }

    for (const id of idsToDelete) {
      this.registry.unregister(id, 'local');
    }

    // UNDO-REDO: End batch
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.endBatch();
    }
  }

  // ========== Copy/Paste ==========

  /**
   * Copy selected objects to system clipboard (cross-browser compatible)
   * Data is stored as JSON with "wbe-clipboard" wrapper for identification
   */
  async copySelected() {
    this.clipboard = [];
    for (const id of this.selectedIds) {
      const obj = this.registry.get(id);
      if (obj) {
        this.clipboard.push(obj.toJSON());
      }
    }
    // Mark that last copy was mass selection (not external)
    this.lastCopyWasMass = this.clipboard.length > 0;
    console.log('[MassSelection] copySelected:', this.clipboard.length, 'objects');
    
    if (this.clipboard.length > 0) {
      ui?.notifications?.info?.(`Copied ${this.clipboard.length} object(s)`);
      
      // Write full data to system clipboard (enables cross-browser paste)
      const clipboardData = JSON.stringify({
        'wbe-clipboard': this.clipboard,
        version: 1
      });
      
      // Try modern Clipboard API first, fallback to execCommand
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(clipboardData);
          console.log('[MassSelection] Written to system clipboard (API):', clipboardData.length, 'bytes');
        } catch (err) {
          console.warn('[MassSelection] Clipboard API failed:', err);
          this._writeClipboardFallback(clipboardData);
        }
      } else {
        this._writeClipboardFallback(clipboardData);
      }
    }
  }
  
  /**
   * Fallback clipboard write using execCommand (for non-HTTPS contexts)
   */
  _writeClipboardFallback(text) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      console.log('[MassSelection] Written to clipboard (fallback):', text.length, 'bytes');
    } catch (err) {
      console.warn('[MassSelection] Fallback clipboard write failed:', err);
    }
  }

  /**
   * Paste objects from system clipboard (cross-browser compatible)
   * First tries to read from system clipboard, falls back to internal clipboard
   * @param {string} [clipboardText] - Optional clipboard text passed from _handlePaste
   */
  async paste(clipboardText = null) {
    console.log('[MassSelection] paste() called, clipboardText provided:', !!clipboardText);
    
    // Try to parse clipboard text (passed from _handlePaste or read via API)
    let objectsToPaste = [];
    
    // First try passed clipboard text (from paste event - most reliable)
    if (clipboardText) {
      try {
        const parsed = JSON.parse(clipboardText);
        if (parsed['wbe-clipboard'] && Array.isArray(parsed['wbe-clipboard'])) {
          objectsToPaste = parsed['wbe-clipboard'];
          console.log('[MassSelection] Parsed from passed clipboard text:', objectsToPaste.length, 'objects');
        }
      } catch {
        // Not valid WBE JSON
      }
    }
    
    // Try Clipboard API if no data yet
    if (objectsToPaste.length === 0 && navigator.clipboard && navigator.clipboard.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          const parsed = JSON.parse(text);
          if (parsed['wbe-clipboard'] && Array.isArray(parsed['wbe-clipboard'])) {
            objectsToPaste = parsed['wbe-clipboard'];
            console.log('[MassSelection] Read from system clipboard (API):', objectsToPaste.length, 'objects');
          }
        }
      } catch {
        // Clipboard API not available or no valid data
      }
    }
    
    // Fallback to internal clipboard
    if (objectsToPaste.length === 0 && this.clipboard.length > 0) {
      objectsToPaste = this.clipboard;
      console.log('[MassSelection] Using internal clipboard:', objectsToPaste.length, 'objects');
    }
    
    if (objectsToPaste.length === 0) {
      console.log('[MassSelection] paste() - no WBE data in clipboard');
      return;
    }

    // Calculate bounding box center of all objects
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const data of objectsToPaste) {
      const w = data.width || 100;
      const h = data.height || 50;
      minX = Math.min(minX, data.x);
      minY = Math.min(minY, data.y);
      maxX = Math.max(maxX, data.x + w);
      maxY = Math.max(maxY, data.y + h);
    }
    const groupCenterX = (minX + maxX) / 2;
    const groupCenterY = (minY + maxY) / 2;
    
    // Get cursor position in world coordinates (from InteractionManager)
    const im = this.interactionManager;
    const screenX = im?.lastMouseX ?? window.innerWidth / 2;
    const screenY = im?.lastMouseY ?? window.innerHeight / 2;
    
    // Convert screen to world coordinates
    const transform = canvas.stage.worldTransform;
    const worldX = (screenX - transform.tx) / transform.a;
    const worldY = (screenY - transform.ty) / transform.d;
    
    // Calculate offset to center group under cursor
    const offsetX = worldX - groupCenterX;
    const offsetY = worldY - groupCenterY;
    
    console.log('[MassSelection] paste - centering under cursor:', { screenX, screenY, worldX, worldY, offsetX, offsetY });

    const newIds = [];
    let skippedForPermission = 0;

    // UNDO-REDO: Start batch for mass paste (all creates = 1 undo step)
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.startBatch();
    }

    for (const data of objectsToPaste) {
      // Object-type API addition (canCreate): same per-type veto _createObjectAt applies to
      // single-object paste/duplicate/create - mass-selection paste builds objects directly
      // (see below) instead of going through _createObjectAt, so it needs its own check.
      if (!Whiteboard.canCreateType(data.type, game.user)) {
        skippedForPermission++;
        continue;
      }

      const newId = `wbe-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      
      // Remove old z-index related fields - registry.register() will assign new ones
      // eslint-disable-next-line no-unused-vars
      const { zIndex, rank, selected, massSelected, ...cleanData } = data;
      
      const newData = {
        ...cleanData,
        id: newId,
        x: data.x + offsetX,
        y: data.y + offsetY
      };

      // Create object based on type using registered object types
      let obj;
      if (data.type === 'text') {
        obj = new WhiteboardText(newData);
      } else if (data.type === 'image') {
        obj = new WhiteboardImage(newData);
      } else {
        // Use registered object type (shape, fate-card, etc.) via Whiteboard API.
        // Prefer config.factory when present, same precedence as
        // InteractionManager._createObjectFromType, so a type that needs its factory
        // for correct construction is not silently mis-constructed during mass-paste.
        const typeConfig = Whiteboard.getObjectTypeConfig(data.type);
        if (typeConfig?.factory) {
          obj = typeConfig.factory(newData);
        } else if (typeConfig?.ViewClass) {
          obj = new typeConfig.ViewClass(newData);
        }
      }

      if (obj) {
        this.registry.register(obj, 'local');
        newIds.push(newId);
      }
    }

    // UNDO-REDO: End batch
    if (window.Whiteboard?.undoRedo) {
      window.Whiteboard.undoRedo.endBatch();
    }

    if (skippedForPermission > 0) {
      ui?.notifications?.warn(`You do not have permission to create ${skippedForPermission} of the pasted object(s)`);
    }

    // Select new objects
    this.clear();
    for (const id of newIds) {
      this.toggleObject(id, true);
    }

    ui?.notifications?.info?.(`Pasted ${newIds.length} object(s)`);
  }

  // ========== Keyboard Handling ==========

  /**
   * Handle keyboard events for mass selection
   * @param {KeyboardEvent} e
   * @returns {boolean} true if event was consumed
   */
  handleKeyDown(e) {
    // Use e.code for keyboard layout independence (works with any language)
    const code = e.code; // KeyC, KeyA, Delete, Backspace (NOT KeyV - handled in _handlePaste)
    console.log('[MassSelection] handleKeyDown called, code:', code, 'key:', e.key, 'ctrl:', e.ctrlKey, 'selectedIds:', this.selectedIds.size, 'clipboard:', this.clipboard.length);
    
    // NOTE: Ctrl+V is NOT handled here - it's handled in InteractionManager._handlePaste
    // This allows _handlePaste to check system clipboard and decide whether to use
    // mass clipboard or external clipboard data (e.g. from Miro)

    // All other shortcuts require selection
    if (this.selectedIds.size === 0) {
      console.log('[MassSelection] handleKeyDown - no selection, returning false');
      return false;
    }

    // Use e.code for keyboard layout independence
    if (code === 'Delete' || code === 'Backspace') {
      console.log('[MassSelection] handleKeyDown - Delete/Backspace');
      this.deleteSelected();
      return true;
    }
    
    if (code === 'KeyA' && (e.ctrlKey || e.metaKey)) {
      console.log('[MassSelection] handleKeyDown - Ctrl+A');
      e.preventDefault();
      this.selectAll();
      return true;
    }
    
    if (code === 'KeyC' && (e.ctrlKey || e.metaKey)) {
      console.log('[MassSelection] handleKeyDown - Ctrl+C, copying', this.selectedIds.size, 'objects');
      e.preventDefault();
      e.stopPropagation();
      this.copySelected();
      console.log('[MassSelection] handleKeyDown - clipboard now has', this.clipboard.length, 'objects');
      return true;
    }

    // Z-index hotkeys: PageUp/PageDown or [ / ] - move group as unit
    // Shift = move to top/bottom
    const isPageUp = e.key === 'PageUp';
    const isPageDown = e.key === 'PageDown';
    const isBracketLeft = code === 'BracketLeft';  // [ key
    const isBracketRight = code === 'BracketRight'; // ] key
    
    if (isPageUp || isPageDown || isBracketLeft || isBracketRight) {
      e.preventDefault();
      e.stopPropagation();
      
      const isUp = isPageUp || isBracketRight; // ] or PageUp = move up
      const isToExtreme = e.shiftKey; // Shift = to top/bottom
      const ids = Array.from(this.selectedIds);
      
      if (isToExtreme) {
        // Shift + hotkey = move to top/bottom
        if (isUp) {
          const result = this.registry.moveZIndexGroupToTop(ids);
          console.log(`[MassSelection] Z-Index group moved to top`);
        } else {
          const result = this.registry.moveZIndexGroupToBottom(ids);
          console.log(`[MassSelection] Z-Index group moved to bottom`);
        }
      } else {
        // Without Shift = move one step
        if (isUp) {
          const result = this.registry.moveZIndexGroupUp(ids);
          console.log(`[MassSelection] Z-Index group moved up:`, result.atBoundary ? 'at top' : 'success');
        } else {
          const result = this.registry.moveZIndexGroupDown(ids);
          console.log(`[MassSelection] Z-Index group moved down:`, result.atBoundary ? 'at bottom' : 'success');
        }
      }
      return true;
    }

    return false;
  }
}

/**
 * MassSelectionToolInjector - Injects mass selection toggle into Foundry UI
 * Supports Foundry v10-12 (getSceneControlButtons) and v13+ (direct injection)
 */
class MassSelectionToolInjector {
  static TOOL_NAME = 'wbeMassSelection';
  static STORAGE_KEY = 'wbe-mass-selection-toggle';
  static _controller = null;
  static _hookRegistered = false;

  /**
   * Get Foundry major version
   * @returns {number}
   */
  static _getMajorVersion() {
    return parseInt(game.version?.split('.')[0] || '0');
  }

  /**
   * Register hook to inject button (called once)
   * @param {MassSelectionController} massSelectionController
   */
  static register(massSelectionController) {
    if (this._hookRegistered) return;
    
    this._controller = massSelectionController;
    this._controller.toggleMode = this.getToggleState();
    
    const majorVersion = this._getMajorVersion();
    console.log(`[MassSelectionToolInjector] Foundry v${majorVersion} detected`);
    
    if (majorVersion >= 13) {
      // Foundry v13+: direct injection into ui.controls.controls.tokens
      this._injectV13();
    } else {
      // Foundry v10-12: use getSceneControlButtons hook
      Hooks.on('getSceneControlButtons', (controls) => {
        this._injectButtonLegacy(controls);
      });
    }
    
    this._hookRegistered = true;
    console.log('[MassSelectionToolInjector] Hook registered');
    
    // Force re-render if controls already exist
    ui?.controls?.render?.();
  }

  /**
   * Inject button for Foundry v13+ (direct object injection)
   */
  static _injectV13() {
    const tokensCtrl = ui.controls?.controls?.tokens;
    if (!tokensCtrl) {
      console.warn('[MassSelectionToolInjector] tokens control not found');
      return;
    }
    
    // Check if already injected
    if (tokensCtrl.tools?.[this.TOOL_NAME]) return;
    
    const isOn = this.getToggleState();
    
    tokensCtrl.tools[this.TOOL_NAME] = {
      name: this.TOOL_NAME,
      title: this._getTitle(isOn),
      icon: 'fa-solid fa-vector-square',
      toggle: true,
      active: isOn,
      onChange: (event, active) => this._handleToggleV13(active)
    };
    
    console.log('[MassSelectionToolInjector] Button injected (v13)');
  }

  /**
   * Inject button for Foundry v10-12 (legacy array-based)
   * @param {Array} controls - Array of control groups
   */
  static _injectButtonLegacy(controls) {
    if (!this._controller) return;
    if (!Array.isArray(controls)) return;

    // Find token controls group (v10-12 uses 'token', not 'tokens')
    const tokenGroup = controls.find(g => g.name === 'token');
    if (!tokenGroup) {
      console.warn('[MassSelectionToolInjector] Token group not found');
      return;
    }

    // Check if already injected
    if (tokenGroup.tools?.some(t => t.name === this.TOOL_NAME)) return;

    const isOn = this.getToggleState();

    const tool = {
      name: this.TOOL_NAME,
      title: this._getTitle(isOn),
      icon: 'fas fa-vector-square',
      button: true,
      active: isOn,
      onClick: () => this._handleToggleLegacy()
    };

    // Add at the beginning of tools
    tokenGroup.tools = tokenGroup.tools || [];
    tokenGroup.tools.unshift(tool);
    console.log('[MassSelectionToolInjector] Button injected (legacy)');
  }

  /**
   * Handle toggle for v13+ (receives active state directly)
   * @param {boolean} active
   */
  static _handleToggleV13(active) {
    this.saveToggleState(active);
    
    if (this._controller) {
      this._controller.setToggleMode(active);
      this._controller.clear();
    }
    
    // Update title
    const tokensCtrl = ui.controls?.controls?.tokens;
    if (tokensCtrl?.tools?.[this.TOOL_NAME]) {
      tokensCtrl.tools[this.TOOL_NAME].title = this._getTitle(active);
    }

    ui?.notifications?.info?.(active 
      ? 'WBE Mass Selection: ON (drag to select)' 
      : 'WBE Mass Selection: OFF (Shift+drag)');
  }

  /**
   * Handle toggle for v10-12 (legacy onClick)
   */
  static _handleToggleLegacy() {
    const newState = !this.getToggleState();
    this.saveToggleState(newState);
    
    if (this._controller) {
      this._controller.setToggleMode(newState);
      this._controller.clear();
    }

    // Re-render to update button state
    ui?.controls?.render?.(true);

    ui?.notifications?.info?.(newState 
      ? 'WBE Mass Selection: ON (drag to select)' 
      : 'WBE Mass Selection: OFF (Shift+drag)');
  }

  /**
   * Get button title based on state
   * @param {boolean} isOn
   * @returns {string}
   */
  static _getTitle(isOn) {
    return isOn 
      ? 'WBE Mass Selection: ON (drag to select)' 
      : 'WBE Mass Selection: OFF (Shift+drag)';
  }

  /**
   * Get toggle state from localStorage
   * @returns {boolean}
   */
  static getToggleState() {
    return localStorage.getItem(this.STORAGE_KEY) === 'true';
  }

  /**
   * Save toggle state to localStorage
   * @param {boolean} state
   */
  static saveToggleState(state) {
    localStorage.setItem(this.STORAGE_KEY, state.toString());
  }
}

// ==========================================
// 5. Interaction Manager (Controller)
// ==========================================
class InteractionManager {
  // Constants for scale (different speeds for text and images due to different scaling mechanisms)
  static SCALE_SENSITIVITY_TEXT = 0.01; // Scale change speed for texts (transform: scale())
  static SCALE_SENSITIVITY_IMAGE = 0.003; // Scale change speed for images (width/height)
  static MIN_SCALE = 0.01; // Minimum scale
  static MAX_SCALE = 20.0; // Maximum scale

  // Constants for drag operations
  static DRAG_SENSITIVITY = 1.0; // Sensitivity for single object drag (1.0 = 1:1 movement)
  static MASS_DRAG_SENSITIVITY = 1.0; // Sensitivity for mass drag (1.0 = 1:1 movement)
  static KEYBOARD_MOVE_STEP = 1; // Normal step for arrow keys (1px)
  static KEYBOARD_MOVE_STEP_LARGE = 10; // Large step with Shift held (10px)
  static DUPLICATE_OFFSET = 20; // Offset for duplicated objects (px)

  constructor(registry, layer = null) {
    this.registry = registry;
    this.layer = layer; // Reference to Layer for drag state management
    this.mode = 'select';
    this.selectedId = null;
    this.editingId = null; // ID of the text being edited (single source of truth)
    this.dragState = null; // { id, startX, startY, objStartX, objStartY }
    this.panState = null; // { startX, startY, pivotX, pivotY }
    this.widthResizeState = null; // { id, startX, startWidth } - DEPRECATED, use stretchResizeState
    this.stretchResizeState = null; // { id, direction, startX, startY, startWidth, startHeight, startObjX, startObjY }
    this.scaleResizeState = null; // { id, startX, startScale, currentScale }
    this.unfreezeHoldState = null; // { iconElement, containerId, imageId, holdTimer, startTime }

    // Store socketController for text lock/unlock (will be set later via setSocketController)
    this.socketController = null;

    // Universal panels interface (DRY: extensible architecture for panels)
    // When adding a new object type - just add the panel here
    // TODO: Refactor to use Whiteboard.registerPanel() API for extensibility
    this.panels = {
      text: new TextStylingPanel(registry, layer),
      image: new ImageControlPanel(registry, layer, this, this.socketController),
      massSelection: null  // Will be set by MassSelectionController
    };

    // Backward compatibility: keep stylingPanel for gradual migration
    this.stylingPanel = this.panels.text;
    this._wheelRestoreTimeout = null; // Timeout for restoring pointer events after zoom

    // Copy/Paste state (architecturally correct - here where object management is)
    // Tools can access copied objects via InteractionManager
    this.copiedObjectData = null; // { type, data } - unified storage for any objects

    // Last mouse position (for paste - center under cursor)
    this.lastMouseX = null;
    this.lastMouseY = null;

    // Last text style - used when creating new text objects
    // Persists user's formatting preferences across text creations
    this.lastTextStyle = {
      color: DEFAULT_TEXT_COLOR,
      colorOpacity: 100,
      fontSize: DEFAULT_FONT_SIZE,
      fontFamily: DEFAULT_FONT_FAMILY,
      fontWeight: DEFAULT_FONT_WEIGHT,
      fontStyle: DEFAULT_FONT_STYLE,
      textAlign: DEFAULT_TEXT_ALIGN,
      backgroundColor: DEFAULT_SPAN_BACKGROUND_COLOR,
      backgroundColorOpacity: 100,
      lineHeight: 1.2
    };

    // Copied style - for "Copy Style" / "Apply Style" feature
    // Stores style from any object type, can be applied to same type objects
    this.copiedStyle = null; // { type: 'text'|'image'|'shape', style: {...} }

    // Set drag state checker in Registry to protect object styles during drag
    // Similar to editingId protection - creates "lock state" for drag
    this.registry.setDragStateChecker(id => {
      return this.dragState?.id === id;
    });

    // Store bound handlers for cleanup
    this._boundHandlers = {
      mousedown: null,
      mousemove: null,
      mouseup: null,
      wheel: null,
      click: null,
      dblclick: null,
      keydown: null,
      keyup: null,
      blur: null
    };

    // Mass selection controller (will be initialized in init())
    this.massSelection = null;

    // Handler-based event system (declarative architecture)
    // HandlerResolver manages event handlers by priority
    this.mouseDownResolver = new HandlerResolver();
  }
  
  /**
   * Set socket controller reference (called after socket is created)
   * @param {SocketController} socketController - Socket controller instance
   */
  setSocketController(socketController) {
    this.socketController = socketController;
    // Also update ImageControlPanel's socket reference
    if (this.panels.image) {
      this.panels.image.socketController = socketController;
    }
  }
  
  init() {
    // Initialize mass selection
    const massSelectionView = new MassSelectionView(this.layer);
    massSelectionView.createElements();
    this.massSelection = new MassSelectionController(this.registry, this.layer, massSelectionView, this);

    // Register all mousedown handlers with HandlerResolver
    this._registerMouseDownHandlers();

    // Use capture phase to intercept events before Foundry
    // Store bound handlers for cleanup
    this._boundHandlers.mousedown = this._handleMouseDown.bind(this);
    this._boundHandlers.mousemove = this._handleMouseMove.bind(this);
    this._boundHandlers.mouseup = this._handleMouseUp.bind(this);
    this._boundHandlers.wheel = this._handleWheel.bind(this);
    this._boundHandlers.click = this._handleClick.bind(this);
    this._boundHandlers.dblclick = this._handleDblClick.bind(this);
    this._boundHandlers.keydown = this._handleKeyDown.bind(this);
    this._boundHandlers.keyup = this._handleKeyUp.bind(this);
    this._boundHandlers.blur = this._handleWindowBlur.bind(this);
    this._boundHandlers.copy = this._handleCopy.bind(this);
    this._boundHandlers.paste = this._handlePaste.bind(this);
    window.addEventListener('mousedown', this._boundHandlers.mousedown, true);
    window.addEventListener('mousemove', this._boundHandlers.mousemove, true);
    window.addEventListener('mouseup', this._boundHandlers.mouseup, true);
    window.addEventListener('wheel', this._boundHandlers.wheel, {
      capture: true,
      passive: true
    });
    window.addEventListener('click', this._boundHandlers.click, true);
    window.addEventListener('dblclick', this._boundHandlers.dblclick, true);
    window.addEventListener('keydown', this._boundHandlers.keydown, true);
    window.addEventListener('keyup', this._boundHandlers.keyup, true);
    window.addEventListener('blur', this._boundHandlers.blur, true);
    // CRITICAL: Listen to copy/paste on window with capture to intercept all events
    window.addEventListener('copy', this._boundHandlers.copy, true);
    window.addEventListener('paste', this._boundHandlers.paste, true);
  }
  /**
   * Register all mousedown handlers with HandlerResolver
   * Handlers are registered in descending priority order for readability
   * 
   * Priority Map (MouseDown):
   * HIGH PRIORITY (1000-800):
   * - 1000: PanelImmunityHandler - Clicks on styling panels
   * - 900: EditImmunityHandler - Clicks on contenteditable elements
   * - 895: InteractiveImmunityHandler - Clicks on [data-wbe-interactive] elements (select, no drag/consume)
   * - 800: RightClickHandler - Right mouse button - pan or exit text mode
   *
   * MEDIUM PRIORITY (700-550):
   * - 700: MassSelectionDragHandler - Drag inside mass selection bounding box
   * - 695: MassSelectionClearHandler - Click outside mass selection bounding box
   * - 650: MassSelectionStartHandler - Start mass selection (Shift+drag or toggle mode)
   * - 600: TextModeCreateHandler - Create text in text mode
   * - 550: UnfreezeIconHandler - Click on unfreeze icon
   * 
   * LOW PRIORITY (500-100):
   * - 500: WidthResizeHandler - Text width resize handle
   * - 450: CropHandleHandler - Image crop handles (rect and circle)
   * - 400: ScaleHandleHandler - Scale resize handle
   * - 350: CircleCropDragHandler - Drag image inside circle crop
   * - 300: ObjectDragHandler - Regular object drag
   * - 100: CanvasDeselectHandler - Click on empty canvas
   * 
   * Requirements: 5.1, 5.3
   * @private
   */
  _registerMouseDownHandlers() {
    const handlers = getAllMouseDownHandlers();
    
    // Register all handlers with the resolver
    // Handlers are already sorted by priority in the module
    for (const handler of handlers) {
      this.mouseDownResolver.register('mousedown', handler);
    }
    
    console.log(`[InteractionManager] Registered ${handlers.length} mousedown handlers`);
  }

  cleanup() {
    // Remove all event listeners
    if (this._boundHandlers.mousedown) {
      window.removeEventListener('mousedown', this._boundHandlers.mousedown, true);
    }
    if (this._boundHandlers.mousemove) {
      window.removeEventListener('mousemove', this._boundHandlers.mousemove, true);
    }
    if (this._boundHandlers.mouseup) {
      window.removeEventListener('mouseup', this._boundHandlers.mouseup, true);
    }
    if (this._boundHandlers.wheel) {
      window.removeEventListener('wheel', this._boundHandlers.wheel, {
        capture: true
      });
    }
    if (this._boundHandlers.click) {
      window.removeEventListener('click', this._boundHandlers.click, true);
    }
    if (this._boundHandlers.dblclick) {
      window.removeEventListener('dblclick', this._boundHandlers.dblclick, true);
    }
    if (this._boundHandlers.keydown) {
      window.removeEventListener('keydown', this._boundHandlers.keydown, true);
    }
    if (this._boundHandlers.keyup) {
      window.removeEventListener('keyup', this._boundHandlers.keyup, true);
    }
    if (this._boundHandlers.blur) {
      window.removeEventListener('blur', this._boundHandlers.blur, true);
    }
    if (this._boundHandlers.copy) {
      window.removeEventListener('copy', this._boundHandlers.copy, true);
    }
    if (this._boundHandlers.paste) {
      window.removeEventListener('paste', this._boundHandlers.paste, true);
    }

    // Exit text mode if active
    if (this.mode === 'text') {
      this._exitTextMode();
    }

    // Clear handlers
    this._boundHandlers = {
      mousedown: null,
      mousemove: null,
      mouseup: null,
      wheel: null,
      click: null,
      dblclick: null,
      keydown: null,
      keyup: null,
      blur: null,
      copy: null,
      paste: null
    };

    // Cleanup styling panel
    if (this.stylingPanel) {
      this._hideAllPanels();
    }

    // Clear wheel restore timeout
    if (this._wheelRestoreTimeout) {
      clearTimeout(this._wheelRestoreTimeout);
      this._wheelRestoreTimeout = null;
    }

    // Restore pointer events before cleanup
    this._setPointerEvents(true);

    // Clear state
    this.selectedId = null;
    this.dragState = null;
    this.panState = null;
    this.widthResizeState = null;
    this.stretchResizeState = null;
    this.scaleResizeState = null;
  }

  /**
   * Get all object states in one place
   * DRY: single source of truth for all states
   */
  getObjectState(id) {
    return {
      isDragging: this.dragState?.id === id,
      isEditing: this.editingId === id,
      isSelected: this.selectedId === id,
      isResizing: this.widthResizeState?.id === id || this.stretchResizeState?.id === id || this.scaleResizeState?.id === id,
      isPanning: this.panState !== null
    };
  }

  /**
   * Convenient methods for frequent checks (KISS: simple methods) (KISS: simple methods)
   */
  isDragging(id) {
    return this.dragState?.id === id;
  }
  isScaling(id) {
    return this.scaleResizeState?.id === id;
  }
  isCroppingDrag(id) {
    return this.cropDragState?.id === id;
  }
  isEditing(id) {
    return this.editingId === id;
  }
  isSelected(id) {
    return this.selectedId === id;
  }

  /**
   * Composite check: whether object styles can be updated: whether object styles can be updated
   * DRY: DRY: all checks in one place
   */
  canUpdateStyles(id) {
    const state = this.getObjectState(id);
    return !state.isDragging && !state.isEditing && !state.isResizing;
  }

  /**
   * Whether the object position can be updated
   * Position Position can always be updated (even during drag) (even during drag drag)
   */
  canUpdatePosition(_id) {
    return true;
  }
  setMode(mode) {
    // Finish editing when switching modes
    if (this.editingId) {
      this._endEditText(this.editingId);
    }
    this.mode = mode;
    // wbe-toolbar-orientation-select: text mode counts as "a tool is on" for the arrow button.
    window.WBEToolbar?.refreshSelectIndicator?.();
  }
  /**
   * Turn off whatever tool is on: text mode, the toolbar's exclusive tool (shapes, freehand,
   * connector). Shared by the V key and the toolbar's arrow (Select) button; a no-op when no
   * tool is on.
   */
  resetTools() {
    if (this.mode === 'text') {
      this._exitTextMode();
    }
    window.WBEToolbar?.deactivateAllTools?.();
    // Also disable shapes module directly (in case toolbar is not synced)
    window.WBE_Shapes?.disableTool?.();
  }
  _enterTextMode() {
    if (this.mode === 'text') return;
    
    // Check if texts are enabled
    if (!isFeatureEnabled('texts')) {
      ui?.notifications?.warn?.('Text objects are disabled in module settings');
      return;
    }
    
    this.setMode('text');

    // Apply text cursor to canvas AND whiteboard layer using CSS class
    // This ensures cursor is not overridden by child elements
    const board = document.getElementById('board');
    if (board) {
      board.classList.add('wbe-text-mode');
    }
    // Also add to layer (layer is sibling of board, not child)
    if (this.layer?.element) {
      this.layer.element.classList.add('wbe-text-mode');
    }
  }
  _exitTextMode() {
    if (this.mode !== 'text') return;
    this.setMode('select');

    // Remove text mode class from both board and layer
    const board = document.getElementById('board');
    if (board) {
      board.classList.remove('wbe-text-mode');
    }
    if (this.layer?.element) {
      this.layer.element.classList.remove('wbe-text-mode');
    }
  }

  // --- Event Handlers ---

  _setPassthroughModeEnabled(enabled) {
    this._isPassthroughMode = enabled;
    if (this.layer) {
      this.layer.setPassthroughMode(enabled);
    }
  }

  /**
   * playersCanEdit: true while mouse input must fall through to Foundry untouched - the Z-key
   * passthrough mode, or a player locked out by "Players Can Edit the Whiteboard". Gates
   * every window-level mouse handler; an interaction in flight when the lock lands is
   * cancelled by applyBoardAccess() rather than finished here, so it never commits locally
   * what every other client would drop. Keyboard input is gated separately, through
   * getHotkeyGateSettings().
   * @returns {boolean}
   */
  _isInputPassthrough() {
    return this._isPassthroughMode || isBoardReadOnly();
  }

  _handleKeyDown(e) {
    // PRIORITY 0: Ignore Enter key in contentEditable elements
    // This prevents conflicts with other Foundry modules that listen to Enter on window
    // The textSpan handler will handle Enter itself (both regular and Shift+Enter)
    const target = e.target;
    const isEditable = target.isContentEditable || 
                       target.getAttribute('contenteditable') === 'true' || 
                       target.tagName === 'INPUT' || 
                       target.tagName === 'TEXTAREA';
    
    if (isEditable && e.key === 'Enter') {
      return; // Let the textSpan handler deal with it
    }

    // wbe-toolbar-collapse: "Disable all WBE hotkeys" - short-circuit the entire handler here so
    // every branch below (Z passthrough, undo/redo, Ctrl+C, V tool-reset, T text mode,
    // Delete/Backspace, PageUp/PageDown/[/]) becomes unreachable. See design.md Decision 2 for
    // why this is a single early return rather than gating each branch individually.
    if (isAllHotkeysDisabled()) {
      return;
    }

    // PRIORITY 0.3: Z key - enable passthrough mode (layer becomes transparent and non-interactive)
    // This allows interacting with Foundry VTT underneath the whiteboard
    // Use e.code for keyboard-layout independence (works with any language layout)
    if (e.code === 'KeyZ' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !isEditable && !this._isPassthroughMode) {
      this._setPassthroughModeEnabled(true);
      return;
    }
    
    // PRIORITY 0.5: Undo/Redo (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
    // CRITICAL: Do NOT intercept when editing text - let browser handle native undo
    // Use e.code for keyboard layout independence (works with Russian layout too)
    if ((e.ctrlKey || e.metaKey) && !isEditable) {
      // Undo: Ctrl+Z (without Shift)
      if (e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        if (window.Whiteboard?.undoRedo?.canUndo()) {
          window.Whiteboard.undoRedo.undo();
        }
        return;
      }
      
      // Redo: Ctrl+Shift+Z or Ctrl+Y
      if ((e.code === 'KeyZ' && e.shiftKey) || e.code === 'KeyY') {
        e.preventDefault();
        e.stopPropagation();
        if (window.Whiteboard?.undoRedo?.canRedo()) {
          window.Whiteboard.undoRedo.redo();
        }
        return;
      }
    }
    
    // PRIORITY 1: Mass Selection keyboard shortcuts
    // Must be BEFORE single-object handling!
    if (this.massSelection) {
      const code = e.code;
      const isCtrl = e.ctrlKey || e.metaKey;
      
      // Ctrl+C/Delete/Backspace/Ctrl+A: only if mass selection is ACTIVE (has selected objects)
      // Ctrl+V: only if mass selection clipboard has data AND was recent (not overwritten by external copy)
      const hasMassSelection = this.massSelection.selectedIds.size > 0;
      const hasMassClipboard = this.massSelection.clipboard.length > 0;
      
      // Z-index hotkeys for mass selection
      const isZIndexKey = e.key === 'PageUp' || e.key === 'PageDown' || 
                          code === 'BracketLeft' || code === 'BracketRight';
      
      // NOTE: Ctrl+V is NOT handled here anymore - it's handled in _handlePaste
      // This allows _handlePaste to check system clipboard first and decide whether to use mass clipboard
      // or external clipboard data (e.g. from Miro)
      
      const shouldHandleMassSelection = 
        (hasMassSelection && (code === 'KeyC' || code === 'KeyA' || code === 'Delete' || code === 'Backspace') && isCtrl) ||
        (hasMassSelection && (code === 'Delete' || code === 'Backspace')) ||
        (hasMassSelection && isZIndexKey);
      
      if (shouldHandleMassSelection) {
        console.log('[InteractionManager] _handleKeyDown - delegating to massSelection.handleKeyDown', { code, hasMassSelection, hasMassClipboard, lastCopyWasMass: this.massSelection.lastCopyWasMass });
        if (this.massSelection.handleKeyDown(e)) {
          return;
        }
      }
    }

    // PRIORITY 2: Ctrl+C / Cmd+C to copy single selected object
    // Use e.code for keyboard layout independence!
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC') {
      const target = e.target;
      
      // CRITICAL: Only intercept if focus is on whiteboard or body
      // If user is copying from external elements (browser, other UI), let browser handle it
      // NOTE: every object container (built-in or custom) is a descendant of the
      // #whiteboard-experience-layer div (LAYER_ID), not of #board (that's the canvas, a
      // sibling of the layer div - see WhiteboardLayer.init()). The previous
      // '.wbe-whiteboard-layer' class selector never matched anything real (the layer has an
      // id, not that class), so this fell back to the `target === document.body` case for
      // every object - which happens to be true in the common case (nothing else holds
      // focus), but not when the previously clicked element inside an object is itself
      // focusable (e.g. an <input>/<button> a custom type renders) and still has focus when
      // Ctrl+C is pressed.
      const isWhiteboardTarget = target === document.body ||
                                  target.closest('#board') ||
                                  target.closest(`#${LAYER_ID}`);
      
      if (!isWhiteboardTarget) {
        console.log('[InteractionManager] Ctrl+C ignored - target is external element:', target.tagName, target.className);
        return; // Let browser handle external copy
      }
      
      // Ignore if text is being edited
      const isEditable = target.isContentEditable || target.getAttribute('contenteditable') === 'true' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (isEditable) {
        return; // Let the browser handle text copying
      }

      // Copy only if there is a selected object
      if (!this.selectedId) {
        return;
      }

      // CRITICAL: Clear mass selection clipboard when copying single object
      // This prevents mass clipboard from blocking future paste operations
      if (this.massSelection) {
        this.massSelection.clipboard = [];
        this.massSelection.lastCopyWasMass = false;
      }

      // CRITICAL: Browser does not automatically fire copy event for our objects
      // Use direct call to copy logic
      e.preventDefault();
      e.stopPropagation();
      
      console.log('[InteractionManager] Ctrl+C intercepted for single object:', this.selectedId);
      
      // Direct copy (execCommand for text, Clipboard API for images)
      this._copyToClipboardDirect();
      return;
    }

    // V key to reset all tools (exit text mode, deactivate shape tools, etc.)
    if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Ignore when user is editing text
      const target = e.target;
      const isEditable = target.isContentEditable || target.getAttribute('contenteditable') === 'true' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (isEditable) {
        return;
      }
      
      e.preventDefault();
      this.resetTools();
      return;
    }

    // T key to toggle text mode (keyCode 84 for international support)
    if (e.keyCode === 84 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Ignore T-key when user is editing text
      const target = e.target;
      const isEditable = target.isContentEditable || target.getAttribute('contenteditable') === 'true' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (isEditable) {
        return;
      }

      // Also check selected text element
      if (this.selectedId) {
        const textSpan = this.layer?.getTextSpan(this.selectedId);
        if (textSpan?.contentEditable === 'true') {
          return;
        }
      }

      // wbe-toolbar-collapse: T is a tool-activation key - "Disable tool hotkeys" turns it off
      // too ("Disable all" already returned above and is covered by isHotkeyBlocked as well).
      if (isHotkeyBlocked('KeyT')) {
        return;
      }

      e.preventDefault();
      if (this.mode === 'text') {
        this._exitTextMode();
      } else {
        this._enterTextMode();
      }
      return;
    }

    // Delete/Backspace key to delete selected object
    if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Ignore Delete/Backspace when user is editing text
      const target = e.target;
      const isEditable = target.isContentEditable || target.getAttribute('contenteditable') === 'true' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (isEditable) {
        return;
      }

      // Also check selected text element - don't delete if editing
      if (this.selectedId) {
        const textSpan = this.layer?.getTextSpan(this.selectedId);
        if (textSpan?.contentEditable === 'true') {
          return;
        }

        // Check if object is being edited (editingId check)
        if (this.editingId === this.selectedId) {
          return;
        }

        // Object types can veto deletion for the current user (e.g. fate-card: GM only)
        const selectedObj = this.registry.get(this.selectedId);
        if (selectedObj?.canDelete && selectedObj.canDelete(game.user) === false) {
          return;
        }

        // Delete the selected object
        e.preventDefault();
        e.stopPropagation();
        const idToDelete = this.selectedId;
        this._deselect(); // Clear selection first
        this.registry.unregister(idToDelete, 'local'); // Delete object (socket will broadcast automatically)
      }
    }

    // Z-Index control: PgUp/PgDown or [ / ] = move layer up/down
    // Shift + PgUp/PgDown = move to top/bottom
    // Use e.code for physical key codes (works with any keyboard layout)
    // e.key for PageUp/PageDown (special keys, same across layouts)
    const isPageUp = e.key === 'PageUp';
    const isPageDown = e.key === 'PageDown';
    const isBracketLeft = e.code === 'BracketLeft';  // [ key (physical position)
    const isBracketRight = e.code === 'BracketRight'; // ] key (physical position)
    
    if (isPageUp || isPageDown || isBracketLeft || isBracketRight) {
      // Ignore if editing text
      const target = e.target;
      const isEditable = target && typeof target.getAttribute === 'function' && (
        target.isContentEditable || 
        target.getAttribute('contenteditable') === 'true' || 
        target.tagName === 'INPUT' || 
        target.tagName === 'TEXTAREA'
      );
      if (isEditable) {
        return;
      }

      // Only if object is selected
      if (!this.selectedId) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const isUp = isPageUp || isBracketRight; // ] or PageUp = move up
      const isToExtreme = e.shiftKey; // Shift = to top/bottom

      if (isToExtreme) {
        // Shift + PgUp/PgDown = move to top/bottom
        if (isUp) {
          const result = this.registry.moveZIndexToTop(this.selectedId);
          console.log(`[Z-Index] Moved to top: ${this.selectedId.slice(-8)}, z-index: ${result.newZIndex}`);
        } else {
          const result = this.registry.moveZIndexToBottom(this.selectedId);
          console.log(`[Z-Index] Moved to bottom: ${this.selectedId.slice(-8)}, z-index: ${result.newZIndex}`);
        }
      } else {
        // PgUp/PgDown or [ / ] = move one step
        if (isUp) {
          const result = this.registry.moveZIndexUp(this.selectedId);
          if (result.success && !result.atBoundary) {
            console.log(`[Z-Index] Moved up: ${this.selectedId.slice(-8)}, new z-index: ${result.newZIndex}`);
          } else if (result.atBoundary) {
            console.log(`[Z-Index] Already at top: ${this.selectedId.slice(-8)}`);
          }
        } else {
          const result = this.registry.moveZIndexDown(this.selectedId);
          if (result.success && !result.atBoundary) {
            console.log(`[Z-Index] Moved down: ${this.selectedId.slice(-8)}, new z-index: ${result.newZIndex}`);
          } else if (result.atBoundary) {
            console.log(`[Z-Index] Already at bottom: ${this.selectedId.slice(-8)}`);
          }
        }
      }
      return;
    }
  }
  
  /**
   * Handle keyup events
   * Used for Z-key passthrough mode release
   * @param {KeyboardEvent} e - Keyboard event
   * @private
   */
  _handleKeyUp(e) {
    // Z released - disable passthrough mode
    if (e.code === 'KeyZ' && this._isPassthroughMode) {
      this._setPassthroughModeEnabled(false);
      return;
    }
  }

  _handleWindowBlur() {
    // Safety reset if keyup is missed due to focus loss
    if (this._isPassthroughMode) {
      this._setPassthroughModeEnabled(false);
    }
  }
  
  /**
   * Handle mousedown events using HandlerResolver
   * 
   * This method delegates event handling to registered handlers via HandlerResolver.
   * Handlers are processed in priority order (descending) until one handles the event.
   * 
   * Requirements: 5.1
   * @param {MouseEvent} e - Mouse event
   * @private
   */
  _handleMouseDown(e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT
    if (this._isInputPassthrough()) return;
    try {
      // Create EventContext for unified access to event data
      const ctx = new EventContext(e, this);
      
      // Execute handlers through resolver
      // Resolver will find first matching handler and execute it
      const handled = this.mouseDownResolver.execute('mousedown', ctx);
      
      // Log for debugging (can be removed in production)
      if (!handled) {
        console.log('[InteractionManager] No handler matched for mousedown event');
      }
    } catch (error) {
      console.error(`[InteractionManager._handleMouseDown] Error:`, error);
      throw error;
    }
  }
  _handleMouseMove(e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT
    if (this._isInputPassthrough()) return;
    
    // Save mouse position for paste (center under cursor)
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;

    // Handle unfreeze icon hover effects
    this._handleUnfreezeIconHover(e);

    // Handle Pan
    if (this.panState && e.buttons & 2) {
      // Right button held
      this._updatePan(e);
      return;
    }

    // Handle Mass Selection (selection box or mass drag)
    if (this.massSelection) {
      if (this.massSelection.isSelecting) {
        e.preventDefault();
        e.stopPropagation();
        this.massSelection.updateSelection(e);
        return;
      }
      if (this.massSelection.isDragging) {
        e.preventDefault();
        e.stopPropagation();
        this.massSelection.updateMassDrag(e);
        return;
      }
      if (this.massSelection.isScaling) {
        e.preventDefault();
        e.stopPropagation();
        this.massSelection.updateGroupScale(e);
        return;
      }
    }

    // Handle Crop Drag (priority over scale resize)
    if (this.cropDragState) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      this._updateCropDrag(e);
      return;
    }

    // Handle Scale Resize (priority over width resize)
    if (this.scaleResizeState) {
      e.preventDefault();
      e.stopPropagation();
      // NOTE: Don't use stopImmediatePropagation - it blocks AlignmentGuides
      this._updateScaleResize(e);
      return;
    }

    // Handle Width Resize (legacy - priority over drag)
    if (this.widthResizeState) {
      e.preventDefault();
      e.stopPropagation();
      // NOTE: Don't use stopImmediatePropagation - it blocks AlignmentGuides
      this._updateWidthResize(e);
      return;
    }
    
    // Handle Stretch Resize (unified width/height resize)
    if (this.stretchResizeState) {
      e.preventDefault();
      e.stopPropagation();
      // NOTE: Don't use stopImmediatePropagation - it blocks AlignmentGuides
      this._updateStretchResize(e);
      return;
    }

    // Handle Drag
    if (this.dragState) {
      this._updateDrag(e);
      return;
    }

    // Update cursor for text border resize (only if no active operations)
    this._updateTextBorderCursor(e);
  }
  _updateTextBorderCursor(e) {
    if (!this.layer) return;

    // Don't change cursor if resize operations are active
    if (this.widthResizeState || this.stretchResizeState || this.scaleResizeState) {
      return;
    }

    // Don't change cursor if text mode is active
    if (this.mode === 'text') {
      this.layer.applyBoardCursor('text');
      return;
    }

    // Only show resize cursor if text is selected
    if (!this.selectedId) {
      this.layer.applyBoardCursor('');
      return;
    }
    const obj = this.registry.get(this.selectedId);
    if (!obj || obj.type !== 'text') {
      this.layer.applyBoardCursor('');
      return;
    }
    
    // Check if text is being edited
    const textSpan = this.layer.getTextSpan(this.selectedId);
    if (textSpan?.contentEditable === 'true') {
      this.layer.applyBoardCursor('');
      return;
    }
    
    // Use SVG selection overlay for resize detection
    // Note: We use the SVG element itself (not the rect inside) because SVG rect's getBoundingClientRect
    // may not work correctly. The SVG has CSS width/height that match the selection rect dimensions.
    const selectionOverlay = this.layer._selectionOverlay;
    if (!selectionOverlay || selectionOverlay.style.display === 'none') {
      this.layer.applyBoardCursor('');
      return;
    }
    
    // Get bounding rect of the SVG element (CSS dimensions match the selection rect)
    const rect = selectionOverlay.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const width = rect.width;

    // Fixed threshold in screen pixels (getBoundingClientRect already accounts for transform: scale)
    // Size of resize area should NOT change with object scale - always 8 pixels
    const BORDER_THRESHOLD = 8; // Fixed threshold in screen pixels

    // Check if mouse is over the selection border horizontally
    if (x < 0 || x > width) {
      this.layer.applyBoardCursor('');
      return;
    }

    // Check if mouse is near right border only (fixed threshold, independent of object scale)
    if (x >= width - BORDER_THRESHOLD) {
      this.layer.applyBoardCursor('ew-resize');
    } else {
      this.layer.applyBoardCursor('');
    }
  }
  _handleMouseUp(e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT. For a locked
    // player nothing is in flight: applyBoardAccess() cancels every interaction state when
    // the lock lands, so there is nothing for this handler to finish.
    if (this._isInputPassthrough()) return;
    
    // Handle unfreeze icon mouse up (must be checked before other operations)
    if (this.unfreezeHoldState && e.button === 0) {
      this._handleUnfreezeIconMouseUp(e);
      return;
    }

    // Exit text mode on right click (if not dragging/panning)
    if (this.mode === 'text' && e.button === 2 && !this.panState && !this.dragState) {
      this._exitTextMode();
      return;
    }

    // Handle Mass Selection end
    if (this.massSelection) {
      if (this.massSelection.isSelecting) {
        this.massSelection.endSelection(e);
        return;
      }
      if (this.massSelection.isDragging) {
        this.massSelection.endMassDrag();
        return;
      }
      if (this.massSelection.isScaling) {
        this.massSelection.endGroupScale();
        return;
      }
    }

    if (this.panState) {
      this._endPan();
    }
    if (this.cropDragState) {
      this._endCropDrag();
    }
    if (this.scaleResizeState) {
      this._endScaleResize();
    }
    if (this.widthResizeState) {
      this._endWidthResize();
    }
    if (this.stretchResizeState) {
      this._endStretchResize();
    }
    if (this.dragState) {
      this._endDrag();
    }
  }

  /**
   * Handle mousedown on unlock icon (hold-to-activate) (hold-to-activate)
   * Architecturally correct: all events handled via InteractionManager: all events handled via InteractionManager InteractionManager
   */
  _handleUnfreezeIconMouseDown(iconElement, e) {
    if (!iconElement || e.button !== 0) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    // Find container - support any object type via getContainerSelector() or data-objectId
    let container = null;
    let objectId = iconElement.dataset.objectId; // Shapes store id in data attribute
    
    if (objectId) {
      // Object ID from data attribute (shapes, etc.)
      container = iconElement.closest('.wbe-shape-container') || iconElement.parentElement;
    } else {
      // Legacy: find image container
      container = iconElement.closest('.wbe-image-container');
      objectId = container?.id;
    }
    
    if (!container || !objectId) return;

    const obj = this.registry.get(objectId);
    if (!obj || !obj.frozen) return;

    // Start hold-to-activate
    const HOLD_DURATION = 1000; // 1 second
    const holdTimer = setTimeout(() => {
      // Check current frozen state from Registry
      const currentObj = this.registry.get(objectId);
      if (this.unfreezeHoldState && currentObj && currentObj.frozen) {
        // Hold completed - unfreeze
        this._completeUnfreezeHold(objectId);
      }
    }, HOLD_DURATION);

    this.unfreezeHoldState = {
      iconElement,
      containerId: objectId,
      objectId,
      holdTimer,
      startTime: Date.now()
    };

    // Update visual state through Layer
    if (this.layer) {
      this.layer._setUnfreezeIconActive(iconElement, true);
    }
  }

  /**
   * Handle mouseup on unlock icon (cancel hold)
   */
  _handleUnfreezeIconMouseUp(e) {
    if (!this.unfreezeHoldState || e.button !== 0) return;

    e.preventDefault();
    e.stopPropagation();

    this._cancelUnfreezeHold();
  }

  /**
   * Handle mouseleave on unlock icon (cancel hold)
   */
  _handleUnfreezeIconMouseLeave(iconElement) {
    if (!this.unfreezeHoldState) return;
    if (iconElement && this.unfreezeHoldState.iconElement !== iconElement) return;

    this._cancelUnfreezeHold();
  }

  /**
   * Handle hover effects for unlock icon and mouseleave mouseleave
   */
  _handleUnfreezeIconHover(e) {
    const hoveredElement = e.target;
    const unfreezeIcon = hoveredElement.closest('.wbe-unfreeze-icon');
    
    if (unfreezeIcon && this.layer) {
      // Mouse is over the icon
      const isHolding = this.unfreezeHoldState && this.unfreezeHoldState.iconElement === unfreezeIcon;
      this.layer._setUnfreezeIconHover(unfreezeIcon, true, isHolding);
    } else if (this.layer && this.unfreezeHoldState) {
      // Mouse left the icon - cancel hold if active
      const wasHovering = e.target.closest('.wbe-unfreeze-icon') === null;
      if (wasHovering) {
        this.layer._setUnfreezeIconHover(this.unfreezeHoldState.iconElement, false, false);
        // Cancel hold if mouse left the icon
        this._handleUnfreezeIconMouseLeave(this.unfreezeHoldState.iconElement);
      }
    }
  }

  /**
   * Cancel hold-to-activate
   */
  _cancelUnfreezeHold() {
    if (!this.unfreezeHoldState) return;

    const { iconElement, holdTimer } = this.unfreezeHoldState;

    if (holdTimer) {
      clearTimeout(holdTimer);
    }

    // Update visual state through Layer
    if (this.layer && iconElement) {
      this.layer._setUnfreezeIconActive(iconElement, false);
    }

    this.unfreezeHoldState = null;
  }

  /**
   * Complete hold-to-activate and unlock object (any type)
   */
  _completeUnfreezeHold(objectId) {
    if (!this.unfreezeHoldState) return;

    const { containerId } = this.unfreezeHoldState;

    // Clear state
    this._cancelUnfreezeHold();

    // Unfreeze through Layer (which will update Registry)
    if (this.layer) {
      this.layer._handleUnfreezeAction(
        this.layer.getObjectContainer(containerId),
        objectId
      );
    }
  }
  _handleWheel(_e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT
    if (this._isInputPassthrough()) return;
    
    // Hide all panels during zoom
    this._hideAllPanels();

    // Temporarily disable pointer events to allow zoom through objects
    this._setPointerEvents(false);
    // Also disable pointer events on mass selection bounding box
    if (this.massSelection?.view?.boundingBox) {
      this.massSelection.view.boundingBox.style.pointerEvents = 'none';
    }

    // Restore pointer events after a short delay (debounce)
    clearTimeout(this._wheelRestoreTimeout);
    this._wheelRestoreTimeout = setTimeout(() => {
      this._setPointerEvents(true);
      // Restore bounding box pointer events
      if (this.massSelection?.view?.boundingBox) {
        this.massSelection.view.boundingBox.style.pointerEvents = 'auto';
      }

      // Show panel after zoom based on current selection
      requestAnimationFrame(() => {
        if (this.selectedId) {
          const selectedObj = this.registry.get(this.selectedId);
          if (selectedObj) {
            this._showPanelForObject(selectedObj);
          }
        } else if (this.massSelection?.selectedIds?.size >= 2) {
          this.massSelection.panel?.show();
        }
      });
    }, 150);

    // Don't preventDefault - let Foundry handle zoom
  }
  _handleClick(e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT
    if (this._isInputPassthrough()) return;
    
    // Handle panel closing (architectural fix: centralized event handling)
    // Check if styling panel is open and should be closed
    if (this.stylingPanel.panel) {
      const isClickInsidePanel = this.stylingPanel.isClickInside(e);
      if (!isClickInsidePanel) {
        // Click is outside panel - check if it's inside the text object
        const textId = this.stylingPanel.getTextId();
        const hitResult = this._hitTest(e.clientX, e.clientY);
        const clickedInsideText = hitResult.type === 'object' && hitResult.object?.id === textId;

        // Close subpanel if open
        if (this.stylingPanel.view?.activeSubpanel) {
          this.stylingPanel.closeSubpanel();
        }

        // Close main panel only if clicking outside both panel and text
        if (!clickedInsideText) {
          this._hideAllPanels();
        }
      }
    }
  }
  _handleDblClick(e) {
    // Passthrough mode (or playersCanEdit read-only) - let events pass to Foundry VTT
    if (this._isInputPassthrough()) return;
    
    // Handle Text Editing (double click on editable object)
    const target = this._hitTest(e.clientX, e.clientY);
    if (target.type === 'object' && target.object) {
      const obj = target.object;
      // Polymorphic call: check if object is editable
      if (obj.canEdit && obj.canEdit()) {
        // Shapes have their own startEditing method
        if (obj.type === 'shape' && obj.startEditing) {
          obj.startEditing();
        } else {
          this._startEditText(obj.id);
        }
      }
    }
  }

  /**
   * Start drag rect crop handle (top, right, bottom, left) drag rect crop handle (top, right, bottom, left)
   * @param {string} id - ID images
   * @param {string} direction - Direction ('top', 'right', 'bottom', 'left')
   * @param {Event} e - Mouse event
   */
  _startCropRectDrag(id, direction, e) {
    const obj = this.registry.get(id);
    if (!obj || obj.type !== 'image' || !obj.isCropping) return;

    // Hide styling panel during crop drag
    this._hideAllPanels();

    // Disable Foundry mass-select controls during crop drag
    FoundryAPIAdapter.disableMassSelect();

    const startCrop = obj.crop[direction] || 0;
    const startPos = direction === 'top' || direction === 'bottom' ? e.clientY : e.clientX;

    // DEBUG: Log crop drag start
    const container = this.layer?.getObjectContainer(id);
    const imageElement = this.layer?.getImageElement(id);
    const imageWrapper = container?.querySelector('.wbe-image-wrapper');
    console.log('[CROP DEBUG] START:', {
      direction,
      startCrop,
      objCrop: { ...obj.crop },
      objXY: { x: obj.x, y: obj.y },
      scale: obj.scale,
      baseSize: { w: obj.baseWidth, h: obj.baseHeight },
      containerStyle: container ? { left: container.style.left, top: container.style.top, width: container.style.width, height: container.style.height } : null,
      wrapperStyle: imageWrapper ? { left: imageWrapper.style.left, top: imageWrapper.style.top, width: imageWrapper.style.width, height: imageWrapper.style.height, overflow: imageWrapper.style.overflow } : null,
      imageStyle: imageElement ? { left: imageElement.style.left, top: imageElement.style.top, width: imageElement.style.width, height: imageElement.style.height } : null
    });

    // CRITICAL: Need both object scale AND canvas zoom for correct delta conversion
    // Screen pixels → world pixels: divide by canvasScale
    // World pixels → object pixels: divide by objectScale
    const objectScale = obj.scale !== undefined ? obj.scale : 1;
    const canvasScale = getCanvasScale();
    
    this.cropDragState = {
      id,
      type: 'rect',
      direction,
      startPos,
      startCrop,
      startScale: objectScale * canvasScale
    };
  }

  /**
   * Start changing the radius circle crop handle
   * @param {string} id - ID images
   * @param {Event} e - Mouse event
   */
  _startCropCircleResize(id, e) {
    const obj = this.registry.get(id);
    if (!obj || obj.type !== 'image' || !obj.isCropping || obj.maskType !== 'circle') return;

    // Hide styling panel during crop drag
    this._hideAllPanels();

    // Disable Foundry mass-select controls during crop drag
    FoundryAPIAdapter.disableMassSelect();

    const imageElement = this.layer?.getImageElement(id);
    if (!imageElement) return;

    // CRITICAL: Use BASE dimensions, not scaled offsetWidth/offsetHeight
    // circleRadius is stored in base coordinates
    const width = obj.baseWidth || imageElement.naturalWidth || 200;
    const height = obj.baseHeight || imageElement.naturalHeight || 200;
    const fallback = Math.min(width, height) / 2;
    const startRadius = obj.circleRadius !== null ? obj.circleRadius : fallback;

    // CRITICAL: Need both object scale AND canvas zoom for correct delta conversion
    const objectScale = obj.scale !== undefined ? obj.scale : 1;
    const canvasScale = getCanvasScale();
    
    this.cropDragState = {
      id,
      type: 'circle-resize',
      startX: e.clientX,
      startY: e.clientY,
      startRadius,
      startScale: objectScale * canvasScale
    };
  }

  /**
   * Start moving the image inside circle crop
   * @param {string} id - ID images
   * @param {Event} e - Mouse event
   */
  _startCropCircleDrag(id, e) {
    const obj = this.registry.get(id);
    if (!obj || obj.type !== 'image' || !obj.isCropping || obj.maskType !== 'circle') return;

    // Hide styling panel during crop drag
    this._hideAllPanels();

    // Disable Foundry mass-select controls during crop drag
    FoundryAPIAdapter.disableMassSelect();

    // CRITICAL: Need both object scale AND canvas zoom for correct delta conversion
    const objectScale = obj.scale !== undefined ? obj.scale : 1;
    const canvasScale = getCanvasScale();
    
    this.cropDragState = {
      id,
      type: 'circle-drag',
      startX: e.clientX,
      startY: e.clientY,
      startOffset: { ...obj.circleOffset },
      startScale: objectScale * canvasScale
    };
  }

  /**
   * Update crop during drag drag
   * @param {Event} e - Mouse event
   */
  _updateCropDrag(e) {
    if (!this.cropDragState) return;
    const state = this.cropDragState;
    const obj = this.registry.get(state.id);
    if (!obj || obj.type !== 'image') return;

    const currentScale = state.startScale;

    if (state.type === 'rect') {
      // Rect crop drag
      const delta = (state.direction === 'top' || state.direction === 'bottom' 
        ? e.clientY - state.startPos 
        : e.clientX - state.startPos) / currentScale;

      let newCrop = { ...obj.crop };
      
      if (state.direction === 'top') {
        newCrop.top = Math.max(0, state.startCrop + delta);
      } else if (state.direction === 'right') {
        newCrop.right = Math.max(0, state.startCrop - delta);
      } else if (state.direction === 'bottom') {
        newCrop.bottom = Math.max(0, state.startCrop - delta);
      } else if (state.direction === 'left') {
        newCrop.left = Math.max(0, state.startCrop + delta);
      }

      // OPTIMIZATION: Update DOM directly during crop drag (no Registry update)
      // Registry will be updated once in _endCropDrag() with final crop values
      // This prevents 60+ registry.update() calls per second during crop drag
      this.cropDragState.currentCrop = newCrop;

      // Update DOM directly with new crop data (no Registry update)
      if (this.layer) {
        this.layer._updateDOMDuringCropDrag(state.id, obj, { crop: newCrop });
      }
    } else if (state.type === 'circle-resize') {
      // Circle resize drag
      const deltaX = e.clientX - state.startX;
      const deltaY = e.clientY - state.startY;
      const deltaRadius = (deltaX + deltaY) / (2 * currentScale);

      const imageElement = this.layer?.getImageElement(state.id);
      if (!imageElement) return;

      // CRITICAL: Use BASE dimensions, not scaled offsetWidth/offsetHeight
      // circleRadius is stored in base coordinates
      const width = obj.baseWidth || imageElement.naturalWidth || 200;
      const height = obj.baseHeight || imageElement.naturalHeight || 200;
      const maxRadius = Math.min(width, height) / 2;
      const newRadius = Math.max(10, Math.min(maxRadius, state.startRadius + deltaRadius));

      // OPTIMIZATION: Update DOM directly during crop drag (no Registry update)
      // Registry will be updated once in _endCropDrag() with final radius
      this.cropDragState.currentRadius = newRadius;

      // Update DOM directly with new radius (no Registry update)
      if (this.layer) {
        this.layer._updateDOMDuringCropDrag(state.id, obj, { circleRadius: newRadius });
      }
    } else if (state.type === 'circle-drag') {
      // Circle drag (moving image inside circle mask)
      const deltaX = e.clientX - state.startX;
      const deltaY = e.clientY - state.startY;

      const imageElement = this.layer?.getImageElement(state.id);
      if (!imageElement) return;

      const baseWidth = obj.baseWidth || imageElement.offsetWidth || 200;
      const baseHeight = obj.baseHeight || imageElement.offsetHeight || 200;

      // Calculate new offsets with sensitivity (50% for smoother movement)
      const sensitivity = 0.5;
      let newOffsetX = state.startOffset.x + (deltaX / currentScale) * sensitivity;
      let newOffsetY = state.startOffset.y + (deltaY / currentScale) * sensitivity;

      // Limit movement by image boundaries
      const fallback = Math.min(baseWidth, baseHeight) / 2;
      const radius = obj.circleRadius !== null ? obj.circleRadius : fallback;
      
      // Circle clamp by center in local coordinates
      const centerX = baseWidth / 2 + newOffsetX;
      const centerY = baseHeight / 2 + newOffsetY;
      const clampedCenterX = Math.max(radius, Math.min(baseWidth - radius, centerX));
      const clampedCenterY = Math.max(radius, Math.min(baseHeight - radius, centerY));
      
      const finalOffsetX = clampedCenterX - baseWidth / 2;
      const finalOffsetY = clampedCenterY - baseHeight / 2;

      // OPTIMIZATION: Update DOM directly during crop drag (no Registry update)
      // Registry will be updated once in _endCropDrag() with final offset
      this.cropDragState.currentOffset = { x: finalOffsetX, y: finalOffsetY };

      // Update DOM directly with new offset (no Registry update)
      if (this.layer) {
        this.layer._updateDOMDuringCropDrag(state.id, obj, { circleOffset: { x: finalOffsetX, y: finalOffsetY } });
      }
    }
  }

  /**
   * Finish crop drag
   */
  _endCropDrag() {
    if (!this.cropDragState) return;
    const state = this.cropDragState;

    // DEBUG: Log crop drag end
    const container = this.layer?.getObjectContainer(state.id);
    const imageElement = this.layer?.getImageElement(state.id);
    const obj = this.registry.get(state.id);
    console.log('[CROP DEBUG] END:', {
      direction: state.direction,
      finalCrop: state.currentCrop,
      objCropBefore: obj ? { ...obj.crop } : null,
      containerStyle: container ? { left: container.style.left, top: container.style.top, width: container.style.width, height: container.style.height } : null,
      imageStyle: imageElement ? { left: imageElement.style.left, top: imageElement.style.top, width: imageElement.style.width, height: imageElement.style.height } : null
    });

    // CRITICAL: Clear cropDragState BEFORE updating Registry
    // This ensures canUpdateStyles() returns true when _updateObjectElement is called
    const finalCrop = state.currentCrop;
    const finalRadius = state.currentRadius;
    this.cropDragState = null;

    // Enable Foundry mass-select controls
    FoundryAPIAdapter.enableMassSelect();

    // Update Registry once with final crop/radius/offset (if changed)
    if (finalCrop) {
      this.registry.update(state.id, {
        crop: finalCrop
      }, 'local');
    } else if (finalRadius !== undefined) {
      this.registry.update(state.id, {
        circleRadius: finalRadius
      }, 'local');
    } else if (state.currentOffset) {
      this.registry.update(state.id, {
        circleOffset: state.currentOffset
      }, 'local');
    }

    // Update crop handles position and clip-path one final time
    // NOTE: After crop drag, container is already shrunk to visible area,
    // so we need to update handles with left: 0, top: 0 (not dims.left/top)
    const handles = this.layer?._cropHandles?.get(state.id);
    if (handles && (handles.top || handles.right || handles.bottom || handles.left)) {
      const container = this.layer?.getObjectContainer(state.id);
      if (container) {
        const canvasScale = getCanvasScale();
        const width = parseFloat(container.style.width) || 0;
        const height = parseFloat(container.style.height) || 0;
        CropGizmoManager.updateRectHandlesPosition(handles, { width, height, left: 0, top: 0 }, canvasScale);
      }
    }
    this.layer?.updateImageClipPath(state.id);
    
    // Show panel again after crop drag ends (was hidden during drag)
    // Use double requestAnimationFrame to ensure DOM is fully updated
    if (this.selectedId === state.id) {
      const obj = this.registry.get(state.id);
      if (obj) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (this.selectedId === state.id) {
              // Show panel (it was hidden during drag) - this also updates position
              this._showPanelForObject(obj);
            }
          });
        });
      }
    }
  }

  // --- Logic ---

  /**
   * Hit-test to determine what element is at given screen coordinates
   * Uses _classifyHit for elementFromPoint and _geometricHitTest as fallback
   * @param {number} x - screen X coordinate
   * @param {number} y - screen Y coordinate
   * @returns {Object} - HitResult { type: 'ui'|'object'|'canvas', object?, element?, handleType? }
   */
  _hitTest(x, y) {
    // DEBUG: Logging input parameters
    const debugInfo = {
      input: { x, y },
      uiCheck: null,
      registryCheck: null,
      result: null
    };

    // 1. Try elementFromPoint classification first (preferred method)
    const uiElement = document.elementFromPoint(x, y);
    debugInfo.uiCheck = {
      element: uiElement?.tagName || 'null',
      className: uiElement?.className || 'null',
      id: uiElement?.id || 'null',
      pointerEvents: uiElement ? window.getComputedStyle(uiElement).pointerEvents : 'null',
      isCanvas: uiElement?.classList?.contains('wbe-whiteboard-layer') || false,
      isObject: uiElement?.closest(Whiteboard.getAllContainerSelectors()) ? true : false
    };
    console.log('[HitTest] elementFromPoint result:', {
      tag: uiElement?.tagName,
      id: uiElement?.id,
      className: uiElement?.className,
      pointerEvents: uiElement ? window.getComputedStyle(uiElement).pointerEvents : 'null',
      isCanvas: debugInfo.uiCheck.isCanvas,
      isObject: debugInfo.uiCheck.isObject
    });

    // Use _classifyHit for element classification
    const classified = this._classifyHit(x, y);
    
    // Handle classification result
    if (classified.type === 'handle') {
      debugInfo.result = {
        type: 'object',
        objectId: classified.object.id,
        objectType: classified.object.type,
        handleType: classified.handleType,
        stretchDirection: classified.stretchDirection,
        method: 'elementFromPoint-handle'
      };
      console.log('[HitTest Debug]', debugInfo);
      return {
        type: 'object',
        object: classified.object,
        element: classified.element,
        handleType: classified.handleType,
        stretchDirection: classified.stretchDirection, // For stretch handles
        handleElement: classified.handleElement
      };
    }
    
    if (classified.type === 'ui') {
      debugInfo.result = {
        type: 'ui',
        reason: classified.reason || 'UI element detected'
      };
      console.log('[HitTest Debug]', debugInfo);
      return { type: 'ui' };
    }
    
    if (classified.type === 'object') {
      debugInfo.result = {
        type: 'object',
        objectId: classified.object.id,
        objectType: classified.object.type,
        method: 'elementFromPoint-closest'
      };
      console.log('[HitTest Debug]', debugInfo);
      return {
        type: 'object',
        object: classified.object,
        element: classified.element
      };
    }
    
    // Log skipped frozen image
    if (classified.skippedFrozen) {
      console.log('[HitTest Debug] Skipping frozen image in elementFromPoint:', classified.skippedFrozen);
    }

    // 2. Fallback to geometric hit-test via Registry
    const geometricResult = this._geometricHitTest(x, y, debugInfo);
    
    if (geometricResult) {
      const selected = geometricResult;
      debugInfo.result = {
        type: 'object',
        objectId: selected.obj.id,
        objectType: selected.obj.type,
        totalCandidates: 1,
        selectedZIndex: selected.obj.zIndex,
        method: 'geometric'
      };
      const selectedDomZ = selected.container ? parseInt(window.getComputedStyle(selected.container).zIndex) || 0 : 0;
      const selectedRegZ = selected.obj.zIndex !== undefined ? selected.obj.zIndex : 0;
      console.log('[HitTest] Selected object after sort:', {
        id: selected.obj.id.slice(-6),
        type: selected.obj.type,
        zIndexRegistry: selectedRegZ,
        zIndexDOM: selectedDomZ,
        sync: selectedRegZ === selectedDomZ ? '✓' : '✗'
      });
      if (selectedRegZ !== selectedDomZ) {
        console.warn(`[HitTest] SELECTED OBJECT SYNC MISMATCH: ${selected.obj.id.slice(-6)} Registry z-index=${selectedRegZ} but DOM z-index=${selectedDomZ}`);
      }
      console.log('[HitTest Debug]', debugInfo);
      return {
        type: 'object',
        object: selected.obj,
        element: selected.container
      };
    }

    // 3. Canvas - if nothing is found
    debugInfo.result = {
      type: 'canvas',
      reason: 'no_candidates'
    };
    console.log('[HitTest Debug]', debugInfo);
    return { type: 'canvas' };
  }
  /**
   * Check if element is a UI element (panels, controls, etc.)
   * @param {HTMLElement} element - DOM element to check
   * @returns {boolean} - true if element is UI
   * Requirements: 4.3
   */
  _isUIElement(element) {
    if (!element) return false;
    
    // Check for UI panels and controls (built-in)
    if (element.closest('#ui-left') || 
        element.closest('#ui-right') || 
        element.closest('#ui-top') || 
        element.closest('#ui-bottom') || 
        element.closest('.wbe-text-styling-panel') || 
        element.closest('.wbe-image-control-panel') || 
        element.closest('.wbe-color-subpanel') || 
        element.closest('.wbe-rotation-subpanel') || 
        element.closest('.wbe-image-resize-handle') || 
        element.closest('.wbe-mass-selection-box')) {
      return true;
    }
    
    // Check for Foundry application windows and dialogs
    // Note: Foundry uses both .app AND .application classes for different windows
    if (element.closest('.app') || 
        element.closest('.application') ||  // form-based windows like SceneConfig
        element.closest('.sheet') ||         // character sheets, item sheets, etc.
        element.closest('.window-app') || 
        element.closest('.dialog') || 
        element.closest('.filepicker') ||
        element.closest('.notification') ||
        element.closest('#context-menu') ||
        element.closest('.context-menu')) {
      return true;
    }
    
    // Check for WBE help modal and other WBE modals
    if (element.closest('#wbe-help-modal') ||
        element.closest('.wbe-modal')) {
      return true;
    }
    
    // Check for registered UI selectors (extensibility API)
    for (const selector of Whiteboard.getUISelectors()) {
      if (element.closest(selector)) {
        return true;
      }
    }
    
    // Check for editable elements (contentEditable, inputs)
    // CRITICAL: Only return true if element is ACTIVELY being edited
    const isActivelyEditing = element.isContentEditable || 
      element.getAttribute('contenteditable') === 'true' ||
      element.closest('[contenteditable="true"]');
    if (isActivelyEditing || element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
      return true;
    }
    
    return false;
  }

  /**
   * Get handle info from element (crop or scale handle)
   * @param {HTMLElement} element - DOM element to check
   * @returns {Object|null} - { type: 'crop'|'scale', handleType: string, handleElement: HTMLElement } or null
   * Requirements: 4.2
   */
  _getHandleInfo(element) {
    if (!element) return null;
    
    // Check for crop handles (rect and circle) - higher priority
    const cropHandle = element.closest('.wbe-crop-handle-top, .wbe-crop-handle-right, .wbe-crop-handle-bottom, .wbe-crop-handle-left, .wbe-crop-handle-circle-resize');
    if (cropHandle) {
      const handleType = cropHandle.dataset.handleType || 
        (cropHandle.classList.contains('wbe-crop-handle-circle-resize') ? 'crop-circle-resize' : 
         cropHandle.classList.contains('wbe-crop-handle-top') ? 'crop-rect-top' :
         cropHandle.classList.contains('wbe-crop-handle-right') ? 'crop-rect-right' :
         cropHandle.classList.contains('wbe-crop-handle-bottom') ? 'crop-rect-bottom' :
         cropHandle.classList.contains('wbe-crop-handle-left') ? 'crop-rect-left' : 'crop');
      return {
        type: 'crop',
        handleType: handleType,
        handleElement: cropHandle
      };
    }
    
    // Check for stretch handles (SVG overlay squares for width/height resize)
    // Note: For SVG elements, check classList directly since closest() may not work reliably
    const stretchHandle = element.classList?.contains('wbe-stretch-handle') ? element : element.closest?.('.wbe-stretch-handle');
    if (stretchHandle) {
      const direction = stretchHandle.getAttribute('data-stretch-direction');
      return {
        type: 'stretch',
        handleType: 'stretch',
        stretchDirection: direction, // 'left', 'right', 'top', 'bottom'
        handleElement: stretchHandle,
        isSvgOverlay: true
      };
    }
    
    // Check for scale handles (SVG overlay or DOM handles)
    // IMPORTANT: Check after stretch handles since stretch handles also have wbe-selection-overlay-handle class
    // Note: For SVG elements, check classList directly since closest() may not work reliably
    const scaleHandle = element.classList?.contains('wbe-scale-handle') ? element : 
                        (element.closest?.('.wbe-scale-handle') || element.closest?.('.wbe-image-resize-handle'));
    if (scaleHandle) {
      return {
        type: 'scale',
        handleType: 'scale',
        handleElement: scaleHandle,
        isSvgOverlay: scaleHandle.classList?.contains('wbe-scale-handle')
      };
    }
    
    return null;
  }

  /**
   * Classify hit result from elementFromPoint - pure function without side effects
   * @param {number} x - screen X coordinate
   * @param {number} y - screen Y coordinate
   * @returns {Object} - HitResult { type: 'ui'|'handle'|'object'|'none', ... }
   * Requirements: 4.1
   */
  _classifyHit(x, y) {
    const element = document.elementFromPoint(x, y);
    if (!element) {
      return { type: 'none' };
    }
    
    // 1. Check for handles first (handles are part of objects, not separate UI)
    const handleInfo = this._getHandleInfo(element);
    if (handleInfo) {
      // For crop handles - find container
      if (handleInfo.type === 'crop') {
        const container = handleInfo.handleElement.closest('.wbe-image-container');
        if (container) {
          const obj = this.registry.get(container.id);
          if (obj && obj.type === 'image') {
            return {
              type: 'handle',
              handleType: handleInfo.handleType,
              handleElement: handleInfo.handleElement,
              object: obj,
              element: container
            };
          }
        }
      }
      
      // For scale handles
      if (handleInfo.type === 'scale') {
        // SVG overlay handle - get object from layer's selection state
        if (handleInfo.isSvgOverlay) {
          const selectedId = this.layer?._selectionOverlaySelectedId;
          if (selectedId) {
            const obj = this.registry.get(selectedId);
            if (obj) {
              const container = this.layer?.getObjectContainer(selectedId);
              return {
                type: 'handle',
                handleType: 'scale',
                object: obj,
                element: container
              };
            }
          }
        }
        
        // DOM handles - find container
        const container = handleInfo.handleElement.closest('.wbe-text-container') || 
                          handleInfo.handleElement.closest('.wbe-image-container');
        if (container) {
          const obj = this.registry.get(container.id);
          if (obj) {
            return {
              type: 'handle',
              handleType: 'scale',
              object: obj,
              element: container
            };
          }
        }
      }
      
      // For stretch handles (width/height resize)
      if (handleInfo.type === 'stretch') {
        const selectedId = this.layer?._selectionOverlaySelectedId;
        if (selectedId) {
          const obj = this.registry.get(selectedId);
          if (obj) {
            const container = this.layer?.getObjectContainer(selectedId);
            return {
              type: 'handle',
              handleType: 'stretch',
              stretchDirection: handleInfo.stretchDirection,
              object: obj,
              element: container
            };
          }
        }
      }
    }
    
    // 2. Check for UI elements
    if (this._isUIElement(element)) {
      return { type: 'ui' };
    }
    
    // 3. Check for whiteboard objects via closest container
    // Includes built-in types (text, image) and custom types (card, etc.)
    const container = element.closest(Whiteboard.getAllContainerSelectors());
    if (container) {
      const obj = this.registry.get(container.id);
      if (obj) {
        // Skip frozen images
        if (obj.type === 'image' && obj.frozen) {
          return { type: 'none', skippedFrozen: obj.id };
        }
        
        // Check if text is being edited
        if (obj.canEdit && obj.canEdit() && this.editingId === obj.id) {
          return { type: 'ui', reason: 'editing' };
        }
        
        return {
          type: 'object',
          object: obj,
          element: container
        };
      }
    }
    
    return { type: 'none', element: element };
  }

  /**
   * Geometric hit-test via Registry - finds objects by coordinate intersection
   * Objects are sorted by z-index in descending order (highest z-index first)
   * @param {number} x - screen X coordinate
   * @param {number} y - screen Y coordinate
   * @param {Object} debugInfo - debug info object to populate
   * @returns {Object|null} - { object, container } or null
   * Requirements: 4.4
   */
  _geometricHitTest(x, y, debugInfo) {
    const allObjects = this.registry.getAll();
    debugInfo.registryCheck = {
      totalObjects: allObjects.length,
      objectIds: allObjects.map(o => o.id),
      candidates: []
    };
    
    const candidates = [];
    
    allObjects.forEach(obj => {
      // Skip frozen images
      if (obj.type === 'image' && obj.frozen) {
        debugInfo.registryCheck.candidates.push({ id: obj.id, status: 'frozen' });
        return;
      }
      
      if (!this.layer) {
        debugInfo.registryCheck.candidates.push({ id: obj.id, status: 'no_layer' });
        return;
      }
      
      const container = this.layer.getObjectContainer(obj.id);
      if (!container) {
        debugInfo.registryCheck.candidates.push({ id: obj.id, status: 'no_container' });
        return;
      }
      
      if (container.offsetParent === null) {
        debugInfo.registryCheck.candidates.push({ id: obj.id, status: 'invisible' });
        return;
      }
      
      // Polymorphic call: get element for hit-testing
      let rect;
      let rectSource = 'unknown';
      const hitTestElement = obj.getElementForHitTest(this.layer);
      if (hitTestElement) {
        rect = hitTestElement.getBoundingClientRect();
        rectSource = hitTestElement.classList.contains('wbe-image-click-target') ? 'image-click-target' :
                     hitTestElement.classList.contains('wbe-canvas-text') ? 'text-element' : 'container';
      } else {
        rect = container.getBoundingClientRect();
        rectSource = 'container';
      }
      
      const isInside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      debugInfo.registryCheck.candidates.push({
        id: obj.id,
        type: obj.type,
        rectSource,
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        point: { x, y },
        isInside
      });
      
      if (isInside) {
        candidates.push({ obj, container });
      }
    });
    
    if (candidates.length === 0) {
      return null;
    }
    
    // Sort by z-index descending (higher z-index = on top)
    // SSOT: Read zIndex from model, not DOM
    const candidatesInfo = candidates.map(c => {
      const domZ = c.container ? parseInt(window.getComputedStyle(c.container).zIndex) || 0 : 0;
      const regZ = c.obj.zIndex !== undefined ? c.obj.zIndex : 0;
      return {
        id: c.obj.id.slice(-6),
        type: c.obj.type,
        zIndexRegistry: regZ,
        zIndexDOM: domZ,
        sync: regZ === domZ ? '✓' : '✗',
        mismatch: regZ !== domZ ? `MISMATCH: Registry=${regZ} vs DOM=${domZ}` : null
      };
    });
    console.log('[HitTest] Found candidates before sort:', JSON.stringify(candidatesInfo, null, 2));
    
    const mismatches = candidatesInfo.filter(c => c.mismatch);
    if (mismatches.length > 0) {
      console.warn('[HitTest] Z-INDEX SYNC MISMATCH DETECTED:', mismatches.map(m => `${m.id}: ${m.mismatch}`).join(', '));
    }
    
    candidates.sort((a, b) => {
      const zA = a.obj.zIndex !== undefined ? a.obj.zIndex : 0;
      const zB = b.obj.zIndex !== undefined ? b.obj.zIndex : 0;
      const result = zB - zA;
      
      const domZA = a.container ? parseInt(window.getComputedStyle(a.container).zIndex) || 0 : 0;
      const domZB = b.container ? parseInt(window.getComputedStyle(b.container).zIndex) || 0 : 0;
      console.log(`[HitTest] Sorting: ${a.obj.id.slice(-6)} (Registry: z=${zA}, DOM: z=${domZA}) vs ${b.obj.id.slice(-6)} (Registry: z=${zB}, DOM: z=${domZB}) => ${result > 0 ? 'B first' : result < 0 ? 'A first' : 'equal'}`);
      if (zA !== domZA || zB !== domZB) {
        console.warn(`[HitTest] Sorting uses Registry z-index, but DOM differs: ${a.obj.id.slice(-6)} (Reg=${zA} vs DOM=${domZA}), ${b.obj.id.slice(-6)} (Reg=${zB} vs DOM=${domZB})`);
      }
      return result;
    });
    
    return candidates[0];
  }

  _startDrag(id, e) {
    // Authoritative lock: never drag an object locked by another user.
    if (this.socketController?.lockManager?.isLockedByOther(id)) return;
    const obj = this.registry.get(id);
    if (obj) {
      // Not-movable objects (getCapabilities().movable === false) refuse drag but stay
      // selectable/clickable - selection already happened before this call.
      if (obj.getCapabilities?.().movable === false) return;

      // Hide styling panel during drag (standardized for all object types)
      this._hideAllPanels();

      // NOTE: Selection overlay stays visible during drag (rounded coordinates prevent jittering)

      // Layer now checks drag state via interactionManager.isDragging(id)
      // No need to call setDragState() anymore

      // Disable Foundry mass-select controls during drag
      FoundryAPIAdapter.disableMassSelect();

      const scale = getCanvasScale();

      // Save current text width from DOM to prevent browser from auto-changing it during drag
      // Polymorphic approach: only texts have textWidth, so check via canEdit
      // CRITICAL: Only save width if object has EXPLICIT textWidth set
      // If textWidth is null (auto-width), we should NOT force a fixed width after drag
      let savedTextWidth = null;
      let hadExplicitTextWidth = false;
      if (obj.canEdit && obj.canEdit()) {
        // Check if object has explicit textWidth in model
        hadExplicitTextWidth = obj.textWidth && obj.textWidth > 0;
        if (hadExplicitTextWidth) {
        const textElement = this.layer?.getTextElement(id);
        if (textElement) {
          // Save actual DOM width to preserve it during drag
          savedTextWidth = textElement.offsetWidth;
          }
        }
      }
      this.dragState = {
        id: id,
        startX: e.clientX,
        startY: e.clientY,
        objStartX: obj.x,
        objStartY: obj.y,
        scale: scale,
        savedTextWidth: savedTextWidth, // Only set if had explicit width
        hadExplicitTextWidth: hadExplicitTextWidth // Flag to track if width was explicit
      };
    }
  }
  _updateDrag(e) {
    const {
      id,
      startX,
      startY,
      objStartX,
      objStartY,
      scale
    } = this.dragState;
    // Convert screen delta to world delta
    const sensitivity = InteractionManager.DRAG_SENSITIVITY;
    const dx = (e.clientX - startX) / scale * sensitivity;
    const dy = (e.clientY - startY) / scale * sensitivity;
    const newX = objStartX + dx;
    const newY = objStartY + dy;

    // OPTIMIZATION: Update DOM directly during drag (no Registry update)
    // Registry will be updated once in _endDrag() with final position
    // This prevents 20+ Registry updates per drag operation
    if (this.layer) {
      this.layer._updateDOMDuringDrag(id, newX, newY);
      // Update selection overlay position during drag
      this.layer.updateSelectionOverlay();
    } else {
      // Fallback: if layer is not available, use Registry update
      console.warn('[InteractionManager] Layer not available, falling back to Registry update during drag');
    this.registry.update(id, {
      x: newX,
      y: newY
    }, 'local');
    }

    // Save position in dragState for final update
    this.dragState.currentX = newX;
    this.dragState.currentY = newY;
  }
  _endDrag() {
    const wasDraggingId = this.dragState?.id;
    const {
      currentX,
      currentY,
      savedTextWidth
    } = this.dragState;

    // CRITICAL: Clear dragState BEFORE updating Registry
    // This ensures isDragging() returns false when _updateObjectElement is called
    // Handle visibility depends on isDragging() check in _updateObjectElement
    this.dragState = null;

    // Reset cursor after drag (unified for all object types)
    this.layer?.applyBoardCursor('');

    // Enable Foundry mass-select controls after drag ends
    FoundryAPIAdapter.enableMassSelect();

    // Update Registry with final position and preserved textWidth
    // CRITICAL: Save textWidth if it was preserved during drag to prevent width jumping
    // Round position to prevent subpixel values in DB
    const updateData = {};
    if (currentX !== undefined && currentY !== undefined) {
      updateData.x = Math.round(currentX);
      updateData.y = Math.round(currentY);
    }
    // Preserve textWidth if it was saved during drag (prevents width jumping after drag)
    // CRITICAL: Only update textWidth if object ALREADY HAD explicit textWidth set
    // If textWidth was null (auto-width), keep it null - don't force a fixed width
    if (wasDraggingId && savedTextWidth !== null && savedTextWidth !== undefined) {
      const obj = this.registry.get(wasDraggingId);
      // Polymorphic approach: only texts have textWidth, so check via canEdit
      if (obj && obj.canEdit && obj.canEdit()) {
        // ONLY update if object had explicit textWidth AND saved width differs
        // Do NOT set textWidth if it was null (auto-width mode)
        if (obj.textWidth && obj.textWidth > 0 && Math.abs(obj.textWidth - savedTextWidth) > 1) {
          updateData.textWidth = savedTextWidth;
        }
      }
    }
    if (wasDraggingId && Object.keys(updateData).length > 0) {
      this.registry.update(wasDraggingId, updateData, 'local');
    }

    // Layer now checks drag state via interactionManager.isDragging(id)
    // Trigger update to restore handle visibility and position
    // CRITICAL: dragState is already null, so isDragging() will return false
    // This ensures handle is shown when object is selected
    if (wasDraggingId) {
      const obj = this.registry.get(wasDraggingId);
      if (obj && obj.selected) {
        this.registry.update(wasDraggingId, {
          selected: true
        }, 'local');
      }
    }

    // Show styling panel after drag if object is still selected (standardized for all object types)
    if (wasDraggingId && this.selectedId === wasDraggingId) {
      const obj = this.registry.get(wasDraggingId);
      if (obj) {
        requestAnimationFrame(() => {
          if (this.selectedId === wasDraggingId) {
            const selectedObj = this.registry.get(wasDraggingId);
            if (selectedObj) {
              this._showPanelForObject(selectedObj);
            }
          }
        });
      }
    }
  }

  // --- Pan/Zoom Support (Foundry Integration) ---

  _startPan(e) {
    if (!canvas?.stage) return;

    // Hide all panels during pan (single selection OR mass selection)
    if (this.selectedId || this.massSelection?.selectedIds.size > 0) {
      this._hideAllPanels();
    }

    // Temporarily disable pointer events on our objects to allow Foundry to see 'through' them
    this._setPointerEvents(false);

    // Track Pan Start
    const canvasScale = getCanvasScale();
    this.panState = {
      startX: e.clientX,
      startY: e.clientY,
      pivotX: canvas.stage.pivot.x,
      pivotY: canvas.stage.pivot.y,
      scaleX: canvasScale,
      scaleY: canvasScale
    };
  }
  _updatePan(e) {
    if (!this.panState) return;
    const {
      startX,
      startY,
      pivotX,
      pivotY,
      scaleX,
      scaleY
    } = this.panState;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    // Threshold to avoid jitter
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
    canvas.pan({
      x: pivotX - dx / scaleX,
      y: pivotY - dy / scaleY
    });
  }
  _endPan() {
    this.panState = null;
    // Restore pointer events
    this._setPointerEvents(true);

    // Show panel after pan if object(s) still selected
    if (this.selectedId) {
      // Single selection - show object panel
      const obj = this.registry.get(this.selectedId);
      if (obj) {
        requestAnimationFrame(() => {
          if (this.selectedId) {
            const selectedObj = this.registry.get(this.selectedId);
            if (selectedObj) {
              this._showPanelForObject(selectedObj);
            }
          }
        });
      }
    } else if (this.massSelection?.selectedIds.size >= 2) {
      // Mass selection - show mass selection panel
      requestAnimationFrame(() => {
        if (this.massSelection?.selectedIds.size >= 2) {
          this.massSelection.panel?.show();
        }
      });
    }
  }
  _startWidthResize(id, e) {
    const textElement = this.layer?.getTextElement(id);
    if (!textElement) return;

    // Hide styling panel during resize
    this._hideAllPanels();

    // Disable Foundry mass-select controls during resize
    FoundryAPIAdapter.disableMassSelect();
    
    // Save canvas zoom for delta normalization
    const canvasZoom = getCanvasScale();
    
    // Cache min-content width (longest word) at start to prevent position drift
    const container = this.layer?.getObjectContainer(id);
    let minContentWidth = 100; // Default minimum
    if (container && this.layer) {
      const textSpan = container.querySelector('.wbe-text-background-span');
      if (textSpan) {
        minContentWidth = this.layer._getTextMinContentWidth(textSpan);
      }
    }
    
    this.widthResizeState = {
      id,
      startX: e.clientX,
      startWidth: textElement.offsetWidth,
      canvasZoom,
      minContentWidth
    };

    // Change cursor (on board to override any other cursor logic)
    this.layer?.applyBoardCursor('ew-resize');
  }
  _updateWidthResize(e) {
    if (!this.widthResizeState) return;
    const {
      id,
      startX,
      startWidth,
      canvasZoom,
      minContentWidth
    } = this.widthResizeState;
    if (!this.layer) return;
    const obj = this.registry.get(id);
    if (!obj) return;

    // Keep cursor as ew-resize during resize (on board to override any other cursor logic)
    this.layer.applyBoardCursor('ew-resize');
    // CRITICAL: Normalize deltaX by canvas zoom for consistent behavior at any zoom level
    const deltaX = (e.clientX - startX) / canvasZoom;
    // Use cached minContentWidth as minimum (width of longest word)
    const newWidth = Math.max(minContentWidth, startWidth + deltaX);

    // OPTIMIZATION: Update DOM directly during width resize (no Registry update)
    // This prevents jitter from multiple Registry updates and conflicts with _updateObjectElement
    // Registry will be updated once in _endWidthResize with final value
    const objScale = obj.scale ?? 1;
    if (this.layer) {
      this.layer._updateDOMDuringStretch(
        id,
        undefined, // newX - not changing position during width resize
        newWidth,
        undefined, // newY - not changing position during width resize
        undefined, // newHeight - not changing height
        true, // isText - width resize is only for texts
        objScale
      );
      // NOTE: Overlay is updated directly in _updateDOMDuringStretch, no need to call updateSelectionOverlay
    }

    // Store in widthResizeState for final update
    this.widthResizeState.currentWidth = newWidth;
  }
  _endWidthResize() {
    if (!this.widthResizeState) return;
    const {
      id,
      currentWidth
    } = this.widthResizeState;

    // CRITICAL: Clear resizeState BEFORE updating Registry
    // This ensures canUpdateStyles() returns true when _updateObjectElement is called
    this.widthResizeState = null;

    // Enable Foundry mass-select controls after resize ends
    FoundryAPIAdapter.enableMassSelect();

    // Update Registry once with final width
    if (currentWidth !== undefined) {
      this.registry.update(id, {
        textWidth: currentWidth,
        textWidthMode: 'fixed' // a width set by hand is kept; content wraps inside it
      }, 'local');
    }

    // Reset cursor (was set on board in _startWidthResize)
    this.layer?.applyBoardCursor('');

    // Show panel if text is still selected
    if (this.selectedId === id) {
      const obj = this.registry.get(id);
      // Show panel after width resize (standardized for all object types)
      if (obj) {
        requestAnimationFrame(() => {
          if (this.selectedId === id) {
            const selectedObj = this.registry.get(id);
            if (selectedObj) {
              this._showPanelForObject(selectedObj);
            }
          }
        });
      }
    }
  }
  // ========== STRETCH RESIZE (width/height) ==========
  
  /**
   * Start stretch resize operation
   * @param {string} id - Object ID
   * @param {string} direction - 'left', 'right', 'top', 'bottom'
   * @param {MouseEvent} e - Mouse event
   */
  _startStretchResize(id, direction, e) {
    const obj = this.registry.get(id);
    if (!obj) return;
    
    const caps = obj.getCapabilities?.() || {};
    const isHorizontal = direction === 'left' || direction === 'right';
    const isVertical = direction === 'top' || direction === 'bottom';
    
    if (isHorizontal && !caps.stretchX) return;
    if (isVertical && !caps.stretchY) return;
    
    // Frozen objects cannot be resized
    if (obj.isFrozen?.()) return;
    
    // Hide panels during resize
    this._hideAllPanels();
    
    // Disable Foundry mass-select controls
    FoundryAPIAdapter.disableMassSelect();
    
    const canvasZoom = getCanvasScale();
    const objScale = obj.scale ?? 1;
    
    // Get current dimensions
    // For texts: use textWidth (base width before scale transform)
    // For shapes: use width/height directly
    const container = this.layer?.getObjectContainer(id);
    const isText = obj.type === 'text';
    const currentWidth = isText 
      ? (obj.textWidth ?? safeParseFloat(container?.style.width, 100))
      : (obj.width ?? safeParseFloat(container?.style.width, 100));
    const currentHeight = obj.height ?? safeParseFloat(container?.style.height, 100);
    
    // For texts: cache min-content width (longest word) at start
    // This prevents position drift when width is clamped during resize
    let minContentWidth = 20; // Default MIN_SIZE for shapes
    if (isText && container) {
      const textSpan = container.querySelector('.wbe-text-background-span');
      if (textSpan && this.layer) {
        minContentWidth = this.layer._getTextMinContentWidth(textSpan);
      }
    }
    
    this.stretchResizeState = {
      id,
      direction,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: currentWidth,
      startHeight: currentHeight,
      startObjX: obj.x,
      startObjY: obj.y,
      canvasZoom,
      objScale,  // Store object scale for delta calculation
      isText,    // Store type for update logic
      minContentWidth  // Cached min width for texts
    };
    
    // Set cursor
    const cursor = isHorizontal ? 'ew-resize' : 'ns-resize';
    this.layer?.applyBoardCursor(cursor);
  }
  
  /**
   * Update stretch resize during drag
   * @param {MouseEvent} e - Mouse event
   */
  _updateStretchResize(e) {
    if (!this.stretchResizeState) return;
    
    const { id, direction, startX, startY, startWidth, startHeight, startObjX, startObjY, canvasZoom, objScale, isText, minContentWidth } = this.stretchResizeState;
    const obj = this.registry.get(id);
    if (!obj) return;
    
    // Calculate delta in world coordinates
    // Both texts and shapes use scale - divide by objScale because width/textWidth is base size
    // Mouse delta is in visual coordinates, but base dimensions are before scale
    let visualDeltaX = (e.clientX - startX) / canvasZoom;
    let visualDeltaY = (e.clientY - startY) / canvasZoom;
    
    // Apply snap offset from AlignmentGuides (if available)
    const snapOffset = this.stretchResizeState._snapOffset || 0;
    if (snapOffset !== 0) {
      if (direction === 'right' || direction === 'left') {
        visualDeltaX += snapOffset;
      } else {
        visualDeltaY += snapOffset;
      }
    }
    
    const deltaX = visualDeltaX / objScale;
    const deltaY = visualDeltaY / objScale;
    
    const updates = {};
    const MIN_SIZE = 20;
    
    switch (direction) {
      case 'right':
        // Increase width (visually left edge stays fixed)
        // For texts: use cached minContentWidth instead of MIN_SIZE
        const minWidthRight = isText ? minContentWidth : MIN_SIZE;
        const newWidthRight = Math.max(minWidthRight, startWidth + deltaX);
        if (isText) {
          updates.textWidth = newWidthRight;
          // CRITICAL: Text uses transform-origin: center with scale
          // Formula: xCompensation = deltaCenter * (scale - 1)
          const deltaCenterRight = (newWidthRight - startWidth) / 2;
          updates.x = startObjX + deltaCenterRight * (objScale - 1);
        } else {
          // Shapes also use transform-origin: center
          updates.width = newWidthRight;
          const deltaCenterRightShape = (newWidthRight - startWidth) / 2;
          updates.x = startObjX + deltaCenterRightShape * (objScale - 1);
        }
        break;
        
      case 'left':
        // Decrease width from left (visually right edge stays fixed)
        // For texts: use cached minContentWidth instead of MIN_SIZE
        const minWidthLeft = isText ? minContentWidth : MIN_SIZE;
        const newWidthLeft = Math.max(minWidthLeft, startWidth - deltaX);
        if (isText) {
          updates.textWidth = newWidthLeft;
          const deltaCenterLeft = (newWidthLeft - startWidth) / 2;
          const centerCompensation = deltaCenterLeft * (objScale - 1);
          const visualDeltaX = (e.clientX - startX) / canvasZoom;
          updates.x = startObjX + centerCompensation + visualDeltaX;
        } else {
          // Shapes: same compensation + visual delta
          updates.width = newWidthLeft;
          const deltaCenterLeftShape = (newWidthLeft - startWidth) / 2;
          const centerCompShape = deltaCenterLeftShape * (objScale - 1);
          const visualDeltaXShape = (e.clientX - startX) / canvasZoom;
          updates.x = startObjX + centerCompShape + visualDeltaXShape;
        }
        break;
        
      case 'bottom':
        // Increase height (visually top edge stays fixed)
        const newHeightBottom = Math.max(MIN_SIZE, startHeight + deltaY);
        updates.height = newHeightBottom;
        // Shapes use transform-origin: center - compensate Y
        const deltaCenterBottom = (newHeightBottom - startHeight) / 2;
        updates.y = startObjY + deltaCenterBottom * (objScale - 1);
        break;
        
      case 'top':
        // Decrease height from top (visually bottom edge stays fixed)
        const newHeightTop = Math.max(MIN_SIZE, startHeight - deltaY);
        updates.height = newHeightTop;
        const deltaCenterTop = (newHeightTop - startHeight) / 2;
        const centerCompTop = deltaCenterTop * (objScale - 1);
        const visualDeltaYTop = (e.clientY - startY) / canvasZoom;
        updates.y = startObjY + centerCompTop + visualDeltaYTop;
        break;
    }
    
    // OPTIMIZATION: Update DOM directly during stretch (no Registry update)
    // This prevents jitter from multiple Registry updates
    // Registry will be updated once in _endStretchResize with final values
    const effectiveWidth = isText ? updates.textWidth : updates.width;
    const effectiveHeight = updates.height;
    
    if (this.layer) {
      this.layer._updateDOMDuringStretch(
        id,
        updates.x,
        effectiveWidth,
        updates.y,
        effectiveHeight,
        isText,
        objScale  // Pass scale for overlay calculation
      );
      // NOTE: Overlay is updated directly in _updateDOMDuringStretch, no need to call updateSelectionOverlay
    }
    
    // Store current values for final update
    this.stretchResizeState.currentWidth = effectiveWidth ?? startWidth;
    this.stretchResizeState.currentHeight = effectiveHeight ?? startHeight;
    this.stretchResizeState.currentX = updates.x ?? startObjX;
    this.stretchResizeState.currentY = updates.y ?? startObjY;
  }
  
  /**
   * End stretch resize operation
   */
  _endStretchResize() {
    if (!this.stretchResizeState) return;
    
    const { id, currentWidth, currentHeight, currentX, currentY } = this.stretchResizeState;
    
    // Clear state BEFORE updating Registry
    this.stretchResizeState = null;
    
    // Enable Foundry mass-select controls
    FoundryAPIAdapter.enableMassSelect();
    
    // Final update to Registry
    const obj = this.registry.get(id);
    const isText = obj?.type === 'text';
    
    const updates = {};
    // For texts: use textWidth, not width
    if (currentWidth !== undefined) {
      if (isText) {
        updates.textWidth = currentWidth;
        updates.textWidthMode = 'fixed'; // a width set by hand is kept; content wraps inside it
      } else {
        updates.width = currentWidth;
      }
    }
    if (currentHeight !== undefined) updates.height = currentHeight;
    if (currentX !== undefined) updates.x = currentX;
    if (currentY !== undefined) updates.y = currentY;
    
    if (Object.keys(updates).length > 0) {
      this.registry.update(id, updates, 'local');
    }

    // The drag preview sized a text's container in px (_updateDOMDuringStretch). A text
    // container sizes to its text element (`width: max-content`, as rendered), so give that back;
    // otherwise later font or width changes leave the container, and the selection frame, stale.
    if (isText) {
      const container = document.getElementById(id);
      if (container) {
        container.style.width = 'max-content';
        container.style.height = '';
      }
    }

    // Update selection overlay with final dimensions
    this.layer?.updateSelectionOverlay();

    // Reset cursor
    this.layer?.applyBoardCursor('');

    // Show panel if object is still selected
    if (this.selectedId === id) {
      const selectedObj = this.registry.get(id);
      if (selectedObj) {
        requestAnimationFrame(() => {
          if (this.selectedId === id) {
            this._showPanelForObject(selectedObj);
          }
        });
      }
    }
  }
  
  /**
   * Check if object is being stretch-resized
   * @param {string} id - Object ID
   * @returns {boolean}
   */
  isStretching(id) {
    return this.stretchResizeState?.id === id;
  }

  _startScaleResize(id, e) {
    const obj = this.registry.get(id);
    // DRY: unified scale handling for all objects (built-in + custom types)
    if (!obj) return;
    const capabilities = obj.getCapabilities?.() || {};
    if (!capabilities.scalable) return;

    // Not-movable objects refuse scale-resize too (it repositions via transform-origin).
    if (capabilities.movable === false) return;

    // Frozen images cannot be scaled
    if (obj.type === 'image' && obj.frozen) {
      return;
    }

    // Hide styling panel during resize (for all objects)
    this._hideAllPanels();

    // Disable Foundry mass-select controls during resize
    FoundryAPIAdapter.disableMassSelect();
    
    // For cropped images, save starting dims offset to keep container position stable
    const startScale = obj.scale !== undefined ? obj.scale : 1;
    const crop = obj.crop || { top: 0, right: 0, bottom: 0, left: 0 };
    
    // CRITICAL: Save canvas zoom to normalize delta during resize
    const canvasZoom = getCanvasScale();
    
    this.scaleResizeState = {
      id,
      startX: e.clientX,
      startScale,
      canvasZoom,
      // Save starting crop offsets to keep container position stable during resize
      startDimsLeft: crop.left * startScale,
      startDimsTop: crop.top * startScale
    };

    // A text resizes by its font from the visible top-left corner (openspec change
    // wbe-text-corner-font-size, design D2/D4/D5). The transform origin stays at the centre, so
    // rotation is untouched; the corner is kept by moving the container instead.
    if (obj.type === 'text') {
      const container = document.getElementById(id);
      const width = container?.offsetWidth || 0;
      const height = container?.offsetHeight || 0;
      const rotation = obj.rotation || 0;
      const anchor = visibleTopLeft({ x: obj.x, y: obj.y, width, height, scale: startScale, rotation });
      const visibleWidth = Math.max(1, width * startScale);
      // The handle sits a little outside the corner. Keep the grab point's offset from the right
      // edge (along the text's x axis), so there is no jump at grab and the handle stays under
      // the pointer: visible width = pointer distance from the anchor - grabOffset.
      const grabOffset = this._textAxisDistance(this._clientToBoard(e), anchor, rotation) - visibleWidth;
      this.scaleResizeState.text = {
        width,
        height,
        rotation,
        visibleWidth,
        anchor,
        grabOffset,
        effectiveFont: (obj.fontSize > 0 ? obj.fontSize : 16) * startScale,
        x: obj.x,
        y: obj.y
      };
    }

    // Change cursor
    this.layer?.applyBoardCursor('nwse-resize');
  }
  _updateScaleResize(e) {
    if (!this.scaleResizeState) return;
    const {
      id,
      startX,
      startScale,
      canvasZoom
    } = this.scaleResizeState;
    // Use different constants for texts and images due to different scaling mechanisms
    const obj = this.registry.get(id);
    if (!obj) return;

    if (this.scaleResizeState.text) {
      this._updateTextCornerResize(e, obj);
      return;
    }

    // Use text sensitivity for text, image sensitivity for everything else (images, cards, etc.)
    const baseSensitivity = obj.type === 'text' 
      ? InteractionManager.SCALE_SENSITIVITY_TEXT 
      : InteractionManager.SCALE_SENSITIVITY_IMAGE;
    
    // Adjust sensitivity by object size - smaller objects need higher sensitivity
    // to feel like they scale at the same visual speed as larger objects
    // Reference size: 500px (objects this size use base sensitivity)
    const objSize = Math.max(obj.width || 100, obj.height || 100) * startScale;
    const sizeAdjustment = 500 / Math.max(objSize, 50); // Clamp to avoid extreme values
    const sensitivity = baseSensitivity * Math.sqrt(sizeAdjustment); // sqrt for gentler adjustment
    
    // CRITICAL: Normalize deltaX by canvas zoom for consistent behavior at any zoom level
    const deltaX = (e.clientX - startX) / canvasZoom;
    // Multiplicative scaling: change is proportional to current scale
    // This makes scaling feel consistent regardless of object size
    const scaleFactor = 1 + deltaX * sensitivity;
    const newScale = startScale * scaleFactor;
    const clampedScale = Math.max(InteractionManager.MIN_SCALE, Math.min(InteractionManager.MAX_SCALE, newScale));

    // OPTIMIZATION: Update DOM directly during scale resize (no Registry update)
    // Registry will be updated once in _endScaleResize() with final scale
    // This prevents 20+ Registry updates per scale resize operation
    if (this.layer) {
      // Get current position from Registry
      const currentX = obj.x;
      const currentY = obj.y;
      // Pass startDims to keep container position stable for cropped images
      const { startDimsLeft, startDimsTop } = this.scaleResizeState;
      this.layer._updateDOMDuringScaleResize(id, obj, clampedScale, currentX, currentY, startDimsLeft, startDimsTop);
      // Update selection overlay position during scale resize (pass current scale since Registry not updated yet)
      this.layer.updateSelectionOverlay(clampedScale);
    } else {
      // Fallback: if layer is not available, use Registry update
      console.warn('[InteractionManager] Layer not available, falling back to Registry update during scale resize');
    this.registry.update(id, {
      scale: clampedScale
    }, 'local');
    }

    // Store in scaleResizeState for final update
    this.scaleResizeState.currentScale = clampedScale;
  }

  /**
   * Corner resize preview of a text (design D2/D4): the factor follows the pointer along the
   * text's x axis, is clamped so the font stays in [1, 1000], and the visible top-left corner
   * stays put. Only the DOM changes here; the registry is updated once at release.
   */
  _updateTextCornerResize(e, obj) {
    const state = this.scaleResizeState;
    const { width, height, rotation, anchor, visibleWidth, grabOffset, effectiveFont } = state.text;
    const distance = this._textAxisDistance(this._clientToBoard(e), anchor, rotation);
    const wanted = (distance - grabOffset) / visibleWidth;
    const factor = Math.max(MIN_FONT_SIZE / effectiveFont, Math.min(MAX_FONT_SIZE / effectiveFont, wanted));
    const scale = state.startScale * factor;
    const position = positionKeepingTopLeft(anchor, { width, height, scale, rotation });

    if (this.layer) {
      this.layer._updateDOMDuringScaleResize(state.id, obj, scale, position.x, position.y);
      this.layer.updateSelectionOverlay(scale);
    }
    state.currentScale = scale;
    state.text.x = position.x;
    state.text.y = position.y;
  }

  /** Board (layer) coordinates of a pointer event, as _createObjectAt converts them. */
  _clientToBoard(e) {
    const t = canvas.stage.worldTransform;
    const det = t.a * t.d - t.b * t.c;
    return {
      x: (t.d * (e.clientX - t.tx) - t.c * (e.clientY - t.ty)) / det,
      y: (t.a * (e.clientY - t.ty) - t.b * (e.clientX - t.tx)) / det
    };
  }

  /**
   * Release of a text's corner resize (design D2/D5): one registry update with the new font,
   * width and inline sizes (scaledTextChanges, which also folds in an old `scale`), and the
   * position that keeps the visible top-left corner where it was. `lastTextStyle` is untouched.
   * @param {object} obj  the text as it was during the drag
   * @param {number} factor  visible size at release over visible size at grab
   * @param {object} textResize  scaleResizeState.text
   */
  _commitTextCornerResize(obj, factor, textResize) {
    const scaled = this._scaledTextResize(obj, factor);
    if (!scaled) return;
    const position = positionKeepingTopLeft(textResize.anchor, { ...scaled.size, scale: 1, rotation: textResize.rotation });
    this.registry.update(obj.id, { ...scaled.changes, x: position.x, y: position.y }, 'local');
    this._settleScaledText(obj.id);
    this.layer?.updateSelectionOverlay();
  }

  /**
   * Font, width and markup changes that make a text `factor` times its visible size (with an old
   * `scale` folded in, scaledTextChanges), plus the unscaled container size it will have.
   * Shared by the corner resize and the group scale. Null when the text is not in the DOM.
   * @returns {{changes: object, size: {width: number, height: number}} | null}
   */
  _scaledTextResize(obj, factor) {
    const container = document.getElementById(obj.id);
    const textElement = this.layer?.getTextElement(obj.id);
    if (!container || !textElement) return null;

    // A text container sizes to its text (`width: max-content`, as rendered); a px width left by
    // an older drag would keep the old size after the font changes.
    container.style.width = 'max-content';
    container.style.height = '';

    const changes = scaledTextChanges(obj, factor, domTextMeasure(textElement, obj.lineHeight ?? 1.2));
    const size = this._measureTextContainer(container, textElement, { ...obj, ...changes }, changes.text);
    return { changes, size };
  }

  /**
   * Changes that turn a text saved with `scale` into the same-looking text at `scale` 1 (design
   * D6), position included: its visible top-left corner stays where it is, as in a corner resize.
   * For the panel, which then applies its own font change on top. Null when the text is not in
   * the DOM.
   */
  _scaledTextConversion(obj) {
    const container = document.getElementById(obj.id);
    if (!container) return null;
    const rotation = obj.rotation || 0;
    // Before _scaledTextResize, which may reset a stale px width of the container.
    const anchor = visibleTopLeft({
      x: obj.x, y: obj.y, width: container.offsetWidth, height: container.offsetHeight,
      scale: obj.scale, rotation
    });
    const scaled = this._scaledTextResize(obj, 1);
    if (!scaled) return null;
    const position = positionKeepingTopLeft(anchor, { ...scaled.size, scale: 1, rotation });
    return { ...scaled.changes, x: position.x, y: position.y };
  }

  /** After a text's resize is committed: drop the preview's scale transform, which an update
   * without a `scale` change does not touch, and put its rotation back. */
  _settleScaledText(id) {
    const container = document.getElementById(id);
    const updated = this.registry.get(id);
    if (container && updated) updated.applyScaleTransform(container, updated.scale ?? 1);
  }

  /**
   * Unscaled size the text's container will have with the given font, width and markup,
   * measured on an offscreen clone so the live element is not reflowed.
   */
  _measureTextContainer(container, textElement, next, html) {
    const clone = container.cloneNode(true);
    clone.removeAttribute('id');
    Object.assign(clone.style, { position: 'absolute', left: '-99999px', top: '0', visibility: 'hidden', transform: 'none' });
    const text = clone.querySelector('.wbe-canvas-text');
    if (text) {
      text.style.fontSize = `${next.fontSize}px`;
      applyTextWidthStyles(text, next);
      const span = text.querySelector('.wbe-text-background-span');
      if (span && html !== undefined) span.innerHTML = html;
    }
    // Inside the layer so layer-scoped CSS applies; offsetWidth ignores the layer transform.
    (container.parentNode || document.body).appendChild(clone);
    const size = { width: clone.offsetWidth, height: clone.offsetHeight };
    clone.remove();
    return size;
  }

  /** Signed distance from `anchor` to `point` along an x axis rotated by `rotation` degrees. */
  _textAxisDistance(point, anchor, rotation) {
    const rad = (rotation * Math.PI) / 180;
    return (point.x - anchor.x) * Math.cos(rad) + (point.y - anchor.y) * Math.sin(rad);
  }
  _endScaleResize() {
    if (!this.scaleResizeState) return;
    const {
      id,
      currentScale,
      startScale,
      text: textResize
    } = this.scaleResizeState;

    // 🔍 SCALE DEBUG: Log UI resize completion
    const obj = this.registry.get(id);
    const oldScale = obj?.scale;
    console.log(`[SCALE DEBUG] _endScaleResize: id=${id?.slice(-6)}, OLD scale=${oldScale}, NEW scale=${currentScale}`, {
      timestamp: Date.now(),
      oldScale,
      newScale: currentScale,
      source: 'UI-resize'
    });

    // CRITICAL: Clear resizeState BEFORE updating Registry
    // This ensures canUpdateStyles() returns true when _updateObjectElement is called
    this.scaleResizeState = null;

    // Enable Foundry mass-select controls
    FoundryAPIAdapter.enableMassSelect();

    // Preserve textWidth after scale resize to prevent width jumping
    // Get current textWidth from DOM if model doesn't have it set
    const updateData = {};
    let needsUpdate = false;

    if (textResize) {
      // A text commits its font and width, scale 1 (design D2/D5).
      if (currentScale !== undefined && obj) this._commitTextCornerResize(obj, currentScale / startScale, textResize);
    } else if (currentScale !== undefined) {
      // CRITICAL: Always update scale in Registry after resize
      // During resize, only DOM is updated (not Registry) for performance
      // So we MUST sync Registry with final scale here
      updateData.scale = currentScale;
      needsUpdate = true;
    }

    if (!textResize && currentScale !== undefined && this.layer) {
      // Polymorphic approach: only texts have textWidth, so check via canEdit
      if (obj && obj.canEdit && obj.canEdit()) {
        const textElement = this.layer.getTextElement(id);
        if (textElement && (!obj.textWidth || obj.textWidth <= 0)) {
          // Preserve current DOM width if model doesn't have explicit textWidth
          // This prevents width jumping after scale resize
          const currentWidth = textElement.offsetWidth;
          if (currentWidth > 0 && obj.textWidth !== currentWidth) {
            updateData.textWidth = currentWidth;
            needsUpdate = true;
          }
        }
      }
    }

    // Update Registry only if there are actual changes
    // This prevents redundant updates when scale didn't change during drag
    if (needsUpdate) {
      this.registry.update(id, updateData, 'local');
    }

    // Reset cursor
    this.layer?.applyBoardCursor('');

    // Show panel if text is still selected
    if (this.selectedId === id) {
      const obj = this.registry.get(id);
      // Show panel after scale resize (unified for all object types)
      if (obj) {
        requestAnimationFrame(() => {
          if (this.selectedId === id) {
            const selectedObj = this.registry.get(id);
            if (selectedObj) {
              this._showPanelForObject(selectedObj);
            }
          }
        });
      }
    }
  }
  _setPointerEvents(enabled) {
    // Use Layer method for mass operation - tools can track via find_referencing_symbols
    this.layer?.setAllObjectsPointerEvents(enabled);
  }

  /**
   * Show panel for object (universal method for all types) (universal method for all types)
   * DRY: DRY: extensible architecture - when adding a new type, just add the panel to this.panels - when adding a new type, just add the panel to this.panels this.panels
   */
  _showPanelForObject(obj) {
    if (!obj) return;
    const panel = this.panels[obj.type];
    if (panel) {
      panel.show(obj.id);
    } else {
      // Hide all panels if type is not supported
      this._hideAllPanels();
    }
  }

  /**
   * Hide all panels (universal method) (universal method)
   * DRY: one method for all panel types
   */
  _hideAllPanels() {
    // Hides all registered panels (text, image, massSelection, etc.)
    Object.values(this.panels).forEach(panel => {
      if (panel && typeof panel.hide === 'function') {
        panel.hide();
      }
    });
  }

  /**
   * Sync active panels after Registry updates object geometry.
   * @param {string} id - Updated object id
   * @param {Object|null} changes - Applied changes from Registry
   */
  handleRegistryObjectUpdate(id, changes = null) {
    const geometryKeys = ['x', 'y', 'scale', 'textWidth', 'baseWidth', 'baseHeight', 'crop', 'circleRadius', 'circleOffset', 'rotation'];
    const hasGeometryChange = !!changes && geometryKeys.some(key => key in changes);
    if (!hasGeometryChange) return;

    // Single-object panel reposition
    if (this.selectedId === id) {
      const obj = this.registry.get(id);
      if (obj) {
        const panel = this.panels[obj.type];
        if (panel?.updatePosition) {
          panel.updatePosition();
        }
      }
    }

    // Mass-selection panel reposition
    // (skipped while the group is being rotated: the rotation subpanel is open under the panel
    // and the panel must not slide away from the pointer between clicks)
    if (this.massSelection?.selectedIds?.has(id) && this.massSelection.selectedIds.size >= 2) {
      this.massSelection._updateBoundingBox(!!this.massSelection._suppressPanelReposition);
    }
  }

  _select(id) {
    const obj = this.registry.get(id);
    // Frozen objects cannot be selected
    if (obj && obj.isFrozen?.()) {
      return;
    }

    // Authoritative lock: a non-owner cannot select an object locked by someone else.
    if (this.socketController?.lockManager?.isLockedByOther(id)) {
      return;
    }

    // Clear mass selection when selecting single object
    if (this.massSelection && this.massSelection.selectedIds.size > 0) {
      this.massSelection.clear();
    }

    // // Finish editing if selecting another object
    if (this.editingId && this.editingId !== id) {
      this._endEditText(this.editingId);
    }
    if (this.selectedId && this.selectedId !== id) {
      // CRITICAL: Exit crop mode if previous object was cropping
      const prevObj = this.registry.get(this.selectedId);
      if (prevObj && prevObj.type === 'image' && prevObj.isCropping) {
        prevObj.exitCropMode(this.layer, this.registry, this.socketController).catch(err => {
          console.error('[InteractionManager] Error exiting crop mode on select:', err);
        });
      }
      
      this.registry.update(this.selectedId, {
        selected: false
      }, 'local');
    }
    this.selectedId = id;
    this.registry.update(id, {
      selected: true
    }, 'local');

    // Show selection overlay ABOVE all objects
    this.layer?.showSelectionOverlay(id);

    // // Show/hide styling panel based on object type (DRY: universal method)
    this._showPanelForObject(obj);
  }
  _deselect() {
    console.log(`[InteractionManager._deselect] Called, editingId: ${this.editingId}, selectedId: ${this.selectedId}, registry size: ${this.registry.getAll().length}`);
    
    // Clear mass selection
    if (this.massSelection) {
      this.massSelection.clear();
    }
    
    // Finish shape editing if any (polymorphic - shapes register themselves)
    if (this._editingObject?.finishEditing) {
      this._editingObject.finishEditing();
      this._editingObject = null;
    }
    
    // // Finish editing if any
    if (this.editingId) {
      console.log(`[InteractionManager._deselect] Calling _endEditText for ${this.editingId}`);
      this._endEditText(this.editingId);
      console.log(`[InteractionManager._deselect] After _endEditText, registry size: ${this.registry.getAll().length}`);
    }
    if (this.selectedId) {
      // Exit crop mode if image is in crop mode
      const selectedObj = this.registry.get(this.selectedId);
      if (selectedObj && selectedObj.type === 'image' && selectedObj.isCropping) {
        selectedObj.exitCropMode(this.layer, this.registry, this.socketController).catch(err => {
          console.error('[InteractionManager] Error exiting crop mode on deselect:', err);
        });
      }
      
      // Reset global cursor
      this.layer?.applyBoardCursor('');
      this.registry.update(this.selectedId, {
        selected: false
      }, 'local');
      this.selectedId = null;
      
      // Hide selection overlay
      this.layer?.hideSelectionOverlay();
    }
    this._hideAllPanels();
  }

  /**
   * * Creating a text object at the cursor position
   * DRY: * DRY: uses the universal method _createObjectAt _createObjectAt
   * KISS: * KISS: simple wrapper over the universal method
   * 
   * @param {number} screenX - X * @param {number} screenX - X coordinate in screen coordinates screen coordinates
   * @param {number} screenY - Y * @param {number} screenY - Y coordinate in screen coordinates screen coordinates
   * @param {boolean} autoEdit - * @param {boolean} autoEdit - Start editing immediately after creation
   * @returns {WhiteboardText} Created text object
   */
  _createTextAt(screenX, screenY, autoEdit = false) {
    // Use last text style for new text objects
    return this._createObjectAt('text', screenX, screenY, {
      text: "",
      autoEdit,
      ...this.lastTextStyle,
      textWidthMode: 'auto',
      ...this._newTextSize()  // Must be after lastTextStyle to override its size
    });
  }

  /**
   * Font size and scale of a new text (wbe-text-corner-font-size, design D7). On a zoomed-out
   * board the last used size is divided by the zoom so the text looks that size on screen; at
   * zoom 1 or more it keeps the last used size. Always `scale` 1; `lastTextStyle` is not changed.
   */
  _newTextSize() {
    const canvasScale = canvas?.stage?.scale?.x || 1;
    const lastSize = this.lastTextStyle?.fontSize || DEFAULT_FONT_SIZE;
    return { fontSize: newTextFontSize(lastSize, canvasScale), scale: 1 };
  }

  /**
   * Create text at screen center (for toolbar button)
   * Creates text with placeholder, selects it, deselects everything else
   */
  _createTextAtScreenCenter() {
    // Deselect current selection
    if (this.selectedId) {
      this.registry.update(this.selectedId, { selected: false }, 'local');
      this.selectedId = null;
    }
    this.massSelection?.clear();
    
    // Screen center (same positioning as fate-card)
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 2;
    
    // Create text with placeholder
    const obj = this._createObjectAt('text', centerX, centerY, {
      text: "Double click to edit",
      ...this.lastTextStyle,
      textWidthMode: 'auto',
      ...this._newTextSize()
    });
    
    // Object is already selected by _createObjectAt
    this.layer?.updateSelectionOverlay();
    
    return obj;
  }

  /**
   * Upload image via file picker (for toolbar button)
   * Opens native file picker, user selects image, creates WBE image object
   */
  _uploadImageFromFilePicker() {
    // Create hidden file input
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    
    input.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      
      // Check if it's an image
      if (!file.type.startsWith('image/')) {
        ui?.notifications?.warn?.('Selected file is not an image');
        return;
      }
      
      // Deselect current selection
      if (this.selectedId) {
        this.registry.update(this.selectedId, { selected: false }, 'local');
        this.selectedId = null;
      }
      this.massSelection?.clear();
      
      // Use existing paste handler (works for any image file)
      await this._handleImagePasteFromClipboard(file);
      
      // Cleanup
      input.remove();
    });
    
    // Trigger file picker
    document.body.appendChild(input);
    input.click();
  }

  /**
   * Copy style from selected object
   * @param {string} id - Object ID
   */
  copyStyle(id) {
    const obj = this.registry.get(id);
    if (!obj) return;

    let style = {};
    if (obj.type === 'text') {
      style = {
        color: obj.color,
        colorOpacity: obj.colorOpacity,
        fontSize: obj.fontSize,
        fontFamily: obj.fontFamily,
        fontWeight: obj.fontWeight,
        fontStyle: obj.fontStyle,
        textAlign: obj.textAlign,
        backgroundColor: obj.backgroundColor,
        backgroundColorOpacity: obj.backgroundColorOpacity,
        lineHeight: obj.lineHeight,
        borderColor: obj.borderColor,
        borderOpacity: obj.borderOpacity,
        borderWidth: obj.borderWidth
      };
    } else if (obj.type === 'image') {
      style = {
        borderHex: obj.borderHex,
        borderOpacity: obj.borderOpacity,
        borderWidth: obj.borderWidth,
        borderRadius: obj.borderRadius,
        shadowHex: obj.shadowHex,
        shadowOpacity: obj.shadowOpacity,
        shadowOffsetX: obj.shadowOffsetX,
        shadowOffsetY: obj.shadowOffsetY
      };
    } else if (obj.type === 'shape') {
      style = {
        strokeColor: obj.strokeColor,
        strokeWidth: obj.strokeWidth,
        fillColor: obj.fillColor,
        fillOpacity: obj.fillOpacity,
        textColor: obj.textColor,
        textSize: obj.textSize,
        textAlign: obj.textAlign,
        fontFamily: obj.fontFamily,
        fontWeight: obj.fontWeight,
        fontStyle: obj.fontStyle,
        lineHeight: obj.lineHeight,
        shadowColor: obj.shadowColor,
        shadowOpacity: obj.shadowOpacity,
        shadowOffsetX: obj.shadowOffsetX,
        shadowOffsetY: obj.shadowOffsetY
      };
    }

    this.copiedStyle = { type: obj.type, style };
    ui?.notifications?.info?.('Style copied');
  }

  /**
   * Apply copied style to selected object
   * @param {string} id - Object ID
   */
  applyStyle(id) {
    if (!this.copiedStyle) {
      ui?.notifications?.warn?.('No style copied');
      return;
    }

    const obj = this.registry.get(id);
    if (!obj) return;

    // Only apply style to same type objects
    if (obj.type !== this.copiedStyle.type) {
      ui?.notifications?.warn?.(`Cannot apply ${this.copiedStyle.type} style to ${obj.type}`);
      return;
    }

    // CRITICAL: For text objects, end editing mode before applying style
    // Otherwise canUpdateStyles() returns false and DOM won't be updated
    if (obj.type === 'text' && this.editingId === id) {
      this._endEditText(id);
    }

    this.registry.update(id, this.copiedStyle.style, 'local');
    ui?.notifications?.info?.('Style applied');
  }

  async _startEditText(id) {
    const obj = this.registry.get(id);
    if (!obj || obj.type !== 'text') return;

    const container = this.layer?.getObjectContainer(id);
    if (!container) return;
    
    // Check if text is locked by another user (authoritative view + DOM fallback).
    if (this.socketController?.lockManager?.isLockedByOther(id) ||
        (container.dataset.lockedBy && container.dataset.lockedBy !== game.user?.id)) {
      console.warn(`[InteractionManager] Text ${id} is locked by another user, cannot edit`);
      return;
    }

    // Finish previous editing if any
    if (this.editingId && this.editingId !== id) {
      this._endEditText(this.editingId);
    }

    // Acquire an authoritative lock before entering edit mode. Abort if denied/timed out.
    // (When there is no active GM, requestLock resolves true immediately — lock-free editing.)
    if (this.socketController?.lockManager) {
      const granted = await this.socketController.lockManager.requestLock(id, 'text');
      if (!granted) {
        console.warn(`[InteractionManager] Text ${id} lock denied, cannot edit`);
        ui?.notifications?.info?.('This text is being edited by another user.');
        return;
      }
    }
    const textElement = this.layer?.getTextElement(id);
    if (!textElement) return;
    const textSpan = this.layer?.getTextSpan(id);
    if (!textSpan) return;

    // Set editingId (single source of truth)
    this.editingId = id;

    // Mark container as editing (for lock checking). The networked lock is already held
    // (acquired above via lockManager.requestLock).
    container.setAttribute('data-editing', 'true');
    container.dataset.lockedBy = game.user?.id;

    // Set callback to notify on editing completion. Route every blur (Enter, or a click
    // WBE's own handlers don't intercept) through the single, authoritative end-of-edit
    // path: _endEditText. It reads the still-live textSpan (contentEditable is still
    // "true" when this fires - see the blur listener above), so it saves the same
    // content the old duplicate blur-only save logic did, but this path also releases
    // the lock, clears data-editing/lockedBy, restores the click-target, deletes an
    // emptied text, and clears editingId before touching the model so the undo diff's
    // captured "old" value is correct (see docs/known-bugs.md "Text editing").
    if (obj.setEditEndCallback) {
      obj.setEditEndCallback(id => {
        this._endEditText(id);
      });
    }

    // Enable editing
    textSpan.contentEditable = "true";
    // An auto-width text grows with what is typed; a fixed one keeps its width and wraps.
    applyTextWidthStyles(textElement, this.registry.get(id), true);

    // Disable click-target during editing (so clicks go to textSpan)
    const clickTarget = container.querySelector('.wbe-text-click-target');
    if (clickTarget) {
      clickTarget.style.pointerEvents = 'none';
    }

    // Set pointer-events to receive events on span
    textElement.style.pointerEvents = "auto";
    textSpan.style.pointerEvents = "auto";
    textSpan.style.userSelect = "text";
    
    const textContent = textSpan.textContent || '';
    const isEmpty = textContent.length === 0 || textSpan.innerHTML === '<br>';
    
    // For empty text: insert nbsp so caret is visible
    if (isEmpty) {
      textSpan.innerHTML = '&nbsp;';
    }
    
    textSpan.focus();

    // For existing text - select all for easy replacement
    // For empty text - just focus, caret will be at the end of nbsp
    if (!isEmpty) {
      requestAnimationFrame(() => {
        const selection = window.getSelection();
        selection.removeAllRanges();
        const range = document.createRange();
        range.selectNodeContents(textSpan);
        selection.addRange(range);
      });
    }
    
    console.log(`${MODULE_ID} | Started editing text: ${id}`);
  }
  _endEditText(id) {
    const container = this.layer?.getObjectContainer(id);
    const textSpan = this.layer?.getTextSpan(id);
    if (!textSpan) return;
    const textElement = this.layer?.getTextElement(id);
    if (!textElement) return;
    
    // CRITICAL: Check if this text was actually being edited
    // Use contentEditable OR data-editing — whichever is still set.
    // data-editing can be cleared early by a bounced socket textUnlock message, so
    // contentEditable is the more reliable source of truth here.
    const wasEditing = textSpan.contentEditable === 'true' ||
      container?.getAttribute('data-editing') === 'true';
    if (textSpan.contentEditable === "true") {
      // Save HTML markup with sanitization (like in Miro)
      // If HTML exists - save innerHTML, otherwise textContent for plain text
      const content = textSpan.innerHTML.trim();
      let newText;
      // Check if content is just <br>, zero-width space, or nbsp (empty placeholder) - save as empty string
      if (content === '<br>' || content === '<br/>' || content === '<br />' || content === '\u200B' || content === '​' || content === '&nbsp;' || content === '\u00A0' || content === ' ') {
        newText = '';
      } else if (content && /<[a-z][\s\S]*>/i.test(content)) {
        // HTML markup detected - save with sanitization
        newText = sanitizeHtml(content);
      } else {
        // Plain text - save as is
        newText = textSpan.textContent.trim();
      }
      textSpan.contentEditable = "false";

      // Restore pointer-events
      if (textElement) {
        textElement.style.pointerEvents = "none";
      }
      textSpan.style.pointerEvents = "";
      
      // Restore click-target pointer-events (was disabled during editing)
      const container = this.layer?.getObjectContainer(id);
      const clickTarget = container?.querySelector('.wbe-text-click-target');
      if (clickTarget) {
        clickTarget.style.pointerEvents = 'auto';
      }

      // Explicitly disable resize and reset all states after editing
      textSpan.style.resize = "none";
      textSpan.style.userSelect = "none";
      textSpan.style.webkitUserSelect = "none";
      textSpan.style.mozUserSelect = "none";
      textSpan.style.msUserSelect = "none";

      // Clear selection state
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
      }

      // Ensure the element has lost focus
      if (document.activeElement === textSpan) {
        textSpan.blur();
      }
      const obj = this.registry.get(id);
      if (obj) {
        obj._savedSelection = null; // remembered for panel trips during this edit only
        // Back to view-mode sizing; the update below then stores the refitted width if any.
        applyTextWidthStyles(textElement, obj, false);
        // Delete empty text objects (user didn't type anything)
        if (!newText || newText.trim() === '') {
          console.log(`${MODULE_ID} | Deleting empty text: ${id}`);
          // BUGFIX: release lock BEFORE returning, otherwise lock hangs forever
          if (wasEditing) {
            this.socketController?.lockManager?.releaseLock(id);
          }
          if (container) {
            container.removeAttribute('data-editing');
            delete container.dataset.lockedBy;
          }
          this.registry.unregister(id, 'local');
          if (this.selectedId === id) {
            this.selectedId = null;
          }
          // BUGFIX: this early return skipped the editingId clear below, so an edit
          // ending on an emptied text (e.g. via Enter, routed here through
          // _editEndCallback) left editingId stuck pointing at the just-deleted id.
          if (this.editingId === id) {
            this.editingId = null;
          }
          this.layer?.hideSelectionOverlay();
          return; // Exit early - no need to update deleted object
        }
        
        // CRITICAL: Save textWidth when finishing edit to prevent width "jumping" on other
        // clients. An auto-width text stores its fitted width for the new content; a
        // fixed-width text (set with a handle) keeps its width. A text saved before width
        // modes existed gets its mode here (text-width.mjs, resolveTextWidthMode).
        // Measure the content being saved, not the edited DOM: a new text starts with a blank the
        // saved text drops, and measuring it left a tail of one space on every short word.
        const savedMarkup = /<[a-z][\s\S]*>/i.test(newText)
          ? newText
          : newText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const updateData = { text: newText, ...widthUpdateFor(obj, textElement, { html: savedMarkup }) };
        
        // UNDO-REDO: Clear editingId BEFORE update so UndoRedoManager records this change
        if (this.editingId === id) {
          this.editingId = null;
        }
        
        this.registry.update(id, updateData, 'local');
      }
      console.log(`${MODULE_ID} | Finished editing text: ${id}`);
    } else {
      // Clear editingId even if contentEditable was not "true"
      if (this.editingId === id) {
        this.editingId = null;
      }
    }
    
    // Release the authoritative lock (arbiter broadcasts lockReleased to all clients).
    // CRITICAL: release even if editingId was already cleared by blur callback.
    if (wasEditing) {
      this.socketController?.lockManager?.releaseLock(id);
    }
    
    // Remove editing flags from container
    if (container) {
      container.removeAttribute('data-editing');
      delete container.dataset.lockedBy;
    }

    // Clear callback
    const endObj = this.registry.get(id);
    if (endObj && endObj.setEditEndCallback) {
      endObj.setEditEndCallback(null);
    }
  }

  /**
   * Factory method for creating objects by type
   * DRY: single point of object creation, simplifies adding new types
   * KISS: simple switch for built-in types, extensible via Whiteboard._customTypes
   */
  static _createObjectFromType(type, data) {
    // Built-in types
    switch (type) {
      case 'text':
        return new WhiteboardText(data);
      case 'image':
        return new WhiteboardImage(data);
    }
    
    // Custom types (registered via Whiteboard.registerObjectType)
    const customConfig = Whiteboard.getObjectTypeConfig(type);
    if (customConfig) {
      if (customConfig.factory) {
        return customConfig.factory(data);
      }
      return new customConfig.ViewClass(data);
    }
    
    throw new Error(`Unknown object type: ${type}`);
  }

  /**
   * Universal method for creating an object at the cursor position
   * DRY: common creation logic, allocation and registration for all object types
   * KISS: one method instead of duplicating logic in each type
   * 
   * @param {string} type - Object type ('text', 'image', etc.)
   * @param {number} screenX - X coordinate in screen coordinates
   * @param {number} screenY - Y coordinate in screen coordinates
   * @param {Object} options - Additional object parameters (text, src, width, height, autoEdit etc..d.)
   * @returns {WhiteboardObject} Created object
   */
  _createObjectAt(type, screenX, screenY, options = {}) {
    // Object-type API addition (canCreate): a registered type can veto client-side creation
    // for the current user (e.g. a GM-only object type). This is the single generic path
    // behind single-object create, single-object paste (_handleCopiedObjectPaste), duplicate
    // (copy then paste), and any custom module's own creation call - checking it here covers
    // all of them at once. Mass-selection paste has its own per-object check, since it does
    // not go through this method - see MassSelectionController.paste().
    if (!Whiteboard.canCreateType(type, game.user)) {
      ui?.notifications?.warn(`You do not have permission to create this object`);
      return null;
    }

    // 1. Coordinate conversion (ONCE for all types!)
    const t = canvas.stage.worldTransform;
    const det = t.a * t.d - t.b * t.c;
    const x = (t.d * (screenX - t.tx) - t.c * (screenY - t.ty)) / det;
    const y = (t.a * (screenY - t.ty) - t.b * (screenX - t.tx)) / det;

    // 2. Object data preparation
    // CRITICAL: selected is set BEFORE registration so Layer sees the selected object during rendering
    const objData = {
      x,
      y,
      selected: true,
      // All new objects are created selected
      ...options // Allows passing specific data (text, src, width, height, etc.)
    };

    // 2b. Apply "create objects as hidden" setting (GM only)
    // Players CANNOT create hidden objects - this setting is ignored for non-GM users
    if (game.user?.isGM && getWBESetting('createObjectsHidden')) {
      objData.hidden = true;
    }

    // 3. Object creation via factory
    const obj = InteractionManager._createObjectFromType(type, objData);

    // 4. Selecting the previous object (ONCE for all types!)
    // CRITICAL: selectedId is set BEFORE registration so _renderObject() sees the selected object
    if (this.selectedId && this.selectedId !== obj.id) {
      this.registry.update(this.selectedId, {
        selected: false
      }, 'local');
    }
    this.selectedId = obj.id;

    // 5. Registration (ONCE for all types!)
    // Layer will automatically create DOM via _renderObject()
    this.registry.register(obj, 'local');

    // 6. Show selection overlay ABOVE all objects (same as in _select)
    // CRITICAL: Must be after registration so DOM element exists
    this.layer?.showSelectionOverlay(obj.id);

    // 7. Specific logic via polymorphism
    this._afterObjectCreated(obj, options);
    
    return obj;
  }

  /**
   * Polymorphism: each object type can have its own logic after creation: each object type can have its own logic after creation
   * DRY: DRY: specific logic for each type in one place
   * KISS: simple if/else instead of type checks in different places
   * 
   * @param {WhiteboardObject} obj - Created object
   * @param {Object} options - Options, Options passed to _createObjectAt _createObjectAt
   */
  _afterObjectCreated(obj, options) {
    // Polymorphic call: each object type knows what to do after creation
    obj.onCreated(this, options);
  }

  /**
   * Unified object copying (DRY: one method for all types) (DRY: one method for all types)
   * Architecturally correct: tools see copying through InteractionManager: tools see copying through InteractionManager InteractionManager
   * 
   * @param {string} id - ID ID of the object to copy
   * @returns {Object|null} Copied data or null if the object is not found
   */
  _copyObject(id) {
    const obj = this.registry.get(id);
    if (!obj) return null;

    // Base data from toJSON() (works for all object types)
    const baseData = obj.toJSON();

    // Polymorphic call: get data for copying
    // Each object type knows which additional data is needed
    const copyData = obj.getCopyData(this.layer);
    let additionalData = {};
    
    // For text, get additional opacity data (scale is already in baseData from toJSON())
    if (copyData && obj.canEdit && obj.canEdit()) {
      additionalData = {
        colorOpacity: obj.colorOpacity,
        backgroundColorOpacity: obj.backgroundColorOpacity,
        borderOpacity: obj.borderOpacity
      };
    } else if (obj.type === 'image') {
      // For images, crop data is already in baseData via toJSON()
      // Just ensure all crop-related fields are present
      additionalData = {
        crop: obj.crop,
        maskType: obj.maskType,
        circleOffset: obj.circleOffset,
        circleRadius: obj.circleRadius
      };
    }
    return {
      type: obj.type,
      data: {
        ...baseData,
        ...additionalData
      }
    };
  }

  /**
   * Copy event handler (Ctrl+C / Cmd+C) copy (Ctrl+C / Cmd+C)
   * Unified: works for any objects: works for any objects
   * Put data into the system clipboard for compatibility with other applications
   */
  async _handleCopy(e) {
    // Review finding 4: "Disable all WBE hotkeys" must also cover this window-level copy
    // listener, not just _handleKeyDown - it fires independently of that handler (the browser's
    // own native `copy` event, from Ctrl+C or the OS/right-click "Copy"), so the keydown gate
    // alone left it reachable. Returned before any `e.preventDefault()` below, so the browser's
    // own default copy behaviour is left completely alone while hotkeys are disabled.
    if (isAllHotkeysDisabled()) {
      return;
    }

    // NOTE: Mass selection copy is handled via keydown (Ctrl+C) in MassSelectionController.handleKeyDown
    // This _handleCopy only handles single object copy

    // Universal copy handling for all objects (text, image, etc.)
    console.log('[InteractionManager] Copy event triggered', { 
      target: e.target, 
      targetTag: e.target?.tagName,
      isContentEditable: e.target?.isContentEditable,
      contentEditableAttr: e.target?.getAttribute('contenteditable'),
      selectedId: this.selectedId 
    });
    
    // Ignore only if the text is being EDITED (check editingId - the single source of truth!)
    // Do NOT ignore if the text is just selected (contentEditable === "false")
    const target = e.target;
    
    // CRITICAL: Check editingId instead of target.isContentEditable - more reliable!
    // editingId is the single source of truth for whether the text is being edited
    if (this.editingId) {
      console.log('[InteractionManager] Copy ignored - text is being edited (editingId:', this.editingId, ')');
      return; // Let the browser handle text copying during editing
    }
    
    // Also check if this is an input/textarea (but not our object)
    const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (isInput) {
      // Check that this is not our object (not inside our canvas)
      const isOurObject = target.closest(Whiteboard.getAllContainerSelectors());
      if (!isOurObject) {
        console.log('[InteractionManager] Copy ignored - external input/textarea');
        return; // Let the browser handle copying from external input/textarea
      }
    }

    // CRITICAL: For our objects, copying is handled via _copyToClipboardDirect from _handleKeyDown
    // The copy event here may be triggered by the browser or execCommand, but we have already handled copying
    // // So we simply ignore this event for our objects
    if (this.selectedId) {
      const obj = this.registry.get(this.selectedId);
      if (obj && (obj.type === 'text' || obj.type === 'image')) {
        console.log('[InteractionManager] Copy ignored - already handled by _copyToClipboardDirect');
        return; // return; // Copying is already handled in _copyToClipboardDirect
      }
    }

    const clipboardData = e.clipboardData;
    if (!clipboardData) {
      console.log('[InteractionManager] Copy ignored - no clipboardData');
      return;
    }
    
    // // Copy only if there is a selected object (for other object types if they appear)
    if (!this.selectedId) {
      console.log('[InteractionManager] Copy ignored - no selected object');
      return;
    }
    const obj = this.registry.get(this.selectedId);
    if (!obj) {
      console.log('[InteractionManager] Copy ignored - object not found');
      return;
    }
    
    console.log('[InteractionManager] Copy processing for object:', obj.type);

    // // Polymorphic call: get data for copying
    const copyData = obj.getCopyData(this.layer);
    if (copyData && copyData.type === 'text') {
      // // For text: copyData contains html and text
      const { html, text } = copyData;
      if (!html && !text) {
        console.warn('[InteractionManager] Empty text content for copy');
        return;
      }
      
      // // CRITICAL: setData must be called BEFORE preventDefault for correct operation!
      // // The browser copies data to the clipboard only if we call setData in the copy handler
      clipboardData.setData('text/html', html);
      clipboardData.setData('text/plain', text);
      
      // // Prevent default browser behavior AFTER setting data
      e.preventDefault();
      e.stopPropagation();
      
      console.log('[InteractionManager] Text copied to clipboard:', { html: html.substring(0, 50), text: text.substring(0, 50) });
    } else if (obj.type === 'image') {
      // // For images, put the blob into the system clipboard via canvas
      const imageElement = this.layer?.getImageElement(this.selectedId);
      if (imageElement && imageElement.src) {
        // // Prevent default browser behavior (for images this must be done in advance)
        e.preventDefault();
        e.stopPropagation();
        
        try {
          // Create a canvas to convert the image to a blob
          const tempCanvas = document.createElement('canvas');
          const ctx = tempCanvas.getContext('2d');
          const img = new Image();
          img.crossOrigin = 'anonymous';
          
          await new Promise((resolve, reject) => {
            img.onload = () => {
              tempCanvas.width = img.naturalWidth;
              tempCanvas.height = img.naturalHeight;
              ctx.drawImage(img, 0, 0);
              
              // Convert the canvas to a blob
              tempCanvas.toBlob((blob) => {
                if (blob) {
                  // Use ClipboardItem API for images
                  if (typeof ClipboardItem !== 'undefined') {
                    const clipboardItem = new ClipboardItem({ [blob.type]: blob });
                    e.clipboardData.items.add(clipboardItem);
                  } else {
                    // Fallback: put URL as text if ClipboardItem is not supported
                    clipboardData.setData('text/plain', imageElement.src);
                  }
                }
                resolve();
              }, 'image/png');
            };
            img.onerror = reject;
            img.src = imageElement.src;
          });
        } catch (error) {
          console.warn('[InteractionManager] Failed to copy image to clipboard:', error);
          // Fallback: put image URL as text
          clipboardData.setData('text/plain', imageElement.src);
        }
      }
    }

    // Save copied data for internal use (if needed)
    const copiedData = this._copyObject(this.selectedId);
    if (copiedData) {
      this.copiedObjectData = copiedData;
    }
  }

  /**
   * Paste copied object (Ctrl+V / Cmd+V for copied object) (Ctrl+V / Cmd+V for the copied object)
   * Unified: works for any objects via _createObjectAt: works for any objects via _createObjectAt
   */
  async _handleCopiedObjectPaste() {
    if (!this.copiedObjectData) {
      return null;
    }
    const {
      type,
      data
    } = this.copiedObjectData;

    // Get cursor position (use canvas center as fallback)
    // Use last mouse position (updated in _handleMouseMove)
    const screenX = this.lastMouseX ?? canvas.stage.x + canvas.stage.width / 2;
    const screenY = this.lastMouseY ?? canvas.stage.y + canvas.stage.height / 2;

    // CRITICAL: Remove x, y from data - they come from the original object and will override the cursor position!
    // Also remove id to create a new object
    // eslint-disable-next-line no-unused-vars
    const { x, y, id, ...dataWithoutCoords } = data;

    // Create the object via a unified method (DRY!)
    const obj = this._createObjectAt(type, screenX, screenY, {
      ...dataWithoutCoords
    });
    return obj;
  }

  /**
   * * Direct copy to clipboard via execCommand (works everywhere) execCommand (works everywhere)
   * * Used when the copy event cannot be created programmatically (Ctrl+C on our objects) (Ctrl+C on our objects)
   */
  async _copyToClipboardDirect() {
    console.log('[InteractionManager] _copyToClipboardDirect called', { selectedId: this.selectedId });
    
    if (!this.selectedId) {
      console.warn('[InteractionManager] No selected object to copy');
      return;
    }
    const obj = this.registry.get(this.selectedId);
    if (!obj) {
      console.warn('[InteractionManager] Object not found:', this.selectedId);
      return;
    }

    console.log('[InteractionManager] Copying object:', obj.type);

    try {
      // // Polymorphic call: get data for copying
      const copyData = obj.getCopyData(this.layer);
      if (copyData && copyData.type === 'text') {
        const { html, text } = copyData;
        if (!html && !text) {
          console.warn('[InteractionManager] Empty text content for direct copy');
          return;
        }
        
        console.log('[InteractionManager] Copying text:', { html: html.substring(0, 50), text: text.substring(0, 50) });
        
        // CRITICAL: Copy HTML WITHOUT styles to avoid distortion on paste
        // // Use sanitizeHtml to clean styles but keep formatting (tags)
        let cleanHtml = html;
        if (html && html !== text) {
          // // If HTML exists - sanitize it (remove styles, keep only formatting tags)
          cleanHtml = sanitizeHtml(html);
        }
        
        // // Use the good old execCommand - works everywhere!
        // Create a temporary element with CLEANED HTML (no styles) AND MARKER
        const tempDiv = document.createElement('div');
        tempDiv.style.position = 'fixed';
        tempDiv.style.left = '-9999px';
        tempDiv.style.top = '-9999px';
        tempDiv.style.backgroundColor = 'transparent';
        tempDiv.style.color = 'inherit';
        tempDiv.contentEditable = 'true';
        // CRITICAL: Place a marker at the start to identify "our object" on paste
        // The marker will be copied as text/plain, HTML as text/html
        // Use an invisible marker (font-size: 0) so it doesn't interfere visually
        const marker = `[wbe-TEXT-COPY:${this.selectedId}]`;
        tempDiv.innerHTML = `<span style="font-size: 0; line-height: 0; opacity: 0;">${marker}</span>${cleanHtml || text}`;
        document.body.appendChild(tempDiv);
        
        // Select the content
        const range = document.createRange();
        range.selectNodeContents(tempDiv);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        
        // Copy via execCommand (copies both HTML and marker)
        const success = document.execCommand('copy');
        document.body.removeChild(tempDiv);
        selection.removeAllRanges();
        
        if (success) {
          console.log('[InteractionManager] Text copied successfully via execCommand (cleaned HTML + marker)');
        } else {
          console.warn('[InteractionManager] execCommand copy failed, trying Clipboard API');
          // Fallback: Clipboard API with cleaned HTML
          if (navigator.clipboard && navigator.clipboard.write) {
            try {
              const htmlBlob = new Blob([cleanHtml || text], { type: 'text/html' });
              const textBlob = new Blob([text], { type: 'text/plain' });
              const clipboardItem = new ClipboardItem({
                'text/html': htmlBlob,
                'text/plain': textBlob
              });
              await navigator.clipboard.write([clipboardItem]);
              console.log('[InteractionManager] Text copied via Clipboard API (cleaned HTML)');
            } catch {
              // If ClipboardItem is not supported - text only
              if (navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                console.log('[InteractionManager] Text copied via Clipboard API (text only)');
              }
            }
          } else if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            console.log('[InteractionManager] Text copied via Clipboard API (text only fallback)');
          }
        }
      } else if (obj.type === 'image') {
        // Polymorphic call: get image element for copying
        const imageElement = obj.getImageElementForCopy(this.layer);
        if (!imageElement || !imageElement.src) {
          console.warn('[InteractionManager] Image element not found for direct copy');
          return;
        }
        
        console.log('[InteractionManager] Copying image:', imageElement.src);
        
        // For images, use canvas + data URL via execCommand (works everywhere!)
        // This is more reliable than the Clipboard API which requires HTTPS
        try {
          // Create a canvas and draw the image
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          const img = new Image();
          img.crossOrigin = 'anonymous';
          
          await new Promise((resolve, reject) => {
            img.onload = () => {
              canvas.width = img.naturalWidth;
              canvas.height = img.naturalHeight;
              ctx.drawImage(img, 0, 0);
              
              // Convert the canvas to a data URL
              const dataURL = canvas.toDataURL('image/png');
              
              // Create a temporary element with the image AND MARKER
              const tempDiv = document.createElement('div');
              tempDiv.style.position = 'fixed';
              tempDiv.style.left = '-9999px';
              tempDiv.style.top = '-9999px';
              tempDiv.contentEditable = 'true';
              // CRITICAL: Place the marker at the start to identify "our object" on paste
              // The marker will be copied as text/plain, the image as image/png
              // Use an invisible marker (font-size: 0) so it doesn't interfere visually
              const marker = `[wbe-IMAGE-COPY:${this.selectedId}]`;
              tempDiv.innerHTML = `<span style="font-size: 0; line-height: 0; opacity: 0;">${marker}</span><img src="${dataURL}" />`;
              document.body.appendChild(tempDiv);
              
              // Select the content
              const range = document.createRange();
              range.selectNodeContents(tempDiv);
              const selection = window.getSelection();
              selection.removeAllRanges();
              selection.addRange(range);
              
              // Copy using execCommand (copies both image and marker)
              const success = document.execCommand('copy');
              document.body.removeChild(tempDiv);
              selection.removeAllRanges();
              
              if (success) {
                console.log('[InteractionManager] Image copied successfully via execCommand (canvas + marker)');
              } else {
                console.warn('[InteractionManager] execCommand failed for image, trying Clipboard API');
                // Fallback: Clipboard API if available
                if (navigator.clipboard && navigator.clipboard.write) {
                  canvas.toBlob(async (blob) => {
                    if (blob) {
                      try {
                        const clipboardItem = new ClipboardItem({ [blob.type]: blob });
                        await navigator.clipboard.write([clipboardItem]);
                        console.log('[InteractionManager] Image copied via Clipboard API fallback');
                      } catch (clipboardError) {
                        console.warn('[InteractionManager] Clipboard API fallback failed:', clipboardError);
                      }
                    }
                    resolve();
                  }, 'image/png');
                  return;
                } else {
                  console.warn('[InteractionManager] No clipboard method available for image');
                }
              }
              resolve();
            };
            img.onerror = reject;
            img.src = imageElement.src;
          });
        } catch (error) {
          console.warn('[InteractionManager] Image copy failed:', error);
          // Fallback: copy URL as text
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(imageElement.src);
            console.log('[InteractionManager] Image URL copied as text fallback');
          }
        }
      } else {
        // Universal fallback for any other object type (shapes, fate-cards, etc.)
        await this._copyObjectToClipboard(obj);
        return; // _copyObjectToClipboard handles everything including copiedObjectData
      }
      
      // Save copied data for internal use AND write JSON to system clipboard
      const copiedData = this._copyObject(this.selectedId);
      if (copiedData) {
        this.copiedObjectData = copiedData;
        console.log('[InteractionManager] Copied data saved internally:', copiedData.type);
        
        // Also write JSON to system clipboard for cross-browser paste
        // This overwrites the marker/HTML but enables cross-browser copy
        const clipboardJson = JSON.stringify({
          'wbe-clipboard': [copiedData.data],
          version: 1
        });
        await this._writeToSystemClipboard(clipboardJson);
      }
    } catch (error) {
      console.error('[InteractionManager] Direct clipboard copy failed:', error);
    }
  }

  /**
   * Copy any object type to clipboard (universal - works cross-browser)
   * Writes full JSON data to system clipboard for cross-browser paste
   */
  async _copyObjectToClipboard(obj) {
    if (!obj) return;

    // Save data internally (fallback)
    const copiedData = this._copyObject(obj.id);
    if (copiedData) {
      this.copiedObjectData = copiedData;
    }

    // Write full JSON to system clipboard (enables cross-browser paste)
    const clipboardData = JSON.stringify({
      'wbe-clipboard': [copiedData.data], // Array format for compatibility with mass selection
      version: 1
    });
    
    await this._writeToSystemClipboard(clipboardData);
    console.log(`[InteractionManager] Object copied: ${obj.type} (${obj.id})`);
    ui?.notifications?.info?.(`Copied ${obj.type}`);
  }
  
  /**
   * Write text to system clipboard (with fallback for non-HTTPS)
   */
  async _writeToSystemClipboard(text) {
    // Try modern Clipboard API first
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        console.log('[InteractionManager] Written to clipboard (API):', text.length, 'bytes');
        return true;
      } catch (err) {
        console.warn('[InteractionManager] Clipboard API failed:', err);
      }
    }
    
    // Fallback: execCommand
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      console.log('[InteractionManager] Written to clipboard (fallback):', text.length, 'bytes');
      return true;
    } catch (err) {
      console.warn('[InteractionManager] Fallback clipboard write failed:', err);
      return false;
    }
  }

  /**
   * Paste text from system clipboard (Ctrl+V / Cmd+V for text) clipboard (Ctrl+V / Cmd+V for text)
   * Universal: uses Windows system clipboard, same as for images: uses the system clipboard Windows, as for images
   * Architecturally correct: uses _createObjectAt to create object: uses _createObjectAt to create the object
   * Supports HTML markup (like in Miro) with sanitization HTML-markup (like in Miro) with sanitization
   * 
   * @param {string} text - @param {string} text - Text or HTML to paste
   * @param {boolean} isHtml - true @param {boolean} isHtml - true if HTML, false if plain text HTML, false if plain text
   */
  async _handleTextPasteFromClipboard(text, _isHtml = false) {
    if (!text || !text.trim()) {
      return null;
    }

    // Get cursor position (use canvas center as fallback)
    const screenX = this.lastMouseX ?? canvas.stage.x + canvas.stage.width / 2;
    const screenY = this.lastMouseY ?? canvas.stage.y + canvas.stage.height / 2;

    // NOTE: sanitizeHtml is called in WhiteboardText.render() if text contains HTML
    // No need to sanitize here - DRY principle
    const processedText = text.trim();

    // Create text object via unified method (DRY!)
    const obj = this._createObjectAt('text', screenX, screenY, {
      text: processedText
    });
    
    // CRITICAL: Fix textWidth after DOM render
    // External text doesn't go through _endEditText where width is normally fixed
    // Without this, textWidth stays null and browser recalculates width during drag
    if (obj) {
      requestAnimationFrame(() => {
        const textElement = this.layer?.getTextElement(obj.id);
        if (textElement && (!obj.textWidth || obj.textWidth <= 0)) {
          // Short pastes start auto (fit their content). A paste wider than the 400px
          // paste cap starts fixed at that cap and wraps, as pasted paragraphs always did.
          const fitted = measureAutoTextWidth(textElement);
          const changes = fitted > PASTED_TEXT_MAX_AUTO_WIDTH
            ? { textWidth: PASTED_TEXT_MAX_AUTO_WIDTH, textWidthMode: 'fixed' }
            : { textWidth: fitted, textWidthMode: 'auto' };
          // Use registry.update() for proper lifecycle (DB save, socket, etc.)
          this.registry.update(obj.id, changes, 'local');
        }
      });
    }
    
    return obj;
  }

  /**
   * Handle paste of image URL (from browser "Copy image" when CORS prevents blob copy)
   * Fetches the image and passes to _handleImagePasteFromClipboard
   */
  async _handleImageUrlPaste(imageUrl) {
    console.log('[InteractionManager] Fetching image from URL:', imageUrl.substring(0, 80));

    // Method 1: Try fetch (works if server allows CORS)
    try {
      const response = await fetch(imageUrl);
      if (response.ok) {
        const blob = await response.blob();
        if (blob.type.startsWith('image/')) {
          const file = new File([blob], 'pasted-image.png', { type: blob.type });
          await this._handleImagePasteFromClipboard(file);
          return;
        }
      }
    } catch (fetchError) {
      console.log('[InteractionManager] Fetch failed, trying canvas method:', fetchError.message);
    }

    // Method 2: Try loading via img + canvas (works if server sends CORS headers for images)
    try {
      const blob = await new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // Request CORS
        
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            canvas.toBlob(blob => {
              if (blob) {
                resolve(blob);
              } else {
                reject(new Error('Canvas toBlob returned null'));
              }
            }, 'image/png');
          } catch (canvasError) {
            reject(canvasError);
          }
        };
        
        img.onerror = () => reject(new Error('Image failed to load with CORS'));
        img.src = imageUrl;
      });

      const file = new File([blob], 'pasted-image.png', { type: 'image/png' });
      await this._handleImagePasteFromClipboard(file);
      return;
    } catch (corsError) {
      console.log('[InteractionManager] Canvas CORS method failed, falling back to direct URL:', corsError.message);
    }

    // Method 3: Fallback - use direct URL (no CORS canvas) and keep external source
    try {
      const dimensions = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('Image failed to load without CORS'));
        img.src = imageUrl;
      });

      const canvasZoom = getCanvasScale();
      const finalScale = 1 / canvasZoom;
      const screenX = this.lastMouseX ?? canvas.stage.x + canvas.stage.width / 2;
      const screenY = this.lastMouseY ?? canvas.stage.y + canvas.stage.height / 2;
      const scaledWidth = dimensions.width * finalScale;
      const scaledHeight = dimensions.height * finalScale;

      const t = canvas.stage.worldTransform;
      const det = t.a * t.d - t.b * t.c;
      const worldX = (t.d * (screenX - t.tx) - t.c * (screenY - t.ty)) / det;
      const worldY = (t.a * (screenY - t.ty) - t.b * (screenX - t.tx)) / det;

      const centeredX = worldX - scaledWidth / 2;
      const centeredY = worldY - scaledHeight / 2;

      this._createObjectAt('image', screenX, screenY, {
        src: imageUrl,
        width: dimensions.width,
        height: dimensions.height,
        baseWidth: dimensions.width,
        baseHeight: dimensions.height,
        x: centeredX,
        y: centeredY,
        scale: finalScale
      });
      return;
    } catch (error) {
      console.error('[InteractionManager] Failed to paste image from URL:', error);
      ui.notifications?.warn?.('Cannot paste this image. The source blocks loading or access.');
    }
  }

  /**
   * Upload a file to Foundry's file storage (worlds/<world-id>/) and return its server path.
   * Extracted from the image-paste-from-clipboard flow so the upload logic has exactly one
   * implementation, shared by _handleImagePasteFromClipboard (below) and the public
   * Whiteboard.uploadImage(file) API. Does nothing beyond the upload itself: no dimension
   * preload, no board object creation - callers that need those (like the paste flow) do them
   * around this call.
   * @param {File} file
   * @returns {Promise<string>} the uploaded file's server path
   * @throws {Error} with a clear message, `.code` ('no-permission'|'rejected'|'exception'), and
   *   `.notified` (true if Foundry's own UI likely already showed its own message for this
   *   failure - see the IMPORTANT note below) - callers use `.notified` to decide whether
   *   showing their own message would be a second, redundant one. See object-type-api.md,
   *   "Image upload".
   */
  async _uploadImageFile(file) {
    // Fail fast with a clear, specific message instead of making a network round trip Foundry
    // will reject anyway. FilePicker.upload does not throw for a permission failure (see the
    // IMPORTANT note below) - without this check, the only failure a caller would ever see is
    // the generic "Upload rejected by the server" further down.
    if (game.user && typeof game.user.can === 'function' && !game.user.can('FILES_UPLOAD')) {
      const err = new Error('You do not have permission to upload files');
      err.code = 'no-permission';
      err.notified = false; // Foundry was never called - nothing has been shown yet.
      throw err;
    }

    const timestamp = Date.now();
    const extension = file.type.split('/')[1] || 'png';
    const filename = `wbe-image-${timestamp}.${extension}`;
    const newFile = new File([file], filename, {
      type: file.type
    });

    // Determine loading method (V12+ or V11)
    let uploadMethod;
    if (foundry.applications?.apps?.FilePicker?.implementation) {
      uploadMethod = foundry.applications.apps.FilePicker.implementation;
    } else {
      uploadMethod = FilePicker;
    }

    // IMPORTANT: FilePicker.upload does not throw for a server-side rejection (bad path,
    // quota, a permission re-check on the server, a network error it caught internally, ...) -
    // it shows its OWN ui.notifications.error (unless notify:false) and resolves to `false` or
    // a path-less object rather than rejecting the promise. The try/catch below only catches a
    // genuine synchronous/transport exception, which is rare in practice; the far more common
    // failure path is the falsy/path-less check further down. notify:false on this primary
    // attempt suppresses Foundry's own toast so this method's caller decides how to surface it.
    let uploadResult;
    let usedFallbackRetry = false;
    try {
      // Upload file - format: upload(source, path, file, options, uploadOptions)
      // For V12+: uploadOptions is separate object with notify, etc.
      uploadResult = await uploadMethod.upload("data", `worlds/${game.world.id}/`, newFile, {
        name: filename
      }, {
        notify: false  // Don't show Foundry's default notification
      });
    } catch (uploadError) {
      console.error('[InteractionManager] Upload error:', uploadError);
      // Retry without the 4th (uploadOptions) argument: kept for Foundry v11, whose
      // FilePicker.upload predates the separate notify-options object added later - passing it
      // was observed to make the primary call above throw synchronously instead of resolving,
      // unlike v12+ (where the primary call above already succeeds or resolves without
      // throwing, even on a server-side rejection - see the IMPORTANT note above). Not
      // reachable on v12+. Because the options object that disables Foundry's own notification
      // is exactly what this fallback omits, notify defaults to true here - a known v11-only
      // limitation: Foundry's own toast may already be showing by the time the caller decides
      // whether to show its own (hence `usedFallbackRetry`/`.notified` below).
      usedFallbackRetry = true;
      try {
        uploadResult = await uploadMethod.upload("data", `worlds/${game.world.id}/`, newFile, {
          name: filename
        });
      } catch (retryError) {
        console.error('[InteractionManager] Retry upload error:', retryError);
        const errorMsg = retryError.message || retryError.toString() || 'Unknown error';
        console.error('[InteractionManager] Full error details:', {
          error: retryError,
          user: game.user?.name,
          isGM: game.user?.isGM,
          canUpload: game.user?.can('FILES_UPLOAD')
        });
        const err = new Error(`Image upload failed: ${errorMsg}`);
        err.code = 'exception';
        err.notified = true; // v11 fallback path - Foundry may already have shown its own toast.
        throw err;
      }
    }

    if (!uploadResult || !uploadResult.path) {
      console.error('[InteractionManager] Upload rejected by the server:', {
        user: game.user?.name,
        isGM: game.user?.isGM,
        canUpload: game.user?.can('FILES_UPLOAD')
      });
      const err = new Error('Upload rejected by the server');
      err.code = 'rejected';
      // true only when the v11 fallback ran (no notify:false, so Foundry's own default toast
      // was not suppressed); the primary (v12+) attempt above always passes notify:false.
      err.notified = usedFallbackRetry;
      throw err;
    }

    return uploadResult.path;
  }

  /**
   * Insert image from system clipboard (Ctrl+V / Cmd+V for file) clipboard (Ctrl+V / Cmd+V for file)
   * Universal: uses Windows system clipboard: uses the system clipboard Windows
   * Architecturally correct: uses _createObjectAt to create object: uses _createObjectAt to create the object
   */
  async _handleImagePasteFromClipboard(file) {
    // Check if images are enabled
    if (!isFeatureEnabled('images')) {
      ui?.notifications?.warn?.('Image objects are disabled in module settings');
      return;
    }
    
    try {
      // Clear copied data (paste from system clipboard)
      this.copiedObjectData = null;

      // Preload image to get dimensions BEFORE loading
      const objectURL = URL.createObjectURL(file);
      const preloadImg = new Image();
      const dimensions = await new Promise((resolve, reject) => {
        preloadImg.onload = () => {
          URL.revokeObjectURL(objectURL);
          resolve({
            width: preloadImg.naturalWidth,
            height: preloadImg.naturalHeight
          });
        };
        preloadImg.onerror = () => {
          URL.revokeObjectURL(objectURL);
          reject(new Error('Failed to preload image'));
        };
        preloadImg.src = objectURL;
      });

      // Compensate for canvas zoom so pasted image has the same VISUAL size as the original
      // Without this, image would appear smaller when canvas is zoomed out
      const canvasZoom = getCanvasScale();
      const finalScale = 1 / canvasZoom;

      // Upload file via Foundry API (shared with Whiteboard.uploadImage - see _uploadImageFile)
      let uploadedPath;
      try {
        uploadedPath = await this._uploadImageFile(file);
      } catch (uploadError) {
        // Show exactly one message: skip ours when Foundry's own notification for this
        // failure is already on screen (uploadError.notified - see _uploadImageFile).
        if (!uploadError.notified) {
          ui.notifications.error(uploadError.message || 'Image upload failed');
        }
        return null;
      }

      // Calculate position (center under cursor)
      const screenX = this.lastMouseX ?? canvas.stage.x + canvas.stage.width / 2;
      const screenY = this.lastMouseY ?? canvas.stage.y + canvas.stage.height / 2;
      const scaledWidth = dimensions.width * finalScale;
      const scaledHeight = dimensions.height * finalScale;

      // Convert screen → world coordinates
      const t = canvas.stage.worldTransform;
      const det = t.a * t.d - t.b * t.c;
      const worldX = (t.d * (screenX - t.tx) - t.c * (screenY - t.ty)) / det;
      const worldY = (t.a * (screenY - t.ty) - t.b * (screenX - t.tx)) / det;

      // Center image under cursor (in world coordinates)
      const centeredX = worldX - scaledWidth / 2;
      const centeredY = worldY - scaledHeight / 2;

      // Create object via unified method (DRY!)
      // Pass screenX/Y for conversion, but override x/y for centering
      // _createObjectAt converts screenX/Y to world, but we override via options
      // ALTERNATIVE 1: Pass baseWidth/baseHeight for correct size calculation
      const obj = this._createObjectAt('image', screenX, screenY, {
        src: uploadedPath,
        width: dimensions.width,
        height: dimensions.height,
        baseWidth: dimensions.width, // Natural image dimensions
        baseHeight: dimensions.height, // Natural image dimensions
        x: centeredX,
        // Override x/y for centering (already in world coordinates)
        y: centeredY,
        scale: finalScale
      });
      return obj;
    } catch (error) {
      console.error('[InteractionManager] Image paste error:', error);
      ui.notifications.error("Image paste error");
      return null;
    }
  }

  /**
   * True if `el` (or one of its ancestors) carries `data-wbe-paste-target`, meaning WBE's own
   * paste handling should be skipped entirely for this element - see _handlePaste. Extracted
   * as its own (static, side-effect-free) method so the check itself is unit-testable in
   * isolation (main.mjs cannot be imported under vitest - see
   * tests/unit/object-type-api/paste-target.test.mjs, which mirrors this exact logic).
   * @param {Element|null} el
   * @returns {boolean}
   */
  static _isWbePasteTargetElement(el) {
    if (!el || typeof el.closest !== 'function') return false;
    return !!el.closest('[data-wbe-paste-target]');
  }

  /**
   * Event handler paste (Ctrl+V / Cmd+V)
   * Unified: handles both copied objects and system clipboard: handles both copied objects and the system clipboard, and system clipboard
   */
  async _handlePaste(e) {
    // Review finding 4: same "Disable all WBE hotkeys" gate as _handleCopy above - this window-
    // level `paste` listener fires independently of _handleKeyDown's own Ctrl+V handling (see the
    // NOTE below), so it needs its own early return, before any `e.preventDefault()`, so the
    // browser's default paste is left alone while hotkeys are disabled.
    if (isAllHotkeysDisabled()) {
      return;
    }

    // Ignore if editing text or input/textarea is active
    const target = e.target;
    const isEditable = target.isContentEditable || target.getAttribute('contenteditable') === 'true' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (isEditable) {
      return; // return; // Let the browser handle text paste
    }

    // Let an element opt out of WBE's paste handling entirely via data-wbe-paste-target (e.g.
    // a custom type's own portrait drop zone that wants to handle a pasted image itself,
    // without WBE also creating a board image object from the same paste). Checked on both the
    // event's target and document.activeElement: a paste event's target is not always the
    // focused element on every browser/input path, so either being inside the opt-out element
    // is enough. See object-type-api.md, "Interactive elements" / paste opt-out.
    if (InteractionManager._isWbePasteTargetElement(target) ||
        InteractionManager._isWbePasteTargetElement(document.activeElement)) {
      return; // Let the element's own paste handler run - WBE does nothing here.
    }

    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) {
      return;
    }

    const text = clipboardData.getData("text/plain");
    
    // DEBUG: Log what's in clipboard
    console.log('[InteractionManager] _handlePaste - clipboard text (first 100 chars):', text?.substring(0, 100));
    
    // PRIORITY 0: WBE clipboard data (cross-browser compatible JSON format)
    if (text && text.trim()) {
      try {
        const parsed = JSON.parse(text);
        if (parsed['wbe-clipboard'] && Array.isArray(parsed['wbe-clipboard'])) {
          const objects = parsed['wbe-clipboard'];
          console.log('[InteractionManager] Paste - detected WBE clipboard data:', objects.length, 'objects');
          e.preventDefault();
          e.stopPropagation();
          
          if (objects.length === 1) {
            // Single object - use normal paste flow (InteractionManager handles selection)
            this.copiedObjectData = { type: objects[0].type, data: objects[0] };
            await this._handleCopiedObjectPaste();
          } else if (objects.length > 1) {
            // Multiple objects - use mass selection paste
            await this.massSelection.paste(text);
          }
          return;
        }
      } catch (parseErr) {
        // Not JSON - continue to other paste handlers
        console.log('[InteractionManager] Paste - not valid JSON:', parseErr.message);
      }
    }
    
    // Fallback: internal mass clipboard (same browser, clipboard API failed)
    if (this.massSelection && this.massSelection.clipboard.length > 0 && this.massSelection.lastCopyWasMass) {
      const isSystemClipboardEmpty = !text || !text.trim();
      if (isSystemClipboardEmpty) {
        console.log('[InteractionManager] Paste - using internal mass clipboard:', this.massSelection.clipboard.length, 'objects');
        e.preventDefault();
        e.stopPropagation();
        await this.massSelection.paste();
        return;
      }
    }

    // PRIORITY 0.5: Check marker - is it our single object?
    // If marker found AND saved data exists - use it (like old code!)
    console.log('[InteractionManager] Paste - clipboard text:', text?.substring(0, 50), 'copiedObjectData:', this.copiedObjectData?.type);
    if (text && text.trim()) {
      // Check marker for text
      if (text.startsWith("[wbe-TEXT-COPY:")) {
        if (this.copiedObjectData && this.copiedObjectData.type === 'text') {
          e.preventDefault();
          e.stopPropagation();
          console.log('[InteractionManager] Pasting our text object from copiedObjectData');
          await this._handleCopiedObjectPaste();
          return;
        } else {
          // Marker found but data is missing or corrupted - show error, don't paste garbage
          e.preventDefault();
          e.stopPropagation();
          console.warn('[InteractionManager] Text marker found but copiedObjectData is missing or wrong type');
          ui.notifications?.warn?.('Failed to paste text object - copy data expired or corrupted');
          return;
        }
      }
      // Check marker for image
      if (text.startsWith("[wbe-IMAGE-COPY:")) {
        if (this.copiedObjectData && this.copiedObjectData.type === 'image') {
          e.preventDefault();
          e.stopPropagation();
          console.log('[InteractionManager] Pasting our image object from copiedObjectData');
          await this._handleCopiedObjectPaste();
          return;
        } else {
          // Marker found but data is missing or corrupted - show error, don't paste garbage
          e.preventDefault();
          e.stopPropagation();
          console.warn('[InteractionManager] Image marker found but copiedObjectData is missing or wrong type');
          ui.notifications?.warn?.('Failed to paste image object - copy data expired or corrupted');
          return;
        }
      }
      // Check universal marker for any object type (shapes, fate-cards, etc.)
      if (text.startsWith("[wbe-OBJECT-COPY:")) {
        if (this.copiedObjectData) {
          e.preventDefault();
          e.stopPropagation();
          console.log('[InteractionManager] Pasting object from copiedObjectData:', this.copiedObjectData.type);
          await this._handleCopiedObjectPaste();
          return;
        } else {
          e.preventDefault();
          e.stopPropagation();
          console.warn('[InteractionManager] Object marker found but copiedObjectData is missing');
          ui.notifications?.warn?.('Failed to paste object - copy data expired or corrupted');
          return;
        }
      }
    }

    // PRIORITY 1: Plain text from system clipboard
    // Simpler and more reliable than HTML - no formatting issues from external sources
    if (text && text.trim()) {
      e.preventDefault();
      e.stopPropagation();
      await this._handleTextPasteFromClipboard(text.trim(), false); // plain text
      return;
    }

    // PRIORITY 2: HTML - only for image URL detection (browser "Copy Image")
    const html = clipboardData.getData("text/html");
    if (html && html.trim()) {
      const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
      if (imgMatch) {
        const textContent = html.replace(/<[^>]*>/g, '').trim();
        if (!textContent || textContent.length < 10) {
          const imageUrl = imgMatch[1];
          console.log('[InteractionManager] Paste - detected image URL in HTML:', imageUrl.substring(0, 50));
          e.preventDefault();
          e.stopPropagation();
          await this._handleImageUrlPaste(imageUrl);
          return;
        }
      }
      // No image found, but no plain text either - use HTML as fallback
      e.preventDefault();
      e.stopPropagation();
      await this._handleTextPasteFromClipboard(html.trim(), true);
      return;
    }

    // PRIORITY 2: Image from system clipboard (only if no text)
    const items = clipboardData.items;
    console.log('[InteractionManager] Paste - clipboard items:', items?.length, 
      items ? Array.from(items).map(i => i.type).join(', ') : 'none');
    if (items) {
      for (let i = 0; i < items.length; i++) {
        console.log(`[InteractionManager] Paste - item[${i}]: type=${items[i].type}, kind=${items[i].kind}`);
        if (items[i].type.startsWith("image/")) {
          const imageFile = items[i].getAsFile();
          console.log('[InteractionManager] Paste - got image file:', imageFile?.size, imageFile?.type);
          if (imageFile) {
            e.preventDefault();
            e.stopPropagation();
            await this._handleImagePasteFromClipboard(imageFile);
            return;
          }
        }
      }
    }
    console.log('[InteractionManager] Paste - no image found in clipboard');
  }
}

// ==========================================
// 6. Foundry Persistence Adapter (Save/Load)
// ==========================================
/**
 * Whether this client writes the WBE data of the scene it is viewing to the database: one writer
 * per scene. Foundry's activeGM if they view this scene; otherwise the first active GM (by id) who
 * views it. With every GM on one scene this is the activeGM, as before. A GM on another scene (a
 * co-GM preparing the next scene, or parallel e2e workers on their own scenes) used to have
 * nobody saving their changes, because only the activeGM saved, and only its own scene.
 * @returns {boolean}
 */
function isSceneWriter() {
  const me = game.user;
  const sceneId = canvas?.scene?.id;
  if (!me?.isGM || !sceneId) return false;
  // Our own canvas is the truth for us; others' viewedScene arrives with their User update.
  const viewing = (u) => (u === me ? sceneId : u.viewedScene);
  const active = game.users?.activeGM;
  if (active && viewing(active) === sceneId) return active === me;
  const here = game.users.filter(u => u.active && u.isGM && viewing(u) === sceneId)
    .sort((a, b) => a.id.localeCompare(b.id));
  return here.length ? here[0] === me : active === me;
}

class FoundryPersistenceAdapter {
  constructor() {
    this.FLAG_SCOPE = MODULE_ID;
    // Dynamic type registry: serializationKey -> flagKey
    this._storageTypes = new Map();
    // Register built-in types
    this.registerStorageType('text', 'texts');
    this.registerStorageType('image', 'images');
  }

  /**
   * Register a storage type for persistence
   * @param {string} serializationKey - Key returned by object.getSerializationKey()
   * @param {string} flagKey - Foundry flag key for storage
   */
  registerStorageType(serializationKey, flagKey) {
    this._storageTypes.set(serializationKey, flagKey);
    console.log(`[Persistence] Registered storage type: ${serializationKey} -> ${flagKey}`);
  }

  /**
   * Get all registered storage types
   * @returns {Map<string, string>}
   */
  getStorageTypes() {
    return this._storageTypes;
  }

  /**
   * Get flag key for a serialization key
   * @param {string} serializationKey
   * @returns {string|null}
   */
  getFlagKey(serializationKey) {
    return this._storageTypes.get(serializationKey) || null;
  }

  /**
   * Generic save by type
   * @param {string} serializationKey - Key returned by object.getSerializationKey()
   * @param {Object} data - Data to save
   */
  async saveByType(serializationKey, data) {
    // SSOT: one writer per scene (prevents duplicate writes with multiple GMs)
    if (!isSceneWriter()) return;
    const flagKey = this._storageTypes.get(serializationKey);
    if (!flagKey) {
      console.warn(`[Persistence] Unknown storage type: ${serializationKey}`);
      return;
    }
    if (!canvas?.scene) {
      console.warn(`[Persistence] No scene available, skipping save for ${serializationKey}`);
      return;
    }
    try {
      await canvas.scene.setFlag(this.FLAG_SCOPE, flagKey, data);
    } catch (error) {
      console.error(`[Persistence] Failed to save ${serializationKey}:`, error);
      throw error;
    }
  }

  /**
   * Generic load by type
   * @param {string} serializationKey - Key returned by object.getSerializationKey()
   * @returns {Object}
   */
  async loadByType(serializationKey) {
    const flagKey = this._storageTypes.get(serializationKey);
    if (!flagKey) {
      console.warn(`[Persistence] Unknown storage type: ${serializationKey}`);
      return {};
    }
    if (!canvas?.scene) {
      console.warn(`[Persistence] No scene available, returning empty ${serializationKey}`);
      return {};
    }
    try {
      return await canvas.scene.getFlag(this.FLAG_SCOPE, flagKey) || {};
    } catch (error) {
      console.error(`[Persistence] Failed to load ${serializationKey}:`, error);
      return {};
    }
  }

  // Legacy methods for backward compatibility (delegate to generic)
  async saveTexts(texts) { return this.saveByType('text', texts); }
  async saveImages(images) { return this.saveByType('image', images); }
  async loadTexts() { return this.loadByType('text'); }
  async loadImages() { return this.loadByType('image'); }

  /**
   * Delete a specific key from nested flag object
   * CRITICAL: setFlag does not remove missing keys from nested object: setFlag setFlag does not remove missing keys from nested objects
   * Use unsetFlag to remove a specific key
   * 
   * In Foundry VTT unsetFlag(scope, key) In Foundry VTT, unsetFlag(scope, key) removes the entire flag
   * To remove a nested key, use unsetFlag(scope, "key.subkey") unsetFlag(scope, "key.subkey")
   * For example: unsetFlag(scope, "images.objectId") will remove objectId from images: unsetFlag(scope, "images.objectId") unsetFlag(scope, "images.objectId") will remove objectId from images images
   */
  async deleteObjectFromFlag(objectId, flagKey) {
    // SSOT: one writer per scene (prevents duplicate operations with multiple GMs)
    if (!isSceneWriter()) return;
    if (!canvas?.scene) {
      console.warn(`[Persistence] No scene available, skipping deleteObjectFromFlag`);
      return;
    }
    try {
      // Use unsetFlag to remove a specific key from a nested object
      // Format: unsetFlag(scope, "flagKey.objectId") will remove objectId from flagKey
      const path = `${flagKey}.${objectId}`;
      await canvas.scene.unsetFlag(this.FLAG_SCOPE, path);
      console.log(`[Persistence] Deleted ${objectId} from flag ${flagKey} using unsetFlag with path: ${path}`);
    } catch (error) {
      console.error(`[Persistence] Failed to deleteObjectFromFlag ${objectId} from ${flagKey}:`, error);
      throw error;
    }
  }

  /**
   * Refresh flag cache from the database (force update) (force update)
   * Used after removal to synchronize the cache
   */
  async refreshFlagCache(flagKey) {
    if (!canvas?.scene) {
      console.warn(`[Persistence] No scene available, skipping refreshFlagCache`);
      return;
    }
    try {
      // Refresh cache via updateSource - this will load the latest data from the database
      // CRITICAL: updateSource may reject with undefined in some browsers (Firefox on Linux)
      // Wrap in Promise.resolve to ensure we always have a proper error object
      const result = await Promise.resolve(canvas.scene.updateSource({}));
      console.log(`[Persistence] Refreshed flag cache for ${flagKey}`);
      return result;
    } catch (error) {
      // Handle undefined errors - some browsers may reject promises with undefined
      const errorMessage = error === undefined ? 'updateSource rejected with undefined' : error;
      console.error(`[Persistence] Failed to refreshFlagCache for ${flagKey}:`, errorMessage);
      // Do not throw an error - this is not critical, cache refresh failure doesn't break functionality
      return undefined;
    }
  }
}

// ==========================================
// 7. Persistence Controller (Save/Load)
// ==========================================
class PersistenceController {
  constructor(registry, foundryAdapter) {
    this.registry = registry;
    this.foundryAdapter = foundryAdapter;
    this._debouncedSave = null;
    this._saveTimeout = null;
    this._saveDelay = 300; // Debounce delay in ms
    this._isLoading = false; // this._isLoading = false; // Flag to prevent saving during loading
    this._isSaving = false; // this._isSaving = false; // Flag to prevent parallel saves
    this._isDeleting = false; // this._isDeleting = false; // Flag to prevent saving during deletion (race condition protection)
  }

  /**
   * Initialization: subscribe to Registry changes and activeGM handover
   */
  init() {
    // Subscribe to Registry changes for automatic saving
    this.registry.subscribe(this._handleRegistryChange.bind(this));
    
    // SSOT: Handle activeGM handover when a GM disconnects
    // If we become the new activeGM, trigger a catch-up save to persist any unsaved data
    Hooks.on('userConnected', (user, connected) => {
      if (!connected && user.isGM) {
        // A GM disconnected - check if we now write this scene
        if (isSceneWriter()) {
          console.log('[Persistence] Became the writer of this scene after GM disconnect, scheduling catch-up save');
          this._scheduleSave();
        }
      }
    });
    
    console.log(`[Persistence] Initialized (SSOT: one writer per scene)`);
  }

  /**
   * Handle Registry changes for automatic saving
   * 
   * ARCHITECTURE (SSOT - Single Source of Truth):
   * - Players: only send socket messages, DO NOT trigger saving
   * - Scene writer (isSceneWriter): the ONE GM per scene who saves its changes to the database
   * - Other GMs: receive socket updates but do NOT save (prevents duplicate writes)
   */
  _handleRegistryChange({ id, type, source }) {
    // Skip 'init' source - these are objects loaded from DB, not user actions
    if (source === 'init') return;
    
    // For deletion - do not check _isLoading (deletion is not blocked by loading)
    if (type === 'deleted') {
      // SSOT: only this scene's writer deletes from the database
      if (isSceneWriter()) {
        console.log(`[Persistence] Delete request: id=${id}, source=${source}, sceneWriter=true`);
        this._deleteFromDB(id);
      }
      return;
    }

    // For created/updated - check _isLoading
    if (this._isLoading) return;

    // SSOT: only this scene's writer saves to the database
    // This ensures single writer even with multiple GM users connected
    if (!isSceneWriter()) return;

    // ActiveGM saves all changes:
    // - source='local': own actions (creation, editing)
    // - source='remote': player/other GM actions (received via socket and applied to Registry)
    // Debounced saving of all objects
    this._scheduleSave();
  }

  /**
   * Schedule saving (debounced) (debounced)
   */
  _scheduleSave() {
    if (this._saveTimeout) {
      clearTimeout(this._saveTimeout);
    }
    this._saveTimeout = setTimeout(() => {
      this._saveTimeout = null;
      // CRITICAL: Handle async errors - _saveAll() is async and may reject
      // Without this, unhandled rejections cause "Uncaught (in promise) undefined" errors
      this._saveAll().catch(error => {
        console.error(`[Persistence] Failed to saveAll (from _scheduleSave):`, error);
        // Don't rethrow - saving failures are logged but don't break the app
      });
    }, this._saveDelay);
  }

  /**
   * Delete the object from the DB immediately
   * CRITICAL: setFlag does not delete keys, therefore the object must be explicitly deleted
   */
  async _deleteFromDB(id) {
    // The isGM check is already done in _handleRegistryChange

    // CRITICAL: Lock _saveAll during deletion to avoid race condition
    if (this._isSaving) {
      console.log(`[Persistence] Save in progress, waiting before delete`);
      while (this._isSaving) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }

    // NOTE: Do NOT cancel the shared _saveTimeout here. It may belong to a
    // completely unrelated object's pending update, and _saveAll's _isDeleting
    // guard below already reschedules instead of dropping it if it fires while
    // we're mid-delete. This object is safe from resurrection regardless: it
    // was already removed from registry.objects synchronously by
    // ObjectRegistry.unregister() before this method ever runs, so any save
    // - now or later - snapshots a registry that no longer contains it.
    this._isDeleting = true;

    try {
      console.log(`[Persistence] Starting deletion of ${id} from DB`);
      
      // Generic: iterate over all registered storage types
      const storageTypes = this.foundryAdapter.getStorageTypes();
      const typeData = new Map(); // serializationKey -> {data, wasIn}
      
      // Load current data for all types
      for (const [serKey, flagKey] of storageTypes) {
        const data = await this.foundryAdapter.loadByType(serKey);
        typeData.set(serKey, { data, flagKey, wasIn: id in data });
      }
      
      // Log status
      const statusParts = [];
      for (const [serKey, info] of typeData) {
        statusParts.push(`${serKey}=${info.wasIn}`);
      }
      console.log(`[Persistence] Object ${id} in DB: ${statusParts.join(', ')}`);
      
      // Delete from all types where object exists
      let wasDeleted = false;
      for (const [serKey, info] of typeData) {
        if (!info.wasIn) continue;
        
        try {
          await this.foundryAdapter.deleteObjectFromFlag(id, info.flagKey);
          wasDeleted = true;
          console.log(`[Persistence] Deleted ${id} from ${serKey} using unsetFlag`);
        } catch (error) {
          // Fallback: Use setFlag
          console.warn(`[Persistence] unsetFlag failed for ${serKey}, using setFlag fallback:`, error);
          delete info.data[id];
          await this.foundryAdapter.saveByType(serKey, info.data);
          wasDeleted = true;
          console.log(`[Persistence] Deleted ${id} from ${serKey} using setFlag fallback`);
        }
      }
      
      // Refresh cache for all types
      if (wasDeleted) {
        const refreshPromises = [];
        for (const [, info] of typeData) {
          refreshPromises.push(this.foundryAdapter.refreshFlagCache(info.flagKey));
        }
        await Promise.all(refreshPromises);
      }
      
      if (!wasDeleted) {
        console.warn(`[Persistence] Object ${id} not found in DB for deletion`);
      } else {
        // Verify deletion with retries
        let attempts = 0;
        const maxAttempts = 3;
        let stillExists = true;
        
        while (attempts < maxAttempts && stillExists) {
          attempts++;
          await new Promise(resolve => setTimeout(resolve, 100));
          
          // Check all types
          stillExists = false;
          for (const [serKey, info] of typeData) {
            if (!info.wasIn) continue;
            const dataAfter = await this.foundryAdapter.loadByType(serKey);
            if (id in dataAfter) {
              stillExists = true;
              console.warn(`[Persistence] Attempt ${attempts}/${maxAttempts}: Object ${id} still in ${serKey}!`);
              // Retry deletion
              delete dataAfter[id];
              await this.foundryAdapter.saveByType(serKey, dataAfter);
            }
          }
          
          if (!stillExists) {
            console.log(`[Persistence] Verified: Object ${id} deleted after ${attempts} attempt(s)`);
          }
        }
        
        if (stillExists) {
          console.error(`[Persistence] CRITICAL: Object ${id} STILL in DB after ${maxAttempts} attempts!`);
        }
      }
    } catch (error) {
      console.error(`[Persistence] Failed to delete ${id} from DB:`, error);
    } finally {
      this._isDeleting = false;
      console.log(`[Persistence] Completed deletion of ${id} from database`);
    }
  }

  /**
   * Save all objects to the DB
   * Uses toJSON() from objects (SSOT: Registry) toJSON() from objects (SSOT: Registry)
   */
  async _saveAll() {
    // SSOT: one writer per scene (single writer architecture)
    if (!isSceneWriter()) return;

    // Protection against parallel saves
    if (this._isSaving) {
      console.log(`[Persistence] Save already in progress, skipping`);
      return;
    }

    // CRITICAL: Do not save during deletion to avoid overwriting the deletion.
    // Reschedule instead of dropping this save outright - it may carry a pending
    // update (e.g. for a different object) that must not be lost just because a
    // delete happened to be in flight when the debounce timer fired.
    if (this._isDeleting) {
      console.log(`[Persistence] Deletion in progress, rescheduling save to avoid race condition`);
      this._scheduleSave();
      return;
    }

    this._isSaving = true;
    try {
      const allObjects = this.registry.getAll();

      // Generic: group objects by serialization key
      const dataByType = new Map(); // serializationKey -> { id: json }

      // Initialize buckets only for storage types whose object type is already known
      // to WBE (built-in, or a custom type that finished registerObjectType()). A
      // custom type can have its *storage* type registered (from the consumer
      // module's 'init' hook) well before its *object* type registers (e.g. from a
      // 'ready' hook that awaits a dynamic import) - see
      // whiteboard-experience/docs/object-type-api.md "Registration". Data saved
      // under that storage type before the object type registers is queued as
      // "pending" by loadAll()/loadPendingByType(), not held in this.registry - so
      // blindly creating an empty bucket here would save {} for it on the very next
      // debounced save and permanently wipe already-persisted data for an unrelated
      // reason. Skipping the bucket entirely leaves that flag key untouched; once the
      // type registers, the "Ensure bucket exists" fallback below creates a real
      // bucket from the now-loaded objects.
      for (const serKey of this.foundryAdapter.getStorageTypes().keys()) {
        if (Whiteboard.hasObjectType(this._serKeyToObjectType(serKey))) {
          dataByType.set(serKey, {});
        }
      }

      allObjects.forEach(obj => {
        const json = obj.toJSON(); // SSOT: the object knows how to serialize itself
        const key = obj.getSerializationKey();
        
        // Ensure bucket exists (for custom types registered after init)
        if (!dataByType.has(key)) {
          dataByType.set(key, {});
        }
        
        dataByType.get(key)[obj.id] = json;
      });

      // Save all types via generic API
      const savePromises = [];
      for (const [serKey, data] of dataByType) {
        savePromises.push(this.foundryAdapter.saveByType(serKey, data));
      }
      await Promise.all(savePromises);

      // Refresh cache for all types
      // CRITICAL: Wrap refreshFlagCache calls to handle potential undefined rejections
      // Some browsers (Firefox on Linux) may reject updateSource with undefined
      const refreshPromises = [];
      for (const flagKey of this.foundryAdapter.getStorageTypes().values()) {
        const promise = this.foundryAdapter.refreshFlagCache(flagKey).catch(error => {
          // refreshFlagCache already handles errors internally, but ensure we don't propagate undefined
          if (error === undefined) {
            console.warn(`[Persistence] refreshFlagCache rejected with undefined for ${flagKey}, continuing`);
            return undefined;
          }
          throw error;
        });
        refreshPromises.push(promise);
      }
      await Promise.all(refreshPromises);

      // Log summary
      const summary = Array.from(dataByType.entries())
        .map(([key, data]) => `${Object.keys(data).length} ${key}s`)
        .join(', ');
      console.log(`[Persistence] Saved ${summary}`);
    } catch (error) {
      console.error(`[Persistence] Failed to saveAll:`, error);
    } finally {
      this._isSaving = false;
    }
  }

  /**
   * Load all objects from the database
   */
  async loadAll() {
    this._isLoading = true;
    try {
      const storageTypes = this.foundryAdapter.getStorageTypes();
      const loadedCounts = {};
      const allRanks = [];

      // Load all registered storage types
      for (const [serKey] of storageTypes) {
        const data = await this.foundryAdapter.loadByType(serKey);
        const objectType = this._serKeyToObjectType(serKey);
        
        // Collect ranks for duplicate detection
        Object.entries(data).forEach(([id, objData]) => {
          allRanks.push({ id: id.slice(-6), rank: objData.rank || '(none)', type: objectType });
        });
        
        // Check if type is registered (built-in or custom)
        if (Whiteboard.hasObjectType(objectType)) {
          // Type registered - load immediately
          let loaded = 0;
          Object.values(data).forEach(objData => {
            try {
              const obj = InteractionManager._createObjectFromType(objectType, objData);
              this.registry.register(obj, 'init');  // 'init' = loading from DB, not user action
              loaded++;
            } catch (e) {
              console.warn(`[Persistence] Failed to load ${objectType} ${objData.id}: ${e.message}`);
            }
          });
          loadedCounts[objectType] = loaded;
        } else if (Object.keys(data).length > 0) {
          // Custom type not registered yet - store for deferred loading.
          // Review finding 7 (2nd bullet): MERGE into any already-queued pending entries for
          // this type instead of replacing the bucket outright - `loadAll()` can run more than
          // once per session (every `canvasReady`, on every scene switch), and a remote
          // 'created'/'updated' socket message for this same still-unregistered type
          // (`queuePendingObject`, below) can have queued an entry here in between two `loadAll`
          // calls, or even while this very `loadAll` call is awaiting `loadByType`. Overwriting
          // the bucket used to silently drop that entry.
          const pendingKey = `_pending${objectType.charAt(0).toUpperCase() + objectType.slice(1)}s`;
          if (!this[pendingKey]) this[pendingKey] = {};
          Object.assign(this[pendingKey], data);
          loadedCounts[objectType] = `${Object.keys(data).length} pending`;
          console.log(`[Persistence] ${objectType} type not registered yet, ${Object.keys(data).length} objects will be loaded when module initializes`);
        }
      }
      
      // Check for duplicate ranks
      const rankCounts = {};
      allRanks.forEach(r => {
        rankCounts[r.rank] = (rankCounts[r.rank] || 0) + 1;
      });
      const duplicates = Object.entries(rankCounts).filter(([_, count]) => count > 1);
      if (duplicates.length > 0) {
        console.warn(`[Persistence] ⚠️ DUPLICATE RANKS in DB:`, duplicates.map(([rank, count]) => `"${rank}": ${count} objects`).join(', '));
      }

      // Log summary
      const summary = Object.entries(loadedCounts)
        .map(([type, count]) => `${count} ${type}s`)
        .join(', ');
      console.log(`[Persistence] Loaded ${summary}`);
    } catch (error) {
      console.error(`[Persistence] Failed to loadAll:`, error);
    } finally {
      this._isLoading = false;
    }
  }
  
  /**
   * Convert serialization key to object type
   * @param {string} serKey - Serialization key (e.g., 'text', 'image', 'cards')
   * @returns {string} Object type (e.g., 'text', 'image', 'card')
   */
  _serKeyToObjectType(serKey) {
    // Handle plural forms: 'cards' -> 'card', 'texts' -> 'text'
    if (serKey.endsWith('s') && serKey !== 'text' && serKey !== 'image') {
      return serKey.slice(0, -1);
    }
    return serKey;
  }

  /**
   * Load pending objects of a specific type (called when type is registered after initial load)
   * @param {string} type - Object type to load
   */
  /**
   * Registration race fix (object-type-api.md "Registration race"): queues a remote
   * create/update payload for `type` when that type has not finished
   * `registerObjectType()` yet on THIS client - e.g. a socket 'created' message arriving in
   * the window between a consumer module's `Hooks.once('ready', ...)` starting a dynamic
   * import and that import resolving. Reuses the exact same "pending" cache
   * `loadAll()`/`loadPendingByType()` already use for data loaded from scene flags before a
   * custom type registers, so `registerObjectType()`'s existing call to
   * `loadPendingByType(type)` also flushes anything queued here - no separate flush path to
   * keep in sync. `data` here is always a full `toJSON()` snapshot (both the 'created'
   * payload and every 'updated' payload SocketController emits carry the object's complete
   * current state, not a partial diff - see `_emitSocketMessage`), so a later call for the
   * same `id` safely overwrites the earlier one with nothing lost, matching normal
   * last-write-wins semantics for the same object.
   * @param {string} type
   * @param {string} id
   * @param {object} data - full object JSON (must include `type`)
   */
  queuePendingObject(type, id, data) {
    const pendingKey = `_pending${type.charAt(0).toUpperCase() + type.slice(1)}s`;
    if (!this[pendingKey]) this[pendingKey] = {};
    this[pendingKey][id] = data;
  }

  /**
   * Review finding 7 (1st bullet): a remote 'deleted' for an id that is only sitting in a
   * pending bucket (its type never registered on this client, or hasn't yet) used to be a no-op
   * - `SocketController`'s 'deleted' handler only ever called `registry.unregister`, which finds
   * nothing for an id that was never registered. Left uncorrected, the delete is lost: once the
   * type eventually registers, `loadPendingByType` resurrects the object this client was just
   * told is gone. The 'deleted' payload carries no `type` (only `id`), so this scans every
   * `_pending*s` bucket rather than requiring the caller to know which one.
   * @param {string} id
   */
  removePendingObject(id) {
    for (const key of Object.keys(this)) {
      if (!key.startsWith('_pending') || !key.endsWith('s')) continue;
      const bucket = this[key];
      if (bucket && typeof bucket === 'object' && id in bucket) {
        delete bucket[id];
      }
    }
  }

  /**
   * Review finding 7 (3rd bullet): drops every queued pending entry, of every type, on a scene
   * switch. Pending entries are keyed only by object id - nothing in them says which scene they
   * belong to (see `queuePendingObject`'s doc comment: they are raw `toJSON()` snapshots) - so
   * without this, a pending entry queued while viewing scene A (a 'created'/'updated' for a
   * still-unregistering type) would survive into scene B and, once the type finally registers,
   * get loaded onto the WRONG scene's canvas. Called from `WhiteboardLayer`'s `canvasTearDown`
   * hook, alongside `_clearRegistryForSceneChange()` - the loaded-and-registered side of the same
   * "nothing survives a scene switch that wasn't just persisted" contract.
   */
  clearAllPending() {
    for (const key of Object.keys(this)) {
      if (key.startsWith('_pending') && key.endsWith('s')) {
        this[key] = null;
      }
    }
  }

  loadPendingByType(type) {
    const pendingKey = `_pending${type.charAt(0).toUpperCase() + type.slice(1)}s`;
    const pending = this[pendingKey];

    if (!pending || Object.keys(pending).length === 0) {
      return;
    }
    
    console.log(`[Persistence] Loading ${Object.keys(pending).length} pending ${type}s`);
    this._isLoading = true;
    
    try {
      let loaded = 0;
      Object.values(pending).forEach(data => {
        try {
          const obj = InteractionManager._createObjectFromType(type, data);
          this.registry.register(obj, 'init');  // 'init' = loading from DB, not user action
          loaded++;
        } catch (e) {
          console.warn(`[Persistence] Failed to load pending ${type} ${data.id}: ${e.message}`);
        }
      });
      console.log(`[Persistence] Loaded ${loaded} pending ${type}s`);
    } finally {
      this[pendingKey] = null;
      this._isLoading = false;
    }
  }

  /**
   * Resource cleanup
   */
  cleanup() {
    if (this._saveTimeout) {
      clearTimeout(this._saveTimeout);
      this._saveTimeout = null;
    }
  }
}

// ==========================================
// 8. Socket & Sync (Network)
// ==========================================
class SocketController {
  constructor(registry, interactionManager = null, layer = null) {
    this.registry = registry;
    this.interactionManager = interactionManager; // Explicit dependency for state checks
    this.layer = layer; // For access to DOM containers
    // Track last GM status check to avoid excessive checks
    this._lastGMStatusCheck = 0;
    this._lastGMStatus = null;
    this._gmCheckDebounceMs = 1000; // Check GM status at most once per second
    this.lockManager = null; // Authoritative lock orchestration (created in init)
  }
  init() {
    // Subscribe to Registry
    this.registry.subscribe(this._handleLocalChange.bind(this));

    // Authoritative locking: the activeGM arbitrates, everyone participates as requester.
    this.lockManager = new LockManager({
      emit: (action, data) => this.emit(action, data),
      now: wbeSyncNow,
      getSelfId: () => game.user?.id,
      getSelfName: () => game.user?.name,
      // We are the arbiter iff Foundry designates us as the (single) active GM.
      isActiveGM: () => !!game.users?.activeGM && game.user === game.users.activeGM,
      // An arbiter is reachable iff any active GM exists; otherwise editing is lock-free.
      hasArbiter: () => !!game.users?.activeGM,
      onLockApplied: (objectId, ownerId, ownerName) => this._applyLockVisual(objectId, ownerId, ownerName),
      onLockCleared: (objectId) => this._clearLockVisual(objectId),
    });

    // Listen to Socket
    console.log(`[Socket] Registering listener for ${SOCKET_NAME}`);
    game.socket.on(SOCKET_NAME, this._handleSocketMessage.bind(this));

    // Start arbiter reaper if we are the active GM, and (re)evaluate on connection changes.
    this.lockManager.startArbiterIfNeeded();
    Hooks.on('userConnected', (user, connected) => {
      // If we (now) are the activeGM, make sure the reaper is running.
      this.lockManager.startArbiterIfNeeded();
      // Arbiter fast-path: free all locks held by a user who just disconnected.
      if (!connected && user?.id) {
        this.lockManager.handleUserDisconnected(user.id);
      }
    });

    // Initialize GM status for non-GM users
    if (!game.user?.isGM) {
      this._lastGMStatus = hasConnectedGM();
      this._lastGMStatusCheck = Date.now();
    }
  }

  /**
   * Send a special socket message (for imageLock/imageUnlock and other actions) (for imageLock/imageUnlock and other actions)
   * @param {string} action - @param {string} action - Action (imageLock, imageUnlock, etc.) (imageLock, imageUnlock, etc.)
   * @param {object} data - @param {object} data - Data to send
   */
  emit(action, data) {
    if (!game.socket) {
      console.warn(`[Socket] game.socket not available, skipping ${action}`);
      return;
    }
    const payload = {
      action: action,
      ...data,
      sceneId: canvas.scene?.id, // Scene ID to filter messages by scene
      timestamp: wbeSyncNow(), // Server-synchronized clock (see wbeSyncNow)
      userId: game.user?.id
    };
    try {
      game.socket.emit(SOCKET_NAME, payload);
      console.log(`[Socket] Emitted ${action}`, data);
    } catch (error) {
      console.error(`[Socket] Failed to emit ${action}:`, error);
    }
  }
  _handleLocalChange({
    id,
    type,
    data,
    source,
    changes
  }) {
    // Only broadcast LOCAL user actions
    // 'remote' = received from another client (don't echo back)
    // 'init' = loading from DB (don't broadcast existing objects)
    if (source !== 'local') return;

    // UI-only properties that should NOT be sent to other clients
    // These are local UI state, not shared data
    const UI_ONLY_PROPS = ['selected', 'massSelected'];

    // For 'updated' type: filter out UI-only changes
    if (type === 'updated' && changes) {
      const changeKeys = Object.keys(changes);
      // Filter out UI-only properties
      const dataChanges = changeKeys.filter(key => !UI_ONLY_PROPS.includes(key));
      // If ALL changes are UI-only - skip socket entirely
      if (dataChanges.length === 0) {
        // No data changes, only UI state - don't send to socket
        return;
      }
    }

    // During drag: skip socket emit to prevent socket spam on every pixel
    // Socket will be updated only once in _endDrag() with final position
    // Check if object is being dragged via explicit dependency
    if (type === 'updated' && this.interactionManager?.isDragging(id)) {
      // Object is being dragged - skip socket emit, will be sent in _endDrag()
      return;
    }

    // During scale resize: skip socket emit to prevent socket spam on every pixel
    // Socket will be updated only once in _endScaleResize() with final scale
    // Borders and gizmo are updated locally via Layer during scale resize (not affected by socket skip)
    if (type === 'updated' && this.interactionManager?.isScaling(id)) {
      // Object is being scaled - skip socket emit, will be sent in _endScaleResize()
      return;
    }

    // During crop drag: skip socket emit to prevent socket spam on every pixel
    // Socket will be updated only once in _endCropDrag() with final crop values
    if (type === 'updated' && this.interactionManager?.isCroppingDrag(id)) {
      // Object is being crop-dragged - skip socket emit, will be sent in _endCropDrag()
      return;
    }

    // Check if socket is available (may not be ready during tests or early init)
    if (!game.socket) {
      console.warn(`[Socket] game.socket not available, skipping ${type} for ${id}`);
      return;
    }
    
    // Check GM status before emitting (only for non-GM users, with debounce)
    // This ensures indicator updates when player interacts, even if Hooks don't fire
    if (!game.user?.isGM) {
      const now = Date.now();
      if (now - this._lastGMStatusCheck >= this._gmCheckDebounceMs) {
        const currentGMStatus = hasConnectedGM();
        if (this._lastGMStatus !== null && this._lastGMStatus !== currentGMStatus) {
          console.log('[GM Warning] Socket: GM status changed during interaction, hasGM =', currentGMStatus);
          updateGMWarningIndicator();
        }
        this._lastGMStatus = currentGMStatus;
        this._lastGMStatusCheck = now;
      }
    }
    
    console.log(`[Socket] Emitting ${type} for ${id}`);
    const jsonData = data ? data.toJSON ? data.toJSON() : data : null;
    // CRITICAL: Log content for debugging text transmission
    if (type === 'created' && jsonData && jsonData.type === 'text') {
      console.log(`[Socket] Created text object: id=${id}, text="${jsonData.text}", textLength=${jsonData.text?.length || 0}`);
    }
    if (type === 'updated' && jsonData && jsonData.type === 'text') {
      console.log(`[Socket] Updated text object: id=${id}, text="${jsonData.text}", textLength=${jsonData.text?.length || 0}`);
    }
    const payload = {
      action: type,
      // 'created', 'updated', 'deleted'
      id: id,
      data: jsonData,
      sceneId: canvas.scene?.id, // Scene ID to filter messages by scene
      timestamp: wbeSyncNow(), // Server-synchronized clock to prevent race conditions (see wbeSyncNow)
      userId: game.user?.id // For debugging
    };
    try {
      game.socket.emit(SOCKET_NAME, payload);
    } catch (error) {
      console.error(`[Socket] Failed to emit ${type} for ${id}:`, error);
    }
  }
  /**
   * @param {object} payload - what the sender passed to game.socket.emit
   * @param {string} [senderId] - playersCanEdit: the sending user's id as attached by the Foundry
   *   server to every module socket message (its handleCustomSocket emits
   *   `(event, data, socket.user.id)`; read from the shipped 14.365 server, and core's own
   *   A/V client consumes the same argument). Undefined on a core that does not pass it,
   *   in which case the payload's self-reported userId is the only identity available.
   */
  _handleSocketMessage(payload, senderId) {
    console.log(`[Socket] Received message`, payload);
    const {
      action,
      id,
      data,
      sceneId,
      timestamp,
      userId
    } = payload;

    // playersCanEdit: while "Players Can Edit the Whiteboard" is off, a non-GM client's
    // object mutations and lock requests/renewals are ignored by every client - in
    // particular by the activeGM, the only client that writes scene flags. The sender is
    // judged by the id the server attached to the message (senderId), which a client cannot
    // forge, so on a core that passes it (v14 does) this holds even against a player crafting
    // raw socket messages from the console; the payload's self-reported userId is only the
    // fallback. Let through: gmStatusChange (informational) and a lockRelease whose payload
    // names the sender itself - a player who held an edit lock when the GM flipped the
    // setting must still be able to give it back (applyBoardAccess ends the edit, and the
    // resync's teardown releases again), or the arbiter keeps that object locked against
    // the GM until the lock expires. The arbiter frees only the sender's own lock. Must run
    // before the LockManager and the scene filter below.
    const from = senderId ?? userId;
    const passesWhileLocked = action === 'gmStatusChange' ||
      (action === 'lockRelease' && userId === from);
    if (!passesWhileLocked && !canUserEditBoard(from)) {
      console.log(`[Socket] Ignoring ${action} from ${from}: players cannot edit the board`);
      return;
    }

    // Authoritative lock protocol (lockRequest/lockGranted/lockDenied/lockRenew/lockRelease/
    // lockReleased) is fully handled by the LockManager. Locks are keyed by object id, not by
    // scene, so this MUST run before the scene filter below: a GM who is merely *viewing* a
    // different scene (Scene#view(), not activate() - canvas.scene.id changes but the real
    // active scene and every other client are untouched) must still arbitrate lock requests
    // for the real active scene. If this consumed the message, stop here.
    if (this.lockManager?.handleMessage(action, payload)) return;

    // CRITICAL: Filter by scene - ignore object-sync messages from other scenes
    // This prevents cross-scene object pollution
    if (sceneId && canvas.scene?.id && sceneId !== canvas.scene.id) {
      console.log(`[Socket] Ignoring message from different scene: ${sceneId} (current: ${canvas.scene.id})`);
      return;
    }

    // CRITICAL: Log content for debugging text retrieval
    if (action === 'created' && data && data.type === 'text') {
      console.log(`[Socket] Received created text: id=${id}, text="${data.text}", textLength=${data.text?.length || 0}`);
    }
    if (action === 'updated' && data && data.type === 'text') {
      console.log(`[Socket] Received updated text: id=${id}, text="${data.text}", textLength=${data.text?.length || 0}`);
    }

    // We receive plain JSON, need to hydrate if creating
    if (action === 'created') {
      // Duplicate protection: if the object already exists in Registry (created locally),
      // do not register it again with source='remote'
      // This prevents overwriting locally created objects with remote data
      const existingObj = this.registry.get(id);
      if (existingObj) {
        console.log(`[Socket] Object ${id} already exists in Registry, skipping remote registration`, {
          existingId: existingObj.id,
          existingType: existingObj.type,
          registrySize: this.registry.objects?.size || 0
        });
        return;
      }

      // Registration race fix (bugfix-level, object-type-api.md "Registration race"): a
      // custom type's *storage* type can register (consumer's 'init' hook) well before its
      // *object* type finishes registering (e.g. a 'ready' hook awaiting a dynamic import -
      // fate-card's own pattern). A 'created' socket message for that type arriving in that
      // window used to throw "Unknown object type" out of _createObjectFromType, uncaught,
      // permanently losing the create for this client (it never appeared until a reload).
      // Queue it instead, exactly like data loaded from scene flags before the type
      // registers is queued by loadAll() - registerObjectType() already flushes this same
      // "pending" cache via loadPendingByType() as soon as the type registers, so nothing
      // extra is needed on that side.
      if (!Whiteboard.hasObjectType(data?.type)) {
        console.warn(`[Socket] Object type "${data?.type}" not registered yet on this client - queuing 'created' for ${id} until it registers`);
        Whiteboard.persistence?.queuePendingObject(data.type, id, data);
        return;
      }

      console.log(`[Socket] Registering remote object ${id}`, {
        registrySizeBefore: this.registry.objects?.size || 0
      });
      // DRY: Use a factory instead of multiple if/else
      const obj = InteractionManager._createObjectFromType(data.type, data);
      this.registry.register(obj, 'remote');
      console.log(`[Socket] Registered remote object ${id}`, {
        registrySizeAfter: this.registry.objects?.size || 0
      });
    } else if (action === 'updated') {
      // Registration race fix (continued): an 'updated' message for an id this client has
      // never registered (the object's own 'created' message is itself still queued as
      // pending above, or was queued on a previous 'updated' too) used to be silently
      // dropped by ObjectRegistry.update()'s `if (this.objects.has(id))` guard - not a
      // crash, but a real data loss for whatever changed in that update. Every 'updated'
      // payload is already a full toJSON() snapshot (see queuePendingObject's doc comment),
      // so queuing/overwriting the same pending entry is exactly as correct as queuing the
      // 'created' payload would have been - nothing is lost, and loadPendingByType() only
      // ever reads the latest snapshot for a given id.
      if (!this.registry.get(id) && data && !Whiteboard.hasObjectType(data.type)) {
        console.warn(`[Socket] Object type "${data.type}" not registered yet on this client - queuing 'updated' for unknown id ${id} until it registers`);
        Whiteboard.persistence?.queuePendingObject(data.type, id, data);
        return;
      }

      // CRITICAL: Skip updates for locked objects (being cropped/edited by another user)
      // BUT: Accept updates from the lock owner (final values after they finish)
      const container = document.getElementById(id);
      if (container) {
        const lockedBy = container.dataset.lockedBy;
        // "Lock means lock" (spec §7b): a held lock blocks ALL remote mutations by non-owners.
        // Skip if: object is locked AND lock is not by us AND update is not from the lock owner.
        if (lockedBy && lockedBy !== game.user?.id && userId !== lockedBy) {
          console.log(`[Socket] Skipping update for locked object ${id} (locked by ${lockedBy}, update from ${userId})`);
          return;
        }
      }

      // 🔍 SCALE DEBUG: Log socket update with scale
      if (data && data.scale !== undefined) {
        const obj = this.registry.get(id);
        const oldScale = obj?.scale;
        console.log(`[SCALE DEBUG] Socket update: id=${id?.slice(-6)}, OLD scale=${oldScale}, NEW scale=${data.scale}, timestamp=${timestamp}, userId=${userId}`, {
          timestamp: Date.now(),
          socketTimestamp: timestamp,
          oldScale,
          newScale: data.scale,
          userId
        });
      }
      // Pass metadata with timestamp to prevent race conditions
      this.registry.update(id, data, 'remote', {
        timestamp: timestamp || wbeSyncNow(), // Server-synchronized clock (see wbeSyncNow)
        userId: userId
      });
    } else if (action === 'deleted') {
      this.registry.unregister(id, 'remote');
      // Review finding 7 (1st bullet): also drop `id` from any pending-type queue it might be
      // sitting in - see `removePendingObject`'s own doc comment.
      Whiteboard.persistence?.removePendingObject(id);
    } else if (action === 'gmStatusChange') {
      // Handle GM status change (online/offline)
      // Update indicator on all clients when GM connects/disconnects
      const { hasGM } = payload;
      console.log('[GM Warning] Socket: GM status changed, hasGM =', hasGM);
      updateGMWarningIndicator();
    }
  }

  /**
   * Render another user's lock locally (LockManager onLockApplied callback). Type-agnostic:
   * works for text, image, and shape containers alike (they all resolve via getObjectContainer
   * = document.getElementById(id)). Sets `data-editing` so the existing mousedown handler blocks
   * interaction with the locked object, and force-deselects it here if we had it selected.
   * See specs/authoritative-lock-design.md §7b.
   */
  _applyLockVisual(objectId, ownerId, ownerName) {
    if (ownerId === game.user?.id) return; // never render our own lock
    const container = this.layer?.getObjectContainer(objectId);
    if (!container) return;

    container.dataset.lockedBy = ownerId;
    container.setAttribute('data-locked-by-name', ownerName || ownerId);
    container.setAttribute('data-editing', 'true'); // blocks clicks via mousedown-handlers
    container.classList.add('wbe-object-locked');

    if (!container.querySelector('.wbe-lock-overlay')) {
      const lockOverlay = document.createElement('div');
      lockOverlay.className = 'wbe-lock-overlay';
      lockOverlay.style.cssText = `
        position: absolute; top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(0, 0, 0, 0.18); pointer-events: none; z-index: 1000;
      `;
      const badge = document.createElement('div');
      badge.className = 'wbe-lock-badge';
      badge.style.cssText = `
        position: absolute; top: -6px; left: -6px; width: 20px; height: 20px;
        background: #4a9eff; border-radius: 50%; display: flex; align-items: center;
        justify-content: center; gap: 1px; font-size: 7px; font-weight: 600; color: white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.25); font-family: sans-serif; letter-spacing: 0;
        line-height: 1; pointer-events: none;
      `;
      badge.title = ownerName || ownerId || '';
      const pencil = document.createElement('i');
      pencil.className = 'fas fa-pencil-alt';
      pencil.style.cssText = 'font-size: 6px; color: white;';
      const initialSpan = document.createElement('span');
      initialSpan.textContent = (ownerName || ownerId || '?')[0].toUpperCase();
      badge.appendChild(pencil);
      badge.appendChild(initialSpan);
      lockOverlay.appendChild(badge);
      container.appendChild(lockOverlay);
    }

    // If we had this object selected on this client, deselect it.
    if (this.interactionManager?.selectedId === objectId) {
      this.interactionManager._deselect();
    }
    console.log(`[Socket] ${objectId} locked by ${ownerName || ownerId}`);
  }

  /**
   * Clear a lock's local rendering (LockManager onLockCleared callback). Type-agnostic;
   * no-op if the container/overlay is absent.
   */
  _clearLockVisual(objectId) {
    const container = this.layer?.getObjectContainer(objectId);
    if (!container) return;
    delete container.dataset.lockedBy;
    container.removeAttribute('data-locked-by-name');
    container.removeAttribute('data-editing');
    container.classList.remove('wbe-object-locked');
    const lockOverlay = container.querySelector('.wbe-lock-overlay');
    if (lockOverlay) lockOverlay.remove();
    console.log(`[Socket] ${objectId} unlocked`);
  }
}

// ==========================================
// GM Warning Indicator
// ==========================================

/**
 * Check if any GM is currently connected and active
 * @returns {boolean} True if at least one GM is active
 */
function hasConnectedGM() {
  if (!game.users) {
    console.log('[GM Warning] hasConnectedGM: game.users is not available');
    return false;
  }
  
  // Log all users for debugging
  const allUsers = Array.from(game.users.values());
  const gmUsers = allUsers.filter(u => u.isGM);
  console.log('[GM Warning] All users:', allUsers.map(u => ({ id: u.id, name: u.name, isGM: u.isGM, active: u.active })));
  console.log('[GM Warning] GM users:', gmUsers.map(u => ({ id: u.id, name: u.name, active: u.active })));
  
  // Optimized for Collection: iterate directly without creating array
  for (const user of game.users.values()) {
    if (user.active && user.isGM) {
      console.log('[GM Warning] hasConnectedGM: TRUE - Found active GM:', user.name);
      return true;
    }
  }
  
  console.log('[GM Warning] hasConnectedGM: FALSE - No active GM found');
  return false;
}

/**
 * Inject GM warning indicator CSS styles
 */
function injectGMWarningIndicatorCSS() {
  if (document.getElementById("wbe-gm-warning-indicator-style")) return;
  
  const style = document.createElement("style");
  style.id = "wbe-gm-warning-indicator-style";
  style.textContent = `
    .wbe-gm-warning-indicator {
      position: fixed;
      top: -2px; 
      max-height: 32px;
      left: 40%;
      background: rgba(200, 50, 50, 0.9);  /* Red background for warning */
      color: white;
      padding: 8px 12px;
      border-radius: 4px;
      font-size: 14px;
      font-weight: bold;
      z-index: ${ZINDEX_GM_WARNING_INDICATOR};
      display: none;
      border: 1px solid rgba(255, 100, 100, 0.8);  /* Red border */
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
      /* Information only: clicks pass through, e.g. to the WBE toolbar's handle under it */
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Create GM warning indicator element
 */
function createGMWarningIndicator() {
  // Check if already exists
  if (document.getElementById("wbe-gm-warning-indicator")) return;
  
  const indicator = document.createElement("div");
  indicator.className = "wbe-gm-warning-indicator";
  indicator.id = "wbe-gm-warning-indicator";
  document.body.appendChild(indicator);
}

/**
 * Update GM warning indicator visibility and text
 */
function updateGMWarningIndicator() {
  const indicator = document.getElementById("wbe-gm-warning-indicator");
  if (!indicator) {
    console.log('[GM Warning] updateGMWarningIndicator: Indicator element not found');
    return;
  }
  
  // Hide for GM (GM doesn't need this warning). playersCanEdit: hide for a locked-out player too -
  // nothing of theirs can be saved, so "you can't save" would only confuse.
  if (game.user?.isGM || isBoardReadOnly()) {
    console.log('[GM Warning] updateGMWarningIndicator: GM or read-only player, hiding indicator');
    indicator.style.display = "none";
    return;
  }
  
  // Check if GM is connected
  const hasGM = hasConnectedGM();
  console.log('[GM Warning] updateGMWarningIndicator: hasGM =', hasGM);
  
  if (!hasGM) {
    console.log('[GM Warning] updateGMWarningIndicator: Showing warning - GM is not online');
    indicator.textContent = "GM is not online, you can't save WBE content!";
    indicator.style.display = "flex";
  } else {
    console.log('[GM Warning] updateGMWarningIndicator: Hiding warning - GM is online');
    indicator.style.display = "none";
  }
}

/**
 * Initialize GM warning indicator system
 */
function _initGMWarningIndicator() {
  // Inject CSS styles
  injectGMWarningIndicatorCSS();
  
  // Create indicator element
  createGMWarningIndicator();
  
  // Initial update
  updateGMWarningIndicator();
  
  // Subscribe to user events - FILTERED BY GM
  // Only update indicator when GM status changes, not for all users
  Hooks.on("updateUser", (user, data, _options, _userId) => {
    console.log('[GM Warning] updateUser Hook fired:', {
      userId: user.id,
      userName: user.name,
      isGM: user.isGM,
      active: user.active,
      dataActive: data.active,
      hasActiveInData: data.hasOwnProperty("active"),
      allData: data
    });
    
    // Only process GM users
    if (!user.isGM) {
      console.log('[GM Warning] updateUser: Not a GM user, skipping');
      return;
    }
    
    // Only update if active status changed
    if (data.hasOwnProperty("active")) {
      console.log('[GM Warning] updateUser: GM active status changed, scheduling update. data.active =', data.active);
      
      // Send socket event to notify all clients about GM status change
      // Check hasConnectedGM() after update (user is already updated in game.users)
      // This ensures instant synchronization even if game.users is not synced on other clients yet
      if (game.socket) {
        // Use requestAnimationFrame to ensure game.users is updated before checking
        requestAnimationFrame(() => {
          const hasGM = hasConnectedGM();
          try {
            game.socket.emit(SOCKET_NAME, {
              action: 'gmStatusChange',
              hasGM: hasGM,
              timestamp: Date.now(),
              userId: game.user?.id
            });
            console.log('[GM Warning] Socket: Sent gmStatusChange event, hasGM =', hasGM);
          } catch (error) {
            console.error('[GM Warning] Socket: Failed to emit gmStatusChange:', error);
          }
        });
      }
      
      // Double requestAnimationFrame to ensure game.users is synchronized
      // First frame: wait for Foundry's internal updates
      // Second frame: ensure DOM and game.users are fully updated
      requestAnimationFrame(() => {
        console.log('[GM Warning] updateUser: First RAF frame');
        requestAnimationFrame(() => {
          console.log('[GM Warning] updateUser: Second RAF frame, calling updateGMWarningIndicator');
      updateGMWarningIndicator();
        });
      });
    } else {
      console.log('[GM Warning] updateUser: No active status change in data');
    }
  });
  
  Hooks.on("createUser", (user, _options, _userId) => {
    console.log('[GM Warning] createUser Hook fired:', {
      userId: user.id,
      userName: user.name,
      isGM: user.isGM,
      active: user.active
    });
    
    // Only process GM users
    if (user.isGM) {
      console.log('[GM Warning] createUser: GM user created, scheduling update');
      
      // Send socket event to notify all clients about GM status change
      if (game.socket && user.active) {
        try {
          game.socket.emit(SOCKET_NAME, {
            action: 'gmStatusChange',
            hasGM: true,
            timestamp: Date.now(),
            userId: game.user?.id
          });
          console.log('[GM Warning] Socket: Sent gmStatusChange event (createUser), hasGM = true');
        } catch (error) {
          console.error('[GM Warning] Socket: Failed to emit gmStatusChange:', error);
        }
      }
      
      // Double requestAnimationFrame to ensure game.users is synchronized
      requestAnimationFrame(() => {
        console.log('[GM Warning] createUser: First RAF frame');
        requestAnimationFrame(() => {
          console.log('[GM Warning] createUser: Second RAF frame, calling updateGMWarningIndicator');
      updateGMWarningIndicator();
        });
      });
    } else {
      console.log('[GM Warning] createUser: Not a GM user, skipping');
    }
  });
  
  Hooks.on("deleteUser", (user, _options, _userId) => {
    console.log('[GM Warning] deleteUser Hook fired:', {
      userId: user.id,
      userName: user.name,
      isGM: user.isGM,
      active: user.active
    });
    
    // Only process GM users
    if (user.isGM) {
      console.log('[GM Warning] deleteUser: GM user deleted, scheduling update');
      
      // Send socket event to notify all clients about GM status change
      // Check if any other GM is still active
      const hasOtherGM = hasConnectedGM();
      if (game.socket) {
        try {
          game.socket.emit(SOCKET_NAME, {
            action: 'gmStatusChange',
            hasGM: hasOtherGM,
            timestamp: Date.now(),
            userId: game.user?.id
          });
          console.log('[GM Warning] Socket: Sent gmStatusChange event (deleteUser), hasGM =', hasOtherGM);
        } catch (error) {
          console.error('[GM Warning] Socket: Failed to emit gmStatusChange:', error);
        }
      }
      
      // Double requestAnimationFrame to ensure game.users is synchronized
      requestAnimationFrame(() => {
        console.log('[GM Warning] deleteUser: First RAF frame');
        requestAnimationFrame(() => {
          console.log('[GM Warning] deleteUser: Second RAF frame, calling updateGMWarningIndicator');
      updateGMWarningIndicator();
        });
      });
    } else {
      console.log('[GM Warning] deleteUser: Not a GM user, skipping');
    }
  });
}

// ==========================================
// Main Entry
// ==========================================
class Whiteboard {
  // Registry for custom object types (extensibility API)
  static _customTypes = new Map();
  
  // Registry for UI selectors to ignore in hit-test (extensibility API)
  static _uiSelectors = new Set();

  /**
   * Register a custom object type (extensibility API for other modules)
   * 
   * @param {string} type - Unique type identifier (e.g., 'card', 'note')
   * @param {Object} config - Type configuration
   * @param {Function} config.ViewClass - Class extending WhiteboardObject with render() method
   * @param {Function} [config.PanelClass] - Optional panel class with show(id)/hide() methods
   * @param {Function} [config.factory] - Optional factory function (data) => instance
   * 
   * @example
   * // In your module:
   * Hooks.once('ready', () => {
   *   window.Whiteboard.registerObjectType('card', {
   *     ViewClass: FateCardView,
   *     PanelClass: FateCardPanel,
   *     factory: (data) => new FateCardView(data)
   *   });
   * });
   */
  static registerObjectType(type, config) {
    if (!type || typeof type !== 'string') {
      throw new Error('registerObjectType: type must be a non-empty string');
    }
    if (!config || !config.ViewClass) {
      throw new Error('registerObjectType: config.ViewClass is required');
    }
    
    this._customTypes.set(type, config);
    console.log(`${MODULE_ID} | Registered custom type: ${type}`);
    
    // If already initialized, register panel immediately
    if (this.interaction?.panels && config.PanelClass) {
      this.interaction.panels[type] = new config.PanelClass(this.registry, this.layer);
    }
    
    // Load pending objects of this type (if any were saved before type was registered)
    if (this.persistence && this.persistence.loadPendingByType) {
      this.persistence.loadPendingByType(type);
    }
    
    return true;
  }

  /**
   * Check if a custom type is registered
   * @param {string} type - Type identifier
   * @returns {boolean}
   */
  static hasObjectType(type) {
    return type === 'text' || type === 'image' || this._customTypes.has(type);
  }

  /**
   * Get custom type config
   * @param {string} type - Type identifier
   * @returns {Object|null}
   */
  static getObjectTypeConfig(type) {
    return this._customTypes.get(type) || null;
  }

  /**
   * Object-type API addition (bugfix-level, documented in docs/object-type-api.md): whether
   * `user` is allowed to create a new instance of `type` on THIS client. Built-in types
   * (`text`, `image`) and any custom type registered without a `canCreate` config are always
   * allowed (opt-in veto, not opt-in permission) - only a registered type whose `config.
   * canCreate(user)` explicitly returns `false` refuses. This is a client-side check only
   * (like every other WBE permission check - `canDelete`, the GM-only toolbar buttons): it
   * gates the local creation call, not the socket/persistence layer, so it does not stop a
   * determined non-GM from creating one via the browser console with WBE's own APIs, only
   * from doing so through the normal UI paths this function is wired into.
   * @param {string} type
   * @param {object} user - a Foundry User (typically `game.user`)
   * @returns {boolean}
   */
  static canCreateType(type, user) {
    const config = this.getObjectTypeConfig(type);
    if (!config?.canCreate) return true;
    return config.canCreate(user) !== false;
  }

  /**
   * Register a storage type for persistence
   * Call this when registering a custom object type that needs DB persistence
   * @param {string} serializationKey - Key returned by object.getSerializationKey()
   * @param {string} flagKey - Foundry flag key for storage (e.g., 'cards')
   * @example
   * // In your module:
   * Whiteboard.registerStorageType('cards', 'cards');
   * Whiteboard.registerObjectType('card', { ViewClass: FateCardView, ... });
   */
  static registerStorageType(serializationKey, flagKey) {
    if (this.persistenceAdapter) {
      this.persistenceAdapter.registerStorageType(serializationKey, flagKey);
    } else {
      // Store for later registration when persistence is initialized
      if (!this._pendingStorageTypes) {
        this._pendingStorageTypes = [];
      }
      this._pendingStorageTypes.push({ serializationKey, flagKey });
      console.log(`${MODULE_ID} | Queued storage type registration: ${serializationKey} -> ${flagKey}`);
    }
  }

  /**
   * Register a UI selector to ignore in hit-test (extensibility API)
   * Use this for custom panels that should not trigger object deselection
   * 
   * @param {string} selector - CSS selector (e.g., '.my-panel', '#my-ui')
   * 
   * @example
   * window.Whiteboard.registerUISelector('.my-custom-panel');
   */
  static registerUISelector(selector) {
    if (!selector || typeof selector !== 'string') return;
    this._uiSelectors.add(selector);
    console.log(`${MODULE_ID} | Registered UI selector: ${selector}`);
  }

  /**
   * Check if selector is registered as UI element
   * @param {string} selector
   * @returns {boolean}
   */
  static isRegisteredUISelector(selector) {
    return this._uiSelectors.has(selector);
  }

  /**
   * Get all registered UI selectors
   * @returns {Set<string>}
   */
  static getUISelectors() {
    return this._uiSelectors;
  }

  /**
   * Get all container selectors (built-in + custom types)
   * Used for hit-testing and DOM queries
   * @returns {string} CSS selector string
   */
  static getAllContainerSelectors() {
    const selectors = ['.wbe-text-container', '.wbe-image-container'];
    
    // Add selectors from custom types
    for (const [type, config] of this._customTypes) {
      if (config.ViewClass?.prototype?.getContainerSelector) {
        // Create temp instance to get selector
        const tempObj = new config.ViewClass({ id: 'temp', type });
        const selector = tempObj.getContainerSelector();
        if (selector && !selectors.includes(selector)) {
          selectors.push(selector);
        }
      } else {
        // Default selector pattern
        selectors.push(`.wbe-${type}-container`);
      }
    }
    
    return selectors.join(', ');
  }

  /**
   * Force a re-evaluation of the currently-selected object's getCapabilities()/isFrozen()
   * against the selection overlay (extensibility API for other modules; bugfix-level addition,
   * openspec/changes/fate-card-editing design.md Decision 9). WBE itself only re-reads
   * getCapabilities() from inside updateSelectionOverlay(), which it already calls after every
   * registry-driven change (select, drag-end, scale-resize, ...) - a custom type whose
   * capabilities depend on purely local, unsynced state (e.g. an edit-mode flag that is
   * intentionally never written through registry.update(), per this module's own documented
   * "local UI is never synced" convention) has no documented way to ask WBE to look again after
   * such a change, since nothing else triggers it. This is a thin, additive wrapper - it does not
   * change what updateSelectionOverlay() does, only exposes calling it as public API. No-op if
   * `id` is not the object currently showing a selection overlay (e.g. already deselected).
   *
   * @param {string} id - the object id whose capabilities should be re-evaluated.
   * @returns {boolean} true if a re-evaluation actually ran, false if `id` was not the current
   *   selection overlay target (nothing to refresh).
   *
   * @example
   * // After a local-only change that flips getCapabilities().scalable with no data write:
   * this.editing = true;
   * Whiteboard.refreshObjectCapabilities(this.id);
   */
  static refreshObjectCapabilities(id) {
    if (!id || !this.layer) return false;
    if (this.layer._selectionOverlaySelectedId !== id) return false;
    this.layer.updateSelectionOverlay();
    return true;
  }

  /**
   * Public lock API (extensibility API for other modules) - thin wrapper around the same
   * LockManager instance WBE's own text editing and image cropping already use
   * (this.socket.lockManager). A getter (not a value captured once) so it always reflects the
   * current SocketController/LockManager even across Whiteboard.init()/destroy() cycles.
   *
   * @example
   * // Take a lock before entering an edit-like mode; release it when done:
   * const granted = await Whiteboard.locks.request(card.id);
   * if (!granted) return; // someone else holds it (or the request timed out)
   * // ... edit ...
   * Whiteboard.locks.release(card.id);
   *
   * @example
   * // Check who holds a lock (e.g. to show "locked by X" in a custom panel):
   * const holder = Whiteboard.locks.holder(card.id); // { userId, userName } | null
   */
  static get locks() {
    return {
      /**
       * Request a lock. Resolves true if granted, false if denied/timed out. Resolves true
       * immediately if no LockManager exists yet (WBE not initialized) or there is no active
       * GM to arbitrate - same "lock-free editing" convention LockManager itself uses.
       * @param {string} id - object id to lock (does not need to be a registered WBE object)
       * @param {string} [objectType='custom'] - informational label included in the lock
       *   request payload (mirrors the 'text'/'image'/'shape' labels WBE's own callers pass)
       * @returns {Promise<boolean>}
       */
      request: (id, objectType = 'custom') => {
        const lockManager = Whiteboard.socket?.lockManager;
        if (!lockManager) return Promise.resolve(true);
        return lockManager.requestLock(id, objectType);
      },
      /** Release a lock this client holds. No-op if not held or WBE is not initialized. */
      release: (id) => {
        Whiteboard.socket?.lockManager?.releaseLock(id);
      },
      /**
       * Who currently holds this lock, including this client itself.
       * @returns {{ userId: string, userName: string } | null}
       */
      holder: (id) => {
        return Whiteboard.socket?.lockManager?.holderOf(id) ?? null;
      },
      /** True if some OTHER user holds this lock (false for our own lock or a free object). */
      isLockedByOther: (id) => {
        return !!Whiteboard.socket?.lockManager?.isLockedByOther(id);
      },
    };
  }

  /**
   * Upload an image file to Foundry's file storage (worlds/<world-id>/) and return its server
   * path. Extensibility API for other modules (e.g. a custom object type's own portrait/image
   * upload) - reuses exactly the upload logic WBE's own paste-from-clipboard path uses
   * (InteractionManager._uploadImageFile), with no duplicated upload code. Unlike pasting an
   * image onto the board, this does NOT create a whiteboard image object - it only uploads the
   * file and hands back the path; the caller decides what to do with it.
   *
   * @param {File} file
   * @returns {Promise<string>} the uploaded file's server path
   * @throws {Error} with a clear message if the upload fails (e.g. the user lacks the
   *   FILES_UPLOAD permission)
   *
   * @example
   * try {
   *   const path = await Whiteboard.uploadImage(file);
   *   card.portrait = path;
   * } catch (err) {
   *   ui.notifications.error(err.message);
   * }
   */
  static async uploadImage(file) {
    this._ensureInitialized();
    if (!this.interaction) {
      throw new Error(`${MODULE_ID} | InteractionManager is undefined in uploadImage`);
    }
    return this.interaction._uploadImageFile(file);
  }

  /**
   * Open WBE's own two-level colour picker (quick swatches + full Pickr) anchored to an element,
   * IMMEDIATELY - for another module's own colour-editing UI - e.g. fate-card's "Themes" popover
   * (wbe-fate-card-theme-colours). Reuses the exact picker WBE's own shape/text/border colour
   * swatches use internally (`_openColorPickerPopup`), so a custom type's colour pickers look and
   * behave identically to WBE's built-in ones instead of a redundant reimplementation.
   *
   * Review finding 2: this used to hand off to `attachColorPicker`, which only ATTACHES a click
   * listener rather than opening anything - contradicting this doc comment. A caller like
   * fate-card that invokes this fresh on every mousedown (rather than once, at setup, the way
   * WBE's own internal swatches use `attachColorPicker`) stacked a new click listener on the same
   * anchor every time: the 2nd click toggled, the 3rd left two popups open, and keyboard
   * activation (which fires `click` synchronously with no real pointer event, but only reaches
   * whichever the FIRST attached listener's now-stale closure state was) did nothing on the first
   * press. Fixed by opening the popup synchronously here via `_openColorPickerPopup`, and tracking
   * at most one open picker per anchor in `_openColorPickersByAnchor` - a second call for the same
   * anchor while its picker is still open closes that picker instead of stacking another.
   *
   * `onChange` fires on every live colour update while the picker is open (a quick-swatch click,
   * or every step of a full-picker hue/rgb drag) - use it ONLY for a local/visual preview, never
   * for something expensive like a registry update, since a single drag can fire it many times.
   * `onClose` fires exactly once, when the popup closes for any reason (a value was picked, or
   * the user clicked/Esc'd away) - the right place to commit/persist a single value per pick.
   *
   * @param {Object} options
   * @param {HTMLElement} options.anchor - element the popup is positioned against and whose
   *   `style.background` the picker keeps in sync with the current colour (typically a small
   *   colour-swatch button you render yourself)
   * @param {string} options.value - initial colour, hex e.g. '#ffcc00'
   * @param {(hex: string) => void} [options.onChange] - live update callback (see above)
   * @param {(hex: string) => void} [options.onClose] - fires once when the popup closes, with the
   *   final colour - use this to commit/persist
   * @returns {{ setColor: (hex: string) => void }|null} `null` if `anchor` is missing, or if this
   *   call closed an already-open picker for that anchor instead of opening a new one
   *
   * @example
   * Whiteboard.openColorPicker({
   *   anchor: swatchEl,
   *   value: card.themeTextColor,
   *   onChange: (hex) => { swatchEl.style.background = hex; }, // live preview only
   *   onClose: (hex) => { registry.update(card.id, { themeTextColor: hex }, 'local'); },
   * });
   */
  static openColorPicker({ anchor, value, onChange, onClose } = {}) {
    if (!anchor) {
      console.error(`${MODULE_ID} | Whiteboard.openColorPicker requires an anchor element`);
      return null;
    }
    const existing = _openColorPickersByAnchor.get(anchor);
    if (existing) {
      existing.close();
      _openColorPickersByAnchor.delete(anchor);
      return null;
    }
    const controller = _openColorPickerPopup(anchor, value, onChange || (() => {}), (hex) => {
      _openColorPickersByAnchor.delete(anchor);
      if (typeof onClose === 'function') onClose(hex);
    });
    _openColorPickersByAnchor.set(anchor, controller);
    return controller;
  }

  /**
   * Review finding 3 (4th bullet): closes the picker opened by `openColorPicker` for `anchor`,
   * if one is currently open - for a caller whose own popover/panel is closing by some other
   * path (Esc, outside click, deselect) and needs its still-open colour picker to go away with
   * it, without waiting for the picker's own outside-click handling to notice. No-op (returns
   * `false`) if `anchor` has no open picker.
   * @param {HTMLElement} anchor
   * @returns {boolean}
   */
  static closeColorPicker(anchor) {
    const existing = anchor && _openColorPickersByAnchor.get(anchor);
    if (!existing) return false;
    existing.close();
    _openColorPickersByAnchor.delete(anchor);
    return true;
  }

  static _ensureInitialized() {
    if (!this.registry) {
      console.warn(`${MODULE_ID} | Auto-initializing (init() was not called)`);
      try {
        this.init();
      } catch (error) {
        console.error(`${MODULE_ID} | Failed to initialize:`, error);
        throw error;
      }
    }
    if (!this.registry) {
      throw new Error(`${MODULE_ID} | Registry is still undefined after init()`);
    }
  }
  static async init() {
    try {
      // Cleanup existing instances if reinitializing
      if (this.interaction) {
        this.interaction.cleanup();
      }
      if (this.layer) {
        this.layer._destroyLayer();
      }
      if (this.registry) {
        console.warn(`[Whiteboard] Registry already exists, clearing it (objects: ${this.registry.objects?.size || 0})`);
      }
      this.registry = new ObjectRegistry();
      console.log(`[Whiteboard] Created new Registry`);
      this.layer = new WhiteboardLayer(this.registry);
      this.interaction = new InteractionManager(this.registry, this.layer);
      this.socket = new SocketController(this.registry, this.interaction, this.layer); // Pass interactionManager and layer explicitly
      
      // Set socket controller in InteractionManager (must be after socket is created)
      this.interaction.setSocketController(this.socket);
      
      // Initialize persistence (Foundry persistence adapter + persistence controller)
      this.persistenceAdapter = new FoundryPersistenceAdapter();
      
      // Register any pending storage types (registered before init)
      if (this._pendingStorageTypes) {
        for (const { serializationKey, flagKey } of this._pendingStorageTypes) {
          this.persistenceAdapter.registerStorageType(serializationKey, flagKey);
        }
        this._pendingStorageTypes = null;
      }
      
      this.persistence = new PersistenceController(this.registry, this.persistenceAdapter);

      // Set InteractionManager reference in Layer to access drag state (InteractionManager owns drag state)
      this.layer.setInteractionManager(this.interaction);
      this.layer.init();
      this.interaction.init();
      this.socket.init();
      this.persistence.init();
      
      // Initialize Undo/Redo manager
      this.undoRedo = new UndoRedoManager(this.registry);
      this.undoRedo.init();
      
      // Initialize GM warning indicator
      _initGMWarningIndicator();

      // Initialize WBE Floating Toolbar (независимый от Foundry)
      initToolbar();

      // wbe-toolbar-collapse: apply this user's persisted collapse state once, now that the
      // toolbar element exists (registerTool calls below will each re-render anyway, but this
      // makes sure a client that lands with zero registered tools yet still starts collapsed).
      try {
        window.WBEToolbar?.setCollapsed?.(game.settings.get(MODULE_ID, 'collapseToolbar'));
      } catch (err) {
        console.warn(`${MODULE_ID} | Failed to apply collapseToolbar setting:`, err);
      }

      // wbe-toolbar-orientation-select: this user's orientation, and double-clicking the drag
      // handle flips the same collapseToolbar setting as the ⚙ checkbox (its onChange collapses).
      try {
        window.WBEToolbar?.setOrientation?.(game.settings.get(MODULE_ID, 'toolbarOrientation'));
      } catch (err) {
        console.warn(`${MODULE_ID} | Failed to apply toolbarOrientation setting:`, err);
      }
      window.WBEToolbar?.setHeaderDoubleClickHandler?.(() => {
        game.settings.set(MODULE_ID, 'collapseToolbar', !game.settings.get(MODULE_ID, 'collapseToolbar'));
      });

      // Arrow (Select): first on the toolbar, highlighted while no tool is on (wbe-toolbar.mjs
      // refreshSelectIndicator); clicking it turns the current tool off, same as V.
      registerTool({
        id: 'wbe-select',
        title: 'Select',
        hotkey: 'V',
        icon: 'fa-solid fa-arrow-pointer',
        group: 'select',
        type: 'button',
        onClick: () => {
          this.interaction.resetTools();
        }
      });

      // Register mass selection in WBE Toolbar
      const massSelCtrl = this.interaction.massSelection;
      const MASS_SEL_STORAGE_KEY = 'wbe-mass-selection-toggle';
      const savedToggleState = localStorage.getItem(MASS_SEL_STORAGE_KEY) === 'true';
      massSelCtrl.toggleMode = savedToggleState;
      
      registerTool({
        id: 'wbe-mass-selection',
        title: 'Mass Selection (toggle mode)',
        icon: 'fa-solid fa-vector-square',
        group: 'selection',
        type: 'toggle',
        onToggle: (isActive) => {
          localStorage.setItem(MASS_SEL_STORAGE_KEY, isActive);
          massSelCtrl.setToggleMode(isActive);
          massSelCtrl.clear();
          ui?.notifications?.info?.(isActive 
            ? 'WBE Mass Selection: ON (drag to select)' 
            : 'WBE Mass Selection: OFF (Shift+drag)');
        }
      });
      
      // Set initial toggle state in toolbar
      if (savedToggleState) {
        window.WBEToolbar?.setToggleState('wbe-mass-selection', true);
      }
      
      // Register "Create Text" button in toolbar
      const im = this.interaction; // Capture reference for callbacks
      registerTool({
        id: 'wbe-create-text',
        title: 'Create Text',
        hotkey: 'T',
        icon: 'fa-solid fa-font',
        group: 'create',
        type: 'button',
        onClick: () => {
          im._createTextAtScreenCenter();
        }
      });
      
      // Register "Add Image" menu in toolbar
      registerTool({
        id: 'wbe-add-image',
        title: 'Add Image',
        icon: 'fa-solid fa-image',
        group: 'create',
        type: 'menu',
        submenu: [
          {
            type: 'info',
            icon: 'fa-solid fa-circle-info',
            text: 'You can paste images with Ctrl+V'
          },
          {
            type: 'button',
            icon: 'fa-solid fa-folder-open',
            text: 'Open File Picker',
            onClick: () => {
              im._uploadImageFromFilePicker();
            }
          }
        ]
      });
      
      // Register "Help" button in toolbar (at top)
      registerTool({
        id: 'wbe-help',
        title: 'Help & Tips',
        icon: 'fa-solid fa-circle-question',
        group: 'help', // Put at the top
        type: 'button',
        onClick: () => {
          showWBEHelpModal();
        }
      });
      
      // Register "Settings" button in toolbar. wbe-toolbar-collapse: no longer GM-only - the
      // popup now also holds per-user client settings (collapse toolbar, disable hotkeys) every
      // user benefits from controlling on their own client; showWBESettingsPopup() itself keeps
      // the pre-existing GM-only "Hidden Objects" section gated internally (see design.md
      // Decision 3). Always shown while the toolbar is collapsed (wbe-toolbar.mjs special-cases
      // this id), since it's the only way to expand it back.
      registerTool({
        id: 'wbe-settings',
        title: 'WBE Settings',
        icon: 'fa-solid fa-gear',
        group: 'settings',
        type: 'button',
        onClick: () => {
          showWBESettingsPopup();
        }
      });

      // wbe-toolbar-orientation-select: next to ⚙ and, like it, kept while collapsed. Icon and
      // title name the orientation a click switches to (setOrientation re-reads both getters).
      registerTool({
        id: 'wbe-orientation',
        get title() {
          return window.WBEToolbar?.getOrientation?.() === 'horizontal' ? 'Vertical Toolbar' : 'Horizontal Toolbar';
        },
        get icon() {
          return window.WBEToolbar?.getOrientation?.() === 'horizontal' ? 'fa-solid fa-arrows-up-down' : 'fa-solid fa-arrows-left-right';
        },
        group: 'settings',
        type: 'button',
        showWhenCollapsed: true,
        onClick: () => {
          const next = window.WBEToolbar?.getOrientation?.() === 'horizontal' ? 'vertical' : 'horizontal';
          game.settings.set(MODULE_ID, 'toolbarOrientation', next);
        }
      });

      // Register "Debug Snapshot" button in toolbar
      registerTool({
        id: 'wbe-snapshot',
        title: 'Debug Snapshot',
        icon: 'fa-solid fa-camera',
        group: 'settings',
        type: 'button',
        onClick: async () => {
          try {
            const snapshot = await WbeSnapshot.captureAndDownload(Whiteboard);
            const suspect = snapshot?.suspect;
            const msg = suspect
              ? `WBE Snapshot saved! Suspect: ${suspect.type} "${(suspect.registry?.text || suspect.registry?.src || suspect.id || '').substring(0, 30)}"`
              : 'WBE Snapshot saved (no object selected)';
            ui?.notifications?.info?.(msg);
          } catch (error) {
            console.error(`${MODULE_ID} | Snapshot failed:`, error);
            ui?.notifications?.error?.('WBE Snapshot failed - check console');
          }
        }
      });
      
      // LEGACY: Keep old injector for backwards compatibility (can be removed later)
      // MassSelectionToolInjector.register(this.interaction.massSelection);
      
      // playersCanEdit: the toolbar and layer exist now - apply "Players Can Edit the Whiteboard" to
      // this client before any object is loaded (a locked-out player gets no toolbar and a
      // click-through layer from the first frame). A role change for this user (player made
      // GM, or the reverse) changes the answer too, so re-apply on that.
      applyBoardAccess();
      Hooks.on('updateUser', (user, data) => {
        if (user.id === game.user?.id && 'role' in data) applyBoardAccess({ notify: true, resync: true });
      });

      // Register panels for custom types (if any were registered before init)
      for (const [type, config] of this._customTypes) {
        if (config.PanelClass && !this.interaction.panels[type]) {
          this.interaction.panels[type] = new config.PanelClass(this.registry, this.layer);
          console.log(`${MODULE_ID} | Registered panel for custom type: ${type}`);
        }
      }
      
      // Load objects from database after initialization
      await this.persistence.loadAll();
      
      console.log(`${MODULE_ID} | Initialized successfully`);
    } catch (error) {
      console.error(`${MODULE_ID} | Init error:`, error);
      // Reset state on error
      if (this.interaction) {
        try {
          this.interaction.cleanup();
        } catch {}
      }
      if (this.layer) {
        try {
          this.layer._destroyLayer();
        } catch {}
      }
      this.registry = null;
      this.layer = null;
      this.interaction = null;
      this.socket = null;
      this.persistenceAdapter = null;
      this.persistence = null;
      throw error;
    }
  }
  static destroy() {
    if (this.interaction) {
      this.interaction.cleanup();
      this.interaction = null;
    }
    if (this.layer) {
      this.layer._fullCleanup(); // Use full cleanup to remove hooks
      this.layer = null;
    }
    if (this.socket) {
      // Socket cleanup if needed
      this.socket = null;
    }
    if (this.persistence) {
      this.persistence.cleanup();
      this.persistence = null;
    }
    this.persistenceAdapter = null;
    this.registry = null;
    console.log(`${MODULE_ID} | Destroyed`);
  }
  static createText(text, x, y) {
    this._ensureInitialized();
    if (!this.registry) {
      throw new Error(`${MODULE_ID} | Registry is undefined in createText`);
    }
    
    // Build object data
    const objData = { text, x, y, textWidthMode: 'auto' };
    
    // Apply "create objects as hidden" setting (GM only)
    // Players CANNOT create hidden objects
    if (game.user?.isGM && getWBESetting('createObjectsHidden')) {
      objData.hidden = true;
    }
    
    // DRY: Use factory instead of direct constructor
    const obj = InteractionManager._createObjectFromType('text', objData);
    this.registry.register(obj, 'local');
    return obj;
  }
  static createImage(src, x, y, width, height) {
    this._ensureInitialized();
    
    // Build object data
    const objData = { src, x, y, width, height };
    
    // Apply "create objects as hidden" setting (GM only)
    // Players CANNOT create hidden objects
    if (game.user?.isGM && getWBESetting('createObjectsHidden')) {
      objData.hidden = true;
    }
    
    // DRY: Use factory instead of direct constructor
    const obj = InteractionManager._createObjectFromType('image', objData);
    this.registry.register(obj, 'local');
    return obj;
  }

  // Helper methods for manual testing
  static getAllObjects() {
    this._ensureInitialized();
    return this.registry.getAll();
  }
  static getObject(id) {
    this._ensureInitialized();
    return this.registry.get(id);
  }
  static deleteObject(id) {
    this._ensureInitialized();
    this.registry.unregister(id, 'local');
  }
  
  /**
   * Diagnostic function to debug z-index issues
   * Usage in console: Whiteboard.debugZIndex()
   */
  static debugZIndex() {
    this._ensureInitialized();
    const objects = this.registry.getAll();
    
    console.log('=== Z-INDEX DEBUG ===');
    console.log('Total objects:', objects.length);
    
    // Sort by z-index
    const sorted = [...objects].sort((a, b) => a.zIndex - b.zIndex);
    
    console.table(sorted.map(o => ({
      id: o.id.slice(-6),
      type: o.type,
      rank: o.rank,
      zIndex: o.zIndex,
      selected: o.selected,
      textWidth: o.textWidth || '-',
      textWidthMode: o.textWidthMode ?? '-',
      x: Math.round(o.x),
      y: Math.round(o.y)
    })));
    
    // Check for duplicate ranks
    const ranks = objects.map(o => o.rank);
    const duplicates = ranks.filter((r, i) => ranks.indexOf(r) !== i);
    if (duplicates.length > 0) {
      console.warn('⚠️ DUPLICATE RANKS:', duplicates);
    }
    
    // Check if DOM z-index matches Registry
    console.log('\n=== DOM vs Registry ===');
    for (const obj of sorted) {
      const container = document.querySelector(`[data-object-id="${obj.id}"]`);
      if (container) {
        const domZ = parseInt(container.style.zIndex) || 0;
        const match = domZ === obj.zIndex ? '✅' : '❌';
        console.log(`${match} ${obj.id.slice(-6)}: Registry z=${obj.zIndex}, DOM z=${domZ}`);
      }
    }
    
    return sorted;
  }
  static updateObject(id, changes) {
    this._ensureInitialized();
    this.registry.update(id, changes, 'local');
  }
  static setMode(mode) {
    this._ensureInitialized();
    if (this.interaction) {
      this.interaction.setMode(mode);
    }
  }
  static getMode() {
    this._ensureInitialized();
    return this.interaction ? this.interaction.mode : null;
  }
  static clearAll() {
    this._ensureInitialized();
    // Get all registered IDs
    const allIds = this.registry.getAllIds();
    if (allIds.length === 0) {
      console.log(`${MODULE_ID} | clearAll(): No objects to clear`);
      return;
    }

    // Unregister all objects (this will trigger socket events if socket controller is ready)
    // Note: Socket events will be sent automatically via SocketController._handleLocalChange()
    allIds.forEach(id => {
      const obj = this.registry.get(id);
      if (obj) {
        // Use 'local' source - socket controller will handle broadcasting
        this.registry.unregister(id, 'local');
      }
    });

    // Clear selection
    if (this.interaction) {
      this.interaction._deselect();
    }
    console.log(`${MODULE_ID} | Cleared all objects (${allIds.length} removed)`);

    // NOTE: Socket sync is partially implemented (STEP 9 not complete)
    // If socket is not ready or events don't propagate, objects are cleared locally only
    // Other clients may need to refresh (F5) to see the changes until full socket sync is ready
  }
}

// Initialization must be called explicitly from scripts/main.mjs
// Do NOT use automatic hook here to avoid conflicts

window.Whiteboard = Whiteboard;

// Export base classes for extensibility (other modules can extend these)
window.WhiteboardObject = WhiteboardObject;
window.WhiteboardText = WhiteboardText;
window.WhiteboardImage = WhiteboardImage;
window.WBE_BasePanelView = BasePanelView;

// Export settings functions for initialization from scripts/main.mjs
window.WBE_registerSettings = registerModuleSettings;
window.WBE_loadGoogleFonts = _loadGoogleFonts;
window.WBE_isFeatureEnabled = isFeatureEnabled;

// wbe-toolbar-collapse: cross-module hotkey-gating checks (shapes.mjs/connectors.mjs), same
// window-global convention as WBE_isFeatureEnabled above.
window.WBE_isAllHotkeysDisabled = isAllHotkeysDisabled;
window.WBE_isHotkeyBlocked = isHotkeyBlocked;

// playersCanEdit: so an add-on module with its own board objects (e.g. Fate Card) can
// hide or disable its own controls for a locked-out player.
window.WBE_isBoardReadOnly = isBoardReadOnly;

// Export WBE Settings API (localStorage-based, per-user settings)
window.getWBESetting = getWBESetting;
window.setWBESetting = setWBESetting;
window.clearWBESettings = clearWBESettings;

// Export ZIndexModel for testing (can be removed in production)
window.ZIndexModel = ZIndexModel;
// Debug helper for state inspection
window.WhiteboardDebug = {
  checkState() {
    return {
      whiteboardExists: !!window.Whiteboard,
      registryExists: !!window.Whiteboard?.registry,
      layerExists: !!window.Whiteboard?.layer,
      interactionExists: !!window.Whiteboard?.interaction,
      socketExists: !!window.Whiteboard?.socket,
      layerElementExists: !!document.getElementById('whiteboard-experience-layer')
    };
  },
  forceInit() {
    if (window.Whiteboard) {
      window.Whiteboard.init();
      return 'Initialized';
    }
    return 'Whiteboard not found';
  },
  checkLayerSync() {
    const layer = document.getElementById('whiteboard-experience-layer');
    const board = document.getElementById('board');
    if (!layer || !board) return {
      error: 'Layer or board not found'
    };
    const layerRect = layer.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    return {
      layer: {
        left: layerRect.left,
        top: layerRect.top,
        width: layerRect.width,
        height: layerRect.height,
        transform: layer.style.transform
      },
      board: {
        left: boardRect.left,
        top: boardRect.top,
        width: boardRect.width,
        height: boardRect.height
      },
      matches: {
        left: Math.abs(layerRect.left - boardRect.left) < 1,
        top: Math.abs(layerRect.top - boardRect.top) < 1,
        width: Math.abs(layerRect.width - boardRect.width) < 1,
        height: Math.abs(layerRect.height - boardRect.height) < 1
      }
    };
  },
  forceSync() {
    if (window.Whiteboard?.layer) {
      window.Whiteboard.layer._sync();
      return 'Synced';
    }
    return 'Layer not found';
  },
  // Debug hit-test after click
  testHitTest(x, y) {
    if (!window.Whiteboard?.interaction) {
      console.error('InteractionManager not found');
      return null;
    }
    return window.Whiteboard.interaction._hitTest(x, y);
  },
  // Check all objects in Registry
  checkRegistry() {
    if (!window.Whiteboard?.registry) {
      console.error('Registry not found');
      return null;
    }
    // Debug helper can access registry directly (it's a debug utility)
    const all = window.Whiteboard.registry.getAll();
    console.log(`Registry has ${all.length} objects:`, all.map(o => ({
      id: o.id,
      type: o.type,
      x: o.x,
      y: o.y,
      hasDOM: !!document.getElementById(o.id)
    })));
    return all;
  },
  // // Check DOM elements
  checkDOM() {
    const layer = document.getElementById('whiteboard-experience-layer');
    if (!layer) {
      console.error('Layer not found');
      return null;
    }
    const containers = layer.querySelectorAll(Whiteboard.getAllContainerSelectors());
    console.log(`DOM has ${containers.length} containers:`, Array.from(containers).map(c => ({
      id: c.id,
      className: c.className,
      hasClickTarget: !!c.querySelector('.wbe-text-click-target, .wbe-image-click-target'),
      rect: c.getBoundingClientRect()
    })));
    return containers;
  }
};
