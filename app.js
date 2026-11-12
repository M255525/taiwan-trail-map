/* ================= 台灣自然步道地圖：介面 ================= */
(function(){
'use strict';
var $ = function(id){ return document.getElementById(id); };
var PREF_KEY = 'taiwanTrailPrefs', SET_KEY = 'taiwanTrailSettings', SEEN_KEY = 'taiwanTrailSeenWarning', SEC_KEY = 'taiwanTrailSetOpen';

function lsGet(k, d){ try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e){ return d; } }
function lsSet(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (e){} }
function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]; }); }
function nowMonth(){ return new Date().getMonth() + 1; }
function deg(v){ return Math.round(v) + '°C'; }
function km(v){ return (v < 1 ? Math.round(v * 1000) + ' 公尺' : v + ' 公里'); }

var set = Object.assign({month:'now', labels:true, layer:true, level:'all', motion:'auto', theme:'auto', play:1100}, lsGet(SET_KEY, {}));
var pref = lsGet(PREF_KEY, {});
var st = {month:set.month === 'last' && pref.month ? pref.month : nowMonth(), region:TM.regionById[pref.region] ? pref.region : 'all', spot:TM.spotById[pref.spot] ? pref.spot : null,
  layer:set.layer !== false, lv:set.level === 'last' ? (pref.lv || 0) : +set.level || 0};
