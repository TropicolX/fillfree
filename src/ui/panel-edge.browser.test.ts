import { afterEach, describe, expect, it } from 'vitest';
import './tokens.css';
import './base.css';
import overlay from './components/overlay.module.css';
import shell from '../app/shell.module.css';
import head from '../app/page-head.module.css';
import practice from '../app/onboarding/practice-panel.module.css';
import onboarding from '../app/onboarding/onboarding.module.css';
import ask from '../asks/ask-card.module.css';

/* A panel's edge in each theme (DESIGN 5.3, "Panel"): seen in dark only, there in both. */

afterEach(() => {
  delete document.documentElement.dataset['theme'];
  document.body.replaceChildren();
});

const PANELS = {
  'a dialog': overlay['sheet'],
  'a dashboard page': shell['page'],
  'a page’s head': head['head'],
  'a page’s body': head['body'],
  'the practice form': practice['panel'],
  'an onboarding card': onboarding['panel'],
  'an ask card': ask['card'],
};

/** The panel drawn in `theme`, filling a 400px column: its width inside its edge, and its edge. */
function drawn(name: string | undefined, theme: 'light' | 'dark') {
  if (theme === 'dark') document.documentElement.dataset['theme'] = 'dark';
  else delete document.documentElement.dataset['theme'];
  const column = document.createElement('div');
  column.style.width = '400px';
  const panel = document.createElement('div');
  panel.className = name ?? '';
  panel.style.position = 'static';
  column.append(panel);
  document.body.append(column);
  const style = getComputedStyle(panel);
  const seen = {
    inside: panel.clientWidth,
    edge: style.borderLeftWidth,
    colour: style.borderLeftColor,
  };
  column.remove();
  return seen;
}

describe('a panel’s edge', () => {
  it.each(Object.entries(PANELS))(
    'leaves %s as wide inside in light as in dark, the edge seen only in dark',
    (_, name) => {
      const [light, dark] = [drawn(name, 'light'), drawn(name, 'dark')];

      expect(light.inside).toBe(dark.inside);
      expect(light.edge).toBe(dark.edge);
      expect(dark.edge).toBe('1px');
      expect(dark.colour).not.toBe('rgba(0, 0, 0, 0)');
    },
  );

  it('is transparent in light on the panels that show none there', () => {
    const showNone = [
      overlay['sheet'],
      shell['page'],
      head['body'],
      practice['panel'],
      onboarding['panel'],
      ask['card'],
    ];
    for (const name of showNone) {
      expect([name, drawn(name, 'light').colour]).toEqual([name, 'rgba(0, 0, 0, 0)']);
    }
  });
});
