#!/usr/bin/env node
'use strict';

/**
 * lint-text.js — enforce the academic deck contract.
 *
 * Usage:
 *   node scripts/lint-text.js index.html [--config deck.config.json] [--allow-todo] [--warn-only]
 *
 * --allow-todo (drafts only, passed by build.js --allow-unverified): [TODO: ...] is reported
 * as a warning instead of an error, so a draft with honest markers can still be rendered.
 * --warn-only (build.js --lint-warn): report every issue but exit 0; the build then says
 * NOT VERIFIED.
 *
 * The config is merged by scripts/config.js: defaults, the author profile, author.json,
 * deck.config.json, glossary.json. Its "overrides" list ([{rule, slide?, reason}]) turns the
 * matching issues into accepted ones, printed with their reason for the delivery note.
 *
 * v1.0.2: understands the metropolis template (.foot/.snum), decodes HTML entities,
 * rejects unresolved placeholders, supports split reference slides and citation
 * ranges, and exempts title and divider slides from content rules.
 */

const fs = require('fs');
const path = require('path');
const { DEFAULT_THEME, listThemes, loadTheme } = require('./theme');
const { loadConfig } = require('./config');

const BANNED = [
  'revolutionary', 'game-changing', 'cutting-edge', 'seamless', 'leverage', 'utilize',
  'delve', 'unlock', 'empower', 'holistic', 'paradigm shift', 'dramatically',
  'very', 'extremely', 'incredibly', 'highly', 'obviously', 'clearly', 'of course',
];

const US_FORMS = ['analyze', 'analyzed', 'analyzing', 'organize', 'organized', 'organizing',
  'behavior', 'behaviors', 'color', 'colors', 'modeling', 'modeled', 'labeling', 'labeled',
  'center', 'centers', 'defense', 'gray', 'toward'];
const UK_FORMS = ['analyse', 'analysed', 'analysing', 'organise', 'organised', 'organising',
  'behaviour', 'behaviours', 'colour', 'colours', 'modelling', 'modelled', 'labelling', 'labelled',
  'centre', 'centres', 'defence', 'grey', 'towards'];

// Structural slides may carry a plain title. Content slides may not.
const BARE_LABELS = /^(methods?|results?|discussion|data|limitations?|introduction|background|motivation|related work|experiments?|evaluation|outline|agenda)$/i;

const BUDGET = [
  [5, 3, 5], [7, 4, 7], [10, 8, 10], [15, 12, 15], [20, 15, 18], [30, 22, 26], [45, 30, 34], [60, 36, 42],
];

const DENSITY = { sparse: 25, standard: 40, dense: 60 };

const ENTITIES = {
  '&mdash;': '\u2014', '&ndash;': '\u2013', '&nbsp;': ' ', '&amp;': '&',
  '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
  '&rsquo;': '\u2019', '&lsquo;': '\u2018', '&ldquo;': '\u201c', '&rdquo;': '\u201d',
  '&hellip;': '\u2026', '&middot;': '\u00b7', '&times;': '\u00d7',
};

const issues = [];
const add = (slide, rule, msg) => issues.push({ slide, rule, msg });

function parseArgs(argv) {
  const out = { file: null, config: null, allowTodo: false, warnOnly: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--config') out.config = argv[++i];
    else if (a === '--allow-todo') out.allowTodo = true;
    else if (a === '--warn-only') out.warnOnly = true;
    else if (!a.startsWith('--') && !out.file) out.file = a;
  }
  return out;
}

// Bold lead-ins of the structured grammar (content/slide-patterns.md §5a). They are structure,
// not body text, so they count as zero words.
const GRAMMAR_LABEL = /<b>\s*(Aim|Setup|Model setup|Results?|Take-?away)(?:\s*\(\s*[a-h](?:\s*[,–-]\s*[a-h])*\s*\))?\s*<\/b>\s*:?/gi;

