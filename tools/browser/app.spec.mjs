import fs from 'node:fs';
import { test, expect } from '@playwright/test';

function fixture(name) {
  return fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
}

async function paste(page, name) {
  const text = fixture(name);
  await page.evaluate((value) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', value);
    document.dispatchEvent(new ClipboardEvent('paste', {
      clipboardData: dt,
      bubbles: true,
      cancelable: true
    }));
  }, text);
  await expect(page.locator('#headstats')).toBeVisible();
}

test('sample loads without runtime errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.click('#btn-sample');

  await expect(page.locator('.b-file').first()).toBeVisible();
  await expect(page.locator('#stat-files')).toContainText('9 files');
  expect(errors).toEqual([]);
});

test('sidebar renders a folder tree with aggregated stats', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-sample');

  await expect(page.locator('.fileitem')).toHaveCount(9);
  await expect(page.locator('.folderitem')).toHaveCount(7);
  await expect(page.locator('#filelist')).toHaveAttribute('role', 'tree');
  await expect(page.locator('.folderitem').first()).toHaveAttribute('role', 'treeitem');

  await expect(page.locator('.folder[data-path="src"] > .folderitem .fi-stat')).toContainText('+40');
  await expect(page.locator('.folder[data-path="src"] > .folderitem .fi-stat')).toContainText('−18');

  const navLeftOfCrumb = await page.evaluate(() => {
    const nav = document.querySelector('.change-nav').getBoundingClientRect();
    const crumb = document.getElementById('crumb').getBoundingClientRect();
    return nav.left < crumb.left;
  });
  expect(navLeftOfCrumb).toBe(true);
});

test('folders collapse, expand and support keyboard navigation', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-sample');

  const src = page.locator('.folder[data-path="src"]');
  await page.locator('.folder[data-path="src"] > .folderitem').click();
  await expect(src).toHaveClass(/collapsed/);
  await expect(page.locator('.folder[data-path="src"] > .folderitem'))
    .toHaveAttribute('aria-expanded', 'false');

  await page.click('#btn-expand-all');
  await expect(page.locator('.folder.collapsed')).toHaveCount(0);

  const srcBtn = page.locator('.folder[data-path="src"] > .folderitem');
  await srcBtn.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator(':focus')).toHaveAttribute('data-folder', 'src/components');

  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.folder[data-path="src/components"]')).toHaveClass(/collapsed/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator(':focus')).toHaveAttribute('data-folder', 'src');

  await page.click('#btn-collapse-all');
  await expect(page.locator('.folder:not(.collapsed)')).toHaveCount(0);
  await page.click('#btn-expand-all');
  await expect(page.locator('.folder.collapsed')).toHaveCount(0);
});

test('file filter jumps to the first match on Enter', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-sample');

  await page.fill('#filefilter', 'parser');
  await page.press('#filefilter', 'Enter');

  await expect(page.locator('#crumb-path')).toHaveText('src/diff/parser.ts');
  await expect(page.locator('.fileitem.active')).toContainText('parser.ts');
});

test('change navigation follows the sidebar tree order', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'coloring-gaps.diff');

  const sidebarFiles = await page.locator('.fileitem .fi-name').allTextContents();
  expect(sidebarFiles).toEqual([
    'Dockerfile', 'hello.c', 'package.json', 'pyproject.toml', 'Button.tsx'
  ]);

  const seen = [];
  for (let i = 0; i < 4; i++) {
    await page.click('#btn-next-change');
    await page.waitForTimeout(120);
    seen.push(await page.locator('#crumb-path').textContent());
  }
  expect(seen).toContain('native/hello.c');
  expect(seen).toContain('ui/Button.tsx');
  await expect(page.locator('#btn-next-change')).toBeDisabled();
});

test('the first next-change advances to the next file', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'all.diff');

  await expect(page.locator('#crumb-path')).toHaveText('api/service.py');
  await page.keyboard.press('j');
  await expect(page.locator('#crumb-path')).toHaveText('app/models/user.rb');
});

