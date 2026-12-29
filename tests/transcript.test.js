import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, cues, clock } from '../site/transcript.js';
test('preserva junções, acentos e horários do áudio', () => {
  const words = ['Oi', ',', 'José.', 'Tudo', 'bem?'].map((text, i) => ({
    start: i,
    end: i + 0.3,
    text,
    join: i === 1,
  }));
  const lines = cues(words, 6);
  assert.equal(render(lines, 'txt'), 'Oi, José. Tudo bem?');
  lines[0].text = '  Olá! ';
  assert.equal(
    render(lines, 'srt'),
    '1\n00:00:00,000 --> 00:00:02,300\nOlá!\n\n2\n00:00:03,000 --> 00:00:04,300\nTudo bem?'
  );
});
test('exclui trechos vazios e arredonda milissegundos', () => {
  assert.equal(
    render(
      [{ text: ' ' }, { start: 59.9998, end: 61.2, text: 'Áudio' }],
      'srt'
    ),
    '1\n00:01:00,000 --> 00:01:01,200\nÁudio'
  );
  assert.equal(clock(65.2), '01:05');
});
test('VTT utiliza milissegundos com ponto e ignora linhas vazias', () => {
  assert.equal(
    render([{ start: 1.25, end: 3, text: 'Olá!' }, { text: '  ' }], 'vtt'),
    'WEBVTT\n\n1\n00:00:01.250 --> 00:00:03.000\nOlá!'
  );
});
