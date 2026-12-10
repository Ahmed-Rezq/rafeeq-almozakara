"use strict";

const DAY_MS = 86_400_000;
const STORAGE_KEY = "rafeeq-study-tasks-v1";
const THEME_KEY = "rafeeq-study-theme-v1";
const number = new Intl.NumberFormat("ar-EG");
const fullDate = new Intl.DateTimeFormat("ar-EG", {
  weekday:"long", day:"numeric", month:"long", year:"numeric", timeZone:"UTC",
});
const shortDate = new Intl.DateTimeFormat("ar-EG", {day:"numeric", month:"long", timeZone:"UTC"});
const monthDate = new Intl.DateTimeFormat("ar-EG", {month:"long", year:"numeric", timeZone:"UTC"});
const weekday = new Intl.DateTimeFormat("ar-EG", {weekday:"long", timeZone:"UTC"});
const cairoDate = new Intl.DateTimeFormat("en-CA", {
  year:"numeric", month:"numeric", day:"numeric", timeZone:"Africa/Cairo",
});

const icons = {
  moon: '<path d="M20.8 13.3A8.4 8.4 0 0 1 10.7 3.2 8.7 8.7 0 1 0 20.8 13.3Z"/><path d="M17 3v5m-2.5-2.5h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/>' ,
  spark: '<path d="M12 2.5c.8 6.5 3 8.7 9.5 9.5-6.5.8-8.7 3-9.5 9.5-.8-6.5-3-8.7-9.5-9.5 6.5-.8 8.7-3 9.5-9.5Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h2m3 0h2m3 0h1m-11 3h2m3 0h2"/>',
  chart: '<path d="M4 4v16h16M8 16v-4m5 4V8m5 8V5"/>',
  book: '<path d="M12 6.5C9 4.5 6 4 3.5 5v13c3-1 6-.5 8.5 1.5 2.5-2 5.5-2.5 8.5-1.5V5C18 4 15 4.5 12 6.5Zm0 0v13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  checked: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  list: '<path d="M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01"/>',
  trash: '<path d="M4 7h16m-10-3h4m-8 3 1 13h10l1-13m-8 4v5m4-5v5"/>',
};
const byId = id => document.getElementById(id);
const digit = value => number.format(value);
const percent = value => digit(value) + "٪";

function iconMarkup(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + "</svg>";
}


function todayDay() {
  const parts = Object.fromEntries(cairoDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day);
}

function startOfMonth(day, offset = 0) {
  const date = new Date(day);
  date.setUTCDate(1);
  return date.setUTCMonth(date.getUTCMonth() + offset);
}

function dateKey(day) {
  return new Date(day).toISOString().split("T")[0];
}

function loadTasks() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return Object.fromEntries(Object.entries(raw ?? {}).flatMap(([day, items]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(items)) return [];
      return [[day, items.filter(task => typeof task?.id === "string" &&
        typeof task.name === "string" && typeof task.done === "boolean")]];
    }));
  } catch {
    return {};
  }
}

const initialDay = todayDay();
const state = {
  day:initialDay, calendarMonth:startOfMonth(initialDay), reportDay:initialDay,
  tasks:{}, period:"week",
};
const tasksFor = day => state.tasks[dateKey(day)] ?? [];
const daysBetween = (first, end) => Array.from({length:(end - first) / DAY_MS}, (_, i) => first + i * DAY_MS);
let feedbackTimer;

function companion(message, celebrate = false) {
  const text = byId("companion-message");
  text.textContent = message;
  const bubble = text.parentElement;
  bubble.classList.remove("celebrate");
  if (celebrate) requestAnimationFrame(() => bubble.classList.add("celebrate"));
}

