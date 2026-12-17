'use strict';
const art={
  bottle:'<g transform="rotate(32 12 12)"><path d="M6 9h12v10q0 3-3 3H9q-3 0-3-3zM6 9V6h12v3M9 6c2-1 0-5 3-5s1 4 3 5M6 13h4m-4 4h3"/></g>',
  nurse:'<circle cx="9" cy="5" r="3"/><circle cx="17.5" cy="12" r="3"/><path d="M3 19v-4q0-6 5-6 3 0 5 4m-6 1q2 4 8 3l4-1q0 7-11 5"/>',
  diaper:'<path d="M2 5h20v5q0 10-10 10T2 10zM2 9h5M17 9h5M3 13q5 0 6 6m12-6q-5 0-6 6"/>',
  sleep:'<path d="M21 14a9.5 9.5 0 1 1-11-11 8 8 0 0 0 11 11zM17 2v6m-3-3h6"/>',
  pump:'<path d="M5 11h10v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM7 11V6h6l7-4v12l-7-4M5 15h4M9 6V3H3"/>',
  solid:'<path d="M2 11h20q-1 9-10 9T2 11zm6 10h8M13 11l7-8M4 11q0-4 4-4t4 4"/>',
  note:'<path d="M5 3h10l5 5v13H5zM14 3v6h6M9 13h7m-7 4h5"/>',
  Today:'<path d="m2 11 10-9 10 9M5 9v12h5v-6h4v6h5V9"/>',
  History:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2"/>',
  Trends:'<path d="M4 20V12m7 8V5m7 15V9" stroke-width="3.5"/>',
  settings:'<path d="M3 6h4m5 0h9M3 12h11m5 0h2M3 18h4m5 0h9"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="M6 6l12 12M18 6 6 18"/>',
  prev:'<path d="m15 6-6 6 6 6"/>', next:'<path d="m9 6 6 6-6 6"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/>'
};
function icon(key) {
  return '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+art[key]+'</svg>';
}
