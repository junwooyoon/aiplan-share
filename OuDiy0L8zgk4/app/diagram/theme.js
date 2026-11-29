// Visual tokens. The look stays the professor's diagram (pastel circles with cartoon faces or icons,
// names under the circles, curved navy arrows, rounded schedule table). The 2026-10-14 workshop rules
// decide what is drawn: colour carries meaning only (node type fills, number tags, red for dates and
// the goal, blue for AI recommendations; finished parts keep their colours and are drawn faint).

export const FONT = "'Pretendard Variable', Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";

export const C = {
  page: '#ffffff',
  ink: '#1b2b4b',
  text: '#2f3a4f',
  muted: '#6b7486',
  line: '#e1e7ef',
  arrow: '#3a5a86',      // professor's navy flow arrow
  red: '#e8334f',        // the goal only
  date: '#1f3c66',       // dates (navy)
  redSoft: '#fde3e8',
  tag: '#1f3c66',        // reading-order number (navy circle, as on the professor's task cards)
  card: '#edf2f9',       // task card
  ai: '#2f6fe0',         // AI recommendation (workshop blue marker)
  aiSoft: '#e8f0fe',
  newArea: '#e6defd',    // soft area under the new parts of a proposal awaiting confirmation
  commit: '#a3acba',
  weekend: '#f8f9fc',
  head: '#e4effd',
};

// Circle fills: people by role (as in the professor's diagram), other nodes by type.
export const NODE = {
  self: { fill: '#cfe6fd', ring: '#b4d6f6', label: '#e6f0fa' },
  supervisor: { fill: '#fde0e7', ring: '#f6c3cf', label: '#fde9ee' },
  expert: { fill: '#e6e0fd', ring: '#cfc5f4', label: '#ece8fe' },
  peer: { fill: '#dff3e9', ring: '#bfe4d0', label: '#e9f7f0' },
  client: { fill: '#fff0d6', ring: '#f5d9a8', label: '#fff5e3' },
  other: { fill: '#e9edf3', ring: '#d3dae5', label: '#f0f3f7' },
  event: { fill: '#fdefcf', ring: '#f5dca3', icon: '#1f3c66' },
  task: { fill: '#fff6c9', ring: '#f1e19a', icon: '#5a4a0e' },
  deliverable: { fill: '#d6eafe', ring: '#b7d6f6', icon: '#1f3c66' },
  goal: { fill: '#fde3e9', ring: '#f6c3cf', icon: '#e8334f' },
};

export const SIZE = {
  margin: 28,
  title: 40,
  canvasTitle: 30, // the short title above each canvas
  colGap: 96,      // horizontal space between ranks (room for arrows and their short labels)
  rowGap: 40,      // vertical space between stacked nodes
  commitGap: 64,   // extra space at a commit line
  rPerson: 60,
  rItem: 66,
  rGoal: 72,
  cardW: 210,      // task card width
  labelW: 180,     // width for names and memos under a circle
  name: 17,
  date: 15,
  memo: 13.5,
  label: 14,
};
