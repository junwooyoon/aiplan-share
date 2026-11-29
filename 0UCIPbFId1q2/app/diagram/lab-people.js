// SketchLab members (and people from nearby labs, marked with lab) with their illustrated portraits (public/assets/people/). When a person in a plan
// is one of them, the diagram uses this portrait instead of a generic cartoon face.
// Names and roles follow SkedulerWithAI/resources/people/profiles.json.
export const LAB_PEOPLE = [
  { name: '배석형', role: '교수', kind: 'supervisor', file: 'bae-seokhyeong.jpg' },
  { name: '이준협', role: '연구교수', kind: 'supervisor', file: 'lee-junhyeop.jpg' },
  { name: '서민호', role: '박사과정', kind: 'peer', file: 'seo-minho.jpg' },
  { name: '윤정채', role: '박사과정', kind: 'peer', file: 'yoon-jeongchae.jpg' },
  { name: '마동혁', role: '박사과정', kind: 'peer', file: 'ma-donghyeok.jpg' },
  { name: '이승준', role: '박사과정', kind: 'peer', file: 'lee-seungjun.jpg' },
  { name: '이상현', role: '박사과정', kind: 'peer', file: 'lee-sanghyeon.jpg' },
  { name: '장한비', role: '박사과정', kind: 'peer', file: 'jang-hanbi.jpg' },
  { name: '황혜림', role: '박사과정', kind: 'peer', file: 'hwang-hyerim.jpg' },
  { name: '윤준우', role: '석사과정', kind: 'peer', file: 'yoon-junwoo.jpg' },
  { name: '진태규', role: '석사과정', kind: 'peer', file: 'jin-taegyu.jpg' },
  { name: '김나연', role: '석사과정', kind: 'peer', file: 'kim-nayeon.jpg' },
  { name: '박진', role: '학부 인턴', kind: 'peer', file: 'park-jin.jpg' },   // added 2026-10-20
  { name: '시리폰', aliases: ['시리퐁', 'Siripon', 'siripon'], role: '석사', kind: 'peer', file: 'siripon.jpg' },   // added 2026-10-21
  // other labs (added 2026-10-20, user's illustrated portraits)
  { name: '박대형', role: '교수', lab: '박대형 교수님 연구실', kind: 'expert', file: 'park-daehyeong.jpg' },
  { name: '김건우', role: '석사과정', lab: '박대형 교수님 연구실', kind: 'peer', file: 'kim-geonwoo.jpg' },
  { name: '이찬규', role: '석사과정', lab: '박대형 교수님 연구실', kind: 'peer', file: 'lee-chankyu.jpg' },
  { name: '박해원', role: '교수', lab: '박해원 교수님 연구실', kind: 'expert', file: 'park-haewon.jpg' },
  { name: '우상영', role: '박사과정', lab: '박해원 교수님 연구실', kind: 'peer', file: 'woo-sangyeong.jpg' },
];

// "배석형 교수님", "동혁", "마동혁 선배", "준협형" -> the member, or null. A given name alone must be unique.
// The whole name is tried first: a name may itself end like a title ("배석형" is not "배석" + "형").
export function findLabMember(name) {
  const raw = String(name || '').replace(/\s+/g, '');
  for (const n of [raw, raw.replace(/(연구교수님|연구교수|연구원님|연구원|교수님|교수|박사님|박사|선배님|선배|님|씨|형|누나|언니|오빠)$/, '')]) {
    if (!n) continue;
    const full = LAB_PEOPLE.find(p => p.name === n || p.aliases?.includes(n));
    if (full) return full;
    if (n.length === 2) { const g = LAB_PEOPLE.filter(p => p.name.slice(1) === n); if (g.length === 1) return g[0]; }
  }
  return null;
}

// A person as written on a board ("윤준우 (석사 졸업학기)", "준협형", "나: 윤준우", "배석형 교수님(지도)") -> the member, or null.
// Descriptions in brackets or a label before a colon are dropped; card texts that merely mention a name ("진태규 세션") are not people.
export function findLabMemberIn(text) {
  const s = String(text || '').trim(), noBrackets = s.replace(/\s*[(（\[].*$/, '');
  return findLabMember(s) || findLabMember(noBrackets) || findLabMember(noBrackets.replace(/^[^:：]*[:：]\s*/, '')) || null;
}
// The user themself, when they have not said who they are: "나", "나 (석사 마지막 학기)", "본인", "연구자". The board
// shows them with the default researcher picture, never with a member's photo (2026-11-10: a participant who said
// only "나" was drawn as 윤준우, a name the AI had guessed).
export const SELF_NAME = '나';
export const SELF_FACE = 'assets/faces/me.png';
const SELF_WORDS = new Set(['나', '저', '본인', '사용자', '연구자', '나자신']);
export function isSelfName(text) {
  const s = String(text || '').trim().replace(/\s*[(（\[].*$/, '').replace(/\s+/g, '');
  return SELF_WORDS.has(s);
}
// Portraits looked up however the name is written: { get(name) -> URL or undefined, has(name) }. Only the app's own files.
export const lowresPhoto = person => `assets/people-lowres/${person.file.replace(/\.\w+$/, '.jpg')}`;
export function photoLookup(urlOf = lowresPhoto, selfUrl = SELF_FACE) {
  const get = name => { const m = findLabMemberIn(name); return m ? urlOf(m) : isSelfName(name) ? selfUrl : undefined; };
  return { get, has: name => !!get(name) };
}

// The person a face found in a picture is of. The name read under a face is often short ("배석형") where the plan's is
// long ("배석형 교수님 (SketchLab)"): brackets, titles and spaces aside, the names are the same, or one begins the
// other, for one person only (2026-11-16, P10: the professor's second face, on the flow line, was not taken as his,
// and his line left from the other face at the board's far left). -> the person, or null
const bareName = s => String(s ?? '').replace(/\([^)]*\)/g, '').replace(/\s+/g, '').replace(/(교수님|교수|연구원|박사님|박사|선생님|님)$/u, '');
export function personOfFace(faceName, people) {
  const f = bareName(faceName);
  if (!f) return null;
  const exact = people.filter(p => bareName(p.name) === f);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const near = people.filter(p => { const n = bareName(p.name), [s, l] = n.length <= f.length ? [n, f] : [f, n]; return s.length >= 2 && l.startsWith(s); });
  return near.length === 1 ? near[0] : null;
}
