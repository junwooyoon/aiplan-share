// The icon of each card in a drawing the app draws (scene-render.js renderClean), on a 24 x 24 grid.
// 2026-11-24 (교수님, via the user): the icons cut from the sketch differed in color and in place, so every card now
// carries one of these instead, in four colors only: a black outline, the slate blue of the flask the user showed
// (#54789A), white for the details on the blue, and vermilion as a rare accent (the goal's flag, a warning). The
// icon is picked from the item's name, else its kind.
export const ICON_COLORS = { ink: '#111111', blue: '#54789A', white: '#ffffff', red: '#E0603A' };
const { ink: K, blue: B, white: Wh, red: R } = ICON_COLORS;

// an eight-toothed wheel round (12, 12)
const GEAR = (() => {
  const pts = [], n = 8, t = Math.PI / n;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    for (const [r, da] of [[6.8, -t * 0.62], [9.2, -t * 0.36], [9.2, t * 0.36], [6.8, t * 0.62]]) pts.push([12 + r * Math.cos(a + da), 12 + r * Math.sin(a + da)]);
  }
  return `M${pts.map(p => p.map(v => v.toFixed(2)).join(' ')).join('L')}z`;
})();

// strokes are the outline color unless an element says otherwise; fills are given where a part is filled
const P = {
  doc: `<path d="M6 3h8l4 4v14H6z" fill="${B}"/><path d="M14 3v4h4z" fill="${Wh}"/><path d="M9 12h6M9 16h6" stroke="${Wh}" stroke-width="1.7"/>`,
  pencil: `<path d="M4 20l1-4L16 5l3 3L8 19z" fill="${B}"/><path d="M16 5l3 3 1-1a1.4 1.4 0 0 0 0-2l-1-1a1.4 1.4 0 0 0-2 0z" fill="${K}"/><path d="M5 16l3 3"/><path d="M4 20h7"/>`,
  people: `<circle cx="17" cy="9" r="2.4" fill="${Wh}"/><path d="M14.6 20H21c0-3.4-2.5-5.6-5.5-5.8" fill="${Wh}"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6z" fill="${B}"/><circle cx="9" cy="8" r="3" fill="${B}"/>`,
  presentation: `<path d="M5 4h14v10H5z" fill="${B}"/><path d="M3 4h18"/><path d="M8 11l3-3 2 2 3-3" stroke="${Wh}" stroke-width="1.7"/><path d="M12 14v3M8 21l4-4 4 4"/>`,
  upload: `<rect x="3" y="4" width="18" height="12" rx="1.5" fill="${B}"/><path d="M12 13V7M9 9.5L12 6.5l3 3" stroke="${Wh}" stroke-width="1.8"/><path d="M8 20h8M12 16v4"/>`,
  search: `<circle cx="10.5" cy="10.5" r="6" fill="${B}"/><path d="M8 8.3a3.2 3.2 0 0 1 2.8-1.5" stroke="${Wh}" stroke-width="1.5"/><path d="M15 15l5.5 5.5" stroke-width="2.6"/>`,
  check: `<rect x="5" y="4" width="14" height="17" rx="1.5" fill="${B}"/><path d="M9 5.5V2.8h6v2.7z" fill="${Wh}"/><path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="${Wh}" stroke-width="1.9"/>`,
  chat: `<path d="M4 5h16v11H10l-5 4v-4H4z" fill="${B}"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke="${Wh}" stroke-width="2.4"/>`,
  calendar: `<rect x="3.5" y="5" width="17" height="15" rx="1.5" fill="${Wh}"/><path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5V10h-17z" fill="${B}"/><path d="M8 3v4M16 3v4"/><path d="M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01" stroke-width="2.3"/>`,
  chart: `<path d="M4 20V4M4 20h16"/><rect x="7" y="12" width="2.6" height="6" fill="${B}"/><rect x="11" y="8" width="2.6" height="10" fill="${B}"/><rect x="15" y="10" width="2.6" height="8" fill="${B}"/>`,
  flask: `<path d="M10 3v6l-5 9.5c-.5 1 .2 2.5 1.5 2.5h11c1.3 0 2-1.5 1.5-2.5L14 9V3z" fill="${Wh}" stroke="none"/><path d="M6.9 14.5h10.2l2.3 4c.5 1-.2 2.5-1.5 2.5H6.1c-1.3 0-2-1.5-1.5-2.5z" fill="${B}" stroke="none"/><circle cx="10" cy="17.8" r="1.1" fill="${Wh}" stroke="none"/><circle cx="14.2" cy="17.8" r="1.1" fill="${Wh}" stroke="none"/><path d="M9 3h6M10 3v6l-5 9.5c-.5 1 .2 2.5 1.5 2.5h11c1.3 0 2-1.5 1.5-2.5L14 9V3"/>`,
  flag: `<path d="M5 4h12l-2.5 4L17 12H5z" fill="${R}"/><path d="M5 21V4" stroke-width="1.9"/>`,
  book: `<path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5z" fill="${B}"/><path d="M12 6c2-1.5 5-2 8-1.5v14c-3-.5-6 0-8 1.5z" fill="${Wh}"/>`,
  mail: `<rect x="3" y="5" width="18" height="14" rx="1.5" fill="${B}"/><path d="M3.5 6l8.5 7 8.5-7" stroke="${Wh}" stroke-width="1.7"/>`,
  trophy: `<path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M8 4h8v5a4 4 0 0 1-8 0z" fill="${B}"/><path d="M12 13v4"/><path d="M9 17h6v3.5H9z" fill="${K}"/><path d="M7.5 21h9"/>`,
  gear: `<path d="${GEAR}" fill="${B}"/><circle cx="12" cy="12" r="2.8" fill="${Wh}"/>`,
  question: `<circle cx="12" cy="12" r="9" fill="${B}"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7v.5" stroke="${Wh}" stroke-width="1.9"/><path d="M12 17h.01" stroke="${Wh}" stroke-width="2.6"/>`,
  warning: `<path d="M12 3l10 18H2z" fill="${R}"/><path d="M12 10v5M12 18h.01" stroke="${Wh}" stroke-width="2"/>`,
};
// first match wins: the words of an item's name, then its kind; the goal always has the flag, and a note (a question,
// a risk, a condition) its own sign whatever its words
const WORDS = [
  [/집필|작성|쓰기|초안/, 'pencil'],
  [/리허설|발표|디펜스|시연|프레젠|슬라이드|발표자료/, 'presentation'],
  [/제출|업로드|등록|배포|공개/, 'upload'],
  [/미팅|면담|회의|논의|인터뷰|모임|만남|상담/, 'people'],
  [/코멘트|피드백|의견|리뷰|질문|답변/, 'chat'],
  [/점검|검토|확인|검수|교정|체크|조사|탐색|찾/, 'search'],
  [/수정|보완|정리|기록/, 'pencil'],
  [/컨펌|승인|결재|허락|확정/, 'check'],
  [/분석|결과|데이터|통계|측정|평가/, 'chart'],
  [/실험|파일럿|테스트|시험|예행|프로토타입|구현|개발/, 'flask'],
  [/읽|문헌|공부|학습|논문|자료/, 'book'],
  [/메일|연락|요청|공유|전달|보내/, 'mail'],
  [/일정|마감|기한|날짜|예약|계획/, 'calendar'],
  [/완성|완료|합격|통과|달성|목표/, 'trophy'],
  [/설정|환경|준비|세팅|설치|개선/, 'gear'],
];
const KINDS = { milestone: 'flag', goal: 'flag', event: 'calendar', decision: 'check', deliverable: 'doc', question: 'question', risk: 'warning', constraint: 'warning' };
export function iconFor(node) {
  if (node?.kind === 'goal') return 'flag';
  if (['question', 'risk', 'constraint'].includes(node?.kind)) return KINDS[node.kind];
  const name = String(node?.name || '');
  // a result is a document unless it is slides or data
  if (node?.kind === 'deliverable') return /발표|슬라이드|프레젠/.test(name) ? 'presentation' : /데이터|결과|통계/.test(name) ? 'chart' : 'doc';
  for (const [re, icon] of WORDS) if (re.test(name)) return icon;
  return KINDS[node?.kind] || 'doc';
}
// the icon's parts; on a card whose own letters are white, the outline goes white too
const parts = (name, ink = K) => (P[name] || P.doc).replaceAll(`"${K}"`, `"${ink}"`);
const attrs = ink => `viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;
// <svg> drawing icon `name` filling box b (x0..y1); color '#ffffff' for a card with white letters
export function iconSvg(name, b, color = K) {
  const ink = color === '#ffffff' ? Wh : K, w = b.x1 - b.x0, h = b.y1 - b.y0;
  return `<svg x="${b.x0}" y="${b.y0}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" ${attrs(ink)}>${parts(name, ink)}</svg>`;
}
// the same icon as an inline element of `size` px, for the row of icon and words inside a card
export function iconMark(name, size, color = K) {
  const ink = color === '#ffffff' ? Wh : K;
  // the size in the style too: the page's `#scene-layer svg { width: 100% }` would stretch it to the card
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" style="display:block;flex:none;width:${size}px;height:${size}px" ${attrs(ink)}>${parts(name, ink)}</svg>`;
}
export const ICON_NAMES = Object.keys(P);
