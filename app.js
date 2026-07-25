// Committed config constant — NOT a secret (the passcode is the gate).
// Replace with your deployed Web App /exec URL (see DEPLOY_RUNBOOK.md).
var WEBAPP_URL = window.CCS_URL || 'https://script.google.com/macros/s/REPLACE_ME/exec';

var $ = function (id) { return document.getElementById(id); };
var candidatePass = null;
var current = null;          // live { resolvedCity, state, seo, sections:[{heading,level,body}] }
var currentCity = '';

// Redcliffe serviceable cities (from redcliffelabs.com sitemap /<city>/package). Edit here to add/remove.
var CITIES = [
  'Agartala', 'Agra', 'Ahmedabad', 'Ajmer', 'Aligarh', 'Ambala',
  'Amravati', 'Amritsar', 'Amroha', 'Asansol', 'Ashta', 'Aurangabad',
  'Azamgarh', 'Bahadurgarh', 'Bandikui', 'Bangalore', 'Bareilly', 'Bathinda',
  'Bhagalpur', 'Bhilai', 'Bhiwadi', 'Bhopal', 'Bhubaneswar', 'Bijnor',
  'Bikaner', 'Bilaspur', 'Bulandshehar', 'Chandigarh', 'Chennai', 'Cuttack',
  'Darbhanga', 'Dehradun', 'Delhi', 'Deoghar', 'Dhampur', 'Dhanbad',
  'Dharamshala', 'Dharwad', 'Dibrugarh', 'Durgapur', 'Faridabad', 'Gandhinagar',
  'Gaya', 'Ghaziabad', 'Gopalgunj', 'Gorakhpur', 'Guntur', 'Gurugram',
  'Guwahati', 'Gwalior', 'Hajipur', 'Haldwani', 'Hapur', 'Haridwar',
  'Hisar', 'Hoshiarpur', 'Howrah', 'Hugli', 'Hyderabad', 'Indore',
  'Jabalpur', 'Jagadhari', 'Jaipur', 'Jalandhar', 'Jammu', 'Jamshedpur',
  'Jhansi', 'Jodhpur', 'Kalyan', 'Kanpur', 'Karnal', 'Kharar',
  'Kolkata', 'Kota', 'Latur', 'Lucknow', 'Ludhiana', 'Madhepura',
  'Madurai', 'Magadh', 'Mandi', 'Manesar', 'Mathura', 'Meerut',
  'Midnapore', 'Mohali', 'Moradabad', 'Motihari', 'Mumbai', 'Muzaffarnagar',
  'Muzaffarpur', 'Mysore', 'Nagpur', 'Nashik', 'Noida', 'Pali',
  'Panchkula', 'Panipat', 'Panvel', 'Patiala', 'Patna', 'Prayagraj',
  'Pune', 'Purnia', 'Raipur', 'Rajkot', 'Ranchi', 'Ratlam',
  'Rewa', 'Rewari', 'Rohtak', 'Roorkee', 'Saharanpur', 'Salem',
  'Samastipur', 'Sambhal', 'Secunderabad', 'Shajahanpur', 'Shimla', 'Sikar',
  'Silchar', 'Siliguri', 'Sirsa', 'Sitamarhi', 'Sohna', 'Solan',
  'Solapur', 'Sonipat', 'Srinagar', 'Surat', 'Thane', 'Udaipur',
  'Ujjain', 'Vadodara', 'Varanasi', 'Vijayawada', 'Visakhapatnam', 'Waidhan',
  'Zirakpur'
];

function populateCities() {
  var sel = $('city');
  CITIES.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  });
}

function api(action, extra) {
  var pass = (candidatePass != null ? candidatePass : localStorage.getItem('ccs_pass')) || '';
  var body = Object.assign({ action: action, pass: pass }, extra || {});
  return fetch(WEBAPP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight to Apps Script
    body: JSON.stringify(body)
  }).then(function (r) { return r.json(); }).catch(function () { return { error: 'network' }; });
}

function showApp() { $('gate').classList.add('hidden'); $('app').classList.remove('hidden'); }
function showGate(msg) {
  $('app').classList.add('hidden'); $('gate').classList.remove('hidden');
  if (msg) { $('gateMsg').textContent = msg; $('gateMsg').className = 'msg err'; }
}

