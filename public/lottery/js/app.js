/**
 * 彩票助手 - 主逻辑
 */

// ═══ 彩票配置（前端版） ═══
const TYPES = {
  dlt: {
    name: '超级大乐透', short: '大乐透', icon: '🏆',
    frontName: '前区', backName: '后区',
    frontCount: 5, frontMax: 35, frontMin: 1,
    backCount: 2, backMax: 12, backMin: 1,
    drawDays: [1, 3, 6],
  },
  ssq: {
    name: '双色球', short: '双色球', icon: '🔴',
    frontName: '红球', backName: '蓝球',
    frontCount: 6, frontMax: 33, frontMin: 1,
    backCount: 1, backMax: 16, backMin: 1,
    drawDays: [0, 2, 4],
  },
  qxc: {
    name: '七星彩', short: '七星彩', icon: '⭐',
    frontName: '前六位', backName: '第七位',
    frontCount: 6, frontMax: 9, frontMin: 0,
    backCount: 1, backMax: 14, backMin: 0,
    drawDays: [0, 2, 5],
  },
  qws: {
    name: '7位数', short: '7位数', icon: '💎',
    frontName: '号码', backName: null,
    frontCount: 7, frontMax: 9, frontMin: 0,
    backCount: 0, backMax: 0, backMin: 0,
    drawDays: [0, 2, 4, 5], // 江苏体彩7位数：每周二、四、五、日开奖
    maxSeq: 212,
  },
  kl8: {
    name: '快乐8', short: '快乐8', icon: '🎰',
    frontName: '开奖号', backName: null,
    frontCount: 20, frontMax: 80, frontMin: 1,
    backCount: 0, backMax: 0, backMin: 0,
    drawDays: [0, 1, 2, 3, 4, 5, 6],
    selectModes: [8, 9, 10],
  },
};

const KL8_PRIZE = {
  10: { 10: '一等奖·浮动', 9: '二等奖·8000', 8: '三等奖·800', 7: '四等奖·80', 6: '五等奖·8', 5: '六等奖·3', 0: '选十中零·2' },
  9: { 9: '一等奖·浮动', 8: '二等奖·2000', 7: '三等奖·100', 6: '四等奖·20', 5: '五等奖·5', 0: '选九中零·2' },
  8: { 8: '一等奖·浮动', 7: '二等奖·800', 6: '三等奖·88', 5: '四等奖·10', 4: '五等奖·3', 0: '选八中零·2' },
};

const PRIZE_TABLES = {
  dlt: [[5,2,'一等奖'],[5,1,'二等奖'],[5,0,'三等奖'],[4,2,'四等奖'],[4,1,'五等奖'],[3,2,'六等奖'],[4,0,'七等奖'],[3,1,'八等奖'],[2,2,'八等奖'],[3,0,'九等奖'],[1,2,'九等奖'],[2,1,'九等奖'],[0,2,'九等奖']],
  ssq: [[6,1,'一等奖'],[6,0,'二等奖'],[5,1,'三等奖'],[5,0,'四等奖'],[4,1,'四等奖'],[4,0,'五等奖'],[3,1,'五等奖'],[2,1,'六等奖'],[1,1,'六等奖'],[0,1,'六等奖']],
  qxc: [[7,0,'一等奖'],[6,0,'二等奖'],[5,0,'三等奖'],[4,0,'四等奖'],[3,0,'五等奖'],[2,0,'六等奖'],[1,0,'七等奖']],
};

// 江苏7位数：同位置连续相同位数兑奖（官方规则）
const QWS_PRIZE = { 7: '特等奖', 6: '一等奖', 5: '二等奖', 4: '三等奖', 3: '四等奖', 2: '五等奖' };

// ═══ State ═══
let currentType = 'dlt';
let history = [];
let currentSets = [];
let genCounts = {};
let kl8SelectMode = 10;
let kl8ManualSelected = new Set();

// Storage version - bump to clear stale cached data
const STORAGE_VER = 3;
if (localStorage.getItem('lottery2_ver') !== String(STORAGE_VER)) {
  ['dlt','ssq','qxc','qws','kl8'].forEach(t => {
    localStorage.removeItem('lottery2_' + t + '_history');
    localStorage.removeItem('lottery2_' + t + '_saved');
  });
  localStorage.setItem('lottery2_ver', String(STORAGE_VER));
}

function cfg() { return TYPES[currentType]; }
function storageKey(k) { return 'lottery2_' + currentType + '_' + k; }

