/**
 * Event quiz styling (`quizzes.theme`): palette, animated backdrop and texts of
 * solo `/play` and `/play/top`. `null` = the regular portal look. Scoring does
 * not depend on the theme.
 */
import { quizThemeLabels } from './i18n/uk.js';

export const QUIZ_THEMES = ['halloween'] as const;
export type QuizTheme = (typeof QUIZ_THEMES)[number];

export const QUIZ_THEME_LABEL: Record<QuizTheme, string> = quizThemeLabels;

/**
 * Halloween: the quiz is the finale of the "cursed manor" quest. Half or more
 * correct escapes; the rest stay forever. Share counts only questions with a
 * right answer (no polls).
 */
export function escaped(correct: number, scored: number): boolean {
  return scored > 0 && correct * 2 >= scored;
}

/** Correct answers needed to escape. */
export function toEscape(scored: number): number {
  return Math.ceil(scored / 2);
}