function greetForDay(day) {
  if (!currentProfile) return;
  const tasks = tasksFor(day);
  if (tasks.length && tasks.every(task => task.done)) {
    companion(personalized("complete"));
  } else if (day === todayDay()) {
    companion(personalized("welcome"));
  } else {
    companion("أنا معاك! دي خطة يوم " + weekday.format(day) + ".");
  }
}

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = theme;
  const toggle = byId("theme-toggle");
  toggle.setAttribute("aria-pressed", String(dark));
  toggle.title = dark ? "فعّل الوضع الفاتح" : "فعّل الوضع الليلي";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#101f34" : "#102944";
}

function preferredTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === "dark" || value === "light") return value;
  } catch {}
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}


function announce(message) {
  const feedback = byId("feedback");
  feedback.textContent = message;
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 2800);
}

const IMPORT_KEY = "rafeeq-migrated-profiles-v1";
let currentProfile;
let content = {
  title:"رفيق المذاكرة", tagline:"خطّط لمذاكرتك وتابع إنجازك يوم بيوم.",
  welcome:"أهلًا يا {name}! جاهز تبدأ مذاكرة النهارده؟",
  progress:"برافو يا {name}! خلّصت مهمة. كمّل كده!",
  complete:"ممتاز يا {name}! أنجزت كل مهام اليوم.",
};
let savingTask = false;
const personalized = key => content[key].replaceAll("{name}", () => currentProfile.name);

async function api(path, method = "GET", payload) {
  const response = await fetch(path, {
    method, cache:"no-store",
    headers:payload ? {"Content-Type":"application/json"} : undefined,
    body:payload ? JSON.stringify(payload) : undefined,
  });
  let data;
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const issue = new Error(data?.error ?? "تعذّر تنفيذ الطلب. جرّب مرة تانية.");
    issue.status = response.status;
    throw issue;
  }
  return data;
}

function hydrateTasks(rows) {
  const grouped = Object.create(null);
  for (const row of rows) (grouped[row.day] ??= []).push(row);
  state.tasks = grouped;
}

function pendingLegacyTasks() {
  if (!currentProfile) return [];
  try {
    const imported = JSON.parse(localStorage.getItem(IMPORT_KEY) ?? "[]");
    if (Array.isArray(imported) && imported.includes(currentProfile.id)) return [];
  } catch {}
  return Object.entries(loadTasks()).flatMap(([day, items]) => items.map(item => ({...item,day})));
}

function showGate(message = "") {
  currentProfile = undefined;
  state.tasks = {};
  byId("profile-gate").hidden = false;
  byId("profile-loading").hidden = true;
  byId("profile-entry").hidden = false;
  showLoginCode("");
  byId("code-panel").open = false;
  byId("profile-feedback").textContent = message;
  byId("profile-bar").hidden = true;
  byId("legacy-panel").hidden = true;
  byId("main-nav").hidden = true;
  byId("daily-view").hidden = true;
  byId("reports-view").hidden = true;
  companion("أهلًا! اكتب اسمك ونبدأ مذاكرة سوا.");
}

function showProfile(data) {
  currentProfile = data.profile;
  hydrateTasks(data.tasks);
  byId("profile-gate").hidden = true;
  byId("profile-bar").hidden = false;
  byId("main-nav").hidden = false;
  byId("active-name").textContent = currentProfile.name;
  byId("active-reference").textContent = reference(currentProfile.id);
  byId("rename-input").value = currentProfile.name;
  byId("legacy-panel").hidden = !pendingLegacyTasks().length;
  greetForDay(state.day);
  render();
}

async function tryProfile() {
  try { showProfile(await api("/api/me")); }
  catch (error) {
    showGate(error.status === 401 ? "" : error.message);
  }
}

function makeSuggestion(name) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  button.addEventListener("click", () => addTask(name));
  return button;
}

async function loadContent() {
  try {
    content = await api("/api/content");
  } catch { return; }
  document.title = content.title + " | منظّم الدراسة";
  document.querySelector(".brand b").textContent = content.title;
  document.querySelector(".brand").setAttribute("aria-label",content.title + "، صفحة المتابعة اليومية");
  byId("hero-title").textContent = content.title;
  document.querySelector(".hero-content p").textContent = content.tagline;
  byId("footer-study-name").textContent = content.title;
  const suggestions = document.querySelector(".suggestions");
  suggestions.hidden = content.suggestions.length === 0;
  suggestions.replaceChildren(suggestions.querySelector("span"),...content.suggestions.map(makeSuggestion));
  if (currentProfile) greetForDay(state.day);
}