// ═══ Storage ═══
function loadHistory() {
  try {
    const d = JSON.parse(localStorage.getItem(storageKey('history')) || '[]');
    if (d.length) return d;
  } catch (e) {}
  return [];
}
function saveHistory(h) { localStorage.setItem(storageKey('history'), JSON.stringify(h)); }

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(storageKey('saved')) || '[]'); } catch (e) { return []; }
}
function saveSaved(d) { localStorage.setItem(storageKey('saved'), JSON.stringify(d)); }

// ═══ API ═══
async function fetchLotteryData(type) {
  try {
    const r = await fetch('/api/lottery-proxy?type=' + type, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    return await r.json();
  } catch (e) {
    console.error('Fetch error:', e);
    return [];
  }
}

async function refreshData() {
  const statusEl = document.getElementById('lastUpdate');
  statusEl.textContent = '更新中…';
  showToast('正在联网更新…');

  const reqType = currentType;
  const data = await fetchLotteryData(reqType);
  if (reqType !== currentType) return;
  if (data.length) {
    const exist = new Set(history.map(h => h.issue));
    const news = data.filter(h => !exist.has(h.issue));
    if (news.length) {
      history = [...history, ...news].sort((a, b) => {
        const ai = parseInt(a.issue.replace(/\D/g, '')) || 0;
        const bi = parseInt(b.issue.replace(/\D/g, '')) || 0;
        return ai - bi;
      }).slice(-200);
      saveHistory(history);
      renderHistoryTable();
      statusEl.textContent = '已同步至' + history[history.length - 1].issue + '期';
      statusEl.style.color = 'var(--green)';
      updateHeader();
      checkAllSaved();
      showToast('已更新至' + history[history.length - 1].issue + '期');
      return;
    }
  }
  statusEl.textContent = '共' + history.length + '期·已是最新';
  statusEl.style.color = 'var(--dim)';
  updateHeader();
}

// ═══ Next Draw ═══
function getNextDrawInfo() {
  const c = cfg();
  if (!history.length) return { issue: '?', date: '?', weekday: '?' };
  const last = history[history.length - 1];
  const rawIssue = last.issue.replace(/\D/g, '');

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dw = today.getDay();
  const drawDays = c.drawDays.sort((a, b) => a - b);
  let addDays = 7;
  for (const dd of drawDays) {
    const diff = (dd - dw + 7) % 7;
    if (diff >= 0 && diff < addDays) addDays = diff;
  }
  if (addDays > 6) addDays = 1;

  const nd = new Date(today);
  nd.setDate(nd.getDate() + addDays);

  let skipped = 0;
  if (last.date) {
    const lastDate = new Date(last.date + 'T00:00:00');
    let cur = new Date(lastDate);
    cur.setDate(cur.getDate() + 1);
    while (cur < today) {
      if (drawDays.includes(cur.getDay())) skipped++;
      cur.setDate(cur.getDate() + 1);
    }
  }

  let len = rawIssue.length;
  let yDigits = len === 7 ? 4 : 2;
  let sDigits = len - yDigits;
  let year = parseInt(rawIssue.slice(0, yDigits));
  let seq = parseInt(rawIssue.slice(yDigits));
  for (let i = 0; i <= skipped; i++) {
    seq++;
    if (seq > (c.maxSeq || 180)) { seq = 1; year++; }
  }
  const nextIssue = len === 7
    ? String(year) + String(seq).padStart(sDigits, '0')
    : String(year).padStart(yDigits, '0') + String(seq).padStart(sDigits, '0');

  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][nd.getDay()];
  const localDate = nd.getFullYear() + '-' + String(nd.getMonth() + 1).padStart(2, '0') + '-' + String(nd.getDate()).padStart(2, '0');

  return { issue: nextIssue, date: localDate, weekday: wd };
}

function updateHeader() {
  const n = getNextDrawInfo();
  document.getElementById('nextDraw').textContent = n.issue + '期 ' + n.date;
  document.getElementById('nextDrawLabel').textContent = '→ 为 ' + n.issue + ' 期（' + n.date + ' ' + n.weekday + '）选号';
  document.getElementById('lastUpdate').textContent = '共' + history.length + '期';
}

// ═══ Number Generation ═══
function randInt(min, max) {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return min + (b[0] % (max - min + 1));
}

