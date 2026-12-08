// Pure money + date logic. No DOM. Safe to unit test in Node.

export const LANES = {
  camera:   { en: 'Camera',   ja: '撮影',   icon: '🎥' },
  teaching: { en: 'Teaching', ja: '保育',   icon: '🧸' },
  gear:     { en: 'Gear',     ja: '機材',   icon: '🔧' },
};

export const UNITS = {
  day:  { en: 'day',  enPl: 'days',  ja: '日' },
  hour: { en: 'h',    enPl: 'h',     ja: '時間' },
  item: { en: 'item', enPl: 'items', ja: '式' },
};

export const TAX_RATE = 0.10;          // consumption tax added to fees
export const WH_RATE = 0.1021;         // withholding up to ¥1,000,000
export const WH_RATE_HIGH = 0.2042;    // withholding on the part above ¥1,000,000
export const FILING_LINE = 200000;     // side income after expenses

// ---------- dates (all stored as 'YYYY-MM-DD' strings, local time) ----------
const pad = (n) => String(n).padStart(2, '0');
export function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function today() { return ymd(new Date()); }
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function yearOf(s) { return Number(String(s).slice(0, 4)); }
export function monthOf(s) { return Number(String(s).slice(5, 7)); }

/** End of the month after the issue date (default payment terms). */
export function endOfFollowingMonth(issue) {
  const d = parseYmd(issue);
  return ymd(new Date(d.getFullYear(), d.getMonth() + 2, 0));
}

