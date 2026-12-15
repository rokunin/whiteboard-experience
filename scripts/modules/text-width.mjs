/**
 * Text width modes (openspec change wbe-text-width-and-panel-focus, design D2-D5).
 *
 * 'auto'  - the width fits the content; refitted when the content or font changes.
 * 'fixed' - the width was set with a width/stretch handle and is kept; content wraps.
 * null    - saved before modes existed; resolved on the first width-affecting change.
 *
 * In every mode the width is stored in `textWidth`, so all clients break lines the same way.
 * The pure helpers (fitWidth, resolveTextWidthMode) are unit-tested; the DOM helpers measure
 * on a hidden clone, never on the live element.
 */

/** A text saved before width modes with no stored width was capped at this width and wrapped
 * inside it (the old `max-width: 400px`). */
export const LEGACY_MAX_WIDTH = 400;

/** Rounding used for a fitted width: whole pixels plus 1px of slack for subpixel differences
 * between clients' font rendering. */
export function fitWidth(rawWidth) {
  return Math.ceil(rawWidth) + 1;
}

/**
 * The width mode a text should have.
 * @param {'auto'|'fixed'|null|undefined} mode  Stored mode.
 * @param {number|null} storedWidth            Stored textWidth.
 * @param {number} fittedWidth                 fitWidth() of the content's natural one-line width,
 *                                             measured with the text's CURRENT styles.
 * @returns {'auto'|'fixed'}
 */
export function resolveTextWidthMode(mode, storedWidth, fittedWidth) {
  if (mode === 'auto' || mode === 'fixed') return mode;
  // No stored width: it was capped at LEGACY_MAX_WIDTH, so content wider than that wraps there.
  if (!storedWidth || storedWidth <= 0) return fittedWidth > LEGACY_MAX_WIDTH + 1 ? 'fixed' : 'auto';
  // Needing more room than it has means the text already wraps at its stored width: someone
  // shaped it, so keep the width (owner decision 2026-10-04).
  return fittedWidth > storedWidth + 1 ? 'fixed' : 'auto';
}

/**
 * Inline styles that size and wrap a text element for its width mode (design D4).
 * - auto: the stored fitted width, no wrapping; while editing, `width: auto` so the box grows
 *   as the user types (the fitted width is stored when editing ends).
 * - fixed: the stored width, wrapping, overlong words broken the same way in view and edit
 *   mode instead of being clipped after editing.
 * - legacy (null): exactly as before width modes existed.
 * @param {{textWidthMode: string|null, textWidth: number|null}} obj
 * @param {boolean} [editing=false]
 */
export function textWidthStyles(obj, editing = false) {
  const width = obj?.textWidth > 0 ? obj.textWidth : 0;
  if (obj?.textWidthMode === 'auto') {
    return editing || !width
      ? { width: 'auto', maxWidth: 'none', whiteSpace: 'nowrap', overflowWrap: '' }
      : { width: `${width}px`, maxWidth: '', whiteSpace: 'nowrap', overflowWrap: '' };
  }
  if (obj?.textWidthMode === 'fixed' && width) {
    return { width: `${width}px`, maxWidth: '', whiteSpace: 'normal', overflowWrap: 'anywhere' };
  }
  return width
    ? { width: `${width}px`, maxWidth: '', whiteSpace: '', overflowWrap: '' }
    : { width: 'auto', maxWidth: `${LEGACY_MAX_WIDTH}px`, whiteSpace: '', overflowWrap: '' };
}

/** Applies textWidthStyles() to a text element. */
export function applyTextWidthStyles(textElement, obj, editing = false) {
  if (textElement) Object.assign(textElement.style, textWidthStyles(obj, editing));
}

/**
 * Natural one-line width of a text element, measured on a hidden clone with optional style or
 * content overrides (for a change that is about to be applied). Explicit line breaks still
 * break; nothing else wraps. An empty text measures as wide as its placeholder (TEXT_EMPTY_CLASS).
 * @param {HTMLElement} textElement
 * @param {{fontSize?: number, fontFamily?: string, fontWeight?: string|number, fontStyle?: string, html?: string}} [overrides]
 * @returns {number} fitted width in px (see fitWidth)
 */
