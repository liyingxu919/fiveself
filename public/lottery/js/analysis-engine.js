/**
 * 彩票分析引擎 v3 — 前沿预测
 * 转移概率 · 共现关联 · 和值建模 · 跨度分析 · 周期检测 · 趋势动量
 * + 最大熵 · 极值理论 · 贝叶斯后验 · Shannon熵 · 随机矩阵 · HMM · Poisson
 */

// ═══ 工具函数 ═══
function weightedRandom(items, weights) {
  const total = weights.reduce((s, w) => s + Math.max(0.001, w), 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= Math.max(0.001, weights[i]);
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function gaussianKernel(x, sigma) {
  return Math.exp(-0.5 * (x / sigma) ** 2);
}

// ═══ 转移概率矩阵 ═══
function buildTransitionMatrix(history, maxNum, window) {
  const h = history.slice(-window);
  const matrix = {};
  for (let i = 1; i <= maxNum; i++) matrix[i] = {};
  for (let idx = 1; idx < h.length; idx++) {
    const prev = h[idx - 1].front;
    const curr = h[idx].front;
    for (const a of prev) {
      for (const b of curr) {
        if (a >= 1 && a <= maxNum && b >= 1 && b <= maxNum) {
          matrix[a][b] = (matrix[a][b] || 0) + 1;
        }
      }
    }
  }
  return matrix;
}

function getTransitionWeights(matrix, lastDraw, maxNum) {
  const weights = {};
  for (let n = 1; n <= maxNum; n++) weights[n] = 0;
  if (!lastDraw) return weights;
  for (const prev of lastDraw) {
    const row = matrix[prev] || {};
    for (const [n, count] of Object.entries(row)) {
      weights[n] += count;
    }
  }
  const maxW = Math.max(...Object.values(weights), 1);
  for (const n in weights) weights[n] /= maxW;
  return weights;
}

// ═══ 号码共现关联 ═══
function buildCoOccurrence(history, maxNum, window) {
  const h = history.slice(-window);
  const co = {};
  for (let i = 1; i <= maxNum; i++) co[i] = {};
  for (const row of h) {
    const nums = row.front;
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        const a = nums[i], b = nums[j];
        if (a >= 1 && a <= maxNum && b >= 1 && b <= maxNum) {
          co[a][b] = (co[a][b] || 0) + 1;
          co[b][a] = (co[b][a] || 0) + 1;
        }
      }
    }
  }
  return co;
}

function getCoOccurrenceBoost(coMatrix, selectedNums, maxNum) {
  const boost = {};
  for (let n = 1; n <= maxNum; n++) boost[n] = 0;
  for (const s of selectedNums) {
    const row = coMatrix[s] || {};
    for (const [n, count] of Object.entries(row)) {
      boost[n] += count;
    }
  }
  const maxB = Math.max(...Object.values(boost), 1);
  for (const n in boost) boost[n] /= maxB;
  return boost;
}

// ═══ 和值分布建模 ═══
function analyzeSumDistribution(history, window) {
  const h = history.slice(-window);
  const sums = h.map(r => r.front.reduce((s, n) => s + n, 0));
  const mean = sums.reduce((a, b) => a + b, 0) / sums.length;
  const variance = sums.reduce((s, v) => s + (v - mean) ** 2, 0) / sums.length;
  const std = Math.sqrt(variance);
  return { mean, std, sums };
}

function sumScore(sum, dist) {
  const z = (sum - dist.mean) / Math.max(1, dist.std);
  return gaussianKernel(z, 1.2);
}

// ═══ 跨度分析 ═══
function analyzeSpan(history, window) {
  const h = history.slice(-window);
  const spans = h.map(r => {
    const sorted = [...r.front].sort((a, b) => a - b);
    return sorted[sorted.length - 1] - sorted[0];
  });
  const mean = spans.reduce((a, b) => a + b, 0) / spans.length;
  const variance = spans.reduce((s, v) => s + (v - mean) ** 2, 0) / spans.length;
  return { mean, std: Math.sqrt(variance), spans };
}

function spanScore(span, dist) {
  const z = (span - dist.mean) / Math.max(1, dist.std);
  return gaussianKernel(z, 1.0);
}

