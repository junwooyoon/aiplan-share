// Flat icons in a 48×48 box, drawn to match the professor's diagram (navy line documents,
// green people groups, navy meeting pair with a speech bubble, teal monitor, red check).
export function icon(kind, cx, cy, size, color) {
  const s = size / 48, x = cx - size / 2, y = cy - size / 2;
  const g = body => `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s.toFixed(4)})">${body}</g>`;
  const person = (px, py, hr, fill) => `<circle cx="${px}" cy="${py}" r="${hr}" fill="${fill}"/><path d="M${px - hr * 1.75},${py + hr * 3.3} a${hr * 1.75},${hr * 1.6} 0 0 1 ${hr * 3.5},0 v${hr * 0.5} h-${hr * 3.5}z" fill="${fill}"/>`;
  switch (kind) {
    case 'document':
      return g(`<path d="M12,4 h17 l11,11 v27 a3,3 0 0 1 -3,3 h-25 a3,3 0 0 1 -3,-3 v-35 a3,3 0 0 1 3,-3z" fill="#fff" fill-opacity=".55" stroke="${color}" stroke-width="3.4" stroke-linejoin="round"/><path d="M29,4 v11 h11" fill="none" stroke="${color}" stroke-width="3.4" stroke-linejoin="round"/><path d="M16,23 h16 M16,29.5 h16 M16,36 h11" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/>`);
    case 'group':
      return g(`${person(10, 17, 5, color)}${person(38, 17, 5, color)}${person(24, 14, 6.4, color)}`);
    case 'meeting':
      return g(`<path d="M15,3 h18 a6,6 0 0 1 6,6 v6 a6,6 0 0 1 -6,6 h-7 l-5,5 v-5 h-6 a6,6 0 0 1 -6,-6 v-6 a6,6 0 0 1 6,-6z" fill="${color}"/><circle cx="18" cy="12" r="2" fill="#fff"/><circle cx="24" cy="12" r="2" fill="#fff"/><circle cx="30" cy="12" r="2" fill="#fff"/>${person(10, 30, 5, color)}${person(38, 30, 5, color)}`);
    case 'system':
      return g(`<rect x="5" y="7" width="38" height="27" rx="3.5" fill="${color}"/><rect x="9" y="11" width="30" height="19" rx="1.5" fill="#fff" fill-opacity=".92"/><rect x="21" y="34" width="6" height="6" fill="${color}"/><rect x="14" y="39.5" width="20" height="4" rx="2" fill="${color}"/>`);
    case 'email':
      return g(`<rect x="5" y="11" width="38" height="27" rx="3.5" fill="#fff" fill-opacity=".6" stroke="${color}" stroke-width="3.2"/><path d="M6,13 l18,14 l18,-14" fill="none" stroke="${color}" stroke-width="3.2" stroke-linejoin="round"/>`);
    case 'presentation':
      return g(`<rect x="5" y="6" width="38" height="26" rx="3" fill="#fff" fill-opacity=".6" stroke="${color}" stroke-width="3.2"/><path d="M13,25 l7,-7 l6,5 l8,-9" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M24,32 v8 M16,44 l8,-4 l8,4" stroke="${color}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`);
    case 'data':
      return g(`<rect x="8" y="26" width="7" height="15" rx="1.5" fill="${color}"/><rect x="20.5" y="16" width="7" height="25" rx="1.5" fill="${color}"/><rect x="33" y="8" width="7" height="33" rx="1.5" fill="${color}"/><path d="M5,43 h38" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`);
    case 'task':
      return g(`<rect x="9" y="5" width="30" height="38" rx="4" fill="#fff" fill-opacity=".6" stroke="${color}" stroke-width="3.2"/><path d="M15,17 l3,3 l5,-6 M15,29 l3,3 l5,-6" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M27,18 h6 M27,30 h6" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`);
    case 'calendar':
      return g(`<rect x="6" y="9" width="36" height="33" rx="4" fill="#fff" fill-opacity=".6" stroke="${color}" stroke-width="3.2"/><path d="M6,19 h36" stroke="${color}" stroke-width="3.2"/><path d="M15,5 v8 M33,5 v8" stroke="${color}" stroke-width="3.4" stroke-linecap="round"/><rect x="13" y="25" width="6" height="5" rx="1" fill="${color}"/><rect x="21" y="25" width="6" height="5" rx="1" fill="${color}"/><rect x="29" y="25" width="6" height="5" rx="1" fill="${color}"/><rect x="13" y="33" width="6" height="5" rx="1" fill="${color}"/>`);
    case 'done':
      return g(`<circle cx="24" cy="24" r="21" fill="${color}"/><path d="M14,24.5 l7,7 l13,-14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
    case 'flag':
      return g(`<path d="M12,4 v42" stroke="#2c3e5c" stroke-width="3.4" stroke-linecap="round"/><path d="M13,6 c8,-3 13,4 21,1 c3,-1 5,-2 7,-3 v19 c-2,1 -4,2 -7,3 c-8,3 -13,-4 -21,-1z" fill="${color}"/><path d="M6,46 h12" stroke="#2c3e5c" stroke-width="3.4" stroke-linecap="round"/>`);
    case 'alert':
      return g(`<circle cx="24" cy="24" r="21" fill="${color}"/><rect x="21.2" y="10" width="5.6" height="18" rx="2.8" fill="#fff"/><circle cx="24" cy="35" r="3.4" fill="#fff"/>`);
    case 'check':
      return g(`<circle cx="24" cy="24" r="22" fill="${color}"/><path d="M13,24.5 l7.5,7.5 l14,-15" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`);
    default:
      return g(`<circle cx="24" cy="24" r="16" fill="${color}"/>`);
  }
}
