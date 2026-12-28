// Sport: workout days, reminders that stop once the iPhone says you are at the gym, the week
// and the workouts done. A prototype on the mock backend for issue #33: the app has no Sport
// backend yet, so the screen shows only while the state says `meta.sport` (the mock does).
import { call, esc, mmss, dur } from '../api.js';
import { icon, CHECK } from '../icons.js';
import { doodle, play } from '../doodles.js';
import { WaveRing } from '../wave.js';
import { run, snack, dialog, hm, tsHm, dateLabel, WEEKDAYS, WEEKDAYS_FULL } from '../ui.js';
import { tr, dec } from '../i18n.js';
import { progressTab, yearDialog } from './sport-progress.js';

const MIN = 60000;
const STEP_LEN = { min: 15, max: 240, step: 15 };
const STEP_GOAL = { min: 1, max: 7, step: 1 };
const STEP_LEAD = { min: 5, max: 120, step: 5 };
const STEP_REPEAT = { min: 5, max: 60, step: 5 };
/** How hard a workout was, on the 0–10 scale of the session-RPE method: load = minutes × this. */
const EFFORTS = [[2, tr('sport_easy')], [4, tr('sport_normal')], [7, tr('sport_hard')], [10, tr('sport_all_out')]];

/** What told the PC: one of the iPhone shortcuts, or a button. */
const viaName = (via) => (via === 'hand' ? tr('sport_by_hand') : tr('sport_iphone_shortcut'));
const viaIcon = (via) => (via === 'hand' ? 'check' : 'phone');

/** "18:42" today, "Mon 20:05" on another day (days counted in the app's time zone). */
function whenAt(ts, tz) {
  const day = (t) => Math.floor((t / MIN + tz) / 1440);
  return day(ts) === day(Date.now()) ? tsHm(ts, tz) : `${WEEKDAYS[(day(ts) + 3) % 7]} ${tsHm(ts, tz)}`;
}

/** The last signal in words: "arrived at 18:42", "test at Mon 20:05". */
function signalText(l, tz) {
  const time = whenAt(l.at, tz);
  return { arrive: () => tr('sport_arrived_at', { time }), leave: () => tr('sport_left_at', { time }), going: () => tr('sport_set_off_at', { time }), test: () => tr('sport_test_at', { time }) }[l.kind]?.() || time;
}

/** Today's workout against your usual one on this weekday; under 5 minutes apart is the same. */
function compared(min, usual, day) {
  if (Math.abs(min - usual) < 5) return tr('sport_as_long_as_your_usual', { day });
  return min > usual ? tr('sport_min_longer_than_your_usual', { min: min - usual, day }) : tr('sport_min_shorter_than_your_usual', { min: usual - min, day });
}