function esc(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Render body text with ⟦VERIFY…⟧ markers highlighted amber.
function renderBody(text) {
  var s = esc(text);
  return s.replace(/⟦[^⟧]*⟧/g, function (m) { return '<span class="flag">' + m + '</span>'; });
}

function status(text, err) { $('status').textContent = text; $('status').className = 'msg' + (err ? ' err' : ''); }

function unlock() {
  candidatePass = $('pass').value;
  status('Checking passcode…');
  // A cheap authenticated ping: an empty save (city:'', gen:null) is rejected as invalid
  // once auth passes ('invalid' means auth OK); 'unauthorized' means the passcode is wrong.
  api('save', { city: '', gen: null }).then(function (res) {
    if (res && (res.ok || res.error === 'invalid')) {
      localStorage.setItem('ccs_pass', candidatePass); candidatePass = null;
      status(''); showApp(); return;
    }
    candidatePass = null;
    showGate(res && res.error === 'unauthorized' ? 'Passcode incorrect — try again.' : 'Could not reach the backend — try again.');
  });
}

function generate() {
  var city = ($('city').value || '').trim();
  if (!city) { status('Type a city first.', true); return; }
  currentCity = city;
  status('Generating… (each Generate is a fresh AI call)');
  $('cityConfirm').innerHTML = ''; $('seoBlock').innerHTML = ''; $('cards').innerHTML = '';
  api('generate', { city: city }).then(function (res) {
    if (res.error === 'unauthorized') { localStorage.removeItem('ccs_pass'); showGate('Passcode incorrect — try again.'); return; }
    if (res.error === 'daily_cap') { status('Daily limit reached — try tomorrow.', true); return; }
    if (res.error === 'master_unreadable') { status('Could not read the master doc — check sharing/scope.', true); return; }
    if (!res.ok || !res.gen) { status("Couldn't generate — try again.", true); return; }
    current = res.gen;
    status('Done — resolve any amber stat flags, then Save. Click Generate again for a fresh variant.');
    renderConfirm(); renderSeo(); renderCards();
  });
}

function renderConfirm() {
  $('cityConfirm').innerHTML = '<div class="confirm">Resolved city: <strong>' + esc(current.resolvedCity) +
    '</strong>, ' + esc(current.state) + '. If wrong, fix the city name and Generate again.</div>';
}

function renderSeo() {
  var s = current.seo || {};
  $('seoBlock').innerHTML =
    '<div class="seo"><h3>SEO metadata</h3>' +
    '<label>Title</label><input type="text" id="seo-title" value="' + esc(s.title) + '">' +
    '<label>Meta description</label><input type="text" id="seo-desc" value="' + esc(s.description) + '">' +
    '<label>URL slug</label><input type="text" id="seo-slug" value="' + esc(s.slug) + '"></div>';
  $('seo-title').addEventListener('input', function () { current.seo.title = this.value; });
  $('seo-desc').addEventListener('input', function () { current.seo.description = this.value; });
  $('seo-slug').addEventListener('input', function () { current.seo.slug = this.value; });
}

function renderCards() {
  var wrap = $('cards'); wrap.innerHTML = '';
  current.sections.forEach(function (_, i) {
    var card = document.createElement('div'); card.className = 'card'; card.id = 'card-' + i;
    wrap.appendChild(card); renderCard(i);
  });
}

function renderCard(i) {
  var sec = current.sections[i];
  var card = $('card-' + i);
  var unflagged = detectUnflaggedStats(sec.body);
  var warn = unflagged.length
    ? '<div class="warn">⚠ Possible unflagged number(s): ' + esc(unflagged.join(', ')) +
      '. If this is a health stat, replace it with a cited figure or a ⟦VERIFY…⟧ placeholder.</div>'
    : '';
  card.innerHTML =
    '<h3>' + esc(sec.heading) + ' <span class="lvl">H' + esc(sec.level) + '</span></h3>' +
    '<div class="preview" id="prev-' + i + '">' + renderBody(sec.body) + '</div>' +
    warn +
    '<textarea id="body-' + i + '">' + esc(sec.body) + '</textarea>' +
    '<div class="refine">' +
      '<input type="text" id="fb-' + i + '" placeholder="Tell AI how to change this section…">' +
      '<button class="ai" id="refine-' + i + '">Refine</button>' +
    '</div>' +
    '<p class="msg" id="msg-' + i + '"></p>';
  $('body-' + i).addEventListener('input', function () {
    sec.body = this.value;
    $('prev-' + i).innerHTML = renderBody(sec.body);
  });
  $('refine-' + i).addEventListener('click', function () { refineCard(i); });
}

function cardMsg(i, text, err) { var m = $('msg-' + i); if (m) { m.textContent = text; m.className = 'msg' + (err ? ' err' : ''); } }

function refineCard(i) {
  var fb = ($('fb-' + i).value || '').trim();
  if (!fb) { cardMsg(i, 'Type a change first.', true); return; }
  cardMsg(i, 'Refining…');
  api('refine', { city: currentCity, section: current.sections[i], feedback: fb }).then(function (res) {
    if (res.error === 'unauthorized') { localStorage.removeItem('ccs_pass'); showGate('Passcode incorrect — try again.'); return; }
    if (res.error === 'daily_cap') { cardMsg(i, 'Daily limit reached — try tomorrow.', true); return; }
    if (!res.ok || !res.section) { cardMsg(i, "Couldn't refine — try again.", true); return; }
    current.sections[i] = res.section; renderCard(i); cardMsg(i, 'Refined ✓');
  });
}

function unresolvedCount() {
  var n = 0;
  current.sections.forEach(function (s) { n += detectStatFlags(s.body).length; });
  if (current.seo) {
    n += detectStatFlags(current.seo.title).length;
    n += detectStatFlags(current.seo.description).length;
    n += detectStatFlags(current.seo.slug).length;
  }
  return n;
}

function saveAll() {
  if (!current) { status('Generate a city first.', true); return; }
  var pending = unresolvedCount();
  if (pending > 0) { status('Resolve ' + pending + ' amber stat flag(s) before saving.', true); return; }
  if (!window.confirm("Save all copy for '" + esc(current.resolvedCity) + "' to the tracking sheet?")) return;
  status('Saving…');
  api('save', { city: current.resolvedCity, state: current.state, gen: current }).then(function (res) {
    if (res.error === 'unauthorized') { localStorage.removeItem('ccs_pass'); showGate('Passcode incorrect — try again.'); return; }
    if (res.error === 'unresolved_stats') { status('Save blocked — unresolved ⟦VERIFY⟧ stat flags remain.', true); return; }
    if (res.error === 'frozen_fact_missing') { status('Save blocked — a required detail (e.g. ₹997 / 89 parameters / a package name) was edited out. Restore it and Save again.', true); return; }
    if (!res.ok) { status("Couldn't save — try again.", true); return; }
    status('✓ Saved to sheet.');
  });
}

function init() {
  populateCities();
  $('unlock').addEventListener('click', unlock);
  $('generate').addEventListener('click', generate);
  $('saveall').addEventListener('click', saveAll);
  if (localStorage.getItem('ccs_pass')) showApp(); else showGate();
}
document.addEventListener('DOMContentLoaded', init);
