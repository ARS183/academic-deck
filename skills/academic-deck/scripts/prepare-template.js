#!/usr/bin/env node
'use strict';

/**
 * prepare-template.js — create a clean deck skeleton from the vendored theme template.
 *
 * Usage:
 *   node scripts/prepare-template.js [deck-dir] [--theme name] [--force]    (standard)
 *   node scripts/prepare-template.js index.html [--theme name] [--force]    (one file)
 *
 * The vendored deck-template.html is a 20-slide French demo. It is never edited in
 * place. This script copies the head, styles, navigation, and scaling script, then
 * replaces the demo slides with placeholder slides shaped by the config: a title slide with
 * the config's titleSlide fields, one content slide (claim or topic title; the four labelled
 * bullets of the structured grammar), and a Thank You slide when ending is "thankyou".
 * It then applies the theme (--theme, else the config's theme, else tudelft) and writes the
 * footers, so the skeleton already looks like the theme in a browser.
 *
 * Standard: writes skeleton.html (derived, refreshed every run) and slides.src.html (the file
 * the author edits; kept if it exists unless --force). scripts/build.js assembles them into
 * index.html with scripts/assemble.js.
 * One file: writes the named file directly; refuses to overwrite it unless --force.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const args = process.argv.slice(2);
const force = args.includes('--force');
const themeFlag = args.indexOf('--theme') >= 0 ? args[args.indexOf('--theme') + 1] : null;
const arg = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--theme');
const single = Boolean(arg && arg.endsWith('.html'));
const deckDir = single ? path.dirname(path.resolve(arg)) : path.resolve(arg || '.');
const target = single ? path.resolve(arg) : path.join(deckDir, 'skeleton.html');
const srcPath = path.join(deckDir, 'slides.src.html');
const template = path.resolve(__dirname, '..', 'themes', 'metropolis', 'reference', 'deck-template.html');

if (!fs.existsSync(template)) {
  console.error(`template not found: ${template}`);
  process.exit(2);
}
if (single && fs.existsSync(target) && !force) {
  console.error(`${path.basename(target)} exists; refusing to overwrite. Use --force to rebuild the skeleton.`);
  process.exit(1);
}
fs.mkdirSync(deckDir, { recursive: true });
const { cfg } = require('./config').loadConfig(deckDir);

let html = fs.readFileSync(template, 'utf8');

// Each rewrite must match. If vendor.sh brings a changed template, fail instead of silently
// shipping French UI text or the upstream 72px margins.
const rewrites = [
  ['<html lang="fr">', '<html lang="en">'],
  [/<title>[\s\S]*?<\/title>/, '<title>Academic Deck</title>'],
  ['padding:50px 72px 60px;', 'padding:56px 64px 48px;'],
  ['left:72px; right:72px; bottom:24px;', 'left:64px; right:64px; bottom:20px;'],
  [/Précédent/g, 'Previous'],
  [/Suivant/g, 'Next'],
  [/← → naviguer · F plein écran · P imprimer \/ PDF/g, '← → navigate · F fullscreen · P print / PDF'],
  // THEME.md allows paper, ink, orange and neutrals only. Map the template's extra hues onto
  // neutrals, and define the chart neutrals THEME.md names but the template lacks.
  ['--blue:#1f77b4;', '--blue:#5b7a80;'],
  ['--infosoft:#e8f1f7;', '--infosoft:#eff1ee;'],
  ['--amber:#8a6a1a;', '--amber:#5b7a80;'],
  ['--ambersoft:#f7efdb;', '--ambersoft:#eff1ee;'],
  ['fill="#1f77b4"/></marker>', 'fill="#5b7a80"/></marker>'],
  ['--stage-w:1280px;', '--neutral-1:#c3ccce; --neutral-2:#5b7a80;\n  --stage-w:1280px;'],
];
const missing = rewrites.filter(([from]) => !(typeof from === 'string' ? html.includes(from) : from.test(html)));
if (missing.length) {
  console.error(`template changed upstream; update prepare-template.js for: ${missing.map(([f]) => String(f)).join(' | ')}`);
  process.exit(2);
}
for (const [from, to] of rewrites) html = html.replace(from, to);

const startTag = '<div id="stage">';
const start = html.indexOf(startTag);
const end = html.indexOf('</div><!-- /stage -->');
if (start < 0 || end < 0) {
  console.error('unexpected template structure: stage markers not found');
  process.exit(2);
}

// Placeholder slides shaped by the config, so a profile's choices show from the first build.
const has = (f) => (cfg.titleSlide || []).includes(f);
const tp = [
  has('project') ? '    <p class="tp-project">Project or work package</p>' : null,
  '    <h2 class="title">Paper title, verbatim</h2>',
  has('authors') ? '    <p class="tp-authors">Author One, Author Two</p>' : null,
  has('affiliation') ? '    <p class="tp-affil">Affiliation</p>' : null,
  has('date') ? '    <p class="tp-date">Venue, date</p>' : null,
].filter(Boolean).join('\n');
const topic = cfg.titleStyle === 'topic';
const structured = cfg.slideGrammar === 'aim-setup-result-takeaway';
const bullets = structured
  ? `        <li><b>Aim</b>: why this model exists</li>
        <li><b>Setup</b>: model and material values</li>
        <li><b>Result</b>: what the figure shows, with the number</li>
        <li><b>Take-away</b>: one physical reading, <b>key words</b> in bold</li>`
  : '        <li><b>Term</b>: one orientation cue.</li>';
const fig = structured && Number(cfg.exhibitsPerResult) >= 2
  ? `
      <!-- (a) the model as a figure, (b) its result -->
      <p class="caption figcap"><span class="lbl">Figure:</span> (a) model; (b) result.</p>
    `
  : '';
const slides = `
<!-- 1 ============ TITLE ============ -->
<section class="slide active" data-role="title">
  <div class="pad single title-page">
${tp}
  </div>
</section>

<!-- 2 ============ CONTENT ============ -->
<section class="slide" data-role="content"${structured ? ' data-pattern="result"' : ''}>
  <div class="pad">
    <div class="head">
      <h2 class="title">${topic ? 'Results: Topic of the slide' : 'Slide title states the takeaway'}</h2>
      <div class="rule"></div>
    </div>
    <div class="col-text">
      <ul class="points">
${bullets}
      </ul>
    </div>
    <div class="col-fig">${fig}</div>
  </div>
  <div class="foot"></div>
</section>
${cfg.ending === 'thankyou' ? `
<!-- 3 ============ THANK YOU ============ -->
<section class="slide" data-role="thankyou">
  <div class="pad single"><p class="thanks">Thank You</p></div>
  <div class="foot"></div>
</section>
` : ''}`;

html = `${html.slice(0, start + startTag.length)}${slides}${html.slice(end)}`;

fs.writeFileSync(target, html);

const themeArgs = themeFlag ? ['--theme', themeFlag] : [];
for (const script of ['inject-theme-css.js', 'footers.js']) {
  const r = spawnSync(process.execPath, [path.join(__dirname, script), target, ...themeArgs], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
const count = (slides.match(/<section\b/g) || []).length;
if (single) {
  console.log(`skeleton written: ${path.basename(target)} (${count} slides, no demo content)`);
} else {
  console.log(`skeleton written: skeleton.html (${count} placeholder slides)`);
  if (fs.existsSync(srcPath) && !force) {
    console.log('slides.src.html exists; kept (use --force to replace it with the placeholders)');
  } else {
    fs.writeFileSync(srcPath, `<style id="deck-extra">
/* Deck-only CSS. Blocks, captions, markers, and the Thank You slide come from the theme
   (themes/${require('./theme').loadTheme(deckDir, themeFlag).name}/THEME.md); add here only what this deck needs, and say why. */
</style>
<!-- SLIDES -->
${slides.trim()}
`);
    console.log('slides.src.html written: edit it; scripts/build.js assembles index.html from it');
  }
}
