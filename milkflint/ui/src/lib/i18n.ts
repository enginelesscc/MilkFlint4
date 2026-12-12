import { createElement, Fragment, type ReactNode } from 'react';
import german from './de.json' with { type: 'json' };

export type Language = 'en' | 'de';

export function resolveLanguage(preferences: readonly string[], saved?: string | null): Language {
  if (saved === 'de' || saved === 'en') return saved;
  for (const tag of preferences) {
    const primary = tag.split('-')[0]?.toLowerCase();
    if (primary === 'de' || primary === 'en') return primary;
  }
  return 'en';
}

export let language: Language = 'en';
export let locale: 'de-DE' | 'en-GB' = 'en-GB';

export function setMessageLanguage(next: Language): void {
  language = next;
  locale = next === 'de' ? 'de-DE' : 'en-GB';
}

// Only source messages are keys. Never look up or parse interpolated values
// (host names, user input, router responses, etc.) as messages.
export type Message = keyof typeof german;

export function tr(message: Message, ...values: (string | number)[]): string {
  const pattern = language === 'de' ? german[message] : message;
  return values.length === 0 ? pattern : pattern.replace(/\{(\d+)\}/g, (_, index: string) => String(values[Number(index)]));
}

// Inline links and other elements can move with the surrounding sentence.
export function trNodes(message: Message, ...values: ReactNode[]): ReactNode {
  const pattern = language === 'de' ? german[message] : message;
  return pattern
    .split(/\{(\d+)\}/)
    .map((part, i) => (i % 2 === 0 ? part : createElement(Fragment, { key: part }, values[Number(part)])));
}