export function mountSport(root, ctx) {
  let cfg = null;
  let st = null;
  let pr = null; // the year for Progress, read when that tab opens
  let tz = 0;
  let tab = null;
  try { tab = localStorage.getItem('sport-tab'); } catch { /* storage may be unavailable */ }
  let ring = null;
  let heroSig = '';
  let rendering = false;

  root.innerHTML = '<div class="sport" id="sport"></div>';
  const box = root.querySelector('#sport');
  ctx.setActions(`<button class="btn tonal interactive" data-top="log">${icon('add')}${tr('sport_log_a_workout')}</button>`);
  ctx.onAction = (e) => { if (e.target.closest('[data-top="log"]')) logDialog(); };

  const days = () => cfg.sport.days.map((on, i) => (on ? WEEKDAYS[i] : null)).filter(Boolean).join(', ');

  /** What the big card shows for today's workout: its kind, a doodle or the ring, texts, buttons. */
  function hero(now) {
    const s = cfg.sport;
    const place = esc(s.place);
    const at = hm(s.time_min);
    // Past the start, "time to go" turns late by itself, without waiting for the PC.
    const state = st.state === 'soon' && now >= st.starts ? 'late' : st.state;
    const h = (o) => ({ state, ...o });
    switch (state) {
      case 'planned': return h({ kind: 'idle', art: 'gym', title: tr('sport_place_today_at', { place, time: at }), sub: tr('sport_a_reminder_comes_at', { time: hm((s.time_min - s.lead_min + 1440) % 1440) }), acts: [['skip', '', tr('sport_skip_today'), 'text lg']] });
      case 'soon': return h({ kind: 'await', ring: true, frac: 1 - (st.starts - now) / (s.lead_min * MIN), label: tr('sport_starts_in'), big: mmss(st.starts - now), title: tr('sport_time_to_go'), sub: tr('sport_place_at_a_reminder_comes_every', { place, time: at, min: s.repeat_min }), acts: [['going', 'run', tr('sport_im_going'), 'filled xl'], ['skip', '', tr('sport_skip_today'), 'text lg']] });
      case 'going': return h({ kind: 'idle', label: tr('sport_on_the_way'), big: mmss(now - st.since), title: tr('sport_on_the_way_place', { place }), sub: tr('sport_reminders_wait_for_30_minutes'), acts: [['here', 'pin', tr('sport_im_there'), 'tonal lg'], ['skip', '', tr('sport_skip_today'), 'text lg']] });
      case 'late': return h({ kind: 'late', label: tr('sport_late_by'), big: `+${mmss(now - st.starts)}`, title: tr('sport_place_started_at', { place, time: at }), sub: tr('sport_no_arrival_yet_still_going'), acts: [['going', 'run', tr('sport_on_my_way'), 'filled xl'], ['skip', '', tr('sport_skip_today'), 'text lg']] });
      case 'gym': return h({ kind: 'segment', ring: true, frac: (now - st.since) / (s.minutes * MIN), label: tr('sport_at_the_gym'), big: mmss(now - st.since), title: tr('sport_place_since', { place, time: tsHm(st.since, tz) }), sub: st.last_signal?.via === 'hand' ? tr('sport_you_checked_in_by_hand') : tr('sport_the_iphone_said_you_arrived'), acts: [['done', 'check', tr('sport_im_done'), 'tonal lg']] });
      case 'done': return h({ kind: 'done', art: 'workout', title: tr('sport_workout_done', { time: dur(st.until - st.since) }), sub: `${tr('sport_from_to_of_this_week', { from: tsHm(st.since, tz), to: tsHm(st.until, tz), done: st.done_week, goal: s.goal })}<br>${compared(Math.round((st.until - st.since) / MIN), st.usual_min, WEEKDAYS_FULL[st.today])}`, effort: true, acts: [] });
      case 'skipped': return h({ kind: 'idle', art: 'rest', title: tr('sport_skipped_today'), sub: st.note ? tr('sport_reason', { note: esc(st.note) }) : '', acts: [['undo', '', tr('sport_undo'), 'text lg']] });
      default: return h({ kind: 'idle', art: 'rest', title: tr('sport_rest_day'), sub: st.next != null ? tr('sport_next_workout', { day: WEEKDAYS_FULL[st.next], time: at }) : '', acts: [] });
    }
  }

  function heroHtml(h) {
    return `<section class="hero sport-hero" id="sport-hero" data-kind="${h.kind}">
      <div class="lockline">${icon('fitness')}<span class="grow">${tr('sport_place_days_at', { place: esc(cfg.sport.place), days: days(), time: hm(cfg.sport.time_min) })}</span></div>
      <div class="dial"><svg id="sport-ring" aria-hidden="true"></svg>
        ${h.art ? `<div class="art">${doodle(h.art, 220)}</div>` : `<div class="center"><div class="state">${h.label}</div><div class="big tnum" id="sport-big"></div></div>`}</div>
      <div class="phase-title"><h2>${h.title}</h2>${h.sub ? `<p>${h.sub}</p>` : ''}</div>
      ${h.effort ? `<div class="sport-effort" role="group" aria-labelledby="effort-q"><div id="effort-q">${tr('sport_how_hard_was_it')}</div>
        <div class="chips">${EFFORTS.map(([v, l]) => `<button class="chip interactive" data-effort="${v}" aria-pressed="${st.effort === v}">${l}</button>`).join('')}</div></div>` : ''}
      <div class="controls">${h.acts.map(([act, ic, label, cls]) => `<button class="btn ${cls} interactive" data-act="${act}">${ic ? icon(ic) : ''}${label}</button>`).join('')}</div>
    </section>`;
  }

  function weekHtml() {
    const tiles = st.week.map((d, i) => {
      const mark = { done: icon('check'), skipped: icon('close'), planned: icon('fitness'), today: icon('fitness') }[d] || '';
      const note = { done: tr('sport_done'), skipped: tr('sport_skipped'), planned: hm(cfg.sport.time_min), today: hm(cfg.sport.time_min) }[d] || '';
      return `<div class="day-tile sport-day${i === st.today ? ' today' : ''}" data-st="${d || 'none'}"><span class="dn">${WEEKDAYS[i]}</span>${mark}<span class="kn">${note}</span></div>`;
    }).join('');
    const part = Math.min(1, st.done_week / cfg.sport.goal);
    return `<section class="surface pad sport-week">
      <div class="row1"><h2>${tr('sport_this_week')}</h2><span class="streak">${icon('fire')}${tr('sport_weeks_in_a_row', { n: st.streak_weeks })}</span></div>
      <div class="week">${tiles}</div>
      <div class="goal"><span class="tnum">${tr('sport_workouts_of', { done: st.done_week, goal: cfg.sport.goal })}</span><div class="linear" style="--v:${part}"></div></div>
    </section>`;
  }

  function visitsHtml() {
    const rows = st.visits.map((v) => v.skipped
      ? `<div class="setting"><span class="badge">${icon('close')}</span><div class="grow"><div class="t">${esc(dateLabel(v.date))} · ${tr('sport_skipped')}</div>${v.note ? `<div class="d">${esc(v.note)}</div>` : ''}</div></div>`
      : `<div class="setting"><span class="badge">${icon(viaIcon(v.via))}</span><div class="grow"><div class="t">${esc(dateLabel(v.date))} · ${v.name ? `${esc(v.name)} · ` : ''}${dur(v.to - v.from)}</div>
          <div class="d">${tsHm(v.from, tz)}–${tsHm(v.to, tz)} · ${viaName(v.via)}</div></div></div>`).join('');
    return `<section class="surface sport-list"><h2 class="list-h">${tr('sport_recent_workouts')}</h2>${rows}</section>`;
  }

  function signalHtml() {
    const l = st.last_signal;
    if (!l) return '';
    return `<section class="surface sport-list"><div class="setting"><span class="badge">${icon('phone')}</span>
      <div class="grow"><div class="t">${tr('sport_last_signal', { what: signalText(l, tz) })}</div><div class="d">${viaName(l.via)} · ${esc(cfg.sport.place)}</div></div>
      <button class="btn text interactive" data-tab="settings" data-to="setup">${tr('sport_how_it_works')}</button></div></section>`;
  }

  function todayTab(now) {
    const h = hero(now);
    return `<div class="today">${heroHtml(h)}<aside class="side">${weekHtml()}${signalHtml()}${visitsHtml()}</aside></div>`;
  }

  /** − value + like the steppers in Settings. */
  function stepper(id, value, { min, max, step }, unit, label) {
    return `<div class="num-step" role="group" aria-label="${esc(label)}">
      <button class="icon-btn interactive" data-step="${id}" data-d="-1" aria-label="${tr('settings_less')}" ${value - step < min ? 'disabled' : ''}>${icon('remove')}</button>
      <span class="v tnum">${dec(value)}<small> ${unit}</small></span>
      <button class="icon-btn interactive" data-step="${id}" data-d="1" aria-label="${tr('settings_more')}" ${value + step > max ? 'disabled' : ''}>${icon('add')}</button>
    </div>`;
  }
  const sw = (key, on, label) => `<input type="checkbox" class="switch" role="switch" data-sw="${key}" ${on ? 'checked' : ''} aria-label="${esc(label)}">`;

  function settingsTab() {
    const s = cfg.sport;
    const place = esc(s.place);
    const dayBtns = WEEKDAYS.map((d, i) => `<button class="day-tile sport-pick interactive" data-day="${i}" aria-pressed="${s.days[i]}" data-st="${s.days[i] ? 'planned' : 'none'}"><span class="dn">${d}</span>${s.days[i] ? icon('fitness') : icon('weekend')}</button>`).join('');
    const ways = [
      ['nfc', tr('sport_nfc_tag'), tr('sport_a_sticker_at_the_gyms_door')],
      ['wifi', tr('sport_gym_wi_fi'), tr('sport_when_the_iphone_joins_the_gyms')],
      ['qr', tr('sport_gym_app'), tr('sport_when_you_open_the_gyms_app')],
      ['bolt', tr('sport_control_center'), tr('sport_run_it_yourself_when_an_automation')],
    ].map(([ic, t, d]) => `<div class="setting"><span class="badge">${icon(ic)}</span><div class="grow"><div class="t">${t}</div><div class="d">${d}</div></div></div>`).join('');
    const l = st.last_signal;
    return `
      <section class="section">
        <h2>${tr('sport_workouts')}</h2>
        <div class="surface">
          <div class="setting col"><div class="t">${tr('sport_days')}</div><div class="week">${dayBtns}</div></div>
          <div class="setting"><div class="grow"><div class="t">${tr('sport_place')}</div><div class="d">${tr('sport_what_the_reminders_call_it')}</div></div>
            <div class="field"><input id="place" value="${place}" maxlength="24" aria-label="${tr('sport_place')}"></div></div>
          <div class="setting"><div class="grow"><div class="t">${tr('sport_time')}</div></div>
            <div class="field"><input id="time" type="time" value="${hm(s.time_min)}" aria-label="${tr('sport_time')}"></div></div>
          <div class="setting"><div class="grow"><div class="t">${tr('sport_workout_length')}</div><div class="d">${tr('sport_the_ring_fills_in_this_time')}</div></div>
            ${stepper('minutes', s.minutes, STEP_LEN, tr('overlay_min'), tr('sport_workout_length'))}</div>
          <div class="setting"><div class="grow"><div class="t">${tr('sport_goal_a_week')}</div></div>
            ${stepper('goal', s.goal, STEP_GOAL, '', tr('sport_goal_a_week'))}</div>
        </div>
      </section>
      <section class="section">
        <h2>${tr('sport_reminders')}</h2>
        <p class="section-d">${tr('sport_they_stop_once_the_iphone_says')}</p>
        <div class="surface">
          <div class="setting"><div class="grow"><div class="t">${tr('sport_first_reminder')}</div><div class="d">${tr('sport_before_the_workout_time_to_pack')}</div></div>
            ${stepper('lead_min', s.lead_min, STEP_LEAD, tr('overlay_min'), tr('sport_first_reminder'))}</div>
          <div class="setting"><div class="grow"><div class="t">${tr('sport_repeat_every')}</div><div class="d">${tr('sport_until_you_arrive_skip_or_press')}</div></div>
            ${stepper('repeat_min', s.repeat_min, STEP_REPEAT, tr('overlay_min'), tr('sport_repeat_every'))}</div>
          <div class="setting"><span class="badge">${icon('alarm')}</span><div class="grow"><div class="t">${tr('sport_alarm_on_the_pc')}</div><div class="d">${tr('sport_over_everything_like_at_the_end')}</div></div>${sw('pc_alarm', s.pc_alarm, tr('sport_alarm_on_the_pc'))}</div>
          <div class="setting"><span class="badge">${icon('bell')}</span><div class="grow"><div class="t">${tr('sport_notifications_on_the_iphone')}</div><div class="d">${st.paired ? tr('sport_from_the_pc_to_the_paired') : tr('meals_no_iphone_yet')}</div></div></div>
        </div>
      </section>
      <section class="section">
        <h2>${tr('sport_earn_your_evening')}</h2>
        <p class="section-d">${tr('sport_on_workout_days_the_block_list')}</p>
        <div class="surface">
          <div class="setting"><span class="badge">${icon('lock')}</span><div class="grow"><div class="t">${tr('sport_lock_until_the_workout')}</div><div class="d">${tr('sport_at_the_latest_until', { time: hm(s.evening_until_min) })}</div></div>${sw('evening', s.evening, tr('sport_lock_until_the_workout'))}</div>
        </div>
      </section>
      <section class="section" id="sport-setup">
        <h2>${tr('sport_iphone_arrival_and_departure')}</h2>
        <p class="section-d">${tr('sport_two_small_shortcuts_tell_the_pc')}</p>
        <div class="surface">
          <div class="setting sport-setup">
            <div class="qr">${st.setup.qr}</div>
            <ol class="steps">
              <li>${tr('sport_add_the_shortcuts_clockmanage_arrive')}</li>
              <li>${tr('sport_when_they_ask_for_the_setup', { code: `<code class="tnum">${esc(st.setup.code)}</code>` })}</li>
              <li>${tr('sport_ios_27_in_each_shortcut', { place })}<br>${tr('sport_ios_17_26_automation_arrive', { place })}</li>
              <li>${tr('sport_run_each_one_once_by_hand')}</li>
            </ol>
          </div>
          <div class="setting"><span class="badge">${icon(l ? 'check' : 'info')}</span>
            <div class="grow"><div class="t">${l ? tr('sport_last_signal', { what: signalText(l, tz) }) : tr('sport_no_signal_yet')}</div>
              <div class="d">${tr('sport_only_your_pc_and_your_shortcuts_know')}</div></div>
            <button class="btn tonal interactive" id="test">${icon('refresh')}${tr('sport_test')}</button></div>
        </div>
      </section>
      <section class="section">
        <h2>${tr('sport_other_ways_to_say_im_here')}</h2>
        <p class="section-d">${tr('sport_another_automation_can_run_arrive')}</p>
        <div class="surface">${ways}</div>
      </section>`;
  }

  /** The focused control, as a selector that finds it again after a re-render. */
  function focusKey() {
    const el = document.activeElement;
    if (!el || !box.contains(el)) return null;
    if (el.dataset.step) return `[data-step="${el.dataset.step}"][data-d="${el.dataset.d}"]`;
    for (const k of ['sw', 'day', 'tab', 'act', 'effort']) if (el.dataset[k]) return `[data-${k}="${el.dataset[k]}"]`;
    return el.id ? `#${el.id}` : null;
  }

  function render() {
    if (!cfg || !st) return;
    const shown = tab || 'today';
    const now = Date.now();
    const key = focusKey();
    // The old ring stops drawing: left running it would go on painting a detached SVG.
    if (ring) cancelAnimationFrame(ring.raf);
    ring = null;
    heroSig = '';
    rendering = true;
    box.innerHTML = `
      <div class="plan-tabs"><div class="segmented" role="tablist">
        ${[['today', tr('main_today')], ['progress', tr('sport_progress')], ['settings', tr('main_settings')]].map(([id, l]) =>
          `<button class="interactive" data-tab="${id}" role="tab" aria-selected="${shown === id}" aria-pressed="${shown === id}">${CHECK}${l}</button>`).join('')}
      </div></div>
      ${shown === 'today' ? todayTab(now) : shown === 'progress' ? progressTab(pr, { goal: cfg.sport.goal, done: st.done_week, left: 6 - st.today + (['done', 'skipped'].includes(st.state) ? 0 : 1) }) : `<div class="readable">${settingsTab()}</div>`}`;
    rendering = false;
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
    // On a narrow window the calendar scrolls: start at today, its right end.
    box.querySelector('.scroll-x')?.scrollTo(9999, 0);
    if (shown === 'today') {
      const art = box.querySelector('.sport-hero .art');
      if (art) play(art);
      tick();
    }
  }

  /** The ring and the big time move every second; a new state draws the card again. */
  function tick() {
    const el = box.querySelector('#sport-hero');
    if (!el || !st) return;
    const h = hero(Date.now());
    const sig = `${h.state}|${h.kind}`;
    if (heroSig && sig !== heroSig) { render(); return; }
    heroSig = sig;
    const big = box.querySelector('#sport-big');
    if (big) {
      big.textContent = h.big;
      big.classList.toggle('long', h.big.length > 6);
    }
    if (h.ring) {
      ring ||= new WaveRing(box.querySelector('#sport-ring'));
      ring.set(h.frac, true);
    }
  }

  let queue = Promise.resolve();
  function save(mut) {
    const job = queue.then(async () => {
      const next = structuredClone(cfg);
      mut(next.sport);
      const saved = await run(() => call('save_config', { cfg: next }));
      if (saved) cfg = saved;
      render();
    });
    queue = job.catch(() => {});
    return job;
  }

  function logDialog() {
    return dialog(`<h2>${tr('sport_log_a_workout')}</h2>
      <div class="field"><label for="log-what">${tr('sport_what')}</label><input id="log-what" maxlength="40" value="${esc(cfg.sport.place)}"></div>
      <div class="field"><label for="log-min">${tr('sport_minutes')}</label><input id="log-min" type="number" min="5" max="600" value="${cfg.sport.minutes}"></div>
      <div class="actions"><button type="button" class="btn text interactive" data-close>${tr('ui_cancel')}</button><button class="btn filled interactive" data-ok>${tr('sport_log')}</button></div>`,
    (d, close) => d.querySelector('[data-ok]').addEventListener('click', async (e) => {
      const name = d.querySelector('#log-what').value.trim();
      const minutes = Math.round(Number(d.querySelector('#log-min').value));
      if (!(minutes >= 5 && minutes <= 600)) { snack(tr('sport_a_workout_is_5_to_600')); return; }
      const ok = await run(() => call('sport_log', { name, minutes }).then(() => true), e.currentTarget);
      if (!ok) return;
      snack(tr('sport_logged', { time: dur(minutes * MIN) }));
      close();
      refresh();
    }));
  }

  /** Skip today, with a reason for the log if you like. */
  function skipDialog() {
    return dialog(`<h2>${tr('sport_skip_today')}</h2>
      <div class="field"><label for="skip-why">${tr('dialog_reason_for_the_log_optional')}</label><input id="skip-why" maxlength="200" autocomplete="off"></div>
      <div class="actions"><button type="button" class="btn text interactive" data-close>${tr('ui_cancel')}</button><button class="btn filled interactive" data-ok>${tr('sport_skip_today')}</button></div>`,
    (d, close) => d.querySelector('[data-ok]').addEventListener('click', async (e) => {
      const ok = await run(() => call('sport_act', { act: 'skip', note: d.querySelector('#skip-why').value.trim() }).then(() => true), e.currentTarget);
      if (!ok) return;
      close();
      refresh();
    }));
  }

  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) {
      if (b.dataset.tab === 'progress') pr = await call('sport_progress');
      tab = b.dataset.tab;
      try { localStorage.setItem('sport-tab', tab); } catch { /* storage may be unavailable */ }
      render();
      if (b.dataset.to) box.querySelector('#sport-setup')?.scrollIntoView({ block: 'start' });
    } else if (b.dataset.year != null) yearDialog(pr);
    else if (b.dataset.effort) {
      // Only the chips change: a full render would draw the trophy again.
      const value = Number(b.dataset.effort);
      if (!await run(() => call('sport_act', { act: 'effort', value }).then(() => true), b)) return;
      st.effort = value;
      box.querySelectorAll('[data-effort]').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    } else if (b.dataset.act === 'skip') skipDialog();
    else if (b.dataset.act) {
      await run(() => call('sport_act', { act: b.dataset.act }), b);
      refresh();
    } else if (b.dataset.day) {
      const i = Number(b.dataset.day);
      // At least one day stays a workout day.
      if (cfg.sport.days[i] && cfg.sport.days.filter(Boolean).length === 1) return;
      save((s) => { s.days[i] = !s.days[i]; });
    } else if (b.dataset.step) {
      const key = b.dataset.step;
      const lim = { minutes: STEP_LEN, goal: STEP_GOAL, lead_min: STEP_LEAD, repeat_min: STEP_REPEAT }[key];
      save((s) => { s[key] = Math.min(lim.max, Math.max(lim.min, s[key] + Number(b.dataset.d) * lim.step)); });
    } else if (b.id === 'test') {
      const r = await run(() => call('sport_test'), b);
      if (r) { snack(tr('sport_the_test_signal_came', { time: tsHm(r.at, tz) })); refresh(); }
    }
  });
  box.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.sw) save((s) => { s[t.dataset.sw] = t.checked; });
    else if (t.id === 'place') {
      if (t.value.trim()) save((s) => { s.place = t.value.trim(); });
      else t.value = cfg.sport.place;
    }
  });
  // The time saves on leaving the field or on Enter, not on `change`: Chromium fires that after
  // every typed digit, and the re-render after a save threw the rest of the time away.
  function saveTime(t) {
    const [h, m] = t.value.split(':').map(Number);
    if (t.value && h * 60 + m !== cfg.sport.time_min) save((s) => { s.time_min = h * 60 + m; });
  }
  box.addEventListener('focusout', (e) => { if (e.target.id === 'time' && !rendering) saveTime(e.target); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'time') saveTime(e.target); });

  async function refresh() {
    st = await call('sport_state');
    if (tab === 'progress') pr = await call('sport_progress');
    render();
  }
  async function reload() {
    cfg = await call('get_config');
    await refresh();
  }
  reload();

  return {
    update(s) { tz = s.meta.tz_offset_min; tick(); },
    config: reload,
    sport: refresh,
  };
}