async function changeTasks(payload, day) {
  if (!currentProfile || savingTask) return false;
  savingTask = true;
  try {
    const data = await api("/api/tasks","POST",{...payload,day:dateKey(day)});
    state.tasks[data.day] = data.tasks;
    render();
    return true;
  } catch (error) {
    if (error.status === 401) showGate(error.message);
    else {
      render();
      announce(error.message);
    }
    return false;
  } finally {
    savingTask = false;
  }
}

async function addTask(name) {
  const cleanName = name.trim().replace(/\s+/g, " ");
  const input = byId("task-name");
  if (!cleanName) {
    input.setCustomValidity("اكتب اسم المهمة الأول.");
    input.reportValidity();
    return false;
  }
  const day = state.day;
  if (!await changeTasks({action:"add",id:crypto.randomUUID(),name:cleanName},day)) return false;
  if (day === state.day) companion("تمام! ضفت مهمة جديدة لخطّة مذاكرتك.");
  announce("اتضافت المهمة إلى الخطة.");
  return true;
}

function totals(tasks) {
  const completed = tasks.filter(task => task.done).length;
  return {
    total: tasks.length,
    completed,
    pending: tasks.length - completed,
    ratio: tasks.length ? Math.round(completed * 100 / tasks.length) : 0,
  };
}

function renderMetrics(container, values) {
  const metrics = [
    ["المخطّط", digit(values.total)],
    ["تمّ الإنجاز", digit(values.completed)],
    ["المتبقّي", digit(values.pending)],
    ["نسبة الإنجاز", percent(values.ratio)],
  ];
  container.replaceChildren(...metrics.map(([label, value]) => {
    const metric = document.createElement("div");
    metric.className = "metric";
    const amount = document.createElement("strong");
    amount.textContent = value;
    const caption = document.createElement("span");
    caption.textContent = label;
    metric.append(amount, caption);
    return metric;
  }));
}

function taskRow(task) {
  const row = document.createElement("li");
  row.className = "task-row" + (task.done ? " completed" : "");
  const label = document.createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = task.done;
  check.dataset.task = task.id;
  const name = document.createElement("span");
  name.textContent = task.name;
  check.addEventListener("change", async () => {
    if (savingTask) { check.checked = task.done; return; }
    const done = check.checked;
    const day = state.day;
    check.disabled = true;
    if (!await changeTasks({action:"set",id:task.id,done},day)) return;
    if (day === state.day) {
      [...document.querySelectorAll("[data-task]")].find(input => input.dataset.task === task.id)?.focus();
      if (done) {
        const finished = tasksFor(day).every(item => item.done);
        companion(personalized(finished ? "complete" : "progress"),true);
      } else companion("المهمة رجعت لقيد الإنجاز. خُدها خطوة خطوة.");
    }
    announce(done ? "تم تسجيل الإنجاز." : "رجعت المهمة إلى قائمة قيد الإنجاز.");
  });

  label.append(check, name);
  const remove = document.createElement("button");
  remove.className = "delete-task";
  remove.type = "button";
  remove.innerHTML = '<span data-icon>' + iconMarkup("trash") + "</span>";
  remove.setAttribute("aria-label", "حذف مهمة " + task.name);
  remove.addEventListener("click", async () => {
    if (savingTask) return;
    const day = state.day;
    remove.disabled = true;
    if (!await changeTasks({action:"delete",id:task.id},day)) return;
    if (day === state.day) {
      greetForDay(day);
      byId("task-name").focus();
    }
    announce("اتحذفت المهمة من اليوم.");
  });

  row.append(label, remove);
  return row;
}

