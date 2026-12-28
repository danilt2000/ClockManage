// Sport → Progress (a prototype for issue #33): a year of workouts, the last weeks against the
// goal, the week's load, personal bests and the year's card. The backend sends the numbers
// ready (`sport_progress`); this file only draws them.
import { dur } from '../api.js';
import { icon } from '../icons.js';
import { doodle, play } from '../doodles.js';
import { dialog, dateLabel, rangeLabel, isoShift, WEEKDAYS, WEEKDAYS_FULL } from '../ui.js';
import { tr, LOCALE } from '../i18n.js';

const MIN = 60000;
/** From how many minutes a day each shade of the calendar starts. */
const SHADES = [1, 30, 60, 90];
const WEEKS = 12;

const num = (n) => Math.round(n).toLocaleString(LOCALE);
const time = (min) => dur(min * MIN);
const hours = (min) => tr('app_h', { h: num(min / 60) });
/** "May" or "Oct" of a date or a month (YYYY-MM). */
const month = (iso, style = 'long') => new Date(`${iso.slice(0, 7)}-01T12:00:00`).toLocaleDateString(LOCALE, { month: style }).replace('.', '');
const week = (from) => rangeLabel(from, isoShift(from, 6));

/** One square a day, a column a week; the shade is the minutes. */
function calendar(pr) {
  const minutes = new Map(pr.days.map((d) => [d.date, d.min]));
  const first = pr.weeks[0].from;
  let cells = [0, 2, 4].map((d) => `<span style="grid-area:${d + 2}/1">${WEEKDAYS[d]}</span>`).join('');
  for (let i = 0, date = first; date <= pr.to; date = isoShift(first, ++i)) {
    if (date < pr.from) continue;
    const min = minutes.get(date) || 0;
    const col = Math.floor(i / 7) + 2;
    if (date.endsWith('-01')) cells += `<span style="grid-area:1/${col}">${month(date, 'short')}</span>`;
    cells += `<i ${date === pr.to ? 'class="now"' : ''} data-l="${SHADES.filter((s) => min >= s).length}" style="grid-area:${(i % 7) + 2}/${col}" data-tip="${dateLabel(date)} · ${min ? time(min) : tr('sport_no_workout')}"></i>`;
  }
  const scale = ['0', ...SHADES.map((s, i) => (SHADES[i + 1] ? `${s}–${SHADES[i + 1] - 1}` : `${s}+`))]
    .map((l, i) => `<span><i data-l="${i}"></i>${l}</span>`).join('');
  const total = tr('sport_workouts_and_time', { n: pr.n, time: hours(pr.min) });
  return `<section class="surface pad sport-card sport-year">
      <div class="row1"><h2>${tr('sport_the_last_12_months')}</h2><div class="scale tnum" aria-hidden="true">${scale}${tr('overlay_min')}</div>
        <span class="note-text tnum">${total}</span><button class="btn tonal interactive" data-year>${tr('sport_your_year')}</button></div>
      <div class="scroll-x"><div class="cal" role="img" aria-label="${tr('sport_the_last_12_months')}. ${total}">${cells}</div></div>
    </section>`;
}

/** A block a workout, a column a week, and the goal as a line across. */
function weeks(pr, { goal, done, left }) {
  const list = pr.weeks.slice(-WEEKS);
  const cols = list.map((w, i) => {
    const now = i === WEEKS - 1;
    return `<div class="col${w.n >= goal ? ' met' : ''}${now ? ' now' : ''}" data-tip="${week(w.from)} · ${tr('sport_workouts_and_time', { n: w.n, time: time(w.min) })}">
      ${'<i></i>'.repeat(w.n)}${now ? '<i class="todo"></i>'.repeat(Math.max(0, goal - w.n)) : ''}<span>${i % 2 ? rangeLabel(w.from, w.from) : ''}</span></div>`;
  }).join('');
  const pace = tr('sport_workouts_of_days_left', { done, goal, n: left });
  return `<section class="surface pad sport-card">
      <div class="row1"><h2>${tr('sport_the_last_12_weeks')}</h2><span class="pace tnum">${pace}</span></div>
      <div class="cols" role="img" aria-label="${tr('sport_the_last_12_weeks')}. ${pace}" style="--goal:${goal};--max:${Math.max(goal + 1, ...list.map((w) => w.n))}">${cols}<b>${tr('sport_goal', { n: goal })}</b></div>
    </section>`;
}

