// A made-up day for the iPhone web app's pictures, shaped as the PC sends it (`publish_day` in
// src-tauri/src/iphone.rs): Math done, Spanish in its second part, then lunch and Thesis.
const MIN = 60000;

export function demoState(lang = 'en', now = Date.now(), { meals = true, diet = '', sport = null } = {}) {
  const L = (ru, en) => (lang === 'ru' ? ru : en);
  const from = now - 12 * MIN - 25000;
  const blocks = [
    { name: L('Математика', 'Math'), minutes: 90, done: true, started: true, parts: 2, parts_done: 2, min_minutes: 1, kind: 'study' },
    { name: L('Словацкий', 'Spanish'), minutes: 90, done: false, started: true, parts: 2, parts_done: 1, min_minutes: 1, kind: 'study' },
    { name: L('Обед', 'Lunch'), minutes: 45, done: false, started: false, parts: 1, parts_done: 0, min_minutes: 1, kind: 'break' },
    { name: L('Экстернат', 'Thesis'), minutes: 150, done: false, started: false, parts: 4, parts_done: 0, min_minutes: 1, kind: 'study' },
  ];
  const entry = (o) => ({ paused: false, elapsed_ms: 0, alarm: false, prep: false, stopwatch: false, block: null, subtitle: '', ...o });
  const timeline = [
    entry({ from, until: from + 45 * MIN, kind: 'work', title: L('Словацкий', 'Spanish'), subtitle: L('часть 2 из 2', 'part 2 of 2'), block: 1, dur_ms: 45 * MIN, blocks_work_ms: [90 * MIN, 45 * MIN, 0, 0] }),
    entry({ from: from + 45 * MIN, until: null, kind: 'await', title: L('Обед', 'Lunch'), subtitle: L('после «Словацкого»', 'after Spanish'), block: 2, dur_ms: 0, blocks_work_ms: [90 * MIN, 90 * MIN, 0, 0] }),
  ];
  const day = { version: 'demo', server_now: now, lang, date: '', kind: 'full', study_day: true, started: true, completed: false, day_end: '22:00', day_end_at: now + 8 * 60 * MIN, done_at: null, blocks, timeline };
  return {
    link: { up: 'cmdemoup', down: 'cmdemodown', key: '' }, vapid: '', pc: 'Home PC', subscribed: true, lang, tab: 'today',
    diet: { text: diet, at: 1 },
    day: { day, meals, sport: sport && demoSport(lang, now, sport), pc: 'Home PC', theme: null, at: now - 40000, offset: 0 },
  };
}

/** Today's workout as the Sport prototype (issue #33) would send it: `state` is planned, soon,
 *  going, late, gym, done, skipped or rest. The gym is on Mon, Wed and Fri; today is the real
 *  weekday of `now`, the days before it are done. */
export function demoSport(lang, now, state = 'gym') {
  const L = (ru, en) => (lang === 'ru' ? ru : en);
  const DAY = 86400000;
  const hhmm = (ts) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const at = { gym: { since: now - 47 * MIN }, going: { since: now - 6 * MIN }, soon: { starts: now + 24 * MIN }, late: { starts: now - 12 * MIN },
    done: { since: now - 107 * MIN, until: now - 24 * MIN } }[state] || {};
  const plan = [0, 2, 4];
  const dow = (new Date(now).getDay() + 6) % 7;
  const week = [...Array(7)].map((_, i) => (!plan.includes(i) ? null : i < dow ? 'done' : i > dow ? 'planned' : null));
  if (state !== 'rest') week[dow] = { done: 'done', skipped: 'skipped' }[state] || 'today';
  // soon and late put the start where the countdown says; the rest keep 18:30.
  const start = at.starts ?? new Date(now).setHours(18, 30, 0, 0);
  const nextDay = [...Array(7)].map((_, k) => k + 1).find((k) => plan.includes((dow + k) % 7));
  const lastDay = [...Array(7)].map((_, k) => k + 1).find((k) => plan.includes((dow - k + 7) % 7));
  const lastLeave = new Date(now - lastDay * DAY).setHours(20, 5, 0, 0);
  return {
    state, ...at, version: state, place: L('Спортзал', 'Gym'), time: hhmm(start), remind: hhmm(start - 30 * MIN), minutes: 90, lead_min: 30, repeat_min: 10, goal: 3,
    done_week: week.filter((d) => d === 'done').length, streak_weeks: 5, week, today: dow, via: 'iphone', effort: null, note: state === 'skipped' ? L('Простыл', 'Caught a cold') : '',
    next: now + nextDay * DAY, shortcuts: { arrive: 'https://www.icloud.com/shortcuts/', leave: 'https://www.icloud.com/shortcuts/' },
    signals: state === 'gym' ? { arrive: at.since, leave: lastLeave, going: now - 33 * MIN } : state === 'done' ? { arrive: at.since, leave: at.until, going: at.since - 30 * MIN }
      : { arrive: lastLeave - 85 * MIN, leave: lastLeave, going: null },
  };
}
