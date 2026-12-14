# Browser accessibility checks

The existing GitHub Checks job runs these Playwright tests with the rest of the
browser suite. To run just these checks locally:

```sh
npm ci
npm exec -- playwright install chromium
npm run build
npm run test:e2e -- tests/browser/accessibility.spec.ts
```

The tests run axe against the rendered UI after each page or game screen is
ready, including a real local room. They cover WCAG 2.2 A/AA rules that axe can
automate, not a complete accessibility audit. Keep testing with a keyboard and
assistive technology as well.

`tests/browser/accessibility-baseline.json` records any known findings by
screen, rule and exact element. No rule or element is excluded from a scan. A
new finding fails the test, and a fixed finding must be removed from the
baseline. Review the underlying issue before changing the baseline; do not
regenerate it just to make CI pass.

The initial driving-school map findings are two SVG map elements with
unsupported ARIA names (the heading marker and projectile group), and four
controls whose accessible names don't match their visible labels (the three
pedals and view toggle). Fix these in the component rather than disabling
the corresponding axe rules.