// A full reference inside a caption: "Chew, W. C. (1995). <i>Title</i>. Publisher." or
// "(Chew, W. C., 1995, <i>Title</i>, Publisher)".
const FULL_ENTRY = /([A-Z][A-Za-z'\u2019\-]+),\s+(?:[A-Z]\.\s?){1,3}(?:,?\s*(?:&|and)\s+[A-Z][A-Za-z'\u2019\-]+,\s+(?:[A-Z]\.\s?){1,3})*(?:,\s*|\s*\(\s*)((?:19|20)\d{2})/g;

function decodeEntities(s) {
  let out = s;
  for (const [k, v] of Object.entries(ENTITIES)) out = out.split(k).join(v);
  out = out.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
  out = out.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
  return out;
}

function textOf(html, { collapse = true } = {}) {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    // Block boundaries separate words ("title</h2><li>Eq" must not read "titleEq"). A newline,
    // not a space, so DOUBLE_SPACE does not fire on markup indentation. Inline tags join.
    .replace(/<\/?(?:p|li|ul|ol|div|h[1-6]|br|section|footer|table|tr|td|th|figure|figcaption|blockquote|text|tspan)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  return collapse ? s.replace(/\s+/g, ' ').trim() : s;
}

const words = (text) => text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? m[1] : null;
}

function hasClass(tag, cls) {
  const c = attr(tag, 'class') || '';
  return c.split(/\s+/).includes(cls);
}

// Captions: <figcaption>, or any element whose class contains "cap" (caption, figcap, ...).
const CAPTION = /<(p|div|span)\b[^>]*\bclass="[^"]*cap[^"]*"[^>]*>[\s\S]*?<\/\1>|<figcaption\b[^>]*>[\s\S]*?<\/figcaption>/gi;
function captionsOf(inner) {
  return inner.match(CAPTION) || [];
}

function removeChrome(inner, titleTag, { grammar = false } = {}) {
  let s = inner;
  s = s.replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ');
  // Chart and equation SVG is exhibit, not body text (content/argument.md §7).
  s = s.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
  s = s.replace(/<div\b[^>]*class="[^"]*\bfoot\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ');
  // Comparison tables have their own size cap (TABLE_SIZE), not the word ceiling.
  s = s.replace(/<table\b[^>]*class="[^"]*\bcmp\b[^"]*"[^>]*>[\s\S]*?<\/table>/gi, ' ');
  for (const cap of captionsOf(s)) s = s.replace(cap, ' ');
  s = s.replace(
    /<(p|div|span|ul|ol|li)\b[^>]*class="[^"]*\b(source|references?|refs?|thm__label|kicker|subtitle|snum)\b[^"]*"[^>]*>[\s\S]*?<\/\1>/gi,
    ' ',
  );
  if (grammar) s = s.replace(GRAMMAR_LABEL, ' ');
  if (titleTag) s = s.replace(titleTag, ' ');
  return s;
}

function extractSlides(html, opts = {}) {
  const re = /<section\b[^>]*>[\s\S]*?<\/section>/gi;
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const open = m[0].match(/^<section\b[^>]*>/i)[0];
    const inner = m[0].slice(open.length, m[0].length - '</section>'.length);
    const titleMatch = inner.match(/<h[12]\b[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>[\s\S]*?<\/h[12]>/i)
      || inner.match(/<h[12]\b[^>]*>[\s\S]*?<\/h[12]>/i);
    const title = titleMatch ? textOf(titleMatch[0]) : '';
    const hasFoot = /<footer\b/i.test(inner) || /\bclass="[^"]*\bfoot\b[^"]*"/i.test(inner);
    const index = out.length + 1;
    out.push({
      index,
      open,
      inner,
      title,
      titleTag: titleMatch ? titleMatch[0] : '',
      text: textOf(inner),
      // An inline equation is a word in the sentence; without this, "of <eq> at" reads "of  at".
      rawText: textOf(inner.replace(/<span class="eq"[^>]*>\s*<svg\b[\s\S]*?<\/svg>\s*<\/span>/gi, 'EQ'), { collapse: false }),
      bodyText: textOf(removeChrome(inner, titleMatch ? titleMatch[0] : '', opts)),
      hasFoot,
      role: (attr(open, 'data-role') || '').toLowerCase(),
      pattern: (attr(open, 'data-pattern') || '').toLowerCase(),
      captions: captionsOf(inner),
      alts: [...inner.matchAll(/\balt\s*=\s*"([^"]*)"/gi)].map((m) => decodeEntities(m[1])),
      panels: [...inner.matchAll(/\bdata-panels\s*=\s*"([^"]*)"/gi)].map((m) => m[1]),
      isThankYou: (attr(open, 'data-role') || '').toLowerCase() === 'thankyou' || /class="[^"]*\bthanks\b/i.test(inner),
      section: attr(open, 'data-section'),
      isTitle: hasClass(open, 'title-slide') || (attr(open, 'data-role') || '').toLowerCase() === 'title',
      isDivider: hasClass(open, 'divider') || (attr(open, 'data-role') || '').toLowerCase() === 'divider',
    });
  }
  return out;
}