test('search, match case and change navigation work', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-sample');

  await page.fill('#search', 'const');
  await expect(page.locator('#finder-count')).not.toHaveText('');
  await page.click('#find-next');
  await expect(page.locator('.hit.cur').first()).toBeVisible();

  await page.click('#find-case');
  await expect(page.locator('#find-case')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#finder-count')).not.toHaveText('');

  await expect(page.locator('#btn-next-change')).toBeEnabled();
  await page.click('#btn-next-change');
  await expect.poll(() => page.locator('#scroller').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
});

test('hide formatting is discoverable and switches to Syntax', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'structural-syntax.diff');

  await expect(page.locator('#btn-fmt')).toHaveText('Hide formatting');
  const before = await page.locator('.b-pair').count();

  await page.click('#btn-fmt');
  await expect(page.locator('#btn-fmt')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btn-fmt')).toHaveText(/Formatting hidden \(\d+\)/);
  await expect(page.locator('#diffseg button[data-diff="syntax"]'))
    .toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.b-hunk.fmt-hidden').first()).toBeVisible();

  const after = await page.locator('.b-pair').count();
  expect(after).toBeLessThan(before);

  await page.locator('.b-hunk.fmt-hidden .hunk-chip').first().click();
  await expect(page.locator('#btn-fmt')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btn-fmt')).toHaveText('Hide formatting');
});

test('collapsing a file header keeps the scroll position', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'coloring-gaps.diff');

  const second = page.locator('.b-file').nth(1);
  await second.scrollIntoViewIfNeeded();
  const before = await page.locator('#scroller').evaluate((el) => el.scrollTop);

  await second.click();
  await expect(page.locator('.b-file.collapsed')).toHaveCount(1);

  const after = await page.locator('#scroller').evaluate((el) => el.scrollTop);
  expect(Math.abs(after - before)).toBeLessThan(2);
});

test('expand or collapse every file section', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'coloring-gaps.diff');

  await expect(page.locator('#btn-all-files')).toHaveText('Collapse files');
  await page.click('#btn-all-files');

  await expect(page.locator('#btn-all-files')).toHaveText('Expand files');
  await expect(page.locator('.b-file.collapsed')).toHaveCount(5);
  await expect(page.locator('.b-pair')).toHaveCount(0);

  await page.click('#btn-all-files');
  await expect(page.locator('#btn-all-files')).toHaveText('Collapse files');
  await expect(page.locator('.b-file.collapsed')).toHaveCount(0);
});

test('manifest and service worker enable the offline app shell', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');

  const active = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    return Promise.race([
      navigator.serviceWorker.ready.then((reg) => !!reg.active),
      new Promise((resolve) => setTimeout(() => resolve(false), 8000))
    ]);
  });
  expect(active).toBe(true);
});