export function fmtDateJa(s) { if (!s) return ''; const d = parseYmd(s); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; }
export function fmtDateSlash(s) { return s ? s.replaceAll('-', '/') : ''; }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDateEn(s) { if (!s) return ''; const d = parseYmd(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; }
// ---------- multiple work dates ----------
export function dayDiff(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
/** All days from a to b inclusive (max 92). */
export function expandRange(a, b) {
  if (!a) return [];
  if (!b || b < a) return [a];
  const out = []; const d = parseYmd(a); const end = parseYmd(b);
  while (d <= end && out.length < 92) { out.push(ymd(d)); d.setDate(d.getDate() + 1); }
  return out;
}
/** The work dates of a job or invoice line, sorted, no repeats. */
export function datesOf(x) {
  const d = x && Array.isArray(x.dates) && x.dates.length ? x.dates : [x && x.date].filter(Boolean);
  return [...new Set(d)].sort();
}
export const isConsecutive = (ds) => ds.every((d, i) => i === 0 || dayDiff(ds[i - 1], d) === 1);
/** 2026/10/13–15 · 2026/10/30–11/02 · 2026/10/13, 10/15, 10/20 */
export function fmtDates(ds) {
  if (!ds || !ds.length) return '';
  if (ds.length === 1) return fmtDateSlash(ds[0]);
  const [y1, m1] = ds[0].split('-');
  const sameYear = ds.every((d) => d.startsWith(y1));
  const md = (d) => { const [, m, dd] = d.split('-'); return `${m}/${dd}`; };
  if (isConsecutive(ds)) {
    const last = ds[ds.length - 1]; const [y2, m2, d2] = last.split('-');
    if (y2 !== y1) return `${fmtDateSlash(ds[0])}–${fmtDateSlash(last)}`;
    return `${fmtDateSlash(ds[0])}–${m2 === m1 ? d2 : md(last)}`;
  }
  return sameYear ? `${fmtDateSlash(ds[0])}, ${ds.slice(1).map(md).join(', ')}` : ds.map(fmtDateSlash).join(', ');
}
export function fmtDate(s, lang) { return lang === 'ja' ? fmtDateJa(s) : fmtDateEn(s); }

// ---------- money ----------
export function yen(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('en-US');
}
export function num(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }

export function withholding(fees) {
  const f = Math.max(0, Math.floor(fees));
  if (f <= 1000000) return Math.floor(f * WH_RATE);
  return Math.floor(1000000 * WH_RATE + (f - 1000000) * WH_RATE_HIGH);
}

/** Days charged on an invoice line: your own number, or every day in the dates you picked. Old lines (before v1.7) = 1. */
export function lineDays(l) {
  if (!l) return 0;
  if (!(l.v >= 2)) return 1;
  if (l.days != null && l.days !== '') return Math.max(0, Number(l.days) || 0);
  return Math.max(1, datesOf(l).length);
}
/** qty × rate × days, minus the discount %. */
export function lineAmount(l) {
  const gross = (Number(l.qty) || 0) * (Number(l.rate) || 0) * lineDays(l);
  const disc = Math.min(100, Math.max(0, Number(l.discount) || 0));
  return Math.round(gross * (1 - disc / 100));
}

/** Days a job is charged for. Day-rate work: already in qty (1 × days). Items/hours rented over a period: × days. */
export function jobDays(job) {
  if (!job || !(job.v >= 2) || (job.unit || 'day') === 'day') return 1;
  if (job.days != null && job.days !== '') return Math.max(0, Number(job.days) || 0);
  return Math.max(1, datesOf(job).length);
}
/** qty × rate (× days for rentals), minus the discount %. */
export function jobFee(job) {
  const disc = Math.min(100, Math.max(0, Number(job.discount) || 0));
  return Math.round((Number(job.qty) || 0) * (Number(job.rate) || 0) * jobDays(job) * (1 - disc / 100));
}

const alive = (x) => x && !x.deleted;

/** Full breakdown for one invoice. */
export function invoiceTotals(inv, data) {
  const jobs = (inv.jobIds || []).map((id) => data.jobs.find((j) => j.id === id)).filter(alive);
  const receipts = (inv.receiptIds || []).map((id) => data.receipts.find((r) => r.id === id)).filter(alive);
  const lines = (inv.lines || []).filter((l) => l && !l.deleted);
  const lineTotal = lines.reduce((s, l) => s + lineAmount(l), 0);
  const fees = jobs.reduce((s, j) => s + jobFee(j), 0) + lineTotal;
  const tax = inv.addTax ? Math.floor(fees * TAX_RATE) : 0;
  const wh = inv.withhold ? withholding(fees) : 0;
  const reimb = receipts.reduce((s, r) => s + Math.round(Number(r.amount) || 0), 0);
  const feeTotal = fees + tax - wh;
  const total = feeTotal + reimb;
  const paid = (inv.payments || []).reduce((s, p) => s + Math.round(Number(p.amount) || 0), 0);
  return { jobs, receipts, lines, fees, tax, wh, reimb, feeTotal, total, paid, owed: Math.max(0, total - paid) };
}

/** draft | sent | overdue | partial | paid */
export function invoiceStatus(inv, data, now = today()) {
  if (inv.status === 'draft') return 'draft';
  const t = invoiceTotals(inv, data);
  if (t.paid >= t.total && t.total > 0) return 'paid';
  if (inv.status === 'paid') return 'paid';
  if (t.paid > 0) return 'partial';
  if (inv.dueDate && now > inv.dueDate) return 'overdue';
  return 'sent';
}

/** Next number for the issue year: YY + 101, 102… Legacy numbers are ignored. */
export function nextInvoiceNumber(data, issueDate) {
  const yy = String(yearOf(issueDate)).slice(2);
  const re = new RegExp(`^${yy}(\\d{3})$`);
  let max = 100;
  for (const inv of data.invoices) {
    if (!alive(inv) || inv.legacy) continue;
    const m = String(inv.number).match(re);
    if (m) max = Math.max(max, Number(m[1]));
  }
  if (max >= 999) throw new Error('Out of invoice numbers for this year');
  return `${yy}${max + 1}`;
}

/** Find which invoice (if any) a job belongs to. */
export function invoiceForJob(jobId, data) {
  return data.invoices.find((i) => alive(i) && (i.jobIds || []).includes(jobId)) || null;
}
export function invoiceForReceipt(rId, data) {
  return data.invoices.find((i) => alive(i) && (i.receiptIds || []).includes(rId)) || null;
}

/** Income from one job: its fee plus its share of any 10% tax on its invoice. */
export function jobIncome(job, data) {
  const fee = jobFee(job);
  const inv = invoiceForJob(job.id, data);
  if (!inv) return { fee, tax: 0, wh: 0, income: fee, inv: null };
  const t = invoiceTotals(inv, data);
  const share = t.fees ? fee / t.fees : 0;
  const tax = Math.round(t.tax * share), wh = Math.round(t.wh * share);
  return { fee, tax, wh, income: fee + tax, inv };
}

/**
 * Every bit of income, split per work date (a 3-day job = 3 entries of a third each).
 * Includes jobs and custom invoice lines. Counted by the day you worked.
 */
export function incomeEntries(data) {
  const out = [];
  const push = (dates, fee, tax, wh, base) => {
    const ds = dates.length ? dates : [];
    const n = ds.length || 1;
    for (const d of ds) out.push({ ...base, date: d, fee: fee / n, tax: tax / n, wh: wh / n, income: (fee + tax) / n });
  };
  for (const job of data.jobs.filter(alive)) {
    const r = jobIncome(job, data);
    push(datesOf(job), r.fee, r.tax, r.wh, { kind: 'job', item: job, inv: r.inv, lane: job.lane || 'camera', direct: !!job.direct });
  }
  for (const inv of data.invoices.filter(alive)) {
    const lines = (inv.lines || []).filter((l) => l && !l.deleted);
    if (!lines.length) continue;
    const t = invoiceTotals(inv, data);
    const client = data.clients.find((c) => c.id === inv.clientId);
    for (const l of lines) {
      const fee = lineAmount(l);
      const share = t.fees ? fee / t.fees : 0;
      const ds = datesOf(l);
      push(ds.length ? ds : [inv.issueDate].filter(Boolean), fee, t.tax * share, t.wh * share, { kind: 'line', item: l, inv, lane: l.lane || client?.lane || 'camera', direct: false });
    }
  }
  return out;
}

/** Everything earned in one month (by work date), grouped by invoice. month = 1-12 */
export function monthDetail(data, year, month) {
  const es = incomeEntries(data).filter((e) => yearOf(e.date) === year && monthOf(e.date) === month);
  const invs = new Map(); const direct = new Map(); const open = new Map(); let total = 0; const items = new Set();
  for (const e of es) {
    total += e.income; items.add(e.item);
    if (e.inv) {
      const g = invs.get(e.inv.id) || { inv: e.inv, amount: 0, jobs: [] };
      g.amount += e.income; if (!g.jobs.includes(e.item)) g.jobs.push(e.item); invs.set(e.inv.id, g);
    } else {
      const m = e.direct ? direct : open;
      const g = m.get(e.item.id) || { job: e.item, amount: 0 };
      g.amount += e.income; m.set(e.item.id, g);
    }
  }
  return { total, invoices: [...invs.values()], direct: [...direct.values()], open: [...open.values()], count: items.size };
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Year summary. Income is counted by WORK date.
 * Consumption tax you charge counts as income (you're not registered, so you keep it).
 * Withholding is spread across the invoice's jobs in proportion to their fees.
 */
export function yearSummary(data, year, settings = data.settings || {}) {
  const rate = Number(settings.setAsideRate ?? 0.15);
  const lanes = { camera: 0, teaching: 0, gear: 0 };
  const months = Array(12).fill(0);
  let income = 0, withheld = 0, taxCharged = 0, uninvoiced = 0;

  for (const e of incomeEntries(data)) {
    if (yearOf(e.date) !== year) continue;
    if (!e.inv && !e.direct) uninvoiced += e.fee;
    income += e.income; taxCharged += e.tax; withheld += e.wh;
    lanes[e.lane] = (lanes[e.lane] || 0) + e.income;
    months[monthOf(e.date) - 1] += e.income;
  }
  income = Math.round(income); taxCharged = Math.round(taxCharged); withheld = Math.round(withheld); uninvoiced = Math.round(uninvoiced);

  let expenses = 0;
  for (const r of data.receipts.filter(alive)) {
    if (r.type !== 'own' || yearOf(r.date) !== year) continue;
    expenses += Math.round(Number(r.amount) || 0);
  }
  const assetExp = assetDeduction(data, year);
  expenses += assetExp;

  const net = Math.max(0, income - expenses);
  const st = settings.taxMode === 'flat' ? null : sideTax(net, settings);
  const taxEstimate = st ? st.total : Math.round(net * rate);
  const setAside = Math.max(0, taxEstimate - withheld);
  const saved = Number((settings.savedAside || {})[year] || 0);

  let owed = 0, overdue = 0, overdueCount = 0;
  for (const inv of data.invoices.filter(alive)) {
    const st = invoiceStatus(inv, data);
    if (st === 'draft' || st === 'paid') continue;
    const t = invoiceTotals(inv, data);
    owed += t.owed;
    if (st === 'overdue') { overdue += t.owed; overdueCount++; }
  }

  return {
    year, rate, lanes, months, income, taxCharged, expenses, assetExp, net, withheld,
    taxEstimate, setAside, saved, bracket: st, effRate: st ? st.effective : rate, stillToSave: Math.max(0, setAside - saved),
    overFilingLine: net > FILING_LINE, filingGap: FILING_LINE - net,
    uninvoiced, owed, overdue, overdueCount,
  };
}

/** Line text for a job on an invoice. */
export function jobLine(job, lang) {
  const desc = job.description || job.position || '';
  const label = job.dateLabel || fmtDates(datesOf(job));
  const u = UNITS[job.unit] || UNITS.day;
  const q = Number(job.qty) || 0;
  const days = jobDays(job), disc = Number(job.discount) || 0;
  let qty = lang === 'ja' ? `${q}${u.ja}` : `${q} ${q === 1 ? u.en : u.enPl}`;
  if (days > 1) qty += lang === 'ja' ? ` × ${days}日` : ` × ${days} days`;
  const gross = Math.round(q * (Number(job.rate) || 0) * days);
  return { text: [desc, label].filter(Boolean).join('  '), qty, rate: Number(job.rate) || 0, disc, gross, amount: jobFee(job) };
}

// ---------- Kit & assets (減価償却) ----------
// 定額法 rates for items bought after April 2007 (国税庁 table). Life in years → rate.
export const SL_RATES = { 2: 0.5, 3: 0.334, 4: 0.25, 5: 0.2, 6: 0.167, 7: 0.143, 8: 0.125, 9: 0.112, 10: 0.1 };
export function assetCost(a) {
  const base = a.currency && a.currency !== 'JPY' ? (Number(a.priceForeign) || 0) * (Number(a.fxRate) || 0) : Number(a.priceJpy) || 0;
  return Math.round(base + (Number(a.extraJpy) || 0));
}
/** Suggested method from the cost: under ¥100k all at once, under ¥200k 3 equal years, else spread over its life. */
export function suggestMethod(cost) { return cost < 100000 ? 'full' : cost < 200000 ? 'lump3' : 'straight'; }
/** One row per tax year: months used, depreciation, the part you can claim (work share) and the value left. */
export function assetSchedule(a) {
  const cost = assetCost(a);
  const start = a.startDate || a.date;
  if (!cost || !start) return [];
  const y0 = yearOf(start), m0 = monthOf(start);
  const pct = Math.min(100, Math.max(0, Number(a.businessPct ?? 100))) / 100;
  const method = a.method || suggestMethod(cost);
  const rows = [];
  let book = cost;
  if (method === 'full') rows.push({ year: y0, months: 13 - m0, dep: cost });
  else if (method === 'lump3') {
    const part = Math.floor(cost / 3);
    for (let i = 0; i < 3; i++) rows.push({ year: y0 + i, months: 12, dep: i === 2 ? cost - part * 2 : part });
  } else {
    const rate = SL_RATES[Number(a.life) || 5] || 0.2;
    const annual = Math.ceil(cost * rate);
    for (let y = y0, guard = 0; book > 1 && guard < 30; y++, guard++) {
      const months = y === y0 ? 13 - m0 : 12;
      const dep = Math.min(Math.ceil((annual * months) / 12), book - 1); // ¥1 stays on the books (備忘価額)
      rows.push({ year: y, months, dep });
      book -= dep;
    }
  }
  book = cost;
  for (const r of rows) { book -= r.dep; r.claim = Math.round(r.dep * pct); r.left = book; }
  return rows;
}
export function assetClaim(a, year) { return (assetSchedule(a).find((r) => r.year === year) || {}).claim || 0; }
export function assetDeduction(data, year) {
  return (data.assets || []).filter((a) => !a.deleted).reduce((s, a) => s + assetClaim(a, year), 0);
}

// ---------- Expenses (dashboard) ----------
// My costs = receipts you paid yourself (type 'own') + this year's share of big kit.
// Paid back = receipts a client reimburses (立替金): not billed yet / on an unpaid invoice / paid back.
export function expenseSummary(data, year, now = today()) {
  const alive = (x) => !x.deleted;
  const rs = (data.receipts || []).filter((r) => alive(r) && yearOf(r.date) === year);
  const byCat = {}; const months = Array(12).fill(0); const ownList = [];
  let own = 0;
  for (const r of rs.filter((r) => r.type === 'own')) {
    const v = Math.round(Number(r.amount) || 0); if (!v) continue;
    own += v; months[monthOf(r.date) - 1] += v; ownList.push(r);
    const c = r.category || 'Other'; byCat[c] = (byCat[c] || 0) + v;
  }
  const kit = assetDeduction(data, year);
  if (kit) byCat['Kit (spread over years)'] = kit;
  const cats = Object.entries(byCat).map(([cat, amount]) => ({ cat, amount })).sort((a, b) => b.amount - a.amount);
  const reimb = { notBilled: 0, waiting: 0, paidBack: 0, total: 0, count: 0 };
  for (const r of rs.filter((r) => r.type === 'reimb')) {
    const v = Math.round(Number(r.amount) || 0); if (!v) continue;
    reimb.total += v; reimb.count++;
    const inv = invoiceForReceipt(r.id, data);
    const st = inv ? invoiceStatus(inv, data, now) : null;
    if (!inv || st === 'draft') reimb.notBilled += v; else if (st === 'paid') reimb.paidBack += v; else reimb.waiting += v;
  }
  const recent = rs.filter((r) => r.type !== 'asset').sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
  return { year, own, kit, mine: own + kit, cats, months, reimb, recent, spentAll: own + reimb.total };
}

// ---------- Bracket-aware tax set-aside (給与 + side income) ----------
// Estimates only. Income tax table (国税庁 速算表) × 1.021 復興特別所得税; resident tax 10% flat on the extra.
export const IT_BANDS = [[1950000, 0.05, 0], [3300000, 0.10, 97500], [6950000, 0.20, 427500], [9000000, 0.23, 636000], [18000000, 0.33, 1536000], [40000000, 0.40, 2796000], [Infinity, 0.45, 4796000]];
export function incomeTax(taxable) {
  const t = Math.max(0, Math.floor(taxable / 1000) * 1000);
  const [, r, d] = IT_BANDS.find(([top]) => t < top);
  return Math.max(0, Math.floor((t * r - d) * 1.021));
}
/** 給与所得控除 (2025 rules): gross salary → salary income. */
export function salaryIncome(gross) {
  const g = Math.max(0, gross);
  const ded = g <= 1900000 ? 650000 : g <= 3600000 ? g * 0.3 + 80000 : g <= 6600000 ? g * 0.2 + 440000 : g <= 8500000 ? g * 0.1 + 1100000 : 1950000;
  return Math.max(0, Math.round(g - Math.min(g, ded)));
}
/** 基礎控除 for income tax, 2025–2026 rules (tiered by total income). ⚠️ check each year. */
export function basicDeduction(total) {
  return total <= 1320000 ? 950000 : total <= 3360000 ? 880000 : total <= 4890000 ? 680000 : total <= 6550000 ? 630000 : total <= 23500000 ? 580000 : total <= 24000000 ? 480000 : total <= 24500000 ? 320000 : total <= 25000000 ? 160000 : 0;
}
/** Salary side of the picture: from your 源泉徴収票 numbers, or estimated from monthly pay. */
export function salaryBase(settings = {}) {
  const slipInc = Number(settings.slipSalaryIncome) || 0;   // 給与所得控除後の金額
  const slipDed = Number(settings.slipDeductions) || 0;     // 所得控除の額の合計額 (includes 基礎控除)
  if (slipInc > 0) return { source: 'slip', salaryInc: slipInc, otherDed: Math.max(0, slipDed - basicDeduction(slipInc)) };
  const gross = (Number(settings.salaryMonthly) || 0) * 12 + (Number(settings.salaryBonus) || 0);
  if (!gross) return null;
  // ⚠️ assumed: social insurance ≈ 15% of gross pay
  return { source: 'estimate', gross, salaryInc: salaryIncome(gross), otherDed: Math.round(gross * 0.15) };
}
/** Extra tax caused by side income `side` (after costs). */
export function sideTax(side, settings = {}) {
  const b = salaryBase(settings);
  if (!b) return null;
  const s = Math.max(0, Math.round(side));
  const taxableAt = (x) => Math.max(0, b.salaryInc + x - b.otherDed - basicDeduction(b.salaryInc + x));
  const it = incomeTax(taxableAt(s)) - incomeTax(taxableAt(0));
  const rt = Math.floor(s * 0.10);
  // rate on the next yen (band rate + 復興 + resident 10%) and where it steps up
  const band = (t) => IT_BANDS.find(([top]) => Math.floor(t / 1000) * 1000 < top);
  const rateOf = (t) => Math.round((band(t)[1] * 1.021 + 0.10) * 1000) / 1000;
  const now = rateOf(taxableAt(s));
  let next = null;
  for (let x = s + 1000; x < s + 30000000; x += 1000) { if (rateOf(taxableAt(x)) > now) { next = { more: x - s, at: x, rate: rateOf(taxableAt(x)) }; break; } }
  const TIERS = [1320000, 3360000, 4890000, 6550000, 23500000];
  const tot = b.salaryInc + s; const T = TIERS.find((t) => t >= tot);
  const cliff = T ? { more: T - tot + 1, drop: basicDeduction(T) - basicDeduction(T + 1) } : null;
  return { base: b, side: s, taxableBefore: taxableAt(0), taxableAfter: taxableAt(s), incomeTax: it, residentTax: rt, total: it + rt, effective: s ? (it + rt) / s : now, marginal: now, next, cliff };
}
