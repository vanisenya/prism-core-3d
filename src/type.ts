// A small hand-drawn, cut-corner display alphabet. Everything else uses the
// device UI face so layout and input work offline, even under file://.
const glyphs: Record<string, string> = {
  '0': 'M3 0H9L12 3V11L9 14H3L0 11V3ZM4 3.1L3.35 3.85V10.15L4.1 10.9H7.9L8.65 10.15V3.85L7.9 3.1Z',
  '1': 'M.4 2.8L4.6 0H8V14H4.25V4.2L.4 6.6Z',
  '2': 'M0 3L3 0H9.5L12 2.5V6.2L10.1 8.4L3.5 10.2V11H12V14H0V9.1L2.1 7.3L8.5 5.45V3.8L7.7 3H4.3L3.5 3.8V4.8H0Z',
  '3': 'M0 0H9.6L12 2.4V5.6L10.4 7L12 8.5V11.6L9.6 14H0V10.9H7.85L8.6 10.15V9.1L8 8.5H3.2V5.5H8L8.6 4.9V3.85L7.85 3.1H0Z',
  '4': 'M6.4 0H10.8V8.1H12.5V11H10.8V14H7.4V11H0V7.7ZM7.4 3.7L3.7 8.1H7.4Z',
  '5': 'M.4 0H11.8V3.1H3.65V5.35H9.65L12 7.7V11.4L9.4 14H0V10.9H7.75L8.5 10.15V9L7.75 8.25H.4Z',
  '6': 'M3 0H11.5V3H4.4L3.5 3.9V5.2H9.6L12 7.6V11.5L9.5 14H2.5L0 11.5V3ZM3.5 8.2V10.25L4.25 11H7.8L8.55 10.25V8.95L7.8 8.2Z',
  '7': 'M0 0H12V3.3L5.55 14H1.3L8 3.2H0Z',
  '8': 'M2.5 0H9.5L12 2.5V5.5L10.45 7L12 8.5V11.5L9.5 14H2.5L0 11.5V8.5L1.55 7L0 5.5V2.5ZM3.5 3.7V4.9L4.1 5.5H7.9L8.5 4.9V3.7L7.8 3H4.2ZM3.5 9.1V10.3L4.2 11H7.8L8.5 10.3V9.1L7.9 8.5H4.1Z',
  '9': 'M2.5 0H9.5L12 2.5V11L9 14H.5V11H7.65L8.5 10.1V8.8H2.4L0 6.4V2.5ZM3.45 3.75V5.05L4.2 5.8H8.5V3.75L7.75 3H4.2Z',
  P: 'M0 0H10L12.6 2.6V7.15L10 9.75H3.8V14H0ZM3.8 3.2V6.55H8L8.8 5.75V4L8 3.2Z',
  R: 'M0 0H10L12.6 2.6V6.65L10.15 9.1H9.4L13.15 14H8.45L5.04 9.35H3.78V14H0ZM3.78 3.2V6.25H8.15L8.85 5.55V3.9L8.15 3.2Z',
  I: 'M0 0H3.85V14H0Z',
  S: 'M2.7 0H12.4V3.2H4.32L3.78 3.74V4.7L4.2 5.12L10.22 5.82L12.65 8.25V11.4L10.05 14H0V10.8H8.3L8.88 10.22V9.45L8.4 8.97L2.49 8.26L0 5.77V2.7Z',
  M: 'M0 0H4.25L7.65 6L11.1 0H15.3V14H11.6V5.76L8.34 11.2H6.95L3.7 5.76V14H0Z',
  C: 'M3 0H12.5V3.4H4.65L3.8 4.25V9.75L4.65 10.6H12.5V14H3L0 11V3Z',
  O: 'M3 0H10.5L13.5 3V11L10.5 14H3L0 11V3ZM4.6 3.3L3.8 4.1V9.9L4.6 10.7H8.9L9.7 9.9V4.1L8.9 3.3Z',
  E: 'M0 0H12V3.2H3.8V5.47H10.9V8.47H3.8V10.8H12V14H0Z',
  D: 'M0 0H10L13 3V11L10 14H0ZM3.8 3.3V10.7H8.4L9.2 9.9V4.1L8.4 3.3Z',
  X: 'M0 0H4.45L7 4.06L9.63 0H14L9.29 6.85L14.18 14H9.7L7 9.67L4.3 14H-.18L4.71 6.85Z',
  '.': 'M0 10.2H3.7V14H0Z',
};
const widths: Record<string, number> = {
  P: 12.6,
  R: 13.1,
  I: 3.85,
  S: 12.65,
  M: 15.3,
  C: 12.5,
  O: 13.5,
  D: 13,
  X: 14,
  '1': 8,
  '.': 3.7,
};
export function lettering(label: string, id: string, colors: string[], space = 1.4) {
  let x = 0,
    content = '';
  for (const ch of label) {
    if (ch === ' ') {
      x += 4;
      continue;
    }
    content += '<path transform="translate(' + x + ' 0)" d="' + glyphs[ch] + '"/>';
    x += (widths[ch] || 12) + space;
  }
  const w = x - space + 3.7;
  return (
    '<svg viewBox="0 0 ' +
    w +
    ' 14.24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="' +
    id +
    '" x2="0" y2="1">' +
    colors
      .map((col, i) => '<stop offset="' + i / (colors.length - 1) + '" stop-color="' + col + '"/>')
      .join('') +
    '</linearGradient></defs><g transform="translate(3.24 .1) skewX(-12)" fill="url(#' +
    id +
    ')" fill-rule="evenodd">' +
    content +
    '</g></svg>'
  );
}
export const frost = ['#ffffff', '#f5fcff', '#c5d9f9'];
export const aqua = ['#a9ffff', '#43f8ff', '#00b6ff'];
export const honey = ['#fffacc', '#ffdd54', '#ff931c'];