function renderTaskList(prefix, tasks) {
  byId(prefix + "-count").textContent = digit(tasks.length);
  byId(prefix + "-empty").hidden = tasks.length > 0;
  byId(prefix + "-list").replaceChildren(...tasks.map(taskRow));
}


function selectDay(day) {
  state.day = day;
  state.calendarMonth = startOfMonth(day);
  byId("task-name").value = "";
  byId("task-name").setCustomValidity("");
  greetForDay(day);
  if (location.hash === "#reports") location.hash = "daily";
  render();
}

function renderCalendar(today) {
  const calendar = byId("calendar");
  const month = state.calendarMonth;
  const activeDay = document.activeElement?.dataset.calendarDay;
  const offset = (new Date(month).getUTCDay() + 1) % 7;
  const padding = Array.from({length:offset}, () => {
    const space = document.createElement("span");
    space.setAttribute("aria-hidden", "true");
    return space;
  });
  const monthDays = daysBetween(month, startOfMonth(month, 1));
  const buttons = monthDays.map(day => {
    const button = document.createElement("button");
    const hasDone = tasksFor(day).some(task => task.done);
    button.type = "button";
    button.dataset.calendarDay = day;
    button.textContent = digit(new Date(day).getUTCDate());
    button.setAttribute("aria-label", shortDate.format(day) + (hasDone ? "، فيه إنجاز" : ""));
    button.setAttribute("aria-pressed", String(day === state.day));
    if (day === today) button.setAttribute("aria-current", "date");
    button.classList.toggle("has-done", hasDone);
    button.addEventListener("click", () => selectDay(day));
    return button;
  });
  calendar.replaceChildren(...padding, ...buttons);
  if (activeDay) buttons.find(button => button.dataset.calendarDay === activeDay)?.focus({preventScroll:true});
  byId("calendar-month").textContent = monthDate.format(month);

  const summary = totals(monthDays.flatMap(tasksFor));
  byId("month-progress-copy").textContent = digit(summary.completed) + " مكتملة من " + digit(summary.total) + " مسجّلة";
  byId("month-percent").textContent = percent(summary.ratio);
  byId("month-progress").value = summary.ratio;
}

function renderDaily() {
  const today = todayDay();
  const day = state.day;
  const tasks = tasksFor(day);
  byId("day-title").textContent = day === today ? "خطة النهارده" : "خطة يوم " + weekday.format(day);
  byId("day-date").textContent = fullDate.format(day);
  renderTaskList("todo", tasks.filter(task => !task.done));
  renderTaskList("done", tasks.filter(task => task.done));
  renderMetrics(byId("daily-totals"), totals(tasks));
  renderCalendar(today);
}

function reportRange() {
  const day = state.reportDay;
  if (state.period === "month") {
    return {first:startOfMonth(day), end:startOfMonth(day, 1), title:monthDate.format(day)};
  }
  if (state.period === "day") return {first:day, end:day + DAY_MS, title:fullDate.format(day)};
  const shift = (new Date(day).getUTCDay() + 1) % 7;
  const first = day - shift * DAY_MS;
  const last = first + 6 * DAY_MS;
  return {first, end:last + DAY_MS, title:shortDate.format(first) + " – " + shortDate.format(last) + " " + digit(new Date(last).getUTCFullYear())};
}


function reportRow(name, count, day) {
  const item = document.createElement("li");
  const label = document.createElement("span");
  label.textContent = name;
  const badge = document.createElement("span");
  badge.className = "report-badge";
  badge.textContent = count;
  if (day !== undefined) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-jump";
    button.append(label, badge);
    button.addEventListener("click", () => selectDay(day));
    item.append(button);
  } else {
    item.className = "report-row";
    item.append(label, badge);
  }
  return item;
}


