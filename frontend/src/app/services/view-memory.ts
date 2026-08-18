const KEY = 'mandry.lastView';

export function rememberView(url: string): void {
  try {
    sessionStorage.setItem(KEY, url);
  } catch {
    /* приватний режим */
  }
}

export function lastView(): string {
  try {
    return sessionStorage.getItem(KEY) || '/search';
  } catch {
    return '/search';
  }
}
