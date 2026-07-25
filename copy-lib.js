// Shared pure logic for City Copy Studio.
// Works unchanged as: Node module (require), browser global (<script>), Apps Script .gs file.
// Keep every function a top-level declaration so Apps Script exposes it globally.

var FROZEN_FACTS = ['₹997', '₹1,799', '₹2,499', '89', 'Fit India Full Body Checkup', 'NABL'];

function _escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function missingFrozenFacts(text) {
  var hay = String(text == null ? '' : text);
  var missing = [];
  for (var i = 0; i < FROZEN_FACTS.length; i++) {
    var f = FROZEN_FACTS[i];
    var re = /\d/.test(f)
      ? new RegExp('(?<!\\d)' + _escapeRegExp(f) + '(?!\\d)')
      : new RegExp(_escapeRegExp(f));
    if (!re.test(hay)) missing.push(f);
  }
  return missing;
}

function detectStatFlags(text) {
  var s = String(text == null ? '' : text);
  var out = [];
  var re = /⟦[^⟧]*⟧/g;
  var m;
  while ((m = re.exec(s)) !== null) out.push(m[0]);
  return out;
}

function detectUnflaggedStats(text) {
  var s = String(text == null ? '' : text);
  s = s.replace(/⟦[^⟧]*⟧/g, ' ');            // drop marker spans
  for (var i = 0; i < FROZEN_FACTS.length; i++) {
    if (/\d/.test(FROZEN_FACTS[i])) {
      s = s.replace(new RegExp('(?<!\\d)' + _escapeRegExp(FROZEN_FACTS[i]) + '(?!\\d)', 'g'), ' ');
    }
  }
  var out = [];
  var re = /\b\d[\d,\.]*\s?%|\b\d+\s+in\s+\d+\b|\bone\s+in\s+\d+\b|\b\d[\d,\.]*\b/gi;
  var m;
  while ((m = re.exec(s)) !== null) {
    var hit = m[0].trim();
    if (hit) out.push(hit);
  }
  return out;
}

function stripMarkers(text) {
  return String(text == null ? '' : text).replace(/⟦\s*VERIFY:\s*/gi, '').replace(/⟧/g, '');
}

// Clip a string to <= n chars, preferring a word boundary; trims trailing punctuation.
function _clip(s, n) {
  s = String(s == null ? '' : s).trim();
  if (s.length <= n) return s;
  var cut = s.slice(0, n);
  var sp = cut.lastIndexOf(' ');
  if (sp > n * 0.6) cut = cut.slice(0, sp);
  return cut.replace(/[\s,;:.–—-]+$/, '');
}

