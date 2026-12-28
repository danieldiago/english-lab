// Rellena las plantillas de content/claude-prompts.json.
import { bank, FORMAT_LABEL } from './content.js';

const EMPTY = '(nothing)';
export const wordCount = (t) => (t.trim().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
export const pace = (text, seconds) => (seconds >= 10 ? Math.round((wordCount(text) * 60) / seconds) : null);
export function speechStats(text, seconds) {
  const wpm = pace(text, seconds);
  return `${seconds} seconds, ${wordCount(text)} words${wpm ? `, about ${wpm} words per minute` : ''}`;
}

export function fill(lines, data) {
  return lines.join('\n').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in data ? String(data[k] || EMPTY) : m)).replace(/\n{3,}/g, '\n\n');
}
const cardsRequest = () => bank.prompts.cardsRequest.join('\n');
const names = (list) => list.join('; ');

export const readingPrompt = (reading, s) => fill(bank.prompts.reading, {
  title: reading.title, text: reading.text.join('\n\n'), summary: s.summary, objection: s.objection, defence: s.defence,
  summaryStats: speechStats(s.summary, s.summarySeconds), defenceStats: speechStats(s.defence, s.defenceSeconds), cardsRequest: cardsRequest(),
});
export const speakingPrompt = (challenge, s) => fill(bank.prompts.speaking, {
  title: challenge.title, situation: challenge.situation, tasks: names(challenge.tasks), twist: challenge.twist || 'none',
  expressions: names(s.suggested), transcript: s.transcript, stats: speechStats(s.transcript, s.seconds), cardsRequest: cardsRequest(),
});
export const writingPrompt = (task, w) => fill(bank.prompts.writing, {
  title: task.title, format: FORMAT_LABEL[task.format], brief: task.brief,
  source: task.source ? `ORIGINAL MESSAGE:\n${task.source}` : ' ', range: `${w.min}-${w.max}`, words: wordCount(w.text),
  expressions: names(w.suggested), text: w.text, cardsRequest: cardsRequest(),
});