/** This week's load (minutes × effort) over the band of your usual week. */
function load(pr) {
  const now = pr.weeks.at(-1).load;
  const [from, to] = pr.usual_load;
  const max = Math.max(now, to * 1.4);
  const say = now > to ? tr('sport_heavier_than_your_usual_week') : now < from ? tr('sport_so_far_lighter_than_your_usual') : tr('sport_like_your_usual_week');
  return `<section class="surface pad sport-card">
      <div class="row1"><h2>${tr('sport_load_this_week')}</h2><span class="note-text tnum">${tr('sport_minutes_effort_usually', { load: num(now), from: num(from), to: num(to) })}</span></div>
      <div class="load" aria-hidden="true" style="--from:${from / max};--to:${to / max};--v:${now / max}"><span>${tr('sport_your_usual_week')}</span></div>
      <p class="say">${icon(now > to ? 'weekend' : 'check')}${say}</p>
    </section>`;
}

function bests({ longest, streak, best_month: top, on_time: onTime }) {
  // A best nobody has reached yet (a goal of 7, say) has no dates.
  const range = (n, from, to) => (n ? rangeLabel(from, to) : '');
  const rows = [
    ['timer', tr('sport_longest_workout'), dateLabel(longest.date), time(longest.min)],
    ['fire', tr('sport_weeks_in_a_row_with_the_goal'), range(streak.n, streak.from, streak.n && isoShift(streak.to, 6)), streak.n],
    ['fitness', tr('sport_most_workouts_in_a_month'), `${month(top.month)} ${top.month.slice(0, 4)}`, top.n],
    ['alarm', tr('sport_arrivals_on_time_in_a_row'), range(onTime.n, onTime.from, onTime.to), onTime.n],
  ].map(([ic, t, d, v]) => `<div class="setting"><span class="badge">${icon(ic)}</span><div class="grow"><div class="t">${t}</div><div class="d">${d}</div></div><b class="best">${v}</b></div>`).join('');
  return `<section class="surface sport-list"><h2 class="list-h">${tr('sport_personal_bests')}</h2>${rows}</section>`;
}

/** The charts' numbers as tables, for reading without a mouse.
 *  shortcut: the year by month, not by day; single days belong in the Log once Sport has a backend. */
function tables(pr) {
  const table = (head, rows) => `<table class="t"><thead><tr><th>${head}</th><th class="r">${tr('sport_workouts')}</th><th class="r">${tr('sport_time')}</th><th class="r">${tr('sport_load')}</th></tr></thead><tbody>
      ${rows.map(([name, x]) => `<tr><td>${name}</td><td class="r tnum">${x.n}</td><td class="r tnum">${time(x.min)}</td><td class="r tnum">${num(x.load)}</td></tr>`).join('')}</tbody></table>`;
  return `<details class="more surface pad sport-tables"><summary class="t">${tr('sport_the_numbers_as_tables')}</summary>
      <div>${table(tr('sport_week'), pr.weeks.slice(-WEEKS).map((w) => [week(w.from), w]))}${table(tr('sport_month'), pr.months.map((m) => [`${month(m.month)} ${m.month.slice(0, 4)}`, m]))}</div></details>`;
}

export function progressTab(pr, pace) {
  return `<div class="sport-progress">${calendar(pr)}
      <div class="today"><div class="side">${weeks(pr, pace)}${load(pr)}</div>${bests(pr)}</div>
      ${tables(pr)}</div>`;
}

/** The year on one card. */
export function yearDialog(pr) {
  const top = Math.max(...pr.months.map((m) => m.n));
  const bars = pr.months.map((m) => `<div class="col${m.month === pr.best_month.month ? ' top' : ''}"><b>${m.n === top ? m.n : ''}</b><i style="--v:${m.n / top}"></i><span>${month(m.month, 'narrow')}</span></div>`).join('');
  const facts = [
    [tr('sport_workouts'), pr.n], [tr('sport_longest_streak_weeks'), pr.streak.n],
    [tr('sport_favourite_day'), WEEKDAYS_FULL[pr.weekday]], [tr('sport_best_month'), month(pr.best_month.month)],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  return dialog(`<div class="year-card">
      <div class="row1"><div class="grow"><h2>${tr('sport_your_year')}</h2><p>${month(pr.from)} ${pr.from.slice(0, 4)} – ${month(pr.to)} ${pr.to.slice(0, 4)}</p></div>${doodle('workout', 112)}</div>
      <p class="hours">${hours(pr.min)}<small>${tr('sport_time_trained')}</small></p>
      <div class="months" role="img" aria-label="${tr('sport_workouts_by_month')}">${bars}</div>
      <dl>${facts}</dl>
    </div>
    <div class="actions"><button type="button" class="btn text interactive" data-close>${tr('sport_close')}</button></div>`, (d) => play(d));
}