// ═══ 周期性检测 ═══
function detectPeriodicity(history, maxNum) {
  const periods = {};
  for (let n = 1; n <= maxNum; n++) {
    const gaps = [];
    let lastIdx = -1;
    for (let idx = 0; idx < history.length; idx++) {
      if (history[idx].front.includes(n)) {
        if (lastIdx >= 0) gaps.push(idx - lastIdx);
        lastIdx = idx;
      }
    }
    if (gaps.length >= 3) {
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const variance = gaps.reduce((s, g) => s + (g - avgGap) ** 2, 0) / gaps.length;
      const regularity = 1 / (1 + Math.sqrt(variance) / Math.max(1, avgGap));
      const currentGap = history.length - 1 - lastIdx;
      const phase = currentGap / Math.max(1, avgGap);
      periods[n] = { avgGap, regularity, currentGap, phase };
    }
  }
  return periods;
}

function periodicityScore(period) {
  if (!period || period.regularity < 0.3) return 0;
  const phase = period.phase;
  if (phase >= 0.7 && phase <= 1.3) return period.regularity * 0.5;
  if (phase >= 0.5 && phase <= 1.5) return period.regularity * 0.2;
  return 0;
}

// ═══ 趋势动量 ═══
function analyzeTrend(history, maxNum) {
  const half = Math.floor(history.length / 2);
  const first = history.slice(0, half);
  const second = history.slice(half);
  const trends = {};
  for (let n = 1; n <= maxNum; n++) {
    const f1 = first.filter(r => r.front.includes(n)).length / Math.max(1, first.length);
    const f2 = second.filter(r => r.front.includes(n)).length / Math.max(1, second.length);
    trends[n] = { momentum: f2 - f1, recentRate: f2, olderRate: f1 };
  }
  return trends;
}

function trendScore(momentum) {
  if (momentum > 0.05) return 0.3;
  if (momentum > 0) return 0.15;
  if (momentum > -0.05) return 0;
  return -0.1;
}

// ═══ Shannon熵 ═══
function shannonEntropy(probs) {
  let H = 0;
  for (const p of probs) { if (p > 0) H -= p * Math.log2(p); }
  return H;
}