if (st.spot) st.region = TM.spotById[st.spot].r;
function save(){ lsSet(PREF_KEY, {month:st.month, region:st.region, spot:st.spot, lv:st.lv}); }
function reduceOn(){ return set.motion === 'reduce' || (set.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches); }
function applyTheme(){ if (set.theme === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', set.theme); }
applyTheme();

function scoreChip(s, extra){ var x = TM.SCORES[s]; return '<span class="schip s' + s + '" title="' + esc(x.tip) + '">' + '●●●●●'.slice(0, s) + '<em>' + '●●●●●'.slice(s) + '</em> ' + x.name + (extra || '') + '</span>'; }
function lvChip(lv){ var L = TM.LEVELS[lv]; return '<span class="lvchip lv' + lv + '" title="' + esc(L.tip) + '">' + L.name + '</span>'; }
function wxChips(c){ return c.wx.map(function(k){ var w = TM.WXTYPES[k]; return '<span class="wx" title="' + esc(w.tip) + '">' + w.icon + ' ' + w.name + '</span>'; }).join(''); }
function hlNow(p, m){ return p.hl.filter(function(h){ return h.months[m]; }); }
function spotsInScope(noLv){ return TM.SPOTS.filter(function(p){ return (st.region === 'all' || p.r === st.region) && (noLv || !st.lv || p.lv === st.lv); }); }

/* ---------- 選擇器與月份軸 ---------- */
function fillSelectors(){
  $('selRegion').innerHTML = '<option value="all">全台灣</option>' + TM.REGIONS.map(function(r){ return '<option value="' + r.id + '">' + r.name + '｜' + r.sub + '</option>'; }).join('');
  $('selRegion').value = st.region;
  $('selSpot').innerHTML = '<option value="">' + (st.region === 'all' ? '選一條步道…' : '整個' + TM.regionById[st.region].name) + '</option>' +
    spotsInScope(true).map(function(p){ return '<option value="' + p.id + '">' + p.name + '</option>'; }).join('');
  $('selSpot').value = st.spot || '';
  $('lvRow').innerHTML = '<button type="button" data-lv="0" class="' + (st.lv ? '' : 'on') + '">全部</button>' + [1, 2, 3, 4].map(function(l){ return '<button type="button" data-lv="' + l + '" class="lv' + l + (st.lv === l ? ' on' : '') + '" title="' + esc(TM.LEVELS[l].tip) + '">' + TM.LEVELS[l].name + '</button>'; }).join('');
}
function renderAxis(){
  var sp = spotsInScope(), cnt = [], i;
  for (i = 1; i <= 12; i++) cnt.push(sp.filter(function(p){ return TM.climate(p, i).score >= 4; }).length);
  var max = Math.max(1, Math.max.apply(null, cnt));
  $('axBars').innerHTML = cnt.map(function(n, k){
    var m = k + 1;
    return '<button type="button" class="axc' + (m === st.month ? ' on' : '') + '" data-m="' + m + '" title="' + TM.MON[k] + '：' + n + ' 條步道適合走"><b>' + n + '</b><i style="height:' + Math.round(n / max * 30 + 2) + 'px"></i><span>' + m + '<small>月</small></span></button>';
  }).join('');
}

/* ---------- 天空：依月份 ---------- */
function skyFor(m){
  var s = [[190, 216, 232], [246, 241, 228]];
  if (m >= 6 && m <= 9) s = [[150, 200, 232], [242, 244, 230]];
  else if (m >= 10 || m <= 2) s = [[200, 212, 222], [246, 238, 224]];
  return s;
}

/* ---------- 清單 ---------- */
function spotCard(p){
  var c = TM.climate(p, st.month), h = hlNow(p, st.month).filter(function(x){ return x.season; });
  return '<button type="button" class="scard" data-spot="' + p.id + '"><b>' + TM.TYPES[p.type].icon + ' ' + esc(p.name) + '</b>' + scoreChip(c.score) +
    '<small>' + lvChip(p.lv) + ' ' + km(p.len) + '・' + esc(TM.SHAPES[p.shape]) + '・海拔約 ' + p.lo.toLocaleString() + '～' + p.hi.toLocaleString() + ' m｜白天約 ' + deg(c.th) + (c.why.length ? '｜' + c.why.join('、') : '') +
    (h.length ? '<br>' + h.map(function(x){ return x[1] + ' ' + esc(x[2]); }).join('　') : '') + (p.status ? '<br><span class="stw">⚠ ' + esc(p.status) + '</span>' : '') + '</small></button>';
}
function yearStrip(p){
  var cells = '';
  for (var m = 1; m <= 12; m++){ var c = TM.climate(p, m); cells += '<button type="button" class="yc s' + c.score + (m === st.month ? ' on' : '') + '" data-m="' + m + '" title="' + m + '月：' + TM.SCORES[c.score].name + '，白天約 ' + deg(c.th) + (c.hl.length ? '，' + c.hl.map(function(x){ return x[2]; }).join('、') : '') + '"><span>' + m + '</span><em>' + (c.hl.length ? c.hl[0][1] : Math.round(c.th) + '°') + '</em></button>'; }
  return '<div class="ystrip" aria-label="全年健行指數">' + cells + '</div>';
}
function profile(p){
  // 示意的高度剖面：起點→最高點（穿越型再下到另一端），只畫形狀，不是實測
  var W = 300, H = 54, pts = [], n = 24, thru = p.shape === 'thru', out = p.shape === 'out' || p.shape === 'multi';
  for (var i = 0; i <= n; i++){
    var t = i / n, u = thru ? 1 - Math.abs(t * 2 - 1) : out ? t : Math.sin(t * Math.PI) ;
    var e = p.lo + (p.hi - p.lo) * (u * u * (3 - 2 * u)) + Math.sin(i * 1.7 + p.lo) * (p.hi - p.lo) * .04;
    pts.push([8 + t * (W - 16), H - 8 - (e - p.lo) / Math.max(1, p.hi - p.lo) * (H - 20)]);
  }
  var d = 'M' + pts.map(function(q){ return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L');
  return '<figure class="prof"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + ' L' + (W - 8) + ' ' + (H - 4) + ' L8 ' + (H - 4) + ' Z" class="pf"/><path d="' + d + '" class="pl"/></svg>' +
    '<figcaption><span>' + p.lo.toLocaleString() + ' m</span><span>' + (thru ? '最高約 ' : '') + p.hi.toLocaleString() + ' m' + (thru ? '' : '') + '</span>' + (thru ? '<span>另一端</span>' : '') + '</figcaption></figure>';
}
function render(opts){
  opts = opts || {};
  var m = st.month, sp = st.spot ? TM.spotById[st.spot] : null;
  $('monBig').textContent = m + '月';
  $('monSub').textContent = m >= 3 && m <= 5 ? '春' : m >= 6 && m <= 8 ? '夏' : m >= 9 && m <= 11 ? '秋' : '冬';
  renderAxis();
  var sky = skyFor(m), stage = $('stage');
  stage.style.setProperty('--sky1', 'rgb(' + sky[0].join(',') + ')'); stage.style.setProperty('--sky2', 'rgb(' + sky[1].join(',') + ')');
  $('btnLayer').classList.toggle('on', st.layer);
  $('legendTemp').hidden = !st.layer;
  document.querySelectorAll('#lvRow button').forEach(function(b){ b.classList.toggle('on', +b.dataset.lv === st.lv); });
  var place = $('place'), list = $('list'), scope = spotsInScope();
  var good = scope.filter(function(p){ return TM.climate(p, m).score >= 4; }).length;
  if (sp){
    var c = TM.climate(sp, m), h = hlNow(sp, m), gear = TM.gear(sp, c);
    place.innerHTML = '<h2>' + esc(sp.name) + '<small>' + esc(sp.city) + '</small></h2>' +
      (sp.status ? '<div class="status">⚠ ' + esc(sp.status) + '</div>' : '') +
      '<div class="meta">' + scoreChip(c.score, '（' + m + '月）') + lvChip(sp.lv) + '<span>' + TM.TYPES[sp.type].icon + ' ' + TM.TYPES[sp.type].name + '</span><span>' + esc(TM.SHAPES[sp.shape]) + '</span></div>' +
      '<div class="temps"><div><small>長度</small><b>' + km(sp.len) + '</b><i>' + esc(sp.time) + '</i></div><div><small>白天約</small><b>' + deg(c.th) + '</b><i>步道中段</i></div><div><small>山頂清晨約</small><b>' + deg(c.ttop) + '</b><i>海拔 ' + sp.hi.toLocaleString() + ' m</i></div></div>' +
      profile(sp) +
      (c.wx.length ? '<div class="wxrow">' + wxChips(c) + '</div>' : '') +
      yearStrip(sp) +
      (h.length ? '<ul class="hl">' + h.map(function(x){ return '<li>' + x[1] + ' ' + esc(x[2]) + '</li>'; }).join('') + '</ul>' : '') +
      '<p>' + esc(sp.note) + '</p>' +
      '<div class="gear"><b>🎒 ' + m + '月建議帶：</b>' + gear.map(function(g){ return '<span>' + esc(g) + '</span>'; }).join('') + '</div>' +
      '<details class="tips"' + (innerWidth > 760 ? ' open' : '') + '><summary>📌 這條步道要注意</summary><ul>' + sp.tips.map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details>' +
      '<dl class="facts"><dt>管理</dt><dd>' + esc(sp.mgr) + '</dd><dt>申請</dt><dd>' + esc(sp.permit) + '</dd>' + (sp.fee ? '<dt>門票</dt><dd>' + esc(sp.fee) + '</dd>' : '') + '<dt>開放</dt><dd>出發前請看管理單位公告（颱風、地震後常暫停開放）</dd></dl>';
    $('sum').innerHTML = '<span>' + m + '月・' + esc(TM.SCORES[c.score].tip) + '</span>';
    list.className = 'mini';
    list.innerHTML = '<div class="lgrp">同區的其他步道</div>' + TM.SPOTS.filter(function(p){ return p.r === sp.r && p.id !== sp.id; }).map(spotCard).join('');
  } else {
    var r = st.region === 'all' ? null : TM.regionById[st.region];
    var best = scope.slice().sort(function(a, b){ var x = TM.climate(a, m), y = TM.climate(b, m); return y.score - x.score || y.hl.length - x.hl.length; })[0];
    place.innerHTML = '<h2>' + (r ? r.name : '全台灣') + '<small>' + (r ? r.sub + '・' : '') + scope.length + ' 條步道' + (st.lv ? '（' + TM.LEVELS[st.lv].name + '）' : '') + '</small></h2>' +
      '<p>' + (!scope.length ? '這個地區沒有這個難度的步道，換個難度看看。' : m + '月' + (good ? '有 <b>' + good + '</b> 條步道適合走，最推薦：<button type="button" class="lnk" data-spot="' + best.id + '">' + esc(best.name) + '</button>。' : '沒有特別舒服的步道，要多留意氣溫與天氣。')) +
      (st.layer ? '地圖顏色是估算的白天氣溫：綠色最舒服、藍紫色很冷、黃到紅色炎熱。' : '') + '</p>';
    $('sum').innerHTML = '<span>' + m + '月・' + (r ? r.name : '全台灣') + '</span><b>' + good + '</b><span>條步道適合（指數 4 以上）</span>';
    list.className = '';
    var sorted = scope.slice().sort(function(a, b){ var x = TM.climate(a, m), y = TM.climate(b, m); return y.score - x.score || y.hl.length - x.hl.length || Math.abs(x.th - 20) - Math.abs(y.th - 20); }), html = '', last = '';
    sorted.forEach(function(p){
      var s = TM.climate(p, m).score, g = s >= 4 ? '🥾 這個月正適合' : s === 3 ? '🌤 可以，但看天氣' : '⚠ 這個月要注意';
      if (g !== last){ html += '<div class="lgrp">' + g + '</div>'; last = g; }
      html += spotCard(p);
    });
    list.innerHTML = html;
  }
  if (window.TrailScene && TrailScene.ready){
    TrailScene.setMonth(m); TrailScene.setLevel(st.lv); TrailScene.selectSpot(st.spot); TrailScene.setLayer(st.layer);
    TrailScene.setHorizon(sky[1].map(function(v){ return v / 255; }));
    if (opts.fly){
      if (sp) TrailScene.focusSpot(sp.id);
      else if (st.region !== 'all' && scope.length) TrailScene.focusRegion(scope.map(function(p){ return p.id; }));
      else TrailScene.overview();
    }
  }
  save();
}

/* ---------- 動作 ---------- */
function setMonth(m){ st.month = ((m - 1) % 12 + 12) % 12 + 1; render(); }
function selectSpot(id){ if (id && innerWidth <= 760 && $('panel').classList.contains('min')) setSheet(false); st.spot = id || null; if (st.spot) st.region = TM.spotById[st.spot].r; fillSelectors(); render({fly:true}); }
function selectRegion(r){ st.region = r; st.spot = null; fillSelectors(); render({fly:true}); }
function setLevel(lv){ st.lv = +lv || 0; if (st.spot && st.lv && TM.spotById[st.spot].lv !== st.lv) st.spot = null; fillSelectors(); render(); }
function setLayer(on){ st.layer = !!on; render(); }

var lastFocus = null;
function openModal(id){ lastFocus = document.activeElement; $(id).classList.add('show'); $(id).querySelector('.x').focus(); }
function closeModal(el){
  el.classList.remove('show');
  if (el.id === 'about') lsSet(SEEN_KEY, 1);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
function buildEtiquette(){
  $('etqBody').innerHTML = TM.ETIQUETTE.map(function(e){
    return '<section><h3>' + e.icon + ' ' + esc(e.title) + '</h3><ul>' + e.items.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>';
  }).join('');
  $('glossBody').innerHTML = TM.GLOSSARY.map(function(g){ return '<div><b>' + esc(g[0]) + '</b><br>' + esc(g[1]) + '</div>'; }).join('');
  $('wxBody').innerHTML = Object.keys(TM.WXTYPES).map(function(k){ var w = TM.WXTYPES[k]; return '<div><b>' + w.icon + ' ' + w.name + '</b><br>' + esc(w.tip) + '</div>'; }).join('');
  $('lvBody').innerHTML = [1, 2, 3, 4].map(function(l){ return '<div><b>' + lvChip(l) + '</b><br>' + esc(TM.LEVELS[l].tip) + '</div>'; }).join('');
  $('lgScore').innerHTML = [5, 4, 3, 2, 1].map(function(s){ return '<span><i style="background:' + TM.SCORES[s].c + '"></i>' + TM.SCORES[s].name + '</span>'; }).join('');
}

/* ---------- 常用設定（收合式） ---------- */
function fillSettings(){
  $('setMonth').value = set.month; $('setLevel').value = String(set.level); $('setLayer').checked = set.layer !== false; $('setLabels').checked = !!set.labels; $('setMotion').value = set.motion; $('setTheme').value = set.theme; $('setPlay').value = String(set.play);
  var txt = function(id){ var s = $(id); return s.options[s.selectedIndex] ? s.options[s.selectedIndex].text : ''; };
  $('sv-month').textContent = txt('setMonth'); $('sv-level').textContent = txt('setLevel'); $('sv-layer').textContent = set.layer !== false ? '開' : '關'; $('sv-labels').textContent = set.labels ? '顯示' : '隱藏';
  $('sv-motion').textContent = txt('setMotion'); $('sv-play').textContent = txt('setPlay').replace(/（.*/, ''); $('sv-theme').textContent = txt('setTheme');
  var open = lsGet(SEC_KEY, []);
  document.querySelectorAll('.set-sec').forEach(function(d){ d.open = open.indexOf(d.dataset.sec) >= 0; });
}
function saveSettings(){
  set = {month:$('setMonth').value, level:$('setLevel').value, layer:$('setLayer').checked, labels:$('setLabels').checked, motion:$('setMotion').value, theme:$('setTheme').value, play:+$('setPlay').value};
  lsSet(SET_KEY, set); applyTheme();
  if (window.TrailScene && TrailScene.ready){ TrailScene.setLabels(set.labels); TrailScene.setReduce(reduceOn()); }
  if (playT){ stopPlay(); startPlay(); }
  fillSettings();
}
function saveSecs(){ lsSet(SEC_KEY, [].map.call(document.querySelectorAll('.set-sec[open]'), function(d){ return d.dataset.sec; })); }

/* ---------- 事件 ---------- */
function bind(){
  $('axBars').addEventListener('click', function(e){ var b = e.target.closest('.axc'); if (b){ stopPlay(); setMonth(+b.dataset.m); } });
  $('btnNow').addEventListener('click', function(){ stopPlay(); setMonth(nowMonth()); });
  $('btnLayer').addEventListener('click', function(){ setLayer(!st.layer); });
  $('lvRow').addEventListener('click', function(e){ var b = e.target.closest('[data-lv]'); if (b) setLevel(b.dataset.lv); });
  $('selRegion').addEventListener('change', function(){ selectRegion(this.value); });
  $('selSpot').addEventListener('change', function(){ if (this.value) selectSpot(this.value); else selectRegion(st.region); });
  $('list').addEventListener('click', function(e){ var c = e.target.closest('.scard'); if (c) selectSpot(c.dataset.spot); });
  $('place').addEventListener('click', function(e){
    var y = e.target.closest('[data-m]'); if (y){ stopPlay(); setMonth(+y.dataset.m); return; }
    var s = e.target.closest('[data-spot]'); if (s) selectSpot(s.dataset.spot);
  });
  $('btnAll').addEventListener('click', function(){ st.region = 'all'; st.spot = null; fillSelectors(); render({fly:true}); });
  $('btnAbout').addEventListener('click', function(){ openModal('about'); });
  ['btnEtq', 'btnEtq2', 'btnEtq3'].forEach(function(id){ $(id).addEventListener('click', function(){ if (id === 'btnEtq3') closeModal($('about')); openModal('etq'); }); });
  $('btnSet').addEventListener('click', function(){ fillSettings(); openModal('settings'); });
  $('settings').addEventListener('change', saveSettings);
  document.querySelectorAll('.set-sec').forEach(function(d){ d.addEventListener('toggle', saveSecs); });
  $('setOpenAll').addEventListener('click', function(){ document.querySelectorAll('.set-sec').forEach(function(d){ d.open = true; }); saveSecs(); });
  $('setCloseAll').addEventListener('click', function(){ document.querySelectorAll('.set-sec').forEach(function(d){ d.open = false; }); saveSecs(); });
  function openAbout(creator){
    if ($('settings').classList.contains('show')) closeModal($('settings'));
    openModal('about'); if (creator) $('creatorBox').scrollIntoView({block:'nearest'});
  }
  $('btnCreator').addEventListener('click', function(){ openAbout(true); });
  document.querySelectorAll('[data-open-about]').forEach(function(b){ b.addEventListener('click', function(){ openAbout(b.dataset.openAbout === 'creator'); }); });
  document.querySelectorAll('[data-open-etq]').forEach(function(b){ b.addEventListener('click', function(){ closeModal($('settings')); openModal('etq'); }); });
  $('sheetBtn').addEventListener('click', function(){ setSheet(!$('panel').classList.contains('min')); });
  document.querySelectorAll('.modal').forEach(function(m){
    m.addEventListener('click', function(e){ if (e.target === m || e.target.closest('[data-close]')) closeModal(m); });
  });
  document.addEventListener('keydown', function(e){
    var open = document.querySelector('.modal.show');
    if (e.key === 'Escape' && open){ closeModal(open); return; }
    if (open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight'){ stopPlay(); setMonth(st.month + 1); }
    if (e.key === 'ArrowLeft'){ stopPlay(); setMonth(st.month - 1); }
    if (/^[0-4]$/.test(e.key)) setLevel(+e.key);
  });
  $('play').addEventListener('click', function(){ if (playT) stopPlay(); else startPlay(); });
}
function setSheet(min){
  $('panel').classList.toggle('min', min); document.body.classList.toggle('sheet-min', min); $('sheetBtn').textContent = min ? '展開清單' : '收合';
  if (window.TrailScene) TrailScene.resize();
}
var playT = 0, played = 0;
function startPlay(){
  played = 0; $('play').classList.add('on'); $('play').textContent = '❚❚';
  playT = setInterval(function(){ if (++played > 12){ stopPlay(); return; } setMonth(st.month + 1); }, set.play || 1100);
}
function stopPlay(){ if (!playT) return; clearInterval(playT); playT = 0; $('play').classList.remove('on'); $('play').textContent = '▶'; }

/* ---------- 啟動 ---------- */
fillSelectors(); buildEtiquette(); bind(); if (innerWidth <= 760) setSheet(true); render();
TrailScene.onPickSpot = function(id){ selectSpot(id); };
function firstVisit(){ if (!lsGet(SEEN_KEY, 0)) openModal('about'); }
TrailScene.init({host:$('stage'), labels:$('labels'), reduce:reduceOn(), month:st.month, level:st.lv, layer:st.layer}).then(function(){
  TrailScene.setLabels(set.labels);
  render({fly:true});
  setTimeout(function(){ $('loading').classList.add('hide'); firstVisit(); }, 250);
}).catch(function(err){
  console.error(err);
  $('loadMsg').textContent = '3D 地圖載入失敗（可能是網路無法連到繪圖元件）';
  $('loadSub').textContent = '步道清單與健行指數仍可使用，點畫面任一處繼續。';
  $('loading').addEventListener('click', function(){ $('loading').classList.add('hide'); firstVisit(); }, {once:true});
});

window.__trail = {state:st, setMonth:setMonth, selectSpot:selectSpot, selectRegion:selectRegion, setLevel:setLevel, setLayer:setLayer, TM:TM, scene:TrailScene};
})();