function generateSet() {
  const c = cfg();

  if (c.selectModes) {
    // 快乐8
    const count = kl8SelectMode;
    const result = predictKL8(history, count);
    return { front: result.front, back: [], selectMode: count, analysis: result.analysis };
  }

  // 数字型彩票
  if (currentType === 'ssq') {
    const r = predictSSQ(history);
    return { front: r.front, back: r.back, analysis: r.analysis };
  }
  if (currentType === 'qxc') {
    const r = predictQXC(history);
    return { front: r.front, back: r.back, analysis: r.analysis };
  }
  if (currentType === 'qws') {
    const r = predictQWS(history);
    return { front: r.front, back: r.back, analysis: r.analysis };
  }
  // 大乐透
  const result = predict(history, c, null);
  let b1 = randInt(1, 12), b2 = randInt(1, 11);
  if (b2 >= b1) b2++;
  return { front: result, back: [b1, b2].sort((a, b) => a - b) };
}

async function genOne() {
  const s = generateSet();
  currentSets = [s];
  if (cfg().selectModes) {
    kl8ManualSelected = new Set(s.front);
    renderKL8Grid();
  }
  await animateRoll(s);
  renderBalls(s.front, s.back);
  renderAnalysisPanel(s);
  document.getElementById('multiNotes').innerHTML = '';
  showBtns();
}

function genMulti(n) {
  const sets = [];
  for (let i = 0; i < n; i++) {
    sets.push(generateSet());
  }
  currentSets = sets;
  renderMultiNotes(sets);
  const last = sets[sets.length - 1];
  if (cfg().selectModes) {
    kl8ManualSelected = new Set(last.front);
    renderKL8Grid();
  }
  renderBalls(last.front, last.back);
  renderAnalysisPanel(last);
  showBtns();
}

function showBtns() {
  document.getElementById('btnCopyOne').style.display = 'inline-block';
  document.getElementById('btnSaveOne').style.display = 'inline-block';
}

