// Usage: node qa.js <deck.html> <outDir> <slideNo...>  — screenshots slides for visual QA.
// Clears earlier screenshots in <outDir> first, so no stale slide is inspected, and writes
// <outDir>/contact.png: every slide of this run on one page, for a quick visual pass.
// Maintained here since the contact sheet; vendor.sh no longer overwrites it.
const { chromium } = require('./dep')('playwright-core');
const fs = require('fs'), path = require('path');
const DECK = path.resolve(process.argv[2]), OUT = process.argv[3];
const slides = process.argv.slice(4).map(Number);
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^s\d+\.png$/.test(f) || f === 'contact.png') fs.unlinkSync(path.join(OUT, f));
(async () => {
  const b = await chromium.launch({ executablePath: require('./chromium')(), args: ['--no-sandbox', '--force-color-profile=srgb'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto('file://' + DECK, { waitUntil: 'networkidle' });
  await p.waitForTimeout(400);
  const shots = [];
  for (const n of slides) {
    await p.evaluate(k => { location.hash = '#' + k; }, n);
    await p.waitForTimeout(450);
    const file = path.join(OUT, `s${String(n).padStart(2, '0')}.png`);
    await p.screenshot({ path: file });
    shots.push([n, fs.readFileSync(file).toString('base64')]);
  }
  // Contact sheet: four slides per row at a quarter of their size, numbered.
  const cols = 4, w = 320, h = 180, gap = 8;
  const rows = Math.ceil(shots.length / cols);
  const sheet = await b.newPage({ viewport: { width: cols * (w + gap) + gap, height: rows * (h + 26 + gap) + gap } });
  await sheet.setContent(`<body style="margin:0;background:#888;font:13px sans-serif">${shots.map(([n, d], i) =>
    `<div style="position:absolute;left:${gap + (i % cols) * (w + gap)}px;top:${gap + Math.floor(i / cols) * (h + 26 + gap)}px">
       <img src="data:image/png;base64,${d}" style="display:block;width:${w}px;height:${h}px">
       <div style="color:#fff;padding-top:4px">slide ${n}</div></div>`).join('')}</body>`);
  await sheet.waitForTimeout(150);
  await sheet.screenshot({ path: path.join(OUT, 'contact.png'), fullPage: true });
  await b.close();
  console.log('done', slides.join(','), '+ contact.png');
})();
