// Text measurement. Browser: canvas measureText with the real font. Node (tests): width estimate.
import { FONT } from './theme.js?v=mx2h000w';

let ctx = null;
const cache = new Map();

function estimate(text, size) {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) w += 0.93;      // Hangul syllable
    else if (c > 0x2e80) w += 1.0;                     // other wide
    else if (ch === ' ') w += 0.28;
    else if (/[il.,:;'|!()\[\]]/.test(ch)) w += 0.3;
    else if (/[A-Z0-9]/.test(ch)) w += 0.62;
    else w += 0.52;
  }
  return w * size;
}

export function measure(text, size, weight = 400, font = FONT) {
  const key = `${font}|${weight}|${size}|${text}`;
  if (cache.has(key)) return cache.get(key);
  let w;
  if (typeof document !== 'undefined') {
    if (!ctx) ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${weight} ${size}px ${font}`;
    w = ctx.measureText(text).width;
  } else {
    w = estimate(text, size);
  }
  cache.set(key, w);
  return w;
}

export const clearMeasureCache = () => cache.clear();

// Wrap at spaces; words longer than the width break by character.
export function wrap(text, size, weight, maxWidth, font = FONT) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size, weight, font) <= maxWidth) { line = next; continue; }
      if (line) out.push(line);
      if (measure(word, size, weight, font) <= maxWidth) { line = word; continue; }
      let part = '';
      for (const ch of word) {
        if (measure(part + ch, size, weight, font) > maxWidth && part) { out.push(part); part = ch; } else part += ch;
      }
      line = part;
    }
    out.push(line);
  }
  return out.filter((l, i, a) => l || a.length === 1);
}

export const lineHeight = size => Math.round(size * 1.32);