// Normalize an arbitrary string into a kebab-case slug (a-z, 0-9, hyphens).
function _slugify(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function splitSections(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (!Array.isArray(obj.sections)) return null;
  var seo = obj.seo || {};
  var sections = obj.sections.map(function (s) {
    return {
      heading: String((s && s.heading) || ''),
      level: Number((s && s.level) || 0),
      body: String((s && s.body) || '')
    };
  });
  return {
    resolvedCity: String(obj.resolvedCity || ''),
    state: String(obj.state || ''),
    seo: {
      // Clamp to SEO limits + sanitize slug so a slightly-long/model-formatted
      // value never fails the whole generation (these are editable fields anyway).
      title: _clip(seo.title, 60),
      description: _clip(seo.description, 155),
      slug: _slugify(seo.slug)
    },
    sections: sections
  };
}

function validateGeneration(gen, masterSectionCount) {
  if (!gen || typeof gen !== 'object') return { ok: false, reason: 'not an object' };
  if (!gen.resolvedCity) return { ok: false, reason: 'missing resolvedCity' };
  if (!gen.state) return { ok: false, reason: 'missing state' };
  var seo = gen.seo || {};
  if (!seo.title || !seo.description || !seo.slug) return { ok: false, reason: 'missing seo field' };
  if (seo.title.length > 60) return { ok: false, reason: 'seo title >60 chars' };
  if (seo.description.length > 155) return { ok: false, reason: 'seo description >155 chars' };
  if (!/^[a-z0-9-]+$/.test(seo.slug)) return { ok: false, reason: 'slug not kebab-case' };
  if (!Array.isArray(gen.sections) || gen.sections.length === 0) return { ok: false, reason: 'no sections' };
  if (typeof masterSectionCount === 'number' && gen.sections.length !== masterSectionCount) {
    return { ok: false, reason: 'section count != master (' + gen.sections.length + '/' + masterSectionCount + ')' };
  }
  for (var i = 0; i < gen.sections.length; i++) {
    if (!gen.sections[i].heading) return { ok: false, reason: 'section ' + i + ' missing heading' };
    if (!gen.sections[i].body) return { ok: false, reason: 'section ' + i + ' missing body' };
  }
  var hay = gen.sections.map(function (s) { return s.body; }).join('\n') + '\n' + seo.title + '\n' + seo.description;
  var miss = missingFrozenFacts(hay);
  if (miss.length) return { ok: false, reason: 'frozen fact missing: ' + miss[0] };
  return { ok: true };
}

function buildMessages(masterSections, city) {
  masterSections = Array.isArray(masterSections) ? masterSections : [];
  city = String(city || '').trim();
  var system = [
    'You localize a Redcliffe Labs diagnostics landing page from its master city to a NEW target city, for SEO.',
    'You are given the master page as ordered sections (heading, level, body). Rewrite ALL sections for the target city.',
    '',
    'Return ONLY a JSON object with this exact shape:',
    '{"resolvedCity": string, "state": string, "seo": {"title": string, "description": string, "slug": string}, "sections": [{"heading": string, "level": number, "body": string}]}',
    '',
    'Rules:',
    '1. resolvedCity + state: resolve the target city to its correct Indian city name and state (so typos/ambiguity surface).',
    '2. Localities: replace master-city areas (e.g. "DLF Cybercity") with REAL, well-known areas / IT hubs / neighbourhoods of the target city.',
    '3. City framing: adjust the hook (e.g. "corporate hub") to what genuinely fits the target city.',
    '4. NEVER fabricate a health statistic. Wherever the master states a health figure, output a placeholder with NO number, exactly: ⟦VERIFY: insert cited <topic> stat for ' + city + ', with source⟧. Do not invent percentages or counts.',
    '5. Keep these national product facts VERBATIM (do not reword, round, or rename): ' + FROZEN_FACTS.join(' | ') + '.',
    '6. SEO: seo.title <= 60 chars incl. the city; seo.description <= 155 chars; seo.slug kebab-case incl. the city (a-z, 0-9, hyphens only). Put the city in the H1 and naturally through the body.',
    '7. Uniqueness: each page must contain genuinely city-specific copy (local areas, local lifestyle framing, local intro) — not a find-and-replace of the city name. Avoid thin/duplicate pages.',
    '8. Preserve the section order, count, and heading levels from the master.',
    '',
    'Voice: clear, professional, benefit-led; no emojis; no slang; no diagnosis/clinical claims beyond what the master implies.'
  ].join('\n');

  var masterText = masterSections.map(function (s) {
    return '## [level ' + s.level + '] ' + s.heading + '\n' + s.body;
  }).join('\n\n');

  var user = [
    'TARGET CITY: ' + city,
    '',
    'MASTER PAGE (localize every section for the target city):',
    masterText
  ].join('\n');

  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

function buildRefineMessages(section, feedback, city) {
  section = section || {};
  city = String(city || '').trim();
  var system = [
    'You revise ONE section of a Redcliffe Labs city landing page according to the user feedback.',
    'Return ONLY a JSON object: {"heading": string, "level": number, "body": string}.',
    'Apply the feedback; keep whatever it does not ask to change.',
    'NEVER fabricate a health statistic — keep or re-emit placeholders exactly as ⟦VERIFY: insert cited <topic> stat for ' + city + ', with source⟧.',
    'Keep these national facts VERBATIM: ' + FROZEN_FACTS.join(' | ') + '.',
    'Voice: clear, professional, benefit-led; no emojis; no slang; no clinical/diagnosis claims.'
  ].join('\n');
  var user = [
    'TARGET CITY: ' + city,
    'CURRENT SECTION (JSON): ' + JSON.stringify({ heading: section.heading, level: section.level, body: section.body }),
    'FEEDBACK TO APPLY: ' + String(feedback || '')
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { FROZEN_FACTS, detectStatFlags, detectUnflaggedStats, stripMarkers, splitSections, validateGeneration, buildMessages, buildRefineMessages, missingFrozenFacts };
}
