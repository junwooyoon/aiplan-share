// Presenting helper for the 10/20 meeting: in a plan named "10/20 석사미팅", Tab in the chat box types
// the next line of the presenter's script (회의자료/2026-10-20_교수미팅/발표스크립트_채팅형.md, the
// [준우 채팅] parts, rewritten 2026-10-19 after feedback on the script) so it can be sent with Enter. An optional step may be answered another way (by
// clicking one of the AI's choices); then the script moves on.
export const DEMO_PLAN_NAME = '10/20 석사미팅';
// "10/20 석사미팅", "10/20석사연구 미팅" and the like
export const isDemoPlan = name => /^10\/20.*석사/.test(String(name || '').replace(/\s+/g, ''));

export const DEMO_STEPS = [
  { text: '일단 들어봐. 오늘은 10월 13일 화요일이고, 방금 교수님 미팅이 끝났어. 나는 석사 과정 윤준우이고, 이번 학기가 졸업 학기야. 이번 미팅에서 연구 방향을 처음 구상했던 쪽으로 다시 잡았어. 이제 연구실 사람들한테 내 시스템을 직접 써 보게 하고, 거기서 나온 의견으로 다듬어 가려고 해. 다음 미팅이 10월 20일인데, 그때 다듬은 아이디어와 직접 써 볼 수 있는 시스템을 보여 드리고 싶어. 같이 계획을 세워 줘.' },
  // the AI usually asks how far the system is built, with choices to click
  { text: '일부 기능만 구현했어', optional: true },
  { text: '이번 주에는 상현, 태규, 동혁이 내 시스템을 직접 써 보고 의견을 줄 수 있어. 그리고 10월 15일 목요일에 연구실 무비나잇이 있는데, 준협형과 교수님도 오시고 각자 영화 에세이를 써 와서 이야기를 나눠. 지난 무비나잇에서는 AI를 활용한 영화를 보고 프롬프트가 얼마나 중요한지 이야기를 많이 나눴어. 내 연구도 AI와 대화하며 계획을 세우는 시스템이라 그 이야기와 이어지는데, 이번 무비나잇에서 두 분 의견도 듣고 싶어. 무비나잇의 취지는 살리면서 연구 이야기를 꺼낼 방법이 있을까?' },
  { text: '좋아. 13일에 세 사람에게 섭외 요청을 하고, 14일에 한 명씩 파일럿 테스트를 해(상현 13시, 동혁 14시, 태규 15시). 그 결과로 같은 날 태규, 동혁과 워크숍을 할게. 14일에는 네가 말한 방향으로 무비나잇 에세이도 쓸 거야. 거기서 나온 인사이트로 시스템을 만들고, 17일에 미팅 자료를 만들 거야.' },
  { text: '아, 시연과 자료 점검을 빼놓았네. 추천대로 넣어 줘.' },
  { text: '어제 세 사람 섭외는 다 됐고, 오늘 에세이랑 파일럿 테스트 세 번, 워크숍까지 끝냈어.' },
  // after clicking the node where every flow gathers and "여기서 새 계획 이어 세우기"
  { text: '무비나잇에서 두 분 의견까지 듣고 아이디어를 정리했어. 이걸로 남은 계획을 더 구체적으로 세우고 싶어. 오늘은 정리한 아이디어의 핵심 흐름부터 구현해서 프로토타입을 만들고, 16일에 세 사람과 다시 파일럿 테스트를 하고, 17일에 그 피드백으로 시스템을 개선하고, 18일에 미팅 자료를 만들게.' },
  // then one day at a time until the meeting
  { text: '어제 프로토타입을 완성했고, 세 사람에게 다시 섭외해서 오늘 파일럿 테스트 세 번 다 끝냈어.' },
  { text: '파일럿 피드백으로 시스템 개선까지 끝냈어.' },
  { text: '미팅 자료도 다 만들었어.' },
  { text: '시연과 자료 점검까지 끝내서 내일 미팅 준비는 다 됐어.' },
];

// Which step comes next, given the user's messages so far. A sent script line moves past itself (also
// when earlier lines were skipped); any other message moves past an optional step (it was answered
// another way, e.g. by clicking a choice) and is otherwise ignored.
export function nextDemoStep(userTexts) {
  let k = 0;
  for (const raw of userTexts) {
    const t = raw.trim();
    const j = DEMO_STEPS.findIndex((s, i) => i >= k && s.text.trim() === t);
    if (j >= 0) k = j + 1;
    else if (k < DEMO_STEPS.length && DEMO_STEPS[k].optional) k++;
  }
  return k;
}
