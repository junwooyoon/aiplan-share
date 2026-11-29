import { color, finite, safeAsset } from './document.js?v=mx2h00am';

const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = value => Math.round(value * 100) / 100;
const text = (x, y, value, size, weight, fill, anchor = 'middle') => `<text x="${num(x)}" y="${num(y)}" text-anchor="${anchor}" style="font-family:inherit" font-size="${size}" font-weight="${weight}" fill="${esc(fill)}">${esc(value)}</text>`;
const TAGS = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text']);
export const SYMBOL_ATTRIBUTES = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'd', 'points', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform', 'stroke-linecap', 'stroke-linejoin', 'font-size', 'font-weight', 'text-anchor']);
export const SYMBOL_TAGS = TAGS;

function marksSvg(marks, depth = 0) {
  if (depth > 6 || !Array.isArray(marks)) return '';
  return marks.map(mark => {
    if (!mark || !TAGS.has(mark.tag)) return '';
    const attrs = Object.entries(mark.attrs || {}).filter(([key, value]) => SYMBOL_ATTRIBUTES.has(key) && ['string', 'number'].includes(typeof value) && !/url\s*\(|javascript:|data:/i.test(String(value))).map(([key, value]) => ` ${key}="${esc(value)}"`).join('');
    return `<${mark.tag}${attrs}${mark.tag === 'text' ? ' style="font-family:inherit"' : ''}>${mark.tag === 'text' ? esc(mark.text) : ''}${marksSvg(mark.children, depth + 1)}</${mark.tag}>`;
  }).join('');
}

function arrow(point, angle, size, fill) {
  const x = point.x - Math.cos(angle) * size, y = point.y - Math.sin(angle) * size, dx = Math.sin(angle) * size * .45, dy = Math.cos(angle) * size * .45;
  return `<path d="M${num(point.x)},${num(point.y)} L${num(x + dx)},${num(y - dy)} L${num(x - dx)},${num(y + dy)} Z" fill="${esc(fill)}"/>`;
}

export function renderDocumentScene(scene, { interactive = false } = {}) {
  const { design, document: doc } = scene;
  let defs = '', out = `<rect class="page" x="0" y="0" width="${num(scene.width)}" height="${num(scene.height)}" rx="18" fill="${esc(design.background)}"/>`;
  if (scene.title) out += text(scene.title.x, scene.title.y, scene.title.text, 24, 700, design.foreground, 'start');
  for (const group of scene.groups) out += `<g><rect x="${num(group.x)}" y="${num(group.y)}" width="${num(group.w)}" height="${num(group.h)}" rx="18" fill="${esc(color(group.style?.fill, '#f8fafc'))}" stroke="${esc(color(group.style?.stroke, '#dde5ee'))}"/>${group.lines.map((line, i) => text(group.x + 16, group.y + 22 + i * design.fontSize * design.lineHeight, line, design.fontSize, 600, design.foreground, 'start')).join('')}</g>`;
  for (const edge of scene.edges) {
    const stroke = color(edge.style.color, design.link.color), width = finite(edge.style.width, 2, 1, 8), dash = edge.style.dash === 'dashed' ? ' stroke-dasharray="8 6"' : edge.style.dash === 'dotted' ? ' stroke-dasharray="2 5"' : '';
    const from = scene.nodes.find(node => node.id === edge.from)?.name, to = scene.nodes.find(node => node.id === edge.to)?.name;
    out += `<g class="el" data-kind="link" data-id="${esc(edge.id)}"${interactive ? ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(`링크: ${from} → ${to}${edge.label ? ` (${edge.label})` : ''}`)}"` : ''}>`;
    if (interactive) out += `<path class="link-hit" d="${edge.d}" fill="none" stroke="transparent" stroke-width="16" vector-effect="non-scaling-stroke" pointer-events="stroke"/>`;
    out += `<path class="link-line" d="${edge.d}" fill="none" stroke="${esc(stroke)}" stroke-width="${width}" stroke-linecap="round"${dash}/>`;
    if (!['none', 'start'].includes(edge.style.arrow)) out += arrow(edge.end, edge.angle, 10 + width, stroke);
    if (['both', 'start'].includes(edge.style.arrow)) { const next = edge.points.find(point => Math.hypot(point.x - edge.start.x, point.y - edge.start.y) > .1); out += arrow(edge.start, Math.atan2(edge.start.y - next.y, edge.start.x - next.x), 10 + width, stroke); }
    out += '</g>';
  }
  for (const node of scene.nodes) {
    const style = node.style, fill = color(style.fill, design.node.fill), stroke = color(style.stroke, design.node.stroke), foreground = color(style.color, design.foreground);
    const x = node.cx - node.hw, y = node.cy - node.hh;
    out += `<g class="el" data-node="1" data-kind="${esc(node.type)}" data-id="${esc(node.id)}"${interactive ? ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(`노드: ${node.name}`)}"` : ''}>`;
    const attrs = `fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${finite(style.strokeWidth, 1.5, 0, 8)}"`;
    if (style.shape === 'circle' || style.shape === 'ellipse') out += `<ellipse cx="${num(node.cx)}" cy="${num(node.cy)}" rx="${num(node.hw)}" ry="${num(node.hh)}" ${attrs}/>`;
    else if (style.shape === 'diamond') out += `<path d="M${node.cx},${y} L${x + node.hw * 2},${node.cy} L${node.cx},${y + node.hh * 2} L${x},${node.cy} Z" ${attrs}/>`;
    else if (style.shape !== 'none') out += `<rect x="${num(x)}" y="${num(y)}" width="${num(node.hw * 2)}" height="${num(node.hh * 2)}" rx="${style.shape === 'rect' ? 0 : finite(style.radius, 14, 0, 80)}" ${attrs}/>`;
    let cursor = node.cy - node.contentHeight / 2 + node.padding;
    if (node.visual) {
      const size = node.visualSize, vx = node.cx - size / 2;
      const symbol = Object.hasOwn(doc.symbols, node.visual.symbol || '') ? doc.symbols[node.visual.symbol] : null;
      if (symbol) {
        const view = symbol.viewBox || [0, 0, 100, 100];
        out += `<svg x="${num(vx)}" y="${num(cursor)}" width="${size}" height="${size}" viewBox="${view.map(num).join(' ')}" overflow="hidden">${marksSvg(symbol.marks)}</svg>`;
      } else if (safeAsset(node.visual.asset)) {
        const clip = `portrait-${Array.from(node.id).map(char => char.codePointAt(0).toString(16)).join('-')}`;
        defs += `<clipPath id="${clip}"><rect x="${num(vx)}" y="${num(cursor)}" width="${size}" height="${size}" rx="${node.visual.clip === 'rect' ? 8 : size / 2}"/></clipPath>`;
        out += `<image href="${esc(safeAsset(node.visual.asset))}" x="${num(vx)}" y="${num(cursor)}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
      }
      cursor += size + 10;
    }
    for (const line of node.lines) {
      out += text(node.cx, cursor + line.size, line.text, line.size, line.weight, line.role === 'date' ? color(style.dateColor, design.accent) : foreground);
      cursor += line.height;
    }
    out += '</g>';
  }
  for (const edge of scene.edges) if (edge.labelBox) {
    const box = edge.labelBox;
    if (box.anchor) out += `<path d="M${num(box.anchor.x)},${num(box.anchor.y)} L${num(box.x + box.w / 2)},${num(box.y + box.h / 2)}" stroke="${esc(color(edge.style.color, design.link.color))}" stroke-width="1" stroke-dasharray="2 3" fill="none" opacity=".55"/>`;
    out += `<g class="el" data-kind="link-label" data-id="${esc(edge.id)}"><rect x="${num(box.x)}" y="${num(box.y)}" width="${num(box.w)}" height="${num(box.h)}" rx="5" fill="${esc(color(edge.style.labelFill, design.background))}"/>`;
    edge.labelLines.forEach((line, i) => { out += text(box.x + box.w / 2, box.y + 5 + edge.fontSize + i * edge.fontSize * design.lineHeight, line, edge.fontSize, 500, design.foreground); });
    out += '</g>';
  }
  for (const note of scene.notes) {
    out += `<g><rect x="${num(note.x)}" y="${num(note.y)}" width="${num(note.w)}" height="${num(note.h)}" rx="10" fill="${esc(color(note.style?.fill, '#faf7ee'))}"/>`;
    note.lines.forEach((line, i) => { out += text(note.x + 12, note.y + 12 + design.fontSize + i * design.fontSize * design.lineHeight, line, design.fontSize - 1, 400, design.foreground, 'start'); });
    out += '</g>';
  }
  return `<g style="font-family:${esc(design.fontFamily)}"><defs>${defs}</defs>${out}</g>`;
}
