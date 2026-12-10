"use strict";

const el = id => document.getElementById(id);
const digits = new Intl.NumberFormat("ar-EG");
const timestamp = new Intl.DateTimeFormat("ar-EG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Cairo"});
const dayFormat = new Intl.DateTimeFormat("ar-EG",{dateStyle:"medium",timeZone:"UTC"});
const settingsFields = ["title","tagline","welcome","progress","complete"];
let records = [];
let selected;
let visitorData;
let selectionRequest = 0;
let messageTimer;

try {
  const theme = localStorage.getItem("rafeeq-study-theme-v1");
  const dark = theme === "dark" || (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
} catch {}

async function api(path, method = "GET", payload) {
  const response = await fetch(path,{
    method,cache:"no-store",
    headers:payload ? {"Content-Type":"application/json"} : undefined,
    body:payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "تعذّر تنفيذ الطلب. جرّب مرة تانية.");
  return data;
}

function announce(message) {
  el("feedback").textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {el("feedback").textContent="";},4000);
}

function item(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function profileReference(id) {
  return id.slice(-8).toUpperCase();
}

function renderVisitors() {
  const query = el("visitor-search").value.trim().toLocaleLowerCase("ar");
  const visible = records.filter(record => record.name.toLocaleLowerCase("ar").includes(query) || profileReference(record.id).toLowerCase().includes(query));
  el("visitor-count").textContent = digits.format(records.length) + " ملف مسجّل";
  const rows = visible.map(record => {
    const row = item("li");
    const button = item("button","visitor-button");
    button.type = "button";
    button.setAttribute("aria-pressed",String(record.id === selected));
    button.append(item("strong","",record.name),
      item("small","", "رقم الملف " + profileReference(record.id)),
      item("small","","آخر دخول " + timestamp.format(record.last_seen_at)),
      item("small","",digits.format(record.done_count) + " مكتملة من " + digits.format(record.task_count)));
    button.addEventListener("click",() => selectVisitor(record.id));
    row.append(button);
    return row;
  });
  el("visitors").replaceChildren(...(rows.length ? rows : [item("li","empty",query ? "مفيش اسم مطابق." : "لسّه مفيش زوّار سجّلوا أسماءهم.")]));
}

function renderTasks() {
  if (!visitorData) return;
  const day = el("task-date").value;
  const tasks = visitorData.tasks.filter(task => !day || task.day === day);
  const done = tasks.filter(task => task.done).length;
  el("record-totals").replaceChildren(...[
    ["كل المهام",tasks.length],["مكتملة",done],["قيد الإنجاز",tasks.length-done],
  ].map(([label,value]) => {
    const metric = item("div","metric");
    metric.append(item("strong","",digits.format(value)),item("span","",label));
    return metric;
  }));
  const rows = [...tasks].reverse().map(task => {
    const row = item("li","record-item");
    row.append(item("span","record-name",task.name),
      item("span","record-date",dayFormat.format(new Date(task.day + "T00:00:00Z"))),
      item("span","record-state" + (task.done ? " done" : ""),task.done ? "مكتملة" : "قيد الإنجاز"));
    return row;
  });
  el("record-tasks").replaceChildren(...(rows.length ? rows : [item("li","empty",day ? "مفيش مهام مسجّلة في اليوم ده." : "الزائر ده لسه ما سجّلش مهام.")]));
}

async function selectVisitor(id, {keepDate = false} = {}) {
  selected = id;
  const request = ++selectionRequest;
  if (!keepDate) el("task-date").value = "";
  renderVisitors();
  el("selected-visitor").textContent = "جاري تحميل المهام…";
  el("record-data").hidden = true;
  visitorData = undefined;
  try {
    const data = await api("/api/admin/visitors/" + encodeURIComponent(id));
    if (request !== selectionRequest) return;
    visitorData = data;
    const {visitor} = data;
    el("selected-visitor").textContent = visitor.name + " · رقم الملف " + profileReference(visitor.id) + " · أول دخول " + timestamp.format(visitor.created_at);
    el("record-data").hidden = false;
    renderTasks();
  } catch (error) {
    if (request === selectionRequest) el("selected-visitor").textContent = error.message;
  }
}

async function refresh() {
  const button = el("refresh");
  button.disabled = true;
  try {
    records = (await api("/api/admin/visitors")).visitors;
    renderVisitors();
    if (selected && records.some(record => record.id === selected)) await selectVisitor(selected,{keepDate:true});
  } catch (error) {
    announce(error.message);
  } finally { button.disabled = false; }
}

el("visitor-search").addEventListener("input",renderVisitors);
el("task-date").addEventListener("change",renderTasks);
el("clear-date").addEventListener("click",() => {el("task-date").value="";renderTasks();});
el("refresh").addEventListener("click",refresh);
const save = el("settings").querySelector("button");
api("/api/content").then(content => {
  for (const key of settingsFields) el("setting-"+key).value=content[key];
  el("setting-suggestions").value=content.suggestions.join("\n");
  save.disabled=false;
}).catch(error => announce(error.message));

el("settings").addEventListener("submit",async event => {
  event.preventDefault();
  save.disabled=true;
  try {
    const content=Object.fromEntries(settingsFields.map(key => [key,el("setting-"+key).value]));
    content.suggestions=el("setting-suggestions").value.split(/\r?\n/);
    await api("/api/admin/settings","PUT",content);
    announce("تم حفظ التغييرات.");
  } catch (error) { announce(error.message); }
  finally {save.disabled=false;}
});
refresh();