function animateRoll(target) {
  return new Promise(resolve => {
    const start = performance.now();
    const frame = ts => {
      if (ts - start > 500) {
        renderBalls(target.front, target.back);
        resolve();
        return;
      }
      const t = generateSet();
      renderBalls(t.front, t.back, true);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// ═══ Render ═══
function renderBalls(front, back, rolling = false) {
  const container = document.getElementById('ballsRow');
  const c = cfg();
  let h = '';

  if (c.selectModes) {
    // 快乐8：显示选中的号码球
    for (const n of front) {
      h += '<div class="ball kl8' + (rolling ? ' rolling' : '') + '">' + n + '</div>';
    }
  } else if (currentType === 'qxc' || currentType === 'qws') {
    for (const n of front) {
      h += '<div class="ball qxc' + (rolling ? ' rolling' : '') + '">' + n + '</div>';
    }
    if (back.length) {
      h += '<div class="ball-divider"></div>';
      for (const n of back) {
        h += '<div class="ball qxc back">' + n + '</div>';
      }
    }
  } else {
    for (const n of front) {
      h += '<div class="ball front' + (rolling ? ' rolling' : '') + '">' + String(n).padStart(2, '0') + '</div>';
    }
    if (back.length) {
      h += '<div class="ball-divider"></div>';
      for (const n of back) {
        h += '<div class="ball back">' + String(n).padStart(2, '0') + '</div>';
      }
    }
  }
  container.innerHTML = h;
}

function renderAnalysisPanel(set) {
  const container = document.getElementById('analysisInline');
  if (!history.length) { container.style.display = 'none'; return; }
  container.style.display = 'block';

  const c = cfg();

  if (c.selectModes) {
    renderKL8Analysis(set, container);
    return;
  }
  if (currentType === 'qxc' || currentType === 'qws') {
    renderQXCAnalysis(set, container);
    return;
  }

  // 大乐透/双色球
  const a = set.analysis || (currentType === 'ssq' ? analyzeSSQ(history) : analyzeUniversal(history, c));
  const front = set.front;
  const total = c.frontMax;
  const mid = Math.floor(total / 2);

  const odd = front.filter(n => n % 2 === 1).length;
  const even = front.length - odd;
  const big = front.filter(n => n > mid).length;
  const small = front.length - big;
  const sum = front.reduce((s, n) => s + n, 0);

  const hotCount = front.filter(n => a.hot.has(n)).length;
  const coldCount = front.filter(n => a.cold.has(n)).length;
  const warmCount = front.length - hotCount - coldCount;

  // 热冷号排行
  const hotNums = [...a.hot].slice(0, 8).join(' ');
  const coldNums = [...a.cold].slice(0, 8).join(' ');

  let html = '<div style="background:rgba(200,164,90,.06);border:1px solid rgba(200,164,90,.15);border-radius:8px;padding:12px 16px">';
  html += '<div class="analysis-bar">';
  html += '<span class="tag-gold analysis-tag">奇偶 ' + odd + ':' + even + '</span>';
  html += '<span class="tag-gold analysis-tag">大小 ' + big + ':' + small + '</span>';
  html += '<span class="tag-gold analysis-tag">和值 ' + sum + '</span>';
  html += '<span class="tag-hot analysis-tag">热' + hotCount + '</span>';
  html += '<span class="tag-warm analysis-tag">温' + warmCount + '</span>';
  html += '<span class="tag-cold analysis-tag">冷' + coldCount + '</span>';
  html += '</div>';

  html += '<div class="analysis-bar" style="margin-top:6px">';
  html += '<span class="tag-gold analysis-tag">热号：' + hotNums + '</span>';
  html += '<span class="tag-cold analysis-tag">冷号：' + coldNums + '</span>';
  html += '</div>';

  // 012路
  const paths = [0, 0, 0];
  front.forEach(n => paths[n % 3]++);
  html += '<div class="analysis-bar" style="margin-top:6px">';
  html += '<span class="tag-purple analysis-tag">012路 ' + paths[0] + ':' + paths[1] + ':' + paths[2] + '</span>';

  // 区间覆盖
  const zones = a.zones || 3;
  const zs = a.zoneSize || Math.floor(total / zones);
  const zoneLabels = [];
  for (let z = 0; z < zones; z++) {
    const lo = z * zs + 1;
    const hi = (z === zones - 1) ? total : (z + 1) * zs;
    const cnt = front.filter(n => n >= lo && n <= hi).length;
    const isDanger = a.dangerZones && a.dangerZones.has(z);
    zoneLabels.push(lo + '-' + hi + ':' + cnt + (isDanger ? '⚠' : ''));
  }
  html += zoneLabels.map(z => '<span class="tag-' + (z.includes('⚠') ? 'hot' : 'green') + ' analysis-tag">' + z + '</span>').join('');
  html += '</div>';

  // 双色球专项
  if (currentType === 'ssq' && a.recent5) {
    const r5hit = front.filter(n => a.recent5.has(n)).length;
    const c9hit = a.cold9 ? front.filter(n => a.cold9.includes(n)).length : 0;
    html += '<div class="analysis-bar" style="margin-top:6px">';
    html += '<span class="tag-hot analysis-tag">5期重号命中' + r5hit + '</span>';
    html += '<span class="tag-cold analysis-tag">9期冷号' + c9hit + '个</span>';
    if (a.bluePrime) {
      html += '<span class="tag-green analysis-tag">蓝球质合比 ' + (a.bluePrime.ratio * 100).toFixed(0) + '%</span>';
    }
    html += '</div>';
  }

  html += '<div class="insight-text">近' + a.totalDraws + '期 · 热号动量加权跟号 · 频率+共现+趋势+转移 · 只追热不碰冷</div>';
  html += '</div>';
  container.innerHTML = html;
}

function renderQXCAnalysis(set, container) {
  const a = set.analysis || (currentType === 'qws' ? analyzeQWS(history) : analyzeQXC(history));
  const front = set.front;
  const back = set.back;

  let html = '<div style="background:rgba(200,164,90,.06);border:1px solid rgba(200,164,90,.15);border-radius:8px;padding:12px 16px">';

  // 按位分析
  html += '<div class="pos-analysis">';
  const labels = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];
  const allNums = [...front, ...back];
  for (let p = 0; p < 7; p++) {
    const val = allNums[p];
    const freq = a.posFreq[p][val] || 0;
    const miss = a.posMiss[p][val] || 0;
    const isHot = a.hotDigits.has(val);
    const isCold = a.coldDigits.has(val);
    const cls = isHot ? 'hot' : isCold ? 'cold' : '';
    html += '<div class="pos-card">';
    html += '<div class="pos-label">' + labels[p] + '位</div>';
    html += '<div class="pos-value" style="color:' + (cls === 'hot' ? 'var(--fire)' : cls === 'cold' ? 'var(--wood)' : 'var(--earth)') + '">' + val + '</div>';
    html += '<div class="pos-detail">频' + freq + ' 遗' + miss + '</div>';
    html += '</div>';
  }
  html += '</div>';

  // 热冷号
  html += '<div class="analysis-bar" style="margin-top:10px">';
  html += '<span class="tag-hot analysis-tag">热号：' + [...a.hotDigits].join(' ') + '</span>';
  html += '<span class="tag-cold analysis-tag">冷号：' + [...a.coldDigits].join(' ') + '</span>';
  html += '</div>';

  // 位间关联
  html += '<div class="analysis-bar" style="margin-top:6px">';
  const corrEntries = Object.entries(a.posCorr).filter(([k, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (corrEntries.length) {
    html += '<span class="tag-purple analysis-tag">位间关联：' + corrEntries.map(([k, v]) => {
      const [i, j] = k.split('-');
      return labels[i] + labels[j] + (v * 100).toFixed(0) + '%';
    }).join(' ') + '</span>';
  }
  html += '</div>';

  html += '<div class="insight-text">按位热频+转移概率+周期 · 近' + a.totalDraws + '期 · 热号动量跟号</div>';
  html += '</div>';
  container.innerHTML = html;
}

function renderKL8Analysis(set, container) {
  const a = set.analysis || analyzeKL8(history);
  const front = set.front;
  const selectMode = set.selectMode || kl8SelectMode;

  let html = '<div style="background:rgba(200,164,90,.06);border:1px solid rgba(200,164,90,.15);border-radius:8px;padding:12px 16px">';

  // 8区频率
  html += '<div class="analysis-bar">';
  for (let z = 0; z < 8; z++) {
    const lo = z * 10 + 1;
    const hi = (z + 1) * 10;
    const rate = (a.zoneFreq[z] / Math.max(1, a.totalDraws * 10) * 100).toFixed(1);
    const miss = a.zoneMiss[z];
    const cls = miss > 3 ? 'cold' : miss === 0 ? 'hot' : 'warm';
    html += '<span class="tag-' + cls + ' analysis-tag">' + lo + '-' + hi + ' ' + rate + '%</span>';
  }
  html += '</div>';

  // 热冷号
  const hotNums = [...a.hot].slice(0, 12).join(' ');
  const coldNums = [...a.cold].slice(0, 12).join(' ');
  html += '<div class="analysis-bar" style="margin-top:6px">';
  html += '<span class="tag-hot analysis-tag">热号：' + hotNums + '</span>';
  html += '<span class="tag-cold analysis-tag">冷号：' + coldNums + '</span>';
  html += '</div>';

  // 选中号码命中分析
  const hotHit = front.filter(n => a.hot.has(n)).length;
  const zones = new Set(front.map(n => Math.floor((n - 1) / 10)));
  html += '<div class="analysis-bar" style="margin-top:6px">';
  html += '<span class="tag-gold analysis-tag">选' + selectMode + ' 热号命中' + hotHit + '</span>';
  html += '<span class="tag-green analysis-tag">覆盖' + zones.size + '个区</span>';
  html += '<span class="tag-gold analysis-tag">间距' + a.avgSpacing.toFixed(1) + '</span>';
  html += '</div>';

  html += '<div class="insight-text">近' + a.totalDraws + '期 · 80选' + selectMode + ' · 热号动量加权 · 频率+分区热度+趋势跟号</div>';
  html += '</div>';
  container.innerHTML = html;
}

function renderMultiNotes(sets) {
  const c = cfg();
  const container = document.getElementById('multiNotes');
  container.innerHTML = sets.map((s, i) => {
    let numStr;
    if (c.selectModes) {
      numStr = s.front.join(' ');
    } else if (currentType === 'qxc' || currentType === 'qws') {
      const f = s.front.map(n => '<span class="mini-ball qxc">' + n + '</span>').join('');
      const b = s.back.map(n => '<span class="mini-ball qxc back">' + n + '</span>').join('');
      numStr = f + (b ? '<span style="color:#555;margin:0 4px">|</span>' + b : '');
    } else {
      const f = s.front.map(n => '<span class="mini-ball front">' + String(n).padStart(2, '0') + '</span>').join('');
      const b = s.back.map(n => '<span class="mini-ball back">' + String(n).padStart(2, '0') + '</span>').join('');
      numStr = f + (b ? '<span style="color:#555;margin:0 4px">|</span>' + b : '');
    }
    return '<div class="note-card"><div class="note-label">第' + (i + 1) + '注' + (c.selectModes ? '（选' + (s.selectMode || kl8SelectMode) + '）' : '') + '</div>' +
      '<button class="copy-btn" onclick="copySet(' + i + ')">复制</button>' +
      '<button class="save-btn-sm" onclick="saveSet(' + i + ')">保存</button>' +
      '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding-right:90px">' + numStr + '</div></div>';
  }).join('') + '<div style="text-align:center;margin-top:6px">' +
    '<button class="btn btn-copy btn-sm" onclick="copyAll()">复制全部</button>' +
    '<button class="btn btn-save btn-sm" style="margin-left:6px" onclick="saveCurrent()">保存全部</button></div>';
}

function renderHistoryTable() {
  const thead = document.getElementById('historyHead');
  const tbody = document.getElementById('historyBody');
  const c = cfg();
  const recent = history.slice(-10).reverse();

  if (c.selectModes) {
    // 快乐8历史
    thead.innerHTML = '<th>期号</th><th>日期</th><th>开奖号码（20个）</th>';
    tbody.innerHTML = recent.map(r => {
      const balls = r.front.map(n => '<span class="mini-ball front">' + n + '</span>').join('');
      return '<tr><td style="color:var(--gold);font-weight:600">' + r.issue + '期</td><td style="color:var(--dim)">' + r.date + '</td><td>' + balls + '</td></tr>';
    }).join('');
    return;
  }

  const showBack = c.backCount > 0;
  thead.innerHTML = '<th>期号</th><th>日期</th><th>' + c.frontName + '</th>' +
    (showBack ? '<th>' + c.backName + '</th>' : '');

  tbody.innerHTML = recent.map(r => {
    let fh, bh;
    if (currentType === 'qxc' || currentType === 'qws') {
      fh = r.front.map(n => '<span class="mini-ball qxc">' + n + '</span>').join('');
      bh = showBack ? '<td>' + r.back.map(n => '<span class="mini-ball qxc back">' + n + '</span>').join('') + '</td>' : '';
    } else {
      fh = r.front.map(n => '<span class="mini-ball front">' + String(n).padStart(2, '0') + '</span>').join('');
      bh = showBack ? '<td>' + r.back.map(n => '<span class="mini-ball back">' + String(n).padStart(2, '0') + '</span>').join('') + '</td>' : '';
    }
    return '<tr><td style="color:var(--gold);font-weight:600">' + r.issue + '期</td><td style="color:var(--dim)">' + r.date + '</td><td>' + fh + '</td>' + bh + '</tr>';
  }).join('');
}

function renderSavedSets() {
  const container = document.getElementById('savedSetsList');
  const saved = loadSaved();
  if (!saved.length) {
    container.innerHTML = '<div style="text-align:center;color:var(--dim);font-size:12px;padding:14px">生成号码后点击 保存，开奖后自动兑奖</div>';
    document.getElementById('btnCheckAll').style.display = 'none';
    document.getElementById('btnClear').style.display = 'none';
    return;
  }
  document.getElementById('btnCheckAll').style.display = 'inline-block';
  document.getElementById('btnClear').style.display = 'inline-block';

  const c = cfg();
  container.innerHTML = saved.map(s => {
    if (!s.status) {
      const ck = checkOne(s);
      Object.assign(s, ck);
      updateSavedOne(s);
    }

    let numStr;
    if (c.selectModes) {
      numStr = s.front.join(' ');
    } else if (currentType === 'qxc' || currentType === 'qws') {
      const f = s.front.map(n => String(n)).join(' ');
      const b = s.back.map(n => String(n)).join(' ');
      numStr = '<span style="color:var(--earth)">' + f + '</span>' + (b ? '<span style="color:#aaa"> + </span><span style="color:var(--fire)">' + b + '</span>' : '');
    } else {
      const f = s.front.map(n => String(n).padStart(2, '0')).join(' ');
      const b = s.back.map(n => String(n).padStart(2, '0')).join(' ');
      numStr = '<span style="color:var(--fire)">' + f + '</span>' + (b ? '<span style="color:#aaa"> + </span><span style="color:var(--wood)">' + b + '</span>' : '');
    }

    let badge = '', detail = '';
    if (s.status === 'pending') {
      badge = '<span class="prize-badge prize-pending">等待开奖</span>';
      detail = '<span class="match-detail">' + s.targetIssue + '期 ' + s.targetDate + '</span>';
    } else if (s.status === 'win') {
      badge = '<span class="prize-badge prize-win">' + s.prize + '</span>';
      if (c.selectModes) {
        detail = '<span class="match-detail"><span class="hit">命中' + s.hit + '个</span> | ' + s.targetIssue + '期</span>';
      } else {
        detail = '<span class="match-detail"><span class="hit">' + (currentType === 'qws' ? '连中' : '前中') + s.frontMatch + '</span>' + (s.backMatch !== undefined ? ' <span class="hit">后中' + s.backMatch + '</span>' : '') + ' | ' + s.targetIssue + '期</span>';
      }
    } else {
      badge = '<span class="prize-badge prize-lose">未中奖</span>';
      if (c.selectModes) {
        detail = '<span class="match-detail">命中<span class="miss">' + (s.hit || 0) + '</span>个 | ' + s.targetIssue + '期</span>';
      } else {
        detail = '<span class="match-detail">' + (currentType === 'qws' ? '连中' : '前中') + '<span class="miss">' + (s.frontMatch || 0) + '</span>' + (s.backMatch !== undefined ? ' 后中<span class="miss">' + s.backMatch + '</span>' : '') + ' | ' + s.targetIssue + '期</span>';
      }
    }

    return '<div class="saved-item">' +
      '<div style="font-size:11px;color:var(--dim);min-width:65px">第<strong style="color:var(--gold)">' + s.targetIssue + '</strong>期</div>' +
      '<div style="font-family:monospace;font-size:12px;letter-spacing:1px">' + numStr + '</div>' +
      badge + detail +
      '<button class="delete-btn" onclick="deleteSaved(' + s.id + ')">✕</button></div>';
  }).join('');
}

// ═══ Save & Check ═══
function saveSet(idx) {
  if (idx < 0 || idx >= currentSets.length) return;
  const s = currentSets[idx];
  const next = getNextDrawInfo();
  const saved = loadSaved();
  saved.push({
    id: Date.now() + Math.random(),
    front: [...s.front],
    back: [...s.back],
    selectMode: s.selectMode || kl8SelectMode,
    targetIssue: next.issue,
    targetDate: next.date,
  });
  saveSaved(saved);
  showToast('已保存');
  renderSavedSets();
}

function saveCurrent() {
  if (!currentSets.length) { showToast('请先生成号码'); return; }
  const next = getNextDrawInfo();
  const saved = loadSaved();
  for (const s of currentSets) {
    saved.push({
      id: Date.now() + Math.random(),
      front: [...s.front],
      back: [...s.back],
      selectMode: s.selectMode || kl8SelectMode,
      targetIssue: next.issue,
      targetDate: next.date,
    });
  }
  saveSaved(saved);
  showToast('已保存' + currentSets.length + '注');
  renderSavedSets();
}

function checkOne(s) {
  const draw = history.find(h => h.issue === s.targetIssue);
  if (!draw) return { ...s, status: 'pending' };

  const c = cfg();
  if (c.selectModes) {
    const hit = s.front.filter(n => draw.front.includes(n)).length;
    const table = KL8_PRIZE[s.selectMode] || {};
    return { ...s, status: table[hit] ? 'win' : 'lose', hit, prize: table[hit] || null };
  }

  if (currentType === 'qws') {
    let run = 0, best = 0;
    for (let i = 0; i < 7; i++) {
      if (s.front[i] === draw.front[i]) { run++; if (run > best) best = run; }
      else run = 0;
    }
    const prize = QWS_PRIZE[best] || null;
    return { ...s, status: prize ? 'win' : 'lose', frontMatch: best, prize };
  }

  const fm = s.front.filter(n => draw.front.includes(n)).length;
  const bm = s.back.filter(n => draw.back.includes(n)).length;
  const table = PRIZE_TABLES[currentType] || [];
  let prize = null;
  for (const [f, b, name] of table) {
    if (fm === f && bm === b) { prize = name; break; }
  }
  return { ...s, status: prize ? 'win' : 'lose', frontMatch: fm, backMatch: bm, prize };
}

function updateSavedOne(s) {
  const saved = loadSaved();
  const i = saved.findIndex(x => x.id === s.id);
  if (i >= 0) { saved[i] = s; saveSaved(saved); }
}

function checkAllSaved() {
  const saved = loadSaved().map(s => checkOne(s));
  saveSaved(saved);
  renderSavedSets();
  const wins = saved.filter(s => s.status === 'win');
  if (wins.length) showToast(wins.length + '注中奖！');
}

function deleteSaved(id) {
  let s = loadSaved();
  s = s.filter(x => x.id !== id);
  saveSaved(s);
  renderSavedSets();
}

function clearSaved() {
  if (!confirm('确定清空所有保存号码？')) return;
  saveSaved([]);
  renderSavedSets();
  showToast('已清空');
}

// ═══ Copy ═══
function fmtSet(s) {
  const c = cfg();
  if (c.selectModes) return s.front.join(' ');
  if (currentType === 'qxc' || currentType === 'qws') {
    const f = s.front.join('');
    const b = s.back.length ? '+' + s.back[0] : '';
    return f + b;
  }
  const f = s.front.map(n => String(n).padStart(2, '0')).join(' ');
  const b = s.back.map(n => String(n).padStart(2, '0')).join(' ');
  return b ? f + ' + ' + b : f;
}

function showToast(m) {
  const t = document.getElementById('toast');
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('show'), 1500);
}

async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); showToast('已复制'); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('已复制');
  }
}

function copyCurrent() { if (currentSets.length) copyText(fmtSet(currentSets[currentSets.length - 1])); }
function copySet(i) { if (i >= 0 && i < currentSets.length) copyText(fmtSet(currentSets[i])); }
function copyAll() {
  if (!currentSets.length) return;
  copyText(currentSets.map((s, i) => '第' + (i + 1) + '注：' + fmtSet(s)).join('\n'));
}

// ═══ KL8 Manual Select ═══
function renderKL8Grid() {
  const c = cfg();
  if (!c.selectModes) { document.getElementById('kl8Section').style.display = 'none'; return; }
  document.getElementById('kl8Section').style.display = 'block';

  const grid = document.getElementById('kl8Grid');
  const lastDraw = history.length ? history[history.length - 1] : null;
  let html = '';
  for (let n = 1; n <= 80; n++) {
    let cls = 'kl8-cell';
    if (kl8ManualSelected.has(n)) cls += ' selected';
    html += '<div class="' + cls + '" data-num="' + n + '">' + n + '</div>';
  }
  grid.innerHTML = html;

  // Update mode buttons
  document.querySelectorAll('.btn-select-mode').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.mode) === kl8SelectMode);
  });
  document.getElementById('kl8ModeLabel').textContent = '选' + kl8SelectMode;
}

