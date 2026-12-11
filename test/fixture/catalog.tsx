import { Callout, T, V } from '@ontesseract/specboard-kit';
import type { AppCatalog } from '@ontesseract/specboard-kit/types';

export const BOARD_APPS: AppCatalog[] = [{
  id: 'example',
  name: 'Example',
  sizes: ['phone'],
  themes: ['light', 'dark'],
  defaultTheme: 'light',
  tokens: {
    light: { '--a-background': '#fff', '--a-foreground': '#18202a' },
    dark: { '--a-background': '#18202a', '--a-foreground': '#fff' },
  },
  routeRoot: 'src',
  areas: [{
    id: 'workspace',
    title: 'Workspace',
    group: 'workspace',
    screens: [{
      id: 'welcome',
      title: 'Welcome',
      status: 'proposed',
      presentation: 'bare',
      states: ['default'],
      specs: [{ id: 'welcome/10', title: 'Welcome', path: 'specs/welcome.md' }],
      callouts: [{ id: 'heading', title: 'Welcome heading', spec: ['welcome/10#B1'] }],
      decisions: [],
      history: [],
      draw: () => <V className="gap-4 p-6"><Callout id="heading"><T>Welcome</T></Callout></V>,
    }],
  }],
}];

export const BOARD_APP_AREAS = {};
export const BOARD_APP_COLORS = {};
