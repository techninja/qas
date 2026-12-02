import { fixture, expect } from '@open-wc/testing';
import '../app-icon/app-icon.js';

const frame = () => new Promise((r) => requestAnimationFrame(r));

describe('app-icon', () => {
  it('renders a span with icon class', async () => {
    const el = await fixture(`<app-icon name="plus"></app-icon>`);
    await frame();
    const span = el.querySelector('.icon');
    expect(span).to.exist;
  });

  it('applies size class', async () => {
    const el = await fixture(`<app-icon name="check" size="lg"></app-icon>`);
    await frame();
    expect(el.querySelector('.icon-lg')).to.exist;
  });

  it('applies sm size class', async () => {
    const el = await fixture(`<app-icon name="check" size="sm"></app-icon>`);
    await frame();
    expect(el.querySelector('.icon-sm')).to.exist;
  });

  it('reflects name property', async () => {
    const el = await fixture(`<app-icon name="folder"></app-icon>`);
    expect(el.name).to.equal('folder');
  });

  // shared.css is not loaded by index.html: app-icon.css alone must size the glyph.
  it('sizes its glyph from its own stylesheet, in a host that sizes no icon', async () => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
    link.href = new URL('./app-icon.css', import.meta.url).href;
    document.head.append(link);
    await new Promise((r) => (link.onload = r));
    try {
      const el = await fixture(
        `<div style="font-size:16px"><app-icon name="move"></app-icon><app-icon name="x" size="sm"></app-icon><app-icon name="x" size="lg"></app-icon></div>`,
      );
      await frame();
      const sizes = [...el.querySelectorAll('.icon')].map((s) => {
        const r = s.getBoundingClientRect();
        return [r.width, r.height];
      });
      expect(sizes).to.deep.equal([
        [20, 20],
        [16, 16],
        [24, 24],
      ]);
    } finally {
      link.remove();
    }
  });
});