function renderReports() {
  const range = reportRange();
  const date = byId("report-date");
  date.value = dateKey(state.reportDay);
  document.querySelectorAll("[data-period]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.period === state.period));
  });
  byId("range-title").textContent = range.title;

  const included = daysBetween(range.first, range.end);

  const tasks = included.flatMap(tasksFor);
  renderMetrics(byId("report-totals"), totals(tasks));
  const grouped = new Map();
  for (const task of tasks) {
    if (!task.done) continue;
    const key = task.name.normalize("NFC").toLocaleLowerCase("ar");
    const item = grouped.get(key) ?? {name:task.name, count:0};
    item.count++;
    grouped.set(key, item);
  }
  const groupedRows = [...grouped.values()]
    .sort((first, second) => second.count - first.count || first.name.localeCompare(second.name, "ar"))
    .map(item => reportRow(item.name, digit(item.count)));
  if (!groupedRows.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "لسّه مفيش مهام مكتملة في الفترة دي.";
    groupedRows.push(empty);
  }
  byId("report-groups").replaceChildren(...groupedRows);
  byId("report-days").replaceChildren(...included.map(day => {
    const values = totals(tasksFor(day));
    const count = "تمّ " + digit(values.completed) + " من " + digit(values.total);
    return reportRow(shortDate.format(day), count, day);
  }));
}

function render() {
  if (!currentProfile) return;
  const reports = location.hash === "#reports";
  byId("daily-view").hidden = reports;
  byId("reports-view").hidden = !reports;
  document.querySelectorAll(".nav-link").forEach(link => {
    if (link.hash === (reports ? "#reports" : "#daily")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (reports) renderReports();
  else renderDaily();
}


document.querySelectorAll("[data-icon]").forEach(element => {
  element.innerHTML = iconMarkup(element.dataset.icon);
});
applyTheme(preferredTheme());
byId("theme-toggle").addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
});
byId("today").addEventListener("click", () => selectDay(todayDay()));
byId("header-date").textContent = shortDate.format(todayDay());
byId("task-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = byId("task-name");
  if (await addTask(input.value)) {
    input.value = "";
    input.focus();
  }
});
byId("task-name").addEventListener("input", event => event.target.setCustomValidity(""));
document.querySelectorAll("[data-suggestion]").forEach(button => {
  button.addEventListener("click", () => addTask(button.dataset.suggestion));
});

function moveMonth(offset) {
  state.calendarMonth = startOfMonth(state.calendarMonth, offset);
  renderCalendar(todayDay());
}

byId("prev-month").addEventListener("click", () => moveMonth(-1));
byId("next-month").addEventListener("click", () => moveMonth(1));
byId("month-report-link").addEventListener("click", event => {
  event.preventDefault();
  state.period = "month";
  state.reportDay = state.calendarMonth;
  if (location.hash !== "#reports") location.hash = "reports";
  render();
});
document.querySelector('.nav-link[href="#reports"]').addEventListener("click", () => {
  state.reportDay = state.day;
  if (location.hash === "#reports") renderReports();
});
document.querySelectorAll("[data-period]").forEach(button => {
  button.addEventListener("click", () => {
    state.period = button.dataset.period;
    renderReports();
  });
});
byId("report-date").addEventListener("change", event => {
  const day = event.target.valueAsNumber;
  if (!Number.isFinite(day)) return;
  state.reportDay = day;
  renderReports();
});

function moveReport(offset) {
  if (state.period === "month") state.reportDay = startOfMonth(state.reportDay, offset);
  else state.reportDay += offset * DAY_MS * (state.period === "week" ? 7 : 1);
  renderReports();
}
byId("prev-period").addEventListener("click", () => moveReport(-1));
byId("next-period").addEventListener("click", () => moveReport(1));

window.addEventListener("hashchange", () => {
  render();
  byId(location.hash === "#reports" ? "report-title" : "day-title").focus({preventScroll:true});
});
window.addEventListener("storage", event => {
  if (event.key === THEME_KEY) applyTheme(preferredTheme());
});
let enteringProfile = false;

function reference(id) {
  return id.slice(-8).toUpperCase();
}

