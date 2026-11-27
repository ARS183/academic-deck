// Resolve a Chromium executable: $CHROMIUM_PATH, Claude Code remote env, playwright's own
// browser when it is installed, then an installed Chrome or Chromium on macOS. Maintained here,
// not vendored: vendor.sh leaves it alone.
const fs = require('fs');

const MAC = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  `${process.env.HOME}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
];

module.exports = function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const glob = '/opt/pw-browsers';
  if (fs.existsSync(glob)) {
    for (const d of fs.readdirSync(glob)) {
      const p = `${glob}/${d}/chrome-linux/chrome`;
      if (d.startsWith('chromium-') && fs.existsSync(p)) return p;
    }
  }
  try {
    const own = require('./dep')('playwright-core').chromium.executablePath();
    if (own && fs.existsSync(own)) return undefined; // playwright finds its own browser
  } catch { /* not installed: fall through */ }
  if (process.platform === 'darwin') {
    const hit = MAC.find((p) => fs.existsSync(p));
    if (hit) return hit;
  }
  return undefined; // let playwright-core report the missing browser (npx playwright install chromium)
};