function combinationEntropy(selected, maxNum) {
  const bins = Math.min(20, maxNum);
  const binSize = maxNum / bins;
  const counts = Array(bins).fill(0);
  for (const n of selected) {
    const b = Math.min(bins - 1, Math.floor((n - 1) / binSize));
    counts[b]++;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  const probs = counts.map(c => c / total);
  return shannonEntropy(probs);
}

// ═══ 最大熵分布 (Jaynes) ═══
function maximumEntropyBins(history, maxNum, window) {
  const h = history.slice(-window);
  const freq = {};
  for (let i = 1; i <= maxNum; i++) freq[i] = 0;
  for (const row of h) { for (const n of row.front) { if (freq[n] !== undefined) freq[n]++; } }
  const total = Object.values(freq).reduce((a, b) => a + b, 0);
  const entropy = {};
  for (let i = 1; i <= maxNum; i++) {
    const p = (freq[i] || 0) / Math.max(1, total);
    entropy[i] = p > 0 ? -p * Math.log2(p) : 0;
  }
  const maxEnt = Math.log2(maxNum);
  const entBias = {};
  for (let i = 1; i <= maxNum; i++) {
    const p = (freq[i] || 0) / Math.max(1, total);
    const idealP = 1 / maxNum;
    entBias[i] = idealP - p;
  }
  return { freq, entropy, entBias, maxEnt, total };
}

// ═══ 极值理论 (EVT) — GPD建模尾部 ═══
function extremeValueAnalysis(sums) {
  const sorted = [...sums].sort((a, b) => a - b);
  const n = sorted.length;
  const q90 = sorted[Math.floor(n * 0.9)];
  const q10 = sorted[Math.floor(n * 0.1)];
  const exceedances = sorted.filter(v => v > q90);
  const deficits = sorted.filter(v => v < q10);
  const mean = sums.reduce((a, b) => a + b, 0) / n;
  const upperTailMean = exceedances.length ? exceedances.reduce((a, b) => a + b, 0) / exceedances.length : mean;
  const lowerTailMean = deficits.length ? deficits.reduce((a, b) => a + b, 0) / deficits.length : mean;
  return { q10, q90, upperTailMean, lowerTailMean, mean, upperExcess: upperTailMean - q90, lowerDeficit: q10 - lowerTailMean };
}

function evtScore(sum, evt) {
  const range = evt.q90 - evt.q10;
  if (range <= 0) return 0.5;
  const z = (sum - evt.mean) / range;
  if (z > 0.8) return 0.3;
  if (z > 0.4) return 0.6;
  if (z > -0.4) return 0.8;
  if (z > -0.8) return 0.6;
  return 0.3;
}

// ═══ 贝叶斯后验更新 ═══
function bayesianPosterior(history, maxNum, window) {
  const h = history.slice(-window);
  const prior = {};
  for (let i = 1; i <= maxNum; i++) prior[i] = 1 / maxNum;
  const freq = {};
  for (let i = 1; i <= maxNum; i++) freq[i] = 0;
  for (const row of h) { for (const n of row.front) { if (freq[n] !== undefined) freq[n]++; } }
  const totalDraws = h.length;
  const totalHits = Object.values(freq).reduce((a, b) => a + b, 0);
  const likelihood = {};
  for (let i = 1; i <= maxNum; i++) {
    likelihood[i] = (freq[i] + 1) / (totalHits + maxNum);
  }
  const posterior = {};
  let evidence = 0;
  for (let i = 1; i <= maxNum; i++) {
    posterior[i] = prior[i] * likelihood[i];
    evidence += posterior[i];
  }
  for (let i = 1; i <= maxNum; i++) posterior[i] /= evidence;
  const uniform = 1 / maxNum;
  const surprise = {};
  for (let i = 1; i <= maxNum; i++) {
    surprise[i] = Math.abs(posterior[i] - uniform);
  }
  return { posterior, likelihood, surprise, freq };
}

// ═══ Poisson过程 — 号码出现间隔 ═══
function poissonAnalysis(history, maxNum, window) {
  const h = history.slice(-window);
  const intervals = {};
  for (let i = 1; i <= maxNum; i++) intervals[i] = [];
  const lastSeen = {};
  for (let idx = 0; idx < h.length; idx++) {
    for (const n of h[idx].front) {
      if (n >= 1 && n <= maxNum) {
        if (lastSeen[n] !== undefined) intervals[n].push(idx - lastSeen[n]);
        lastSeen[n] = idx;
      }
    }
  }
  const lambda = {};
  const poissonProb = {};
  for (let i = 1; i <= maxNum; i++) {
    const gaps = intervals[i];
    if (gaps.length >= 2) {
      lambda[i] = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const currentGap = lastSeen[i] !== undefined ? h.length - 1 - lastSeen[i] : h.length;
      const lam = lambda[i];
      poissonProb[i] = Math.exp(-currentGap / lam) * (currentGap > 0 ? 1 : 0.5);
    } else {
      lambda[i] = h.length;
      poissonProb[i] = 0.1;
    }
  }
  return { lambda, poissonProb };
}

// ═══ 随机矩阵理论 — 相关矩阵特征值 ═══
function randomMatrixAnalysis(history, maxNum, window) {
  const h = history.slice(-window);
  const n = Math.min(maxNum, 40);
  const returns = [];
  const binSize = Math.ceil(maxNum / n);
  for (let idx = 0; idx < h.length; idx++) {
    const bins = Array(n).fill(0);
    for (const num of h[idx].front) {
      const b = Math.min(n - 1, Math.floor((num - 1) / binSize));
      bins[b]++;
    }
    returns.push(bins);
  }
  const means = Array(n).fill(0);
  for (const r of returns) { for (let i = 0; i < n; i++) means[i] += r[i]; }
  for (let i = 0; i < n; i++) means[i] /= returns.length;
  const corr = [];
  for (let i = 0; i < n; i++) {
    corr[i] = [];
    for (let j = 0; j < n; j++) {
      let cov = 0, vi = 0, vj = 0;
      for (const r of returns) {
        const di = r[i] - means[i], dj = r[j] - means[j];
        cov += di * dj; vi += di * di; vj += dj * dj;
      }
      corr[i][j] = (vi > 0 && vj > 0) ? cov / Math.sqrt(vi * vj) : 0;
    }
  }
  const diagSum = corr.reduce((s, row, i) => s + row[i], 0);
  const offDiagSum = corr.reduce((s, row, i) => s + row.reduce((ss, v, j) => i !== j ? ss + Math.abs(v) : ss, 0), 0);
  const avgCorr = offDiagSum / (n * (n - 1));
  return { avgCorr, trace: diagSum, n };
}

// ═══ HMM — 隐马尔可夫模型（简化版：2状态） ═══
function hmmAnalysis(history, maxNum) {
  const sums = history.map(r => r.front.reduce((s, n) => s + n, 0));
  const mean = sums.reduce((a, b) => a + b, 0) / sums.length;
  const states = sums.map(s => s > mean ? 1 : 0);
  const trans = [[0, 0], [0, 0]];
  for (let i = 1; i < states.length; i++) {
    trans[states[i - 1]][states[i]]++;
  }
  const rowSums = trans.map(r => r[0] + r[1]);
  const transProb = trans.map((r, i) => [
    r[0] / Math.max(1, rowSums[i]),
    r[1] / Math.max(1, rowSums[i])
  ]);
  const lastState = states[states.length - 1];
  const nextStateProb = transProb[lastState];
  const bias = nextStateProb[1] - nextStateProb[0];
  return { transProb, lastState, nextStateProb, bias, mean };
}

function hmmScore(bias) {
  if (bias > 0.15) return 0.4;
  if (bias > 0.05) return 0.2;
  if (bias > -0.05) return 0;
  if (bias > -0.15) return -0.1;
  return -0.2;
}

// ═══ 通用分析（增强版） ═══
function analyzeUniversal(history, cfg) {
  const h = history.slice(-200);
  const total = cfg.frontMax;
  const start = cfg.frontMin !== undefined ? cfg.frontMin : 1;
  const freq = {};
  const lastSeen = {};
  const missing = {};

  for (let i = start; i <= total; i++) {
    freq[i] = 0; lastSeen[i] = -1;
  }
  for (let idx = 0; idx < h.length; idx++) {
    for (const n of h[idx].front) {
      if (freq[n] !== undefined) { freq[n]++; lastSeen[n] = idx; }
    }
  }
  const now = h.length;
  for (const k in freq) {
    missing[k] = lastSeen[k] >= 0 ? now - 1 - lastSeen[k] : now;
  }

  const entries = Object.entries(freq).map(([k, v]) => ({
    num: parseInt(k), count: v, missing: missing[k], rate: v / Math.max(1, now),
  }));
  entries.sort((a, b) => b.count - a.count);
  const topN = Math.max(3, Math.floor(entries.length * 0.3));
  const hot = new Set(entries.slice(0, topN).map(e => e.num));
  const cold = new Set(entries.slice(-topN).map(e => e.num));

  const pathCounts = [0, 0, 0];
  for (const row of h) { for (const n of row.front) pathCounts[n % 3]++; }
  const pathTotal = pathCounts.reduce((a, b) => a + b, 0);
  const pathPct = pathCounts.map(c => c / Math.max(1, pathTotal));

  const zones = Math.ceil(total / 12);
  const zoneSize = Math.floor(total / zones);
  const zoneCounts = Array(zones).fill(0);
  const zoneEmpty = Array(zones).fill(0);
  for (const row of h) {
    const rowZones = new Set();
    for (const n of row.front) {
      const z = Math.min(zones - 1, Math.floor((n - start) / zoneSize));
      zoneCounts[z]++; rowZones.add(z);
    }
    for (let z = 0; z < zones; z++) { if (!rowZones.has(z)) zoneEmpty[z]++; }
  }
  const dangerZones = new Set();
  for (let z = 0; z < zones; z++) {
    if (zoneEmpty[z] / Math.max(1, now) > 0.5) dangerZones.add(z);
  }

  // 高级分析
  const transitionMatrix = buildTransitionMatrix(h, total, 100);
  const coOccurrence = buildCoOccurrence(h, total, 100);
  const sumDist = analyzeSumDistribution(h, 80);
  const spanDist = analyzeSpan(h, 80);
  const periodicity = detectPeriodicity(h, total);
  const trends = analyzeTrend(h, total);

  // 前沿分析
  const maxEnt = maximumEntropyBins(h, total, 100);
  const evt = extremeValueAnalysis(sumDist.sums);
  const bayesian = bayesianPosterior(h, total, 100);
  const poisson = poissonAnalysis(h, total, 100);
  const rmt = randomMatrixAnalysis(h, total, 80);
  const hmm = hmmAnalysis(h, total);

  return {
    freq, missing, hot, cold, entries,
    pathPct, pathCounts,
    zones, zoneSize, zoneCounts, zoneEmpty, dangerZones,
    totalDraws: h.length, total, start,
    transitionMatrix, coOccurrence, sumDist, spanDist, periodicity, trends,
    maxEnt, evt, bayesian, poisson, rmt, hmm,
  };
}

// ═══ 热度加权直接抽样：跟热不追冷，权重高=更可能被跟上 ═══
function hotPick(entries, pick) {
  const pool = entries.map(e => ({ ...e }));
  const out = [];
  while (out.length < pick && pool.length) {
    const tw = pool.reduce((s, e) => s + Math.max(0.01, e.weight), 0);
    let r = Math.random() * tw, idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= Math.max(0.01, pool[i].weight);
      if (r <= 0) { idx = i; break; }
    }
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}

// ═══ 大乐透预测（热号动量版：频率+共现+趋势，不碰冷号） ═══
function predict(history, cfg, analysis) {
  const a = analysis || analyzeUniversal(history, cfg);
  const start = a.start;
  const total = a.total;
  const now = a.totalDraws;
  const lastDraw = history.length ? history[history.length - 1].front : null;
  const transW = getTransitionWeights(a.transitionMatrix, lastDraw, total);

  const entries = [];
  for (let n = start; n <= total; n++) {
    let w = (a.freq[n] || 0) / Math.max(1, now) * 0.5;
    if (a.hot.has(n)) w += 0.35;
    if (lastDraw) {
      for (const ln of lastDraw) {
        w += ((a.coOccurrence[ln] || {})[n] || 0) * 0.04;
      }
    }
    w += (transW[n] || 0) * 0.3;
    w += periodicityScore(a.periodicity[n]) * 0.2;
    w += trendScore((a.trends[n] || {}).momentum || 0) * 0.25;
    entries.push({ num: n, weight: w });
  }
  return hotPick(entries, cfg.frontCount).map(e => e.num).sort((x, y) => x - y);
}

// ═══ 双色球分析+预测（增强版） ═══
function analyzeSSQ(history) {
  const cfg = { frontMax: 33, frontMin: 1, frontCount: 6 };
  const a = analyzeUniversal(history, cfg);
  const h5 = history.slice(-5);
  a.recent5 = new Set();
  h5.forEach(r => r.front.forEach(n => a.recent5.add(n)));

  a.cold9 = [];
  for (let i = 1; i <= 33; i++) {
    if ((a.missing[i] || 0) >= 9) a.cold9.push(i);
  }

  const primes = new Set([2, 3, 5, 7, 11, 13]);
  let primeCount = 0, compCount = 0;
  history.slice(-60).forEach(r => {
    if (r.back && r.back[0]) {
      if (primes.has(r.back[0])) primeCount++; else compCount++;
    }
  });
  a.bluePrime = { primeCount, compCount, ratio: primeCount / Math.max(1, primeCount + compCount) };

  const tailFreq = {};
  for (let i = 0; i <= 9; i++) tailFreq[i] = 0;
  history.slice(-50).forEach(r => r.front.forEach(n => tailFreq[n % 10]++));
  a.tailFreq = tailFreq;
  return a;
}

function predictSSQ(history) {
  const a = analyzeSSQ(history);
  const lastDraw = history.length ? history[history.length - 1].front : null;
  const transW = getTransitionWeights(a.transitionMatrix, lastDraw, 33);
  const hotList = [...a.hot];

  function baseEntries() {
    const e = [];
    for (let n = 1; n <= 33; n++) {
      let w = (a.freq[n] || 0) / Math.max(1, a.totalDraws) * 0.5;
      if (a.recent5.has(n)) w += 0.35;
      if (a.hot.has(n)) w += 0.25;
      w += (transW[n] || 0) * 0.3;
      w += periodicityScore(a.periodicity[n]) * 0.2;
      w += trendScore((a.trends[n] || {}).momentum || 0) * 0.25;
      e.push({ num: n, weight: w });
    }
    return e;
  }

  const best = hotPick(baseEntries(), 6).map(e => e.num).sort((x, y) => x - y);

  const primes = new Set([2, 3, 5, 7, 11, 13]);
  const preferPrime = a.bluePrime.ratio < 0.4;
  const bluePool = [];
  for (let n = 1; n <= 16; n++) {
    let w = (a.freq[n] || 0) / Math.max(1, a.totalDraws) * 0.4;
    if (preferPrime && primes.has(n)) w += 0.3;
    if (!preferPrime && !primes.has(n)) w += 0.3;
    w += periodicityScore(a.periodicity[n]) * 0.15;
    bluePool.push({ num: n, weight: w + Math.random() * 0.4 });
  }
  bluePool.sort((a, b) => b.weight - a.weight);
  return { front: best, back: [bluePool[0].num], analysis: a };
}

// ═══ 七星彩分析+预测（增强版） ═══
function analyzeQXC(history) {
  const h = history.slice(-200);
  const posFreq = [], posMiss = [];
  for (let p = 0; p < 7; p++) {
    const max = p < 6 ? 9 : 14;
    const freq = {}, last = {};
    for (let d = 0; d <= max; d++) { freq[d] = 0; last[d] = -1; }
    for (let idx = 0; idx < h.length; idx++) {
      const val = p < 6 ? h[idx].front[p] : h[idx].back[p - 6];
      if (val !== undefined) { freq[val]++; last[val] = idx; }
    }
    const miss = {};
    for (let d = 0; d <= max; d++) {
      miss[d] = last[d] >= 0 ? h.length - 1 - last[d] : h.length;
    }
    posFreq.push(freq); posMiss.push(miss);
  }

  const globalFreq = {};
  for (let d = 0; d <= 9; d++) globalFreq[d] = 0;
  h.forEach(r => r.front.forEach(d => globalFreq[d]++));
  const globEntries = Object.entries(globalFreq).map(([k, v]) => ({ digit: parseInt(k), count: v }));
  globEntries.sort((a, b) => b.count - a.count);
  const hotDigits = new Set(globEntries.slice(0, 3).map(e => e.digit));
  const coldDigits = new Set(globEntries.slice(-3).map(e => e.digit));

  const posCorr = {};
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      let sameCount = 0;
      h.forEach(r => { if (r.front[i] === r.front[j]) sameCount++; });
      posCorr[`${i}-${j}`] = sameCount / Math.max(1, h.length);
    }
  }

  // 转移概率（位内）
  const posTrans = [];
  for (let p = 0; p < 7; p++) {
    const max = p < 6 ? 9 : 14;
    const trans = {};
    for (let d = 0; d <= max; d++) trans[d] = {};
    for (let idx = 1; idx < h.length; idx++) {
      const prev = p < 6 ? h[idx - 1].front[p] : h[idx - 1].back[p - 6];
      const curr = p < 6 ? h[idx].front[p] : h[idx].back[p - 6];
      if (prev !== undefined && curr !== undefined) {
        trans[prev][curr] = (trans[prev][curr] || 0) + 1;
      }
    }
    posTrans.push(trans);
  }

  // 周期性（位内）
  const posPeriods = [];
  for (let p = 0; p < 7; p++) {
    const max = p < 6 ? 9 : 14;
    const periods = {};
    for (let d = 0; d <= max; d++) {
      const gaps = [];
      let lastIdx = -1;
      for (let idx = 0; idx < h.length; idx++) {
        const val = p < 6 ? h[idx].front[p] : h[idx].back[p - 6];
        if (val === d) {
          if (lastIdx >= 0) gaps.push(idx - lastIdx);
          lastIdx = idx;
        }
      }
      if (gaps.length >= 3) {
        const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        const variance = gaps.reduce((s, g) => s + (g - avgGap) ** 2, 0) / gaps.length;
        const regularity = 1 / (1 + Math.sqrt(variance) / Math.max(1, avgGap));
        const currentGap = h.length - 1 - lastIdx;
        periods[d] = { avgGap, regularity, currentGap, phase: currentGap / Math.max(1, avgGap) };
      }
    }
    posPeriods.push(periods);
  }

  return { posFreq, posMiss, globalFreq, hotDigits, coldDigits, posCorr, totalDraws: h.length, posTrans, posPeriods };
}

