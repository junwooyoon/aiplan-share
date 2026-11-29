// Shared, deliberately small Markdown renderer for chat and exported conversations.
// Raw HTML is always escaped; only tags generated here are inserted in the page.
const escapeHtml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textInline = text => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

function inline(text) {
  let html = '', cursor = 0;
  for (const match of text.matchAll(/(`+)(.+?)\1(?!`)/g)) {
    html += textInline(text.slice(cursor, match.index)) + `<code>${escapeHtml(match[2])}</code>`;
    cursor = match.index + match[0].length;
  }
  return html + textInline(text.slice(cursor));
}

function splitRow(line) {
  const source = line.trim(), cells = [''];
  let hasPipe = false, trailingPipe = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\\' && ['|', '\\'].includes(source[i + 1])) {
      cells[cells.length - 1] += source[++i]; trailingPipe = false;
    } else if (c === '|') {
      cells.push(''); hasPipe = true; trailingPipe = true;
    } else { cells[cells.length - 1] += c; trailingPipe = false; }
  }
  if (source.startsWith('|')) cells.shift();
  if (trailingPipe) cells.pop();
  return { cells: cells.map(cell => cell.trim()), hasPipe };
}

const fenceStart = line => line.match(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/);
const blockStart = line => /^\s*(?:#{1,6}\s|>\s?|(?:[-*•]|\d+[.)])\s)/.test(line) || fenceStart(line);
function tableStart(lines, index) {
  if (index + 1 >= lines.length || !lines[index].trim() || blockStart(lines[index])) return null;
  const header = splitRow(lines[index]), rule = splitRow(lines[index + 1]);
  if (!(header.hasPipe || rule.hasPipe) || !header.cells.length || header.cells.length !== rule.cells.length || !rule.cells.every(cell => /^:?-+:?$/.test(cell))) return null;
  const alignments = rule.cells.map(cell => cell.startsWith(':') && cell.endsWith(':') ? 'center' : cell.endsWith(':') ? 'right' : 'left');
  return { header: header.cells, alignments };
}

export function renderMarkdown(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n'), out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd(), fence = fenceStart(line);
    if (fence) {
      closeList();
      const endFence = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`), content = [];
      while (++i < lines.length && !endFence.test(lines[i])) content.push(lines[i]);
      out.push(`<pre><code>${escapeHtml(content.join('\n'))}</code></pre>`); continue;
    }
    const table = tableStart(lines, i);
    if (table) {
      closeList();
      const row = (cells, tag) => `<tr>${table.header.map((_, col) => `<${tag}${tag === 'th' ? ' scope="col"' : ''} class="md-align-${table.alignments[col]}">${inline(cells[col] ?? '')}</${tag}>`).join('')}</tr>`;
      const rows = [];
      i += 2;
      // AI answers use explicit pipes for body rows. Stop at prose, blank lines
      // or another block so following explanations cannot become table cells.
      for (; i < lines.length && lines[i].trim() && !blockStart(lines[i]); i++) {
        const body = splitRow(lines[i]); if (!body.hasPipe) break;
        rows.push(row(body.cells, 'td'));
      }
      i--;
      out.push(`<div class="md-table-wrap" role="region" aria-label="표" tabindex="0"><table class="md-table"><thead>${row(table.header, 'th')}</thead><tbody>${rows.join('')}</tbody></table></div>`);
      continue;
    }
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/), ul = line.match(/^\s*[-*•]\s+(.*)$/);
    if (ol || ul) {
      const type = ol ? 'ol' : 'ul';
      if (list !== type) { closeList(); list = type; out.push(`<${type}>`); }
      out.push(`<li>${inline(ol ? ol[2] : ul[1])}</li>`); continue;
    }
    closeList();
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  closeList(); return out.join('');
}