export function measureAutoTextWidth(textElement, overrides = {}) {
  const clone = textElement.cloneNode(true);
  const s = clone.style;
  s.position = 'absolute';
  s.left = '-99999px';
  s.top = '0';
  s.visibility = 'hidden';
  s.pointerEvents = 'none';
  s.width = 'auto';
  s.maxWidth = 'none';
  s.whiteSpace = 'nowrap';
  if (overrides.fontSize) s.fontSize = `${overrides.fontSize}px`;
  if (overrides.fontFamily) s.fontFamily = overrides.fontFamily;
  if (overrides.fontWeight) s.fontWeight = String(overrides.fontWeight);
  if (overrides.fontStyle) s.fontStyle = overrides.fontStyle;
  if (overrides.html !== undefined) {
    const span = clone.querySelector('.wbe-text-background-span');
    if (span) span.innerHTML = overrides.html;
  }
  document.body.appendChild(clone);
  const raw = clone.getBoundingClientRect().width;
  clone.remove();
  return fitWidth(raw);
}

/**
 * Width fields to merge into a registry update that changes a text's content or font.
 * Resolves a legacy (null) mode from the text as it is now, then refits an auto text with the
 * overrides applied. A fixed text keeps its width.
 * @param {{textWidthMode: string|null, textWidth: number|null}} obj
 * @param {HTMLElement|null} textElement
 * @param {object} [overrides] see measureAutoTextWidth
 * @returns {{textWidth?: number, textWidthMode?: 'auto'|'fixed'}}
 */
export function widthUpdateFor(obj, textElement, overrides = {}) {
  if (!obj || !textElement) return {};
  const known = obj.textWidthMode === 'auto' || obj.textWidthMode === 'fixed';
  const mode = known ? obj.textWidthMode : resolveTextWidthMode(null, obj.textWidth, measureAutoTextWidth(textElement));
  if (mode === 'fixed') {
    if (known) return {};
    // A legacy text with no stored width wrapped at the old cap: keep wrapping there.
    return obj.textWidth > 0 ? { textWidthMode: 'fixed' } : { textWidthMode: 'fixed', textWidth: LEGACY_MAX_WIDTH };
  }
  const textWidth = measureAutoTextWidth(textElement, overrides);
  const changes = {};
  if (obj.textWidthMode !== 'auto') changes.textWidthMode = 'auto';
  if (obj.textWidth !== textWidth) changes.textWidth = textWidth;
  return changes;
}

/*
 * Empty text placeholder (openspec change wbe-text-corner-font-size, design D8). An empty text
 * span holds only a <br>, a zero-width space or blanks, so `:empty` cannot be used; the class
 * draws "Type something" with CSS (::after), which takes layout width but is never content.
 */

/** Class on `.wbe-text-background-span` while the text has no visible characters. */
export const TEXT_EMPTY_CLASS = 'wbe-text-empty';

/** Whether a text's content has no visible characters. */
export function isBlankText(text) {
  return !String(text ?? '').replace(/[\s​﻿]/g, '');
}

/** Sets or clears TEXT_EMPTY_CLASS on a text span from its current content. */
export function syncEmptyTextClass(span) {
  span?.classList.toggle(TEXT_EMPTY_CLASS, isBlankText(span.textContent));
}

/*
 * Resizing a text by its font (openspec change wbe-text-corner-font-size, design D1/D3).
 * A corner resize, a group scale and the conversion of a text saved with `scale` all go through
 * scaledTextChanges(), so the rounding and width rules cannot drift between them.
 */

export const MIN_FONT_SIZE = 1;
export const MAX_FONT_SIZE = 1000;

/** Fixed-width texts may be widened by at most this share of their width to keep their lines. */
const MAX_LINE_KEEP_WIDENING = 0.02;

/** Whole-pixel font size within [MIN_FONT_SIZE, MAX_FONT_SIZE]. */
export function clampFontSize(px) {
  const n = Math.round(Number(px));
  if (!Number.isFinite(n)) return MIN_FONT_SIZE;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, n));
}