function handleKL8GridClick(e) {
  const cell = e.target.closest('.kl8-cell');
  if (!cell) return;
  const n = parseInt(cell.dataset.num);
  if (kl8ManualSelected.has(n)) {
    kl8ManualSelected.delete(n);
  } else {
    if (kl8ManualSelected.size >= kl8SelectMode) {
      showToast('最多选' + kl8SelectMode + '个号码');
      return;
    }
    kl8ManualSelected.add(n);
  }
  renderKL8Grid();
}

// ═══ Tab Switching ═══
function switchTab(type) {
  currentType = type;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.lotto === type));
  history = loadHistory();
  currentSets = [];
  kl8ManualSelected.clear();
  updateHeader();
  renderBalls([], []);
  renderMultiNotes([]);
  renderSavedSets();
  renderHistoryTable();
  renderKL8Grid();
  document.getElementById('multiNotes').innerHTML = '';
  document.getElementById('analysisInline').style.display = 'none';
  document.getElementById('btnCopyOne').style.display = 'none';
  document.getElementById('btnSaveOne').style.display = 'none';
  refreshData();
}

// ═══ Keyboard ═══
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); genOne(); }
  else if (e.key === '5') genMulti(5);
  else if (e.key === '0') genMulti(10);
});

// ═══ Init ═══
function init() {
  history = loadHistory();
  document.getElementById('todayDate').textContent = new Date().toISOString().split('T')[0];
  updateHeader();
  renderBalls([], []);
  renderSavedSets();
  renderHistoryTable();
  renderKL8Grid();
  refreshData();
}

// Tab click
document.getElementById('tabs').addEventListener('click', e => {
  const tab = e.target.closest('.tab');
  if (tab) switchTab(tab.dataset.lotto);
});

// KL8 grid click
document.getElementById('kl8Grid').addEventListener('click', handleKL8GridClick);

// KL8 mode buttons
document.getElementById('kl8Modes').addEventListener('click', e => {
  const btn = e.target.closest('.btn-select-mode');
  if (!btn) return;
  kl8SelectMode = parseInt(btn.dataset.mode);
  kl8ManualSelected.clear();
  renderKL8Grid();
});

// KL8 clear selection
document.getElementById('kl8Clear').addEventListener('click', () => {
  kl8ManualSelected.clear();
  renderKL8Grid();
});

init();