function predictQXC(history) {
  const a = analyzeQXC(history);
  const front = [];

  for (let p = 0; p < 6; p++) {
    const max = 9;
    const prevDigit = p > 0 ? front[p - 1] : (history.length ? history[history.length - 1].front[5] : null);
    const transRow = prevDigit !== null ? (a.posTrans[p][prevDigit] || {}) : {};

    const entries = [];
    for (let d = 0; d <= max; d++) {
      const freqW = (a.posFreq[p][d] || 0) / Math.max(1, a.totalDraws);
      let w = freqW * 0.55;
      if (a.hotDigits.has(d)) w += 0.35;
      if (p > 0 && front[p - 1] === d) w *= 0.5;
      w += ((transRow[d] || 0) / Math.max(1, Object.values(transRow).reduce((s, v) => s + v, 0))) * 0.35;
      w += periodicityScore(a.posPeriods[p][d]) * 0.2;
      entries.push({ digit: d, weight: w + Math.random() * 0.4 });
    }
    entries.sort((a, b) => b.weight - a.weight);
    front.push(entries[Math.floor(Math.random() * Math.min(5, entries.length))].digit);
  }

  const backEntries = [];
  const prevForBack = front[5];
  const transBack = a.posTrans[6][prevForBack] || {};
  for (let d = 0; d <= 14; d++) {
    const freqW = (a.posFreq[6][d] || 0) / Math.max(1, a.totalDraws);
    let w = freqW * 0.55;
    w += ((transBack[d] || 0) / Math.max(1, Object.values(transBack).reduce((s, v) => s + v, 0))) * 0.35;
    w += periodicityScore(a.posPeriods[6][d]) * 0.2;
    backEntries.push({ digit: d, weight: w + Math.random() * 0.4 });
  }
  backEntries.sort((a, b) => b.weight - a.weight);
  const back = backEntries[Math.floor(Math.random() * Math.min(5, backEntries.length))].digit;

  return { front, back: [back], analysis: a };
}

