// Icons for cards the app adds to a drawing (2026-11-06, 동혁: a new card next to the sketch's own cards, which
// carry the pictures cut from the sketch, looked bare). Line drawings in the sketch's manner: dark strokes, no
// fill, on a 24 x 24 grid. A card gets one when the cards around it carry pictures; the icon is picked from the
// item's name, else its kind.
const P = {
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/><path d="M4 20h7"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c3 .2 5.5 2.4 5.5 5.8"/>',
  presentation: '<path d="M3 4h18M5 4v10h14V4"/><path d="M12 14v3M8 21l4-4 4 4"/><path d="M8 11l3-3 2 2 3-3"/>',
  upload: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 13V7M9 9.5L12 6.5l3 3"/><path d="M8 20h8M12 16v4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  check: '<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 4V2.8h6V4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-width="2.4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9.5c-.5 1 .2 2.5 1.5 2.5h11c1.3 0 2-1.5 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  book: '<path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5z"/><path d="M12 6v14"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6l8.5 7 8.5-7"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 21h7M10 17h4v4h-4z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7v.5"/><path d="M12 17h.01" stroke-width="2.4"/>',
  warning: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
};
// first match wins: the words of an item's name, then its kind
const WORDS = [
  [/리허설|발표|디펜스|시연|프레젠|슬라이드|발표자료/, 'presentation'],
  [/제출|업로드|등록|배포|공개/, 'upload'],
  [/미팅|면담|회의|논의|인터뷰|모임|만남|상담/, 'people'],
  [/코멘트|피드백|의견|리뷰|질문|답변/, 'chat'],
  [/점검|검토|확인|검수|교정|체크|조사|탐색|찾/, 'search'],
  [/집필|작성|쓰기|초안|수정|보완|정리|기록/, 'pencil'],
  [/분석|결과|데이터|통계|측정|평가/, 'chart'],
  [/실험|파일럿|테스트|시험|예행|프로토타입|구현|개발/, 'flask'],
  [/읽|문헌|공부|학습|논문|자료/, 'book'],
  [/메일|연락|요청|공유|전달|보내/, 'mail'],
  [/일정|마감|기한|날짜|예약|계획/, 'calendar'],
  [/완성|완료|합격|통과|달성|목표/, 'trophy'],
  [/설정|환경|준비|세팅|설치/, 'gear'],
];
const KINDS = { milestone: 'flag', goal: 'trophy', event: 'calendar', decision: 'check', deliverable: 'doc', question: 'question', risk: 'warning', constraint: 'warning' };
export function iconFor(node) {
  const name = String(node?.name || '');
  for (const [re, icon] of WORDS) if (re.test(name)) return icon;
  return KINDS[node?.kind] || 'doc';
}
// <svg> drawing icon `name` filling box b (x0..y1), in `color`
export function iconSvg(name, b, color = '#1f2a44') {
  const d = P[name] || P.doc, w = b.x1 - b.x0, h = b.y1 - b.y0;
  return `<svg x="${b.x0}" y="${b.y0}" width="${w}" height="${h}" viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
}
export const ICON_NAMES = Object.keys(P);