function entryMode(returning) {
  byId("profile-title").textContent = returning ? "ادخل بكود ملفك" : "ابدأ باسمك";
  byId("new-entry").setAttribute("aria-pressed",String(!returning));
  byId("returning-entry").setAttribute("aria-pressed",String(returning));
  byId("profile-form").hidden = returning;
  byId("login-form").hidden = !returning;
  byId("profile-feedback").textContent = "";
}

function showLoginCode(code) {
  byId("issued-code").value = code;
  byId("code-actions").hidden = !code;
  if (code) byId("code-panel").open = true;
}

async function submitEntry(event, endpoint, data) {
  event.preventDefault();
  if (enteringProfile) return;
  enteringProfile = true;
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  byId("profile-feedback").textContent = "";
  try {
    const enter = () => api(endpoint,"POST",data);
    const result = navigator.locks
      ? await navigator.locks.request("rafeeq-study-entry",enter)
      : await enter();
    showProfile(result);
    byId("visitor-code").value = "";
    if (result.loginCode) showLoginCode(result.loginCode);
  } catch (error) {
    byId("profile-feedback").textContent = error.message;
  } finally {
    enteringProfile = false;
    button.disabled = false;
  }
}

byId("new-entry").addEventListener("click", () => {
  if (enteringProfile) return;
  entryMode(false);
  byId("visitor-name").focus();
});
byId("returning-entry").addEventListener("click", () => {
  if (enteringProfile) return;
  entryMode(true);
  byId("visitor-code").focus();
});
byId("profile-form").addEventListener("submit",event => {
  submitEntry(event,"/api/profile",{name:byId("visitor-name").value});
});
byId("login-form").addEventListener("submit",event => {
  submitEntry(event,"/api/login",{code:byId("visitor-code").value});
});
byId("issue-code").addEventListener("click",async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    showLoginCode((await api("/api/profile/code","POST",{})).loginCode);
    announce("تم عرض كودك الثابت.");
  } catch (error) {
    if (error.status === 401) showGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});
byId("copy-code").addEventListener("click",async () => {
  const input = byId("issued-code");
  try {
    await navigator.clipboard.writeText(input.value);
    announce("تم نسخ الكود.");
  } catch {
    input.focus();
    input.select();
    announce("الكود متحدد للنسخ.");
  }
});
byId("rename-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  button.disabled = true;
  try {
    currentProfile = (await api("/api/profile","PATCH",{name:byId("rename-input").value})).profile;
    byId("active-name").textContent = currentProfile.name;
    byId("rename-form").closest("details").open = false;
    greetForDay(state.day);
    announce("تم تعديل الاسم.");
  } catch (error) {
    if (error.status === 401) showGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});
byId("delete-account-form").addEventListener("submit",async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    await api("/api/profile","DELETE",{confirm:byId("delete-account-confirm").value.trim()});
    byId("visitor-name").value = "";
    byId("delete-account-confirm").value = "";
    byId("delete-account").open = false;
    byId("code-panel").open = false;
    showLoginCode("");
    entryMode(false);
    showGate("تم حذف ملف المذاكرة.");
  } catch (error) {
    if (error.status === 401) showGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});

byId("import-local").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const pending = pendingLegacyTasks();
    for (let index=0; index<pending.length; index+=75) {
      await api("/api/import","POST",{tasks:pending.slice(index,index+75)});
    }
    const result = await api("/api/me");
    try {
      const imported = JSON.parse(localStorage.getItem(IMPORT_KEY) ?? "[]");
      localStorage.setItem(IMPORT_KEY,JSON.stringify([...(Array.isArray(imported) ? imported : []),result.profile.id]));
    } catch {}
    showProfile(result);
    byId("legacy-panel").hidden = true;
    announce("تم نقل مهامك القديمة لملف المذاكرة.");
  } catch (error) {
    announce(error.message);
  } finally { button.disabled = false; }
});

loadContent();
tryProfile();






