export function cues(words, duration) {
  const lines = [];
  let last;
  for (const word of words) {
    const text = word.text.trim();
    if (!text) {
      last = null;
      continue;
    }
    const start = Math.max(0, word.start);
    const end = Math.min(duration, Math.max(start + 0.04, word.end));
    if (
      !last ||
      (!word.join &&
        (last.text.length + text.length > 72 ||
          /[.!?]$/.test(last.text) ||
          start - last.end > 0.85 ||
          end - last.start > 5.5))
    ) {
      if (last && last.end > start) last.end = start;
      last = { start, end, text };
      lines.push(last);
    } else {
      last.text += (word.join ? '' : ' ') + text;
      last.end = end;
    }
  }
  return lines;
}
const pad = (n) => String(n).padStart(2, '0');
export const clock = (seconds) =>
  pad(Math.floor(seconds / 60)) + ':' + pad(Math.floor(seconds % 60));
function srtTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  return (
    pad(Math.floor(ms / 3600000)) +
    ':' +
    clock((ms / 1000) % 3600) +
    ',' +
    String(ms % 1000).padStart(3, '0')
  );
}
export function render(lines, format) {
  const vtt = format === 'vtt';
  const timestamp = (t) => (vtt ? srtTime(t).replace(',', '.') : srtTime(t));
  const timed = vtt || format === 'srt';
  const body = lines
    .filter((c) => c.text.trim())
    .map(({ text, start, end }, index) => {
      const value = text.trim().replace(/\s+/g, ' ');
      return timed
        ? index +
            1 +
            '\n' +
            timestamp(start) +
            ' --> ' +
            timestamp(end) +
            '\n' +
            value
        : value;
    })
    .join(timed ? '\n\n' : ' ');
  return vtt ? 'WEBVTT\n\n' + body : body;
}
