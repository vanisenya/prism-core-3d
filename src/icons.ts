export function icon(
  paths: string,
  view = '0 0 24 24',
  style = 'fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"',
) {
  return '<svg aria-hidden="true" viewBox="' + view + '" ' + style + '>' + paths + '</svg>';
}
export const prism = icon(
  `
<defs>
 <linearGradient id="prA" x2="0.8" y2="1"><stop stop-color="#edffff"/><stop offset=".57" stop-color="#31f7ff"/><stop offset="1" stop-color="#0271ff"/></linearGradient>
 <linearGradient id="prB" x1="0" y1="1" x2=".86" y2="0"><stop stop-color="#1f53e9"/><stop offset="1" stop-color="#78ffff"/></linearGradient>
</defs>
<path d="M30 1L58 49H47L28 15 11 44 3 49 1 46Z" fill="url(#prA)"/>
<path d="M29 18L42 41H32L27 33 22 41H11Z" fill="url(#prB)"/>
<path d="M3 49L13 43H42L46 49Z" fill="#20c9ff"/>
<path d="M30 1L27.6 15 1 46Z" fill="#c1ffff"/>
<path d="M32 41L28 31 23 41Z" fill="#d5ffff"/>
<path d="M29 19L42 41 34 37Z" fill="#0c83ff"/>`,
  '0 0 60 51',
  '',
);
export const gemIcon = icon(
  `
<path fill="#ff9417" d="M2 10L10 2H24L30 10 16 30Z"/>
<path fill="#ffe984" d="M2 10L10 2H16L11 10Z"/>
<path fill="#fffbc2" d="M10 2H23L20 5 11 10Z"/>
<path fill="#ffba10" d="M23 2L30 10H21L18 5Z"/>
<path fill="#fff66b" d="M11 10L17 4 22 10 16 29Z"/>
<path fill="#ff7109" d="M2 10H11L16 30Z"/>
<path fill="#ffc318" d="M11 10H22L16 30Z"/>
<path fill="#f76a00" d="M22 10H30L16 30Z"/>
<path fill="#fff" d="M11 4L12 8 16 9 12 10 10 15 9 10 5 9 9 8Z"/>`,
  '0 0 32 32',
  '',
);
export const soundOn = icon(
  '<path d="M3 9H7L12 5V19L7 15H3Z" fill="currentColor" stroke-width="1.4"/><path d="M15.5 8.9Q18 12 15.5 15.1M18.4 6Q23.1 12 18.4 18"/>',
);
export const soundOff = icon(
  '<path d="M3 9H7L12 5V19L7 15H3Z" fill="currentColor" stroke-width="1.4"/><path d="M16 9L21 15M21 9L16 15"/>',
);
export const pauseIcon = icon(
  '<path d="M6 5.5H9.25V18.5H6ZM14.75 5.5H18V18.5H14.75Z" fill="currentColor" stroke-width="1.35"/>',
);
export const codeIcon = icon('<path d="M8 6L2 12 8 18M16 6L22 12 16 18M14 4L10 20"/>');
export const bolt = icon(
  '<path d="M13 1L3 14H10L7 23 21 8H14L17 1Z" fill="currentColor" stroke-width="1.2"/>',
);
export const chevron = icon('<path d="M3 5L12 11 21 5M3 12L12 18 21 12" stroke-width="3.4"/>');
export const gesture = icon(
  `<path d="M14 6H2L7 1M2 6L7 11M38 6H50L45 1M50 6L45 11"/>
<path d="M21 20V4.7a2.75 2.75 0 0 1 5.5 0v10.2-3.1a2.5 2.5 0 0 1 5 0v3-1.3a2.5 2.5 0 0 1 5 0v3a2.48 2.48 0 0 1 4.95.2v5.5c0 4-2.5 8-4.6 10H23l-9.8-11c-2.6-3.7 1.2-6 3.6-4.4Z" fill="#16213b" stroke="#fff"/>`,
  '0 0 52 34',
);
const marks = [
  `<path d="M37 11A17 17 0 0 0 8 25M11 37A17 17 0 0 0 40 23" fill="none" stroke="currentColor" stroke-width="3.5"/>
  <path d="M27 12L39 16 38 3 34 8ZM21 36L9 32 10 45 14 40Z"/>
  <path d="M12 24Q24 18 23 11Q30 17 27.7 21Q34 22 39 20Q29 24 26 29Q22 34 23 38Q17 31 20 27Q15 27 12 24Z"/>
  <circle cx="24" cy="24" r="3" fill="#eeffff"/>`,
  `<path d="M11 21L15 9 18 7H30L33 9 37 21 35 24H13ZM21 5A4 4 0 1 1 27 5L25 9H22Z"/>
  <path d="M10 40L18 34 7 33 2 22 18 29 24 25 30 29 46 22 41 33 30 34 38 40 28 38 24 46 20 38Z"/>
  <path d="M18 11H23L19 21H15ZM15 32L22 34 24 38 26 34 33 32 28 32 24 29 20 32Z" fill="#fff3b9"/>`,
  `<path d="M5 32L28 14 34 20 16 43 8 42 13 37 10 34 5 38Z"/>
  <path d="M31 13L32 5 36 10 43 2 40 12 48 14 40 17 42 24 36 20 34 27 33 19 24 16Z"/>
  <path d="M14 31L31 17 17 34ZM34 9L36 13 40 14 36 16 35 20 33 16 29 14 33 13Z" fill="#fff0fc"/>
  <path d="M9 22L20 14 17 20ZM27 32L34 28 28 38Z"/>`,
  `<g transform="rotate(37 24 24)"><path d="M6 6H17V26A7 7 0 0 0 31 26V6H42V26A18 18 0 0 1 6 26Z"/>
  <path d="M6 6H17V14H6ZM31 6H42V14H31Z" fill="#f5eeff"/><path d="M6 14H17V17H6ZM31 14H42V17H31Z" fill="#321867"/>
  <path d="M10 21V26A14 14 0 0 0 24 40" fill="none" stroke="#e2caff" stroke-width="2.4" stroke-linecap="round"/></g>
  <path d="M21 5L12 14 18 15 16 21 25 12 19 11Z" fill="#fbf1ff"/>`,
];
export const upgradeIcons = marks.map(m => icon(m, '0 0 48 48', 'fill="currentColor"'));