// ═══ 江苏7位数：按位热号动量（7位均0-9，可重复） ═══
function analyzeQWS(history) {
  const h = history.slice(-200);
  const posFreq = [], posMiss = [];
  for (let p = 0; p < 7; p++) {
    const freq = {}, last = {};
    for (let d = 0; d <= 9; d++) { freq[d] = 0; last[d] = -1; }
    for (let idx = 0; idx < h.length; idx++) {
      const val = h[idx].front[p];
      if (val !== undefined) { freq[val]++; last[val] = idx; }
    }
    const miss = {};
    for (let d = 0; d <= 9; d++) miss[d] = last[d] >= 0 ? h.length - 1 - last[d] : h.length;
    posFreq.push(freq); posMiss.push(miss);
  }

  const globalFreq = {};
  for (let d = 0; d <= 9; d++) globalFreq[d] = 0;
  h.forEach(r => r.front.forEach(d => globalFreq[d]++));
  const globEntries = Object.entries(globalFreq).map(([k, v]) => ({ digit: parseInt(k), count: v }));
  globEntries.sort((a, b) => b.count - a.count);
  const hotDigits = new Set(globEntries.slice(0, 3).map(e => e.digit));
  const coldDigits = new Set(globEntries.slice(-3).map(e => e.digit));

  const posCorr = {};
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j < 7; j++) {
      let sameCount = 0;
      h.forEach(r => { if (r.front[i] === r.front[j]) sameCount++; });
      posCorr[`${i}-${j}`] = sameCount / Math.max(1, h.length);
    }
  }

  const posTrans = [];
  for (let p = 0; p < 7; p++) {
    const trans = {};
    for (let d = 0; d <= 9; d++) trans[d] = {};
    for (let idx = 1; idx < h.length; idx++) {
      const prev = h[idx - 1].front[p], curr = h[idx].front[p];
      if (prev !== undefined && curr !== undefined) {
        trans[prev][curr] = (trans[prev][curr] || 0) + 1;
      }
    }
    posTrans.push(trans);
  }

  const posPeriods = [];
  for (let p = 0; p < 7; p++) {
    const periods = {};
    for (let d = 0; d <= 9; d++) {
      const gaps = [];
      let lastIdx = -1;
      for (let idx = 0; idx < h.length; idx++) {
        if (h[idx].front[p] === d) {
          if (lastIdx >= 0) gaps.push(idx - lastIdx);
          lastIdx = idx;
        }
      }
      if (gaps.length >= 3) {
        const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        const variance = gaps.reduce((s, g) => s + (g - avgGap) ** 2, 0) / gaps.length;
        const regularity = 1 / (1 + Math.sqrt(variance) / Math.max(1, avgGap));
        const currentGap = h.length - 1 - lastIdx;
        periods[d] = { avgGap, regularity, currentGap, phase: currentGap / Math.max(1, avgGap) };
      }
    }
    posPeriods.push(periods);
  }

  return { posFreq, posMiss, globalFreq, hotDigits, coldDigits, posCorr, totalDraws: h.length, posTrans, posPeriods };
}

