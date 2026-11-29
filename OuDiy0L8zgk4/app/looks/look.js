// The board's switches, set in the page's head before the board is measured (night of 2026-11-27; index.html and
// dev/cards.html load this as a plain blocking script right after their style sheets):
//  - the look: html[data-cb-look] and public/looks/<look>.css after the style sheets, from ?look= or localStorage
//    aiplan.look; none is DEFAULT_LOOK, "base" the base styles. A look scopes its rules under html[data-cb-look="<id>"] (its
//    paper figure under html[data-board-mode="print"][data-cb-look="<id>"]). The only hook the design variants need
//  - which "기한 ?" tags show: html[data-cb-due] = all | near | off, from ?due= or localStorage aiplan.dueTags; all by
//    default (the 11/24 rule, thesis 4.1). near keeps the tag only on a 할 일 whose next item is a dated 일정 (the board
//    marks the others .far); the design audit found it on 50 of 54 할 일. The user decides the defaults.
(() => {
  // (depth by default since the night's round 2, 2026-11-27: first for three of the four personas; ?look=base or
  // aiplan.look "base" gives the base styles, ?look=kind the other finalist)
  const DEFAULT_LOOK = 'depth', DEFAULT_DUE = 'all';
  const q = new URLSearchParams(location.search);
  const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const root = document.documentElement;
  const due = q.get('due') ?? stored('aiplan.dueTags') ?? DEFAULT_DUE;
  root.dataset.cbDue = ['all', 'near', 'off'].includes(due) ? due : DEFAULT_DUE;
  const look = String(q.get('look') ?? stored('aiplan.look') ?? DEFAULT_LOOK).trim();
  if (/^[a-z][a-z0-9-]{0,31}$/.test(look) && look !== 'base') {
    root.dataset.cbLook = look;
    // (written by the parser, so the look's sheet holds the first paint and the page's scripts as styles.css does: a
    // sheet that came late would change card sizes after the board measured them)
    const href = document.currentScript?.src ? new URL(`${look}.css`, document.currentScript.src).href : `/looks/${look}.css`;
    document.write(`<link rel="stylesheet" href="${href}">`);
  }
})();
