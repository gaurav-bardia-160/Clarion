// Light or dark. Runs before the page is drawn so the screen does not flash the wrong colours.
(() => {
  'use strict';
  const key = 'clarion-theme';
  const page = document.documentElement;
  function saved() { try { return localStorage.getItem(key); } catch { return null; } }
  function set(theme, remember = true) {
    page.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b1728' : '#ffffff');
    const button = document.getElementById('theme-toggle');
    if (button) {
      const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    for (const choice of document.querySelectorAll('[data-theme-choice]')) {
      const on = choice.dataset.themeChoice === theme;
      choice.classList.toggle('active', on);
      choice.setAttribute('aria-pressed', String(on));
    }
    if (remember) try { localStorage.setItem(key, theme); } catch { /* The choice lasts until the page closes. */ }
  }
  set(saved() === 'dark' ? 'dark' : 'light', false);
  document.addEventListener('DOMContentLoaded', () => set(page.dataset.theme, false));
  document.addEventListener('click', event => {
    const choice = event.target.closest?.('[data-theme-choice]');
    if (!choice && !event.target.closest?.('#theme-toggle')) return;
    page.classList.add('theme-fade');
    set(choice ? choice.dataset.themeChoice : page.dataset.theme === 'dark' ? 'light' : 'dark');
    setTimeout(() => page.classList.remove('theme-fade'), 350);
  });
})();