/*
 * The remembered text size (`lastTextStyle.fontSize`) is the size a new text looks on screen:
 * on a zoomed-out board a new text gets it divided by the zoom (design D7). The panel therefore
 * remembers a chosen size multiplied by the zoom, or the next text at the same zoom would come
 * out bigger again every time (32 -> 64 -> 128 at zoom 0.5).
 */

/** Font size of a new text created at board zoom `zoom` from the remembered size. */
export function newTextFontSize(remembered, zoom) {
  const size = remembered > 0 ? remembered : 16;
  return clampFontSize(zoom > 0 && zoom < 1 ? size / zoom : size);
}

/** Size to remember when the panel sets `fontSize` on a text at board zoom `zoom`
 * (the inverse of newTextFontSize; not rounded, so the next text gets `fontSize` back). */
export function rememberedFontSize(fontSize, zoom) {
  return zoom > 0 && zoom < 1 ? fontSize * zoom : fontSize;
}

/**
 * Multiplies every `font-size: <n>px` inside the style attributes of a text's markup.
 * Relative sizes (em, %, keywords) follow the base font and stay as they are; `pt` is left too.
 * Plain text, and text outside style attributes, is never touched.
 * @param {string} html
 * @param {number} factor
 * @returns {string} the same string when nothing changed
 */
export function scaleInlineFontSizes(html, factor) {
  if (typeof html !== 'string' || !html.includes('<') || !(factor > 0) || factor === 1) return html;
  return html.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gi, (attr, prefix, quote, css) => {
    const scaled = css.replace(/(font-size\s*:\s*)([\d.]+)px/gi, (decl, prop, n) =>
      `${prop}${Math.round(Number(n) * factor * 10) / 10}px`);
    return `${prefix}${quote}${scaled}${quote}`;
  });
}

/**
 * Registry changes that make a text `factor` times its current visible size, with `scale` 1.
 * The stored `scale` (texts from older versions) is folded in first. The font is rounded to a
 * whole pixel and the factor actually applied is recomputed from it, so font, width and inline
 * sizes stay consistent. The width mode is kept (an unknown legacy mode is resolved first).
 *
 * @param {{fontSize?: number, scale?: number, text?: string, textWidth?: number|null,
 *   textWidthMode?: 'auto'|'fixed'|null}} obj
 * @param {number} factor  > 0; how much bigger than it looks now
 * @param {{autoWidth: (o?: {fontSize?: number, html?: string}) => number,
 *   lineCount: (o: {fontSize: number, width: number, html?: string}) => number}} measure
 *   autoWidth: fitted one-line width (see measureAutoTextWidth), with no argument for the text
 *   as it is now; lineCount: lines the text takes in fixed mode at that font and width. In both,
 *   `html` is given only when the markup differs from the text's current content.
 * @returns {{fontSize?: number, scale?: 1, text?: string, textWidth?: number,
 *   textWidthMode?: 'auto'|'fixed'}} empty for an unusable factor
 */
