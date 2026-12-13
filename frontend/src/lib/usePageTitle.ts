import { useEffect } from 'react';

const APP_NAME = 'Box Office';

/** Sets the browser tab title, which screen readers announce when the page changes. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
  }, [title]);
}
