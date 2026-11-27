'use strict';

/**
 * config.js — the deck's settings: built-in defaults, then the author profile, then the deck.
 *
 *   const { loadConfig } = require('./config');
 *   const { cfg, raw, found, profile } = loadConfig(deckDir);       // or a deck.config.json path
 *
 * Layers, later ones win (objects merge, arrays and scalars replace):
 *   1. DEFAULTS below
 *   2. the profile named by deck.config.json "profile": <skill>/profiles/<name>.json, or
 *      ~/.claude/academic-deck/profiles/<name>.json for a profile kept outside the skill
 *   3. author.json next to deck.config.json (a profile file without a name)
 *   4. deck.config.json
 *   5. glossary.json next to deck.config.json, merged into "glossary"
 *
 * A profile file holds config fields plus the metadata keys name, description, aliases, ask.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const SKILL = path.resolve(__dirname, '..');
const PROFILE_DIRS = [
  path.join(SKILL, 'profiles'),
  path.join(os.homedir(), '.claude', 'academic-deck', 'profiles'),
];
const META = ['name', 'description', 'aliases', 'ask'];

const DEFAULTS = {
  purpose: 'conference',
  talkMinutes: 15,
  audience: 'specialist',
  citationStyle: 'author-year',
  citationStandard: 'APA7',
  spelling: 'US',
  density: 'standard',
  handout: false,
  theorem: { enabled: true, numbering: 'continuous', proofs: true },
  appendix: true,
  theme: 'tudelft',
  footer: {},
  titleStyle: 'claim',
  slideGrammar: 'free',
  exhibitsPerResult: 1,
  ending: 'conclusions',
  references: 'slide',
  titleSlide: ['title', 'authors', 'affiliation', 'date', 'project'],
  glossary: { prefer: {}, avoid: [] },
  maxTable: { rows: 8, cols: 6 },
  overrides: [],
};

const ENUMS = {
  purpose: ['conference', 'seminar', 'progress', 'defense', 'grant', 'lecture', 'jobtalk'],
  citationStyle: ['author-year', 'numeric'],
  spelling: ['US', 'UK'],
  density: ['sparse', 'standard', 'dense'],
  titleStyle: ['claim', 'topic'],
  slideGrammar: ['free', 'aim-setup-result-takeaway'],
  ending: ['conclusions', 'thankyou'],
  references: ['slide', 'inline'],
};
const AUDIENCES = ['specialist', 'adjacent', 'general'];
const TITLE_FIELDS = ['title', 'authors', 'affiliation', 'date', 'project'];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v;
  return out;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function stripMeta(p) {
  const out = { ...p };
  for (const k of META) delete out[k];
  return out;
}

function findProfile(name) {
  for (const dir of PROFILE_DIRS) {
    const p = path.join(dir, `${name}.json`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function listProfiles() {
  const out = [];
  for (const dir of PROFILE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) out.push(f.replace(/\.json$/, ''));
  }
  return [...new Set(out)].sort();
}

function loadConfig(where) {
  const cfgPath = where && where.endsWith('.json') ? path.resolve(where) : path.join(path.resolve(where || '.'), 'deck.config.json');
  const dir = path.dirname(cfgPath);
  const found = fs.existsSync(cfgPath);
  const raw = found ? readJson(cfgPath) : {};
  const problems = [];
  let cfg = DEFAULTS;
  let profile = null;

  if (raw.profile) {
    const p = findProfile(raw.profile);
    if (p) {
      profile = { name: raw.profile, path: p, data: readJson(p) };
      cfg = merge(cfg, stripMeta(profile.data));
    } else {
      problems.push(['CONFIG_PROFILE', `profile "${raw.profile}" not found; available: ${listProfiles().join(', ') || 'none'}`]);
    }
  }
  const authorPath = path.join(dir, 'author.json');
  if (fs.existsSync(authorPath)) cfg = merge(cfg, stripMeta(readJson(authorPath)));
  cfg = merge(cfg, raw);
  const glossaryPath = path.join(dir, 'glossary.json');
  if (fs.existsSync(glossaryPath)) cfg = merge(cfg, { glossary: readJson(glossaryPath) });

  for (const [k, allowed] of Object.entries(ENUMS)) {
    if (cfg[k] !== undefined && !allowed.includes(cfg[k])) problems.push(['CONFIG_VALUE', `${k} "${cfg[k]}" is not one of ${allowed.join(', ')}`]);
  }
  const aud = Array.isArray(cfg.audience) ? cfg.audience : [cfg.audience];
  for (const a of aud) if (!AUDIENCES.includes(a)) problems.push(['CONFIG_VALUE', `audience "${a}" is not one of ${AUDIENCES.join(', ')}`]);
  for (const f of cfg.titleSlide || []) if (!TITLE_FIELDS.includes(f)) problems.push(['CONFIG_VALUE', `titleSlide field "${f}" is not one of ${TITLE_FIELDS.join(', ')}`]);
  if (cfg.references === 'inline' && cfg.citationStyle === 'numeric') problems.push(['CONFIG_VALUE', 'references "inline" needs author-year citations']);
  for (const o of cfg.overrides || []) {
    if (!o || !o.rule || !o.reason) problems.push(['CONFIG_OVERRIDE', 'every override needs "rule" and "reason"']);
  }

  return { cfg, raw, found, profile, problems, path: cfgPath };
}

module.exports = { DEFAULTS, loadConfig, listProfiles, findProfile, merge };