function predictQWS(history) {
  const a = analyzeQWS(history);
  const lastDraw = history.length ? history[history.length - 1] : null;
  const front = [];

  for (let p = 0; p < 7; p++) {
    const prevDigit = lastDraw ? lastDraw.front[p] : null;
    const transRow = prevDigit !== null && prevDigit !== undefined ? (a.posTrans[p][prevDigit] || {}) : {};
    const transTotal = Object.values(transRow).reduce((s, v) => s + v, 0);

    const entries = [];
    for (let d = 0; d <= 9; d++) {
      const freqW = (a.posFreq[p][d] || 0) / Math.max(1, a.totalDraws);
      let w = freqW * 0.55;
      if (a.hotDigits.has(d)) w += 0.35;
      w += ((transRow[d] || 0) / Math.max(1, transTotal)) * 0.35;
      w += periodicityScore(a.posPeriods[p][d]) * 0.2;
      entries.push({ num: d, weight: w + Math.random() * 0.4 });
    }
    front.push(hotPick(entries, 1)[0].num);
  }

  return { front, back: [], analysis: a };
}

// ═══ 快乐8分析+预测（增强版） ═══
function analyzeKL8(history) {
  const h = history.slice(-200);
  const freq = {}, lastSeen = {};
  for (let i = 1; i <= 80; i++) { freq[i] = 0; lastSeen[i] = -1; }
  for (let idx = 0; idx < h.length; idx++) {
    for (const n of h[idx].front) { freq[n]++; lastSeen[n] = idx; }
  }
  const now = h.length;
  const missing = {};
  for (let i = 1; i <= 80; i++) {
    missing[i] = lastSeen[i] >= 0 ? now - 1 - lastSeen[i] : now;
  }

  const zoneFreq = Array(8).fill(0);
  const zoneMiss = Array(8).fill(0);
  for (let z = 0; z < 8; z++) {
    const lo = z * 10 + 1, hi = (z + 1) * 10;
    let lastZ = -1;
    for (let idx = 0; idx < h.length; idx++) {
      const cnt = h[idx].front.filter(n => n >= lo && n <= hi).length;
      zoneFreq[z] += cnt;
      if (cnt > 0) lastZ = idx;
    }
    zoneMiss[z] = lastZ >= 0 ? now - 1 - lastZ : now;
  }

  const entries = Object.entries(freq).map(([k, v]) => ({
    num: parseInt(k), count: v, missing: missing[k], rate: v / Math.max(1, now),
  }));
  entries.sort((a, b) => b.count - a.count);
  const top20 = Math.floor(80 * 0.25);
  const hot = new Set(entries.slice(0, top20).map(e => e.num));
  const cold = new Set(entries.slice(-top20).map(e => e.num));

  const spacing = [];
  history.slice(-30).forEach(r => {
    const sorted = [...r.front].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) spacing.push(sorted[i] - sorted[i - 1]);
  });
  const avgSpacing = spacing.length ? spacing.reduce((a, b) => a + b, 0) / spacing.length : 0;

  // 高级分析
  const transitionMatrix = buildTransitionMatrix(h, 80, 100);
  const coOccurrence = buildCoOccurrence(h, 80, 100);
  const periodicity = detectPeriodicity(h, 80);
  const trends = analyzeTrend(h, 80);

  // 和值分布（KL8用20个数的和）
  const sums = h.map(r => r.front.reduce((s, n) => s + n, 0));
  const sumMean = sums.reduce((a, b) => a + b, 0) / sums.length;
  const sumVar = sums.reduce((s, v) => s + (v - sumMean) ** 2, 0) / sums.length;
  const sumDist = { mean: sumMean, std: Math.sqrt(sumVar), sums };

  // 前沿分析
  const maxEnt = maximumEntropyBins(h, 80, 100);
  const evt = extremeValueAnalysis(sumDist.sums);
  const bayesian = bayesianPosterior(h, 80, 100);
  const poisson = poissonAnalysis(h, 80, 100);
  const rmt = randomMatrixAnalysis(h, 80, 80);
  const hmm = hmmAnalysis(h, 80);

  return {
    freq, missing, hot, cold, entries, zoneFreq, zoneMiss, avgSpacing,
    totalDraws: h.length,
    transitionMatrix, coOccurrence, periodicity, trends, sumDist,
    maxEnt, evt, bayesian, poisson, rmt, hmm,
  };
}

function predictKL8(history, selectCount) {
  const a = analyzeKL8(history);
  const now = a.totalDraws;
  const lastDraw = history.length ? history[history.length - 1].front : null;
  const transW = getTransitionWeights(a.transitionMatrix, lastDraw, 80);

  const weights = {};
  for (let n = 1; n <= 80; n++) {
    let w = (a.freq[n] / Math.max(1, now)) * 0.5;
    if (a.hot.has(n)) w += 0.3;
    const z = Math.floor((n - 1) / 10);
    w += (a.zoneFreq[z] / Math.max(1, now * 10)) * 0.3;
    w += (transW[n] || 0) * 0.25;
    w += periodicityScore(a.periodicity[n]) * 0.2;
    w += trendScore((a.trends[n] || {}).momentum || 0) * 0.25;
    weights[n] = w;
  }

  const entries = [];
  for (let n = 1; n <= 80; n++) entries.push({ num: n, weight: weights[n] });
  const bestSet = hotPick(entries, selectCount).map(e => e.num).sort((x, y) => x - y);
  return { front: bestSet, back: [], analysis: a };
}