// Optional locator after the year: ", p. 5" or ", pp. 12–18".
const LOCATOR = "(?:\\s*,\\s*pp?\\.\\s*\\d+(?:\\s*[\\u2013-]\\s*\\d+)?)?";

function isAYPart(part) {
  return new RegExp(`^[A-Z][A-Za-z'\u2019.\\-]+(?:\\s+(?:et\\s+al\\.?|&\\s*[A-Z][A-Za-z'\u2019.\\-]+))?\\s*,\\s*(?:19|20)\\d{2}[a-z]?${LOCATOR}$`).test(part);
}

// Narrative form: "Smith et al. (2023)", "Smith & Lee (2023)", "Smith and Lee (2023)".
const NARRATIVE = new RegExp(`\\b([A-Z][A-Za-z'\u2019\\-]+)(?:\\s+et\\s+al\\.|\\s+(?:&|and)\\s+[A-Z][A-Za-z'\u2019\\-]+)?\\s+\\(((?:19|20)\\d{2}[a-z]?)${LOCATOR}\\)`, 'g');

function main() {
  const args = parseArgs(process.argv);
  if (!args.file) {
    console.error('usage: node scripts/lint-text.js index.html [--config deck.config.json]');
    process.exit(2);
  }
  const file = path.resolve(args.file);
  if (!fs.existsSync(file)) {
    console.error(`not found: ${file}`);
    process.exit(2);
  }
  const html = fs.readFileSync(file, 'utf8');
  const scanHtml = html.replace(/<!--[\s\S]*?-->/g, '');

  // \tag{5} copied from the paper renders "(5)" as glyphs that text checks cannot see.
  const eqsPath = path.join(path.dirname(file), 'eqs.json');
  if (fs.existsSync(eqsPath)) {
    let eqs = {};
    try { eqs = JSON.parse(fs.readFileSync(eqsPath, 'utf8')); } catch (e) { add(0, 'EQS_JSON', `cannot parse eqs.json: ${e.message}`); }
    for (const [name, tex] of Object.entries(eqs)) {
      if (/\\(?:tag|eqref|ref)\b/.test(String(tex))) add(0, 'SOURCE_EQ_TAG', `${name}: \\tag or \\ref carries the paper's numbering; remove it and use data-label`);
    }
  }

  // A10 portability: the deck must open offline.
  const remote = scanHtml.match(/<(?:script|img|iframe|source|video|audio)\b[^>]*\bsrc\s*=\s*"(?:https?:)?\/\/[^"]*"|<link\b[^>]*\bhref\s*=\s*"(?:https?:)?\/\/[^"]*"|url\(\s*['"]?(?:https?:)?\/\/[^)]*\)|@import\s+(?:url\()?['"]?(?:https?:)?\/\//gi) || [];
  if (remote.length) add(0, 'OFFLINE', `${remote.length} network resource(s), e.g. ${remote[0].slice(0, 80)}; inline them`);
  const loaded = loadConfig(args.config || path.join(path.dirname(file), 'deck.config.json'));
  const { cfg, found, profile } = loaded;
  if (!found) add(0, 'CONFIG_MISSING', 'deck.config.json not found; intake must run first');
  for (const [rule, msg] of loaded.problems) add(0, rule, msg);
  const grammar = cfg.slideGrammar && cfg.slideGrammar !== 'free';
  const warnings = [];
  const warn = (slide, rule, msg) => warnings.push({ slide, rule, msg });

  // --- config --------------------------------------------------------------
  const ay = ['APA7', 'Chicago'];
  const num = ['IEEE', 'ACM', 'Vancouver'];
  if (cfg.citationStyle === 'author-year' && !ay.includes(cfg.citationStandard)) {
    add(0, 'CONFIG_CITATION', `author-year requires APA7 or Chicago, got ${cfg.citationStandard}`);
  }
  if (cfg.citationStyle === 'numeric' && !num.includes(cfg.citationStandard)) {
    add(0, 'CONFIG_CITATION', `numeric requires IEEE, ACM, or Vancouver, got ${cfg.citationStandard}`);
  }
  // The structured grammar (four labelled bullets) has its own ceiling, 60 at most.
  const densityCeiling = DENSITY[cfg.density] || 40;
  const ceiling = grammar ? (cfg.maxBodyWords || 60) : densityCeiling;
  if (cfg.density === 'dense' && !(cfg.handout || cfg.purpose === 'defense')) {
    add(0, 'DENSE_ILLEGAL', 'density=dense requires handout=true or purpose=defense');
  }
  if (!grammar && cfg.maxBodyWords !== undefined && cfg.maxBodyWords !== densityCeiling) {
    add(0, 'CONFIG_DENSITY', `maxBodyWords ${cfg.maxBodyWords} != ${cfg.density} ceiling ${densityCeiling}`);
  }
  if (grammar && ceiling > 60) add(0, 'CONFIG_DENSITY', `maxBodyWords ${ceiling} > 60, the ceiling of ${cfg.slideGrammar}`);

  // --- theme ---------------------------------------------------------------
  const themeName = cfg.theme || DEFAULT_THEME;
  if (!listThemes().includes(themeName)) {
    add(0, 'CONFIG_THEME', `theme "${themeName}" not found; available: ${listThemes().join(', ')}`);
  }
  let theme = null;
  try { theme = loadTheme(path.dirname(file), themeName); } catch { /* reported above */ }
  const built = (html.match(/<html\b[^>]*\bdata-theme="([^"]*)"/i) || [])[1];
  if (built && built !== themeName) {
    add(0, 'THEME_STALE', `index.html is styled as "${built}" but deck.config.json says "${themeName}"; run scripts/build.js`);
  }

  // --- unresolved placeholders ---------------------------------------------
  const opens = (scanHtml.match(/\{\{/g) || []).length;
  if (opens) add(0, 'PLACEHOLDER', `${opens} unresolved {{...}} placeholder(s); run inject-assets.js`);
  const todos = [...scanHtml.matchAll(/\[TODO[^\]]*\]/gi)];
  if (todos.length && args.allowTodo) {
    console.error(`warning [TODO] ${todos.length} unresolved ${todos[0][0]} (allowed for a draft; blocks delivery)`);
  } else if (todos.length) {
    add(0, 'TODO', `${todos.length} unresolved ${todos[0][0]}`);
  }

  const slides = extractSlides(html, { grammar });
  if (!slides.length) add(0, 'NO_SLIDES', 'no <section class="slide"> elements found');
  if (slides.length && !slides.some((s) => s.isTitle)) {
    add(1, 'TITLE_SLIDE_MISSING', 'no slide has data-role="title"; the deck opens with a title slide (content/slide-patterns.md §1)');
  }
  const allText = textOf(html);

  // Glossary (english-style.md §5): preferred terms and terms to avoid, from the profile and
  // glossary.json. Checked in slide text, captions, and figure alt text; not in the footer or the
  // title slide's date, which carry dates by design.
  const glossRules = [];
  for (const [term, use] of Object.entries((cfg.glossary && cfg.glossary.prefer) || {})) {
    glossRules.push({ re: new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), say: `"${use}", not "${term}"`, level: 'error' });
  }
  for (const g of (cfg.glossary && cfg.glossary.avoid) || []) {
    try {
      const src = g.pattern || `\\b${String(g.term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`;
      glossRules.push({ re: new RegExp(src, 'i'), say: g.say || `avoid "${g.term || g.pattern}"`, level: g.level === 'warn' ? 'warn' : 'error' });
    } catch (e) {
      add(0, 'CONFIG_GLOSSARY', `bad glossary pattern ${g.pattern}: ${e.message}`);
    }
  }

  const refSlides = slides.filter((s) => /^references\b/i.test(s.title));
  const refsText = refSlides.map((s) => s.text).join(' ');
  const refsInner = refSlides.map((s) => s.inner).join(' ');
  let citeText = allText;
  for (const s of refSlides) if (s.text) citeText = citeText.split(s.text).join(' ');

  // --- per-slide -----------------------------------------------------------
  for (const s of slides) {
    const t = s.text;
    const structural = /^references\b/i.test(s.title) || /^appendix\b/i.test(s.title);

    // The audience does not have the paper: "Eq. (5)" must be the deck's own a.eq-ref.
    // Appendix slides are shown during Q&A, so only the reference list is exempt.
    if (!/^references\b/i.test(s.title)) {
      const own = textOf(s.inner.replace(/<a\b[^>]*class="[^"]*\beq-ref\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi, ' '));
      const src = own.match(/\b(?:Eqs?\.|Equations?)\s*\(?\d+/i);
      if (src) add(s.index, 'SOURCE_EQ_REF', `"${src[0]}" cites a number the audience cannot see; show the equation with data-label and refer to it with a.eq-ref`);
    }

    // Only the title slide, and a Thank You slide where the theme says so, may omit the footer.
    const footless = s.isTitle || (s.isThankYou && !(theme && theme.footer.onThankYou));
    if (!footless && !s.hasFoot) add(s.index, 'FOOTER_MISSING', 'no footer (.foot or <footer>); only the title slide may omit it');

    if (glossRules.length) {
      const scan = s.inner
        .replace(/<div\b[^>]*class="[^"]*\bfoot\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, ' ')
        .replace(/<p\b[^>]*class="[^"]*\btp-date\b[^"]*"[^>]*>[\s\S]*?<\/p>/gi, ' ');
      const text = `${textOf(scan)} ${s.alts.join(' ')}`;
      for (const g of glossRules) {
        const m = text.match(g.re);
        if (!m) continue;
        if (g.level === 'warn') warn(s.index, 'GLOSSARY', `"${m[0]}": ${g.say}`);
        else add(s.index, 'GLOSSARY', `"${m[0]}": ${g.say}`);
      }
    }

    // Every panel a figure declares is explained in its caption, and caption letters run from (a).
    const capText = s.captions.map((c) => textOf(c)).join(' ');
    const capLetters = [...new Set([...capText.matchAll(/\(([a-h])\)/g)].map((m) => m[1]))].sort();
    const declared = new Set([
      ...s.alts.flatMap((a) => [...a.matchAll(/\(([a-h])\)/g)].map((m) => m[1])),
      ...s.panels.flatMap((p) => p.split(/[\s,]+/).filter(Boolean)),
    ]);
    const unexplained = [...declared].filter((l) => !capLetters.includes(l)).sort();
    if (unexplained.length) add(s.index, 'PANEL_REF', `the figure has panel(s) ${unexplained.map((l) => `(${l})`).join(', ')} that no caption explains`);
    if (capLetters.length) {
      const expect = 'abcdefgh'.slice(0, capLetters.length).split('');
      if (capLetters.join('') !== expect.join('') || capLetters.length === 1) {
        const want = capLetters.length === 1 ? `(${String.fromCharCode(capLetters[0].charCodeAt(0) + (capLetters[0] === 'a' ? 1 : -1))})` : expect.filter((l) => !capLetters.includes(l)).map((l) => `(${l})`).join(', ');
        add(s.index, 'PANEL_REF', `caption names ${capLetters.map((l) => `(${l})`).join(', ')} but not ${want}`);
      }
    }

    // Comparison tables: size cap instead of the word count.
    for (const t of s.inner.match(/<table\b[^>]*class="[^"]*\bcmp\b[^"]*"[^>]*>[\s\S]*?<\/table>/gi) || []) {
      const rows = t.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
      const cols = Math.max(0, ...rows.map((r) => (r.match(/<t[dh]\b/gi) || []).length));
      const lim = cfg.maxTable || { rows: 8, cols: 6 };
      if (rows.length > lim.rows || cols > lim.cols) add(s.index, 'TABLE_SIZE', `table ${rows.length} rows × ${cols} columns > ${lim.rows} × ${lim.cols}; split it or make it a chart`);
    }

    // Structured result grammar: Aim first, Take-away last, at most one red phrase in it.
    if (grammar && !s.isTitle && !s.isThankYou) {
      const items = [...s.inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => {
        const lab = (m[1].match(/^\s*<b>\s*(Aim|Setup|Model setup|Results?|Take-?away)\b/i) || [])[1];
        return { html: m[1], label: lab ? lab.toLowerCase().replace(/^model /, '').replace(/s$/, '').replace('takeaway', 'take-away') : null };
      });
      const labels = items.map((i) => i.label).filter(Boolean);
      const applies = s.pattern === 'result' || labels.includes('aim');
      if (applies) {
        const rank = { aim: 0, setup: 1, result: 2, 'take-away': 3 };
        if (labels[0] !== 'aim') add(s.index, 'GRAMMAR', 'a result slide opens with the Aim bullet (why this model exists)');
        if (!items.length || items[items.length - 1].label !== 'take-away') add(s.index, 'GRAMMAR', 'a result slide ends with the Take-away bullet');
        for (let i = 1; i < labels.length; i += 1) {
          if (rank[labels[i]] < rank[labels[i - 1]]) { add(s.index, 'GRAMMAR', `${labels[i]} after ${labels[i - 1]}; order is Aim, Setup, Result, Take-away`); break; }
        }
        const take = items.filter((i) => i.label === 'take-away').pop();
        const reds = take ? (take.html.match(/class="[^"]*\balert\b/gi) || []).length : 0;
        if (reds > 1) add(s.index, 'GRAMMAR', `${reds} red phrases in the Take-away; at most one`);
      }
    }

    // Title-slide fields the profile does not show.
    if (s.isTitle) {
      const FIELD = { 'tp-project': 'project', 'tp-authors': 'authors', 'tp-affil': 'affiliation', 'tp-date': 'date', subtitle: 'subtitle' };
      const allowed = new Set(cfg.titleSlide || []);
      for (const [cls, field] of Object.entries(FIELD)) {
        if (new RegExp(`class="[^"]*\\b${cls}\\b`).test(s.inner) && !allowed.has(field)) {
          add(s.index, 'TITLE_SLIDE_FIELDS', `${field} on the title slide; the config shows only ${[...allowed].join(', ')}`);
        }
      }
    }

    if (t.includes('\u2014')) add(s.index, 'EM_DASH', `${(t.match(/\u2014/g) || []).length} em dash(es); use a colon, semicolon, or parentheses`);
    if (/[A-Za-z0-9] {2,}[A-Za-z0-9]/.test(s.rawText)) add(s.index, 'DOUBLE_SPACE', 'double space');

    // Banned words apply to author-written prose, including the appendix; not to the title slide's
    // quoted paper title or to reference entries.
    if (!s.isTitle && !/^references\b/i.test(s.title)) {
      for (const w of BANNED) {
        const re = new RegExp(`\\b${w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i');
        if (re.test(t)) add(s.index, 'BANNED_WORD', `"${w}"`);
      }
    }

    if (/\bet al(?![.\u2019])/i.test(t)) add(s.index, 'ETAL_PERIOD', '"et al" without a period');

    const us = US_FORMS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(t));
    const uk = UK_FORMS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(t));
    if (us.length && uk.length) add(s.index, 'SPELLING_MIX', `mixed variants: ${us[0]} / ${uk[0]}`);
    else if (cfg.spelling === 'UK' && us.length) add(s.index, 'SPELLING_VARIANT', `US form "${us[0]}" in a UK deck`);
    else if (cfg.spelling === 'US' && uk.length) add(s.index, 'SPELLING_VARIANT', `UK form "${uk[0]}" in a US deck`);

    if (!s.isTitle && !s.isThankYou && s.title) {
      if (/[.]$/.test(s.title)) add(s.index, 'TITLE_PERIOD', `title ends with a period: "${s.title}"`);
      // Topic titles ("Results: Thin Fractures") are allowed by titleStyle "topic"; a bare
      // one-word title is not, in either style.
      if (cfg.titleStyle === 'topic') {
        if (words(s.title).length < 2) add(s.index, 'TITLE_LABEL', `bare one-word title "${s.title}"; use "Section: topic"`);
      } else if (BARE_LABELS.test(s.title)) add(s.index, 'TITLE_LABEL', `bare label title "${s.title}"`);
      const tw = words(s.title).length;
      if (tw > 14) add(s.index, 'TITLE_LONG', `${tw} words; limit 14`);
    }

    if (!s.isTitle && !structural && !s.isDivider && !s.isThankYou) {
      const bw = words(s.bodyText).length;
      if (bw > ceiling) add(s.index, 'BODY_WORDS', `${bw} body words > ${ceiling} (${grammar ? cfg.slideGrammar : cfg.density})`);
    }
  }

  // --- citations -----------------------------------------------------------
  const norm = citeText.replace(/\]\s*[\u2013-]\s*\[/g, '\u2013');
  const numCites = [...norm.matchAll(/\[(\d+)(?:\s*[\u2013-]\s*(\d+))?\]/g)];

  const ayCites = [];
  for (const m of citeText.matchAll(/\(([^()]*?(?:19|20)\d{2}[a-z]?[^()]*)\)/g)) {
    for (const part of m[1].split(';').map((p) => p.trim())) {
      if (isAYPart(part)) ayCites.push(part);
    }
  }
  for (const m of citeText.matchAll(NARRATIVE)) ayCites.push(`${m[1]}, ${m[2]}`);

  if (cfg.citationStyle === 'numeric') {
    if (ayCites.length) add(0, 'CITATION_MIX', `${ayCites.length} author-year citation(s) in a numeric deck`);
    if (numCites.length) {
      if (!refSlides.length) add(0, 'REFS_MISSING', 'numeric citations but no References slide');
      const refEntries = (refsInner.match(/<li\b/gi) || []).length;
      if (refSlides.length && !refEntries) add(0, 'REFS_FORMAT', 'reference entries must be <li> items so numbering can be checked');
      const nums = [];
      for (const m of numCites) {
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        for (let n = a; n <= b; n += 1) nums.push(n);
      }
      const max = Math.max(...nums);
      if (refEntries && max > refEntries) add(0, 'CITATION_UNRESOLVED', `[${max}] exceeds ${refEntries} reference entries`);
      const seen = new Set();
      for (const n of nums) {
        if (!seen.has(n)) {
          if (n !== seen.size + 1) add(0, 'CITATION_ORDER', `first appearance of [${n}] is out of order (expected [${seen.size + 1}])`);
          seen.add(n);
        }
      }
    }
  } else if (cfg.references === 'inline') {
    // No References slide: every work is given in full in a caption (english-style.md §7.4).
    if (numCites.length) add(0, 'CITATION_MIX', `${numCites.length} numeric citation(s) in an author-year deck`);
    const entries = [];
    for (const sl of slides) {
      for (const cap of sl.captions) {
        // Match on the markup so the title's <i> can be found right after the year.
        const markup = decodeEntities(cap).replace(/\s+/g, ' ');
        for (const m of markup.matchAll(FULL_ENTRY)) {
          const tail = markup.slice(m.index + m[0].length, m.index + m[0].length + 40);
          const at = tail.search(/<(i|em)\b/i);
          entries.push({ surname: m[1], year: m[2], slide: sl.index, hasTitle: at >= 0 && at <= 12 });
        }
      }
    }
    for (const e of entries) {
      if (!e.hasTitle) add(e.slide, 'REFS_FORMAT', `inline reference ${e.surname} (${e.year}) has no italic title; write Author, A. (Year). <i>Title</i>. Publisher.`);
    }
    const missing = new Set();
    for (const part of ayCites) {
      const surname = part.split(',')[0].trim().split(/\s+/)[0];
      const year = (part.match(/(?:19|20)\d{2}/) || [])[0];
      if (!entries.some((e) => e.surname === surname && (!year || e.year === year))) missing.add(`${surname}${year ? ` (${year})` : ''}`);
    }
    if (missing.size) add(0, 'CITATION_INCOMPLETE', `references are inline, but no caption gives the full entry for: ${[...missing].join(', ')}`);
  } else {
    if (numCites.length) add(0, 'CITATION_MIX', `${numCites.length} numeric citation(s) in an author-year deck`);
    if (ayCites.length && !refSlides.length) add(0, 'REFS_MISSING', 'citations but no References slide');
    const missing = new Set();
    for (const part of ayCites) {
      const surname = part.split(',')[0].trim().split(/\s+/)[0];
      if (!surname) continue;
      if (refsText && !new RegExp(surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(refsText)) {
        missing.add(surname);
      }
    }
    if (missing.size) add(0, 'CITATION_UNRESOLVED', `not in References: ${[...missing].join(', ')}`);
  }

  // --- theorem state -------------------------------------------------------
  const thmCount = (html.match(/<div\b[^>]*class="[^"]*\bthm\b[^"]*"/gi) || []).length;
  if (!cfg.theorem.enabled && thmCount) add(0, 'THM_DISABLED', `${thmCount} .thm block(s) but theorem.enabled=false`);
  if (!cfg.theorem.proofs && /class="[^"]*\bproof\b/.test(html)) add(0, 'THM_PROOFS', '.proof present but theorem.proofs=false');

  const emptyLabels = (html.match(/<p\b[^>]*class="[^"]*thm__label[^"]*"[^>]*>\s*<\/p>/gi) || []).length;
  if (emptyLabels) add(0, 'THM_EMPTY', `${emptyLabels} unnumbered theorem label(s); run number-theorems.js`);

  const nums = [...html.matchAll(/class="thm__num">([^<]+)</g)].map((m) => m[1].trim());
  if (cfg.theorem.numbering === 'section') {
    for (const n of nums) if (!/^\d+\.\d+$/.test(n)) add(0, 'THM_SEQ', `section numbering expected, got "${n}"`);
  } else {
    nums.forEach((n, i) => { if (n !== String(i + 1)) add(0, 'THM_SEQ', `expected theorem ${i + 1}, got ${n}`); });
  }
  if (/Theorem\s*\?/.test(allText)) add(0, 'THM_LITERAL', 'literal "Theorem ?" in the output');

  // --- structure -----------------------------------------------------------
  // A Thank You slide is never a content slide: it is out of the budget and the title rules.
  const content = slides.filter((s) => !s.isTitle && !s.isDivider && !s.isThankYou
    && !/^references\b/i.test(s.title) && !/^appendix\b/i.test(s.title));
  const thanks = slides.filter((s) => s.isThankYou);

  if (content.length) {
    const last = content[content.length - 1];
    if (cfg.ending === 'thankyou') {
      if (!thanks.length) add(last.index + 1, 'THANK_YOU_MISSING', 'ending "thankyou": add a Thank You slide (data-role="thankyou") after Conclusions');
      else if (thanks.length > 1) add(thanks[1].index, 'THANK_YOU_PLACE', `${thanks.length} Thank You slides; one, after Conclusions`);
      else if (thanks[0].index !== last.index + 1) add(thanks[0].index, 'THANK_YOU_PLACE', 'the Thank You slide follows the Conclusions slide directly');
    } else {
      if (thanks.length) add(thanks[0].index, 'THANK_YOU', 'deck has a thank-you slide; end on Conclusions (or set ending "thankyou")');
      else if (/thank\s*you|thanks!|any questions\?/i.test(last.text)) {
        add(last.index, 'THANK_YOU', 'deck ends on a thank-you slide; end on Conclusions');
      }
    }
    const isConclusions = last.role === 'conclusions' || /conclusion/i.test(last.title);
    if (!isConclusions) add(last.index, 'ENDING', `last content slide is "${last.title}", not Conclusions`);
  }

  if (slides[1] && /^(outline|agenda)$/i.test(slides[1].title)) add(2, 'OUTLINE_SLIDE', 'outline/agenda slide; cut it');

  const band = BUDGET.find(([min]) => cfg.talkMinutes <= min) || BUDGET[BUDGET.length - 1];
  if (content.length && (content.length < band[1] || content.length > band[2])) {
    add(0, 'BUDGET', `${content.length} content slides outside ${band[1]}\u2013${band[2]} for ${cfg.talkMinutes} min`);
  }

  // --- report --------------------------------------------------------------
  const where = (i) => (i.slide ? `slide ${i.slide}` : 'deck');
  for (const w of warnings) console.error(`warning ${where(w)}  [${w.rule}]  ${w.msg}`);

  // Overrides the author accepted, with the reason; they go into the delivery note.
  const overrides = cfg.overrides || [];
  const used = new Set();
  const accepted = [];
  const open = issues.filter((i) => {
    const k = overrides.findIndex((o) => o && o.rule === i.rule && (o.slide === undefined || o.slide === i.slide));
    if (k < 0 || !overrides[k].reason) return true;
    used.add(k);
    accepted.push({ ...i, reason: overrides[k].reason });
    return false;
  });
  for (const a of accepted) console.log(`override ${where(a)}  [${a.rule}]  ${a.msg}  (accepted: ${a.reason})`);
  overrides.forEach((o, k) => { if (o && o.rule && !used.has(k)) console.log(`note: override ${o.rule}${o.slide ? ` (slide ${o.slide})` : ''} matched nothing; remove it`); });

  const summary = `${slides.length} slides, ${content.length} content, ${thmCount} theorem block(s), ${cfg.citationStyle}/${cfg.citationStandard}, ${cfg.spelling}${profile ? `, profile ${profile.name}` : ''}`;
  if (!open.length) {
    console.log(`lint clean: ${summary}${accepted.length ? `, ${accepted.length} accepted override(s)` : ''}`);
    return;
  }
  for (const i of open) console.error(`${where(i)}  [${i.rule}]  ${i.msg}`);
  if (args.warnOnly) {
    console.error(`\n${open.length} issue(s), reported as warnings (--warn-only; exit 4).`);
    process.exit(4);
  }
  console.error(`\n${open.length} issue(s).`);
  process.exit(1);
}

main();
