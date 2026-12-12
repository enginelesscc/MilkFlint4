import { type Language, resolveLanguage, setMessageLanguage } from './i18n';

const storageKey = 'milkflint.language';

export function initializeLanguage(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    // Storage may be disabled.
  }
  const { languages, language } = navigator;
  applyLanguage(resolveLanguage(languages.length > 0 ? languages : [language], saved));
}

function applyLanguage(next: Language): void {
  setMessageLanguage(next);
  document.documentElement.lang = next;
}

// Only an explicit choice overrides the browser's preference list.
export function setLanguage(next: Language): void {
  applyLanguage(next);
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    // The selection still applies to this page.
  }
}