test('no horizontal page overflow around the sidebar breakpoint', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'coloring-gaps.diff');

  for (const width of [1280, 1024, 1001, 1000, 950, 900, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(60);
    const sizes = await page.evaluate(() => {
      const s = document.getElementById('scroller');
      return {
        page: document.documentElement.scrollWidth - window.innerWidth,
        diff: s.scrollWidth - s.clientWidth
      };
    });
    expect(sizes.page, `page overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(sizes.diff, `diff overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
});

test('unified no-wrap does not scroll when the active file fits', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await paste(page, 'all.diff');

  await page.keyboard.press('u');
  await expect(page.locator('.seg button[data-mode="unified"]')).toHaveAttribute('aria-pressed', 'true');

  const overflow = await page.locator('#scroller').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('vertical scroll stops at the last file', async ({ page }) => {
  await page.goto('/');
  await paste(page, 'horizontal-scroll.diff');

  await page.locator('#scroller').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(200);

  const gap = await page.evaluate(() => {
    const s = document.getElementById('scroller');
    const rows = document.querySelectorAll('.b-pair, .b-line, .b-binary');
    const last = rows[rows.length - 1];
    return {
      gap: s.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
      max: s.scrollHeight - s.clientHeight,
      top: s.scrollTop
    };
  });

  expect(gap.gap).toBeGreaterThanOrEqual(0);
  expect(gap.gap).toBeLessThan(40);
});

test('a visible wide file shows its own horizontal scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await paste(page, 'horizontal-scroll.diff');

  await page.keyboard.press('u');
  await page.locator('#scroller').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(220);

  const bar = page.locator('.file-xbar[data-path="src/50-wide.ts"]');
  await expect(bar).toBeVisible();
  const sizes = await bar.evaluate((el) => ({
    track: el.getBoundingClientRect().width,
    thumb: el.firstElementChild.getBoundingClientRect().width
  }));
  expect(sizes.thumb).toBeGreaterThan(0);
  expect(sizes.thumb).toBeLessThan(sizes.track);
});

test('short files do not inherit a wide file width', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await paste(page, 'horizontal-scroll.diff');

  await page.keyboard.press('u');
  const overflow = () => page.locator('#scroller').evaluate((el) => el.scrollWidth - el.clientWidth);

  await expect(page.locator('#crumb-path')).toHaveText('src/00-short.ts');
  expect(await overflow()).toBeLessThanOrEqual(0);
  const shortBar = page.locator('.file-xbar[data-path="src/00-short.ts"]');
  await expect(shortBar).toBeHidden();

  await page.locator('.fileitem[title="src/50-wide.ts"]').click();
  await expect(page.locator('#crumb-path')).toHaveText('src/50-wide.ts');

  const bar = page.locator('.file-xbar[data-path="src/50-wide.ts"]');
  await expect(bar).toBeVisible();
  const geom = await bar.evaluate((el) => ({
    track: el.getBoundingClientRect().width,
    thumb: el.firstElementChild.getBoundingClientRect().width
  }));
  expect(geom.thumb).toBeLessThan(geom.track);
  expect(geom.thumb).toBeGreaterThan(0);

  const box = await bar.boundingBox();
  await page.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() =>
    Array.from(document.querySelectorAll('.b-line[data-file]')).some((row) =>
      /^-/.test(row.style.getPropertyValue('--fx')))
  )).toBe(true);
  await expect.poll(() => page.locator('#scroller').evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(0);
});

test('each wide file has its own scrollbar and offset', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  await paste(page, 'multi-horizontal-scroll.diff');

  await page.keyboard.press('u');
  const barA = page.locator('.file-xbar[data-path="src/02-wide-a.ts"]');
  const barB = page.locator('.file-xbar[data-path="src/04-wide-b.ts"]');
  await expect(barA).toBeVisible();
  await expect(barB).toBeVisible();

  const thumbA = barA.locator('.file-xthumb');
  const thumbB = barB.locator('.file-xthumb');
  await expect(thumbB).toHaveAttribute('style', /translateX\(0px\)/);

  const boxA = await barA.boundingBox();
  await page.mouse.click(boxA.x + boxA.width - 12, boxA.y + boxA.height / 2);
  await expect.poll(() => thumbA.getAttribute('style')).not.toContain('translateX(0px)');
  const movedA = await thumbA.getAttribute('style');
  expect(await thumbB.getAttribute('style')).toContain('translateX(0px)');

  const boxB = await barB.boundingBox();
  await page.mouse.click(boxB.x + boxB.width - 12, boxB.y + boxB.height / 2);
  await expect.poll(() => thumbB.getAttribute('style')).not.toContain('translateX(0px)');
  expect(await thumbA.getAttribute('style')).toBe(movedA);
});

test('github link points at the repository', async ({ page }) => {
  await page.goto('/');

  const link = page.locator('a.gh-link');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://github.com/joaumg/pasteadiff.com');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
});