export function scaledTextChanges(obj, factor, measure) {
  if (!obj || !(factor > 0) || !Number.isFinite(factor)) return {};
  const oldFont = obj.fontSize > 0 ? obj.fontSize : 16;
  const oldScale = obj.scale > 0 ? obj.scale : 1;
  const fontSize = clampFontSize(oldFont * oldScale * factor);
  const applied = fontSize / oldFont;
  const html = typeof obj.text === 'string' ? obj.text : '';
  const scaledHtml = scaleInlineFontSizes(html, applied);

  const changes = { fontSize };
  if (oldScale !== 1) changes.scale = 1;
  if (scaledHtml !== html) changes.text = scaledHtml;

  const known = obj.textWidthMode === 'auto' || obj.textWidthMode === 'fixed';
  let mode = known ? obj.textWidthMode : resolveTextWidthMode(null, obj.textWidth, measure.autoWidth());
  if (!known) changes.textWidthMode = mode;
  // Converting an old scaled text: a fixed width it does not wrap at is usually the old 100px
  // minimum width stored by an earlier scale resize, so let it fit its words (design D6).
  if (oldScale !== 1 && mode === 'fixed' && obj.textWidth > 0 && measure.autoWidth() <= obj.textWidth + 1) {
    mode = 'auto';
    changes.textWidthMode = 'auto';
  }

  const newMarkup = changes.text !== undefined ? { html: scaledHtml } : {};
  if (mode === 'auto') {
    changes.textWidth = measure.autoWidth({ fontSize, ...newMarkup });
    return changes;
  }

  // Fixed: the same wrap width in proportion, plus fitWidth's 1px of slack. Fonts do not scale
  // perfectly linearly, so widen a little if a word fell onto a new line.
  const baseWidth = obj.textWidth > 0 ? obj.textWidth : LEGACY_MAX_WIDTH;
  let width = Math.ceil(baseWidth * applied) + 1;
  const maxWidth = width + Math.ceil(baseWidth * applied * MAX_LINE_KEEP_WIDENING);
  const linesBefore = measure.lineCount({ fontSize: oldFont, width: baseWidth });
  while (width < maxWidth && measure.lineCount({ fontSize, width, ...newMarkup }) > linesBefore) {
    width += 1;
  }
  changes.textWidth = width;
  return changes;
}

/*
 * The corner that stays put during a single-text corner resize (design D2, D4, D5). A text's
 * container is `width x height` at (x, y) and drawn with `scale(s) rotate(r)` around its centre,
 * so its visible top-left corner moves when it scales. The resize keeps that corner fixed by
 * moving (x, y) instead of changing the transform origin, so rotation stays around the centre.
 */

/**
 * The visible top-left corner of a text on the board.
 * @param {{x: number, y: number, width: number, height: number, scale?: number, rotation?: number}} box
 *   x, y: container left/top; width, height: unscaled container size; rotation in degrees
 * @returns {{x: number, y: number}}
 */
export function visibleTopLeft({ x, y, width, height, scale = 1, rotation = 0 }) {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = (-width * scale) / 2;
  const dy = (-height * scale) / 2;
  return {
    x: x + width / 2 + dx * cos - dy * sin,
    y: y + height / 2 + dx * sin + dy * cos,
  };
}

/**
 * Container left/top that puts the visible top-left corner of a text at `corner`
 * (the inverse of visibleTopLeft for the given size, scale and rotation).
 * @param {{x: number, y: number}} corner
 * @param {{width: number, height: number, scale?: number, rotation?: number}} box
 * @returns {{x: number, y: number}}
 */
export function positionKeepingTopLeft(corner, { width, height, scale = 1, rotation = 0 }) {
  const atOrigin = visibleTopLeft({ x: 0, y: 0, width, height, scale, rotation });
  return { x: corner.x - atOrigin.x, y: corner.y - atOrigin.y };
}

/**
 * Production `measure` for scaledTextChanges(): offscreen clones of a text element.
 * @param {HTMLElement} textElement  the `.wbe-canvas-text` element
 * @param {number} [lineHeight=1.2]  the text's line height (unitless)
 */
export function domTextMeasure(textElement, lineHeight = 1.2) {
  return {
    autoWidth: (o = {}) => measureAutoTextWidth(textElement, o),
    lineCount: ({ fontSize, width, html }) => {
      const clone = textElement.cloneNode(true);
      const s = clone.style;
      s.position = 'absolute';
      s.left = '-99999px';
      s.top = '0';
      s.visibility = 'hidden';
      s.pointerEvents = 'none';
      s.width = `${width}px`;
      s.maxWidth = '';
      s.whiteSpace = 'normal';
      s.overflowWrap = 'anywhere';
      s.fontSize = `${fontSize}px`;
      const span = clone.querySelector('.wbe-text-background-span');
      if (span && html !== undefined) span.innerHTML = html;
      document.body.appendChild(clone);
      const height = clone.getBoundingClientRect().height;
      clone.remove();
      return Math.max(1, Math.round(height / (fontSize * lineHeight)));
    },
  };
}
