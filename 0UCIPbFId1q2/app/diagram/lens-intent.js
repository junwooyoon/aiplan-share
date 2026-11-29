// Which of the board's three answers a chat message asks for, whatever its words (2026-11-27, the user: "내가 지금 해야
// 하는 일은? 이 계획에서 신경써야 하는 것은? 업무 전체 흐름을 강조해서 보여줘 혹은 어떤 순서로 일해야해? 이런 말을 하면 …
// 보드에서도 보여줘야 해"; the old test in plan-lens.js missed 26 of 54 such questions, among them the user's own
// "내가 현재 해야하는 일이 뭐야?", and every flow question). Code first, at once and free; a message the code cannot place but
// that reads like a question goes to a small model on the server (lib/lens-overhear.mjs), never to the chat's agent.
//   'now'   what to do now        'watch' what to watch out for        'flow' the order, the whole flow
// Tuned on the night audit's 73 phrasings ($N/audit-lens/phrasings-all.json, set "list"); its 20 held-out lines are
// left as they were (15/20 by code, none of the five non-questions lit): the five it misses ("제일 불안한 부분은?",
// "전체 로드맵 보여줘") are what the small model is for. A statement is never a lens ("흐름이 좋네", "마감 조심할게"):
// only a question or a request to show, tell or point out is. No DOM here.

const clean = text => String(text || '').replace(/\s+/g, ' ').trim();

// asking to change the board (or to leave a memo) is not a lens question, whatever words it uses ("이 일은 조심해서 해야
// 하니까 메모 남겨줘", "주의할 점이라는 메모를 지워줘", "순서 바꿔줘: 원고 먼저"); also asking to pull, push, make, attach,
// join, redraw or colour something, or to set a date (2026-11-27 night check: "리허설 순서를 원고 쓰기 앞으로 당겨줘" lit the
// order, "조심해야 할 점을 카드로 달아줘" the watch answer). "순서 정리해줘" stays a request to show.
const EDIT = /(지워|지우|삭제|빼\s?줘|빼고|빼\s?주|추가|넣어|넣고|붙여|바꿔|바꾸|옮겨|옮기|고쳐|수정해|남겨|메모|이름을?\s?바|(당겨|미뤄|만들어|달아|이어|연결\s?해|잡아|그려)\s?(줘|주|놔|둬)|(기한|날짜|마감|일정|시간)\S*\s?\S*\s?정해|색으로\s?(해|칠|바))/;
const FLOW = /(순서|차례\s?(대로|로)|흐름(을|이|만|\s?보|\s?강조|$)|흘러|단계(별|를|가)|경로|큰\s?그림|처음부터\s?끝까지)/;
const WATCH = /(주의|조심|위험|리스크|놓치|신경\s?(써|쓸|쓰)|걱정(해야|할|될)|빠듯|막힐|막히는|병목|문제\s?(될|가\s?될)|약점|대비|챙겨야|챙길|기억해야|중요한\s?(포인트|점))/;
const NOW = /((지금|현재|당장|오늘|이번\s?주|요즘|이제|우선|먼저|바로|제일|가장|다음에?)\s?(은|는)?\s?(내가\s?|제가\s?)?(뭐|무엇|뭘|어떤\s?일|손댈|시작|착수)|(뭐|무엇|뭘)\s?부터|(지금|현재|당장|오늘|이번\s?주|요즘|먼저).{0,14}(해야|할\s?일|할\s?수|할\s?게|차례)|해야\s?(할|하는|될)\s?(일|거|것|게).{0,6}(뭐|은|는|알려|있)|할\s?일(이|은)?\s?뭐|차례인)/;

// a question, or a request to show, tell or point out ("…보여줘", "…표시해줘", "큰 그림을 보고 싶어", "뭐부터 손대야 할지
// 모르겠어")
const ASK = /(\?|？|뭐|무엇|뭘|어디|어떻게|어떤|언제|누가|누구|왜|있을까|있어|없을까|할까|될까|좋을까|나요|까요|을까|인가|는지|은지|니$|냐$|지$|죠$|요$)/;
const REQUEST = /(줘|주세요|줄래|싶어|싶다|싶은데|모르겠)/;
const asks = t => ASK.test(t) || REQUEST.test(t);

// -> 'now' | 'watch' | 'flow' | null
export function lensIntent(text) {
  const t = clean(text);
  if (!t || EDIT.test(t) || !asks(t)) return null;
  if (FLOW.test(t)) return 'flow';
  if (WATCH.test(t)) return 'watch';
  if (NOW.test(t)) return 'now';
  return null;
}

// Could it still be one of the three in other words: a question or a request to show, tell or point out, not a request
// to change the board and not a report ("오늘 교수님께 초안 보냈어"). Only then does the app ask the small model.
export function maybeQuestion(text) {
  const t = clean(text);
  return !!t && t.length <= 120 && !EDIT.test(t) && asks(t);
}
