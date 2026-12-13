const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const spec = require('./window-shell.json').titlebar;

async function checkWindowControls({ win, directory, wait, trayMenu }) {
  const output = path.join(directory, 'captures');
  await fs.mkdir(output, { recursive: true });
  const records = [];
  const js = (code) => win.webContents.executeJavaScript(code);
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  win.webContents.setZoomFactor(1);
  await delay(180);
  async function observe(label) {
    await delay(180);
    const geometry = await js(
      "(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,buttons:Array.from(document.querySelectorAll('.caption-buttons button')).map(button=>{const glyph=button.querySelector('svg');const rect=button.getBoundingClientRect();const box=glyph.getBoundingClientRect();return {name:button.getAttribute('aria-label'),rect:rect.toJSON(),glyph:box.toJSON(),color:getComputedStyle(glyph).color};})}))()",
    );
    const picture = await win.webContents.capturePage();
    const size = picture.getSize(),
      pixels = picture.toBitmap();
    const scale = size.width / geometry.width;
    const measured = geometry.buttons.map((button) => {
      const color = button.color.match(/\d+/g).slice(0, 3).map(Number);
      const left = Math.max(0, Math.floor((button.glyph.x - 2) * scale));
      const top = Math.max(0, Math.floor((button.glyph.y - 2) * scale));
      const right = Math.min(size.width, Math.ceil((button.glyph.right + 2) * scale));
      const bottom = Math.min(size.height, Math.ceil((button.glyph.bottom + 2) * scale));
      const backgroundIndex = (top * size.width + left) * 4;
      const background = [
        pixels[backgroundIndex + 2],
        pixels[backgroundIndex + 1],
        pixels[backgroundIndex],
      ];
      const contrast = color.reduce(
        (sum, value, channel) => sum + Math.abs(value - background[channel]),
        0,
      );
      let x0 = right,
        y0 = bottom,
        x1 = left - 1,
        y1 = top - 1,
        count = 0;
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) {
          const index = (y * size.width + x) * 4;
          // Include the antialiased ends of diagonal strokes, not only solid pixels.
          if (
            Math.abs(pixels[index + 2] - background[0]) +
              Math.abs(pixels[index + 1] - background[1]) +
              Math.abs(pixels[index] - background[2]) >
            contrast * 0.2
          ) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
            count++;
          }
        }
      const ink = { width: (x1 - x0 + 1) / scale, height: (y1 - y0 + 1) / scale, pixels: count };
      assert.ok(Math.abs(button.rect.width - spec.captionButtonWidth) < 0.1);
      assert.ok(Math.abs(button.rect.height - spec.captionButtonHeight) < 0.1);
      assert.ok(
        ink.width >= 9 && ink.width <= 11,
        label + ' ' + button.name + ' visible glyph width ' + ink.width,
      );
      if (button.name === '最小化')
        assert.ok(
          ink.height >= 0.7 && ink.height <= 1 + 1 / scale,
          label + ' minimize stroke ' + ink.height,
        );
      else
        assert.ok(
          ink.height >= 9 && ink.height <= 11,
          label + ' ' + button.name + ' visible glyph height ' + ink.height,
        );
      return { name: button.name, ink };
    });
    const crop = {
      x: Math.max(0, Math.round((geometry.width - spec.captionButtonWidth * 3) * scale)),
      y: 0,
      width: Math.round(spec.captionButtonWidth * 3 * scale),
      height: Math.round(spec.captionButtonHeight * scale),
    };
    await fs.writeFile(path.join(output, label + '.png'), picture.crop(crop).toPNG());
    records.push({ label, zoom: win.webContents.getZoomFactor(), dpr: geometry.dpr, measured });
  }
  for (const theme of ['light', 'dark']) {
    await js('window.diskManager.preferences({theme:' + JSON.stringify(theme) + '})');
    await wait('document.documentElement.dataset.theme === ' + JSON.stringify(theme));
    const dpr = await js('devicePixelRatio');
    for (const displayScale of [1, 1.25, 1.5, 2]) {
      win.webContents.setZoomFactor(displayScale / dpr);
      await observe('caption-' + theme + '-' + displayScale * 100);
    }
    win.webContents.setZoomFactor(1);
    win.webContents.send('disk:event', { name: 'caption', data: { hovered: 20, pressed: 0 } });
    await observe('caption-close-hover-' + theme);
    win.webContents.send('disk:event', { name: 'caption', data: { hovered: 0, pressed: 0 } });
  }
  await js("document.querySelector('.caption-buttons .maximize').click()");
  await wait('!!document.querySelector(\'.caption-buttons button[aria-label="还原"]\')');
  assert.equal(win.isMaximized(), true);
  await observe('caption-restored-glyph-dark');
  await js("document.querySelector('.caption-buttons .maximize').click()");
  await wait('!!document.querySelector(\'.caption-buttons button[aria-label="最大化"]\')');
  assert.equal(win.isMaximized(), false);
  await js("document.querySelector('.caption-buttons .minimize').click()");
  for (let attempt = 0; attempt < 20 && !win.isMinimized(); attempt++) await delay(50);
  assert.equal(win.isMinimized(), true);
  win.restore();
  win.show();
  await js("window.diskManager.preferences({closeBehavior:'tray',theme:'light'})");
  await js("document.querySelector('.caption-buttons .close').click()");
  await delay(150);
  assert.equal(win.isVisible(), false);
  trayMenu.items.find((item) => item.id === 'open').click();
  assert.equal(win.isVisible(), true);
  await observe('caption-final-light');
  if (process.argv.includes('--qa-caption-live')) {
    await fs.writeFile(
      path.join(directory, 'caption-ready.json'),
      JSON.stringify({ pid: process.pid, window: win.getBounds() }),
    );
    const until = Date.now() + 240000;
    while (Date.now() < until) {
      try {
        await fs.access(path.join(directory, 'caption-inspected'));
        break;
      } catch {}
      await delay(250);
    }
  }
  await fs.writeFile(
    path.join(output, 'caption-checks.json'),
    JSON.stringify(
      {
        records,
        passed: true,
        scaleCoverage: 'CSS zoom renders; physical display DPI recorded separately',
        actions: ['maximize', 'restore', 'minimize', 'close to tray', 'restore from tray'],
      },
      null,
      2,
    ),
  );
}
module.exports = { checkWindowControls };
