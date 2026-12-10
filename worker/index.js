const DEFAULTS = Object.freeze({
  title:"رفيق المذاكرة",
  tagline:"خطّط لمذاكرتك وتابع إنجازك يوم بيوم.",
  welcome:"أهلًا يا {name}! جاهز تبدأ مذاكرة النهارده؟",
  progress:"برافو يا {name}! خلّصت مهمة. كمّل كده!",
  complete:"ممتاز يا {name}! أنجزت كل مهام اليوم.",
  suggestions:["مراجعة الدرس","حلّ تمارين","تلخيص الدرس","اختبار سريع"],
});
const COOKIE = "__Host-study_session";
const SESSION_AGE = 60 * 60 * 24 * 365;
const COOKIE_HEADERS = "Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + SESSION_AGE;
const NO_CACHE = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const TYPES = {
  css:"text/css; charset=utf-8", html:"text/html; charset=utf-8",
  js:"application/javascript; charset=utf-8", jpg:"image/jpeg", png:"image/png", ttf:"font/ttf", txt:"text/plain; charset=utf-8",
};
const clean = input => typeof input === "string" ? input.trim().replace(/\s+/g," ") : "";
const json = (payload, status = 200, headers) => Response.json(payload,{status,headers:{...NO_CACHE,...headers}});
const error = (status, text) => json({error:text},status);

function asset(path, {head = false, admin = false} = {}) {
  const data = Object.hasOwn(ASSETS,path) && ASSETS[path];
  if (!data) return new Response("Not Found",{status:404,headers:NO_CACHE});
  const extension = path.split(".").at(-1);
  const headers = {...NO_CACHE,
    "Content-Type":TYPES[extension],
    "Referrer-Policy":"no-referrer",
    "Cache-Control":admin ? "no-store" : path.startsWith("/assets/") ? "public, max-age=3600" : "no-cache",
  };
  if (extension === "html") {
    headers["Content-Security-Policy"] = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com";
    if (admin) headers["X-Robots-Tag"] = "noindex";
  }
  return new Response(head ? null : Uint8Array.from(atob(data), ch => ch.charCodeAt(0)),{headers});
}

function ownerAccess(request, env) {
  const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  if (!email) return "anonymous";
  const owner = env.STUDY_OWNER_EMAIL?.trim().toLowerCase();
  return owner && email === owner ? "owner" : "forbidden";
}

const DASHBOARD_COOKIE = "__Host-study_dashboard";
const DASHBOARD_COOKIE_OPTIONS = "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800";

function equalSecret(a,b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let index=0; index<a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

async function dashboardToken(env) {
  const key = env.STUDY_DASHBOARD_SHARE_KEY;
  if (!/^[a-f0-9]{64}$/.test(key ?? "")) return null;
  return digest("study-shared-dashboard-v1:" + key);
}

async function sharedDashboardAccess(request,env) {
  const cookie = request.headers.get("Cookie") ?? "";
  const value = cookie.match(/(?:^|;\s*)__Host-study_dashboard=([a-f0-9]{64})(?:;|$)/)?.[1];
  return Boolean(value && equalSecret(value,await dashboardToken(env)));
}

async function grantSharedDashboard(request,env) {
  const payload = await body(request);
  const token = await dashboardToken(env);
  if (!token || !equalSecret(payload?.key,env.STUDY_DASHBOARD_SHARE_KEY)) {
    return error(403,"رابط لوحة التحكم غير صالح.");
  }
  return json({access:true},200,{"Set-Cookie":DASHBOARD_COOKIE + "=" + token + DASHBOARD_COOKIE_OPTIONS});
}


function bytesToHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2,"0")).join("");
}

async function digest(token) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))));
}

function sessionToken(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  return cookie.match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([0-9a-f]{64})(?:;|$)"))?.[1];
}

async function visitor(db, token) {
  if (!token) return null;
  const tokenDigest = await digest(token);
  return db.prepare(
    "SELECT id, name, last_seen_at, fixed_code_name FROM visitors WHERE session_digest = ? " +
    "UNION ALL SELECT v.id, v.name, v.last_seen_at, v.fixed_code_name FROM visitor_sessions s " +
    "JOIN visitors v ON v.id = s.visitor_id WHERE s.session_digest = ? LIMIT 1",
  ).bind(tokenDigest,tokenDigest).first();
}

function sessionHeaders(token) {
  return {"Set-Cookie":COOKIE + "=" + token + "; " + COOKIE_HEADERS};
}

function newSessionToken() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

async function fixedCode(env, id, name) {
  const keyText = env.STUDY_FIXED_CODE_KEY;
  if (!/^[a-f0-9]{64}$/.test(keyText ?? "")) throw new Error("Fixed login codes are not configured");
  const utf8 = new TextEncoder();
  const key = await crypto.subtle.importKey("raw",utf8.encode(keyText),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const tag = await crypto.subtle.sign("HMAC",key,utf8.encode("study-fixed-code-v1:" + id));
  return "@" + name + "##" + bytesToHex(new Uint8Array(tag).slice(0,12));
}

function readLoginCode(input) {
  if (typeof input !== "string") return null;
  const named = input.trim().normalize("NFC").match(/^@(.{1,60})##([0-9a-f]{24})$/iu);
  if (named) return "@" + clean(named[1]) + "##" + named[2].toLowerCase();
  const legacy = input.replace(/[\s-]+/g,"").toLowerCase();
  return /^[0-9a-f]{32}$/.test(legacy) ? legacy : null;
}

async function showFixedCode(env, user) {
  const db = env.DB;
  const name = user.fixed_code_name ?? user.name.normalize("NFC");
  const value = await fixedCode(env,user.id,name);
  if (user.fixed_code_name) return value;
  const set = await db.prepare(
    "UPDATE visitors SET fixed_code_name = ?, fixed_code_digest = ? WHERE id = ? AND fixed_code_name IS NULL RETURNING id",
  ).bind(name,await digest(value),user.id).first();
  if (set) return value;
  const current = await db.prepare("SELECT fixed_code_name FROM visitors WHERE id = ?").bind(user.id).first();
  return fixedCode(env,user.id,current.fixed_code_name);
}
async function seen(db, user) {
  const now = Date.now();
  if (now - user.last_seen_at < 60000) return;
  await db.prepare("UPDATE visitors SET last_seen_at = MAX(last_seen_at, ?) WHERE id = ?").bind(now,user.id).run();
}

async function body(request) {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return null;
  if (Number(request.headers.get("Content-Length")) > 65536) return null;
  const raw = await request.text();
  if (raw.length > 65536) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const value = new Date(day + "T00:00:00Z");
  return Number.isFinite(+value) && value.toISOString().slice(0,10) === day;
}

function taskData(task) {
  const name = clean(task?.name);
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(task?.id ?? "") || typeof task?.id !== "string" ||
      !name || name.length > 120 || typeof task.done !== "boolean") return null;
  return {id:task.id,name,done:task.done};
}

async function tasks(db, id, day) {
  const query = day
    ? db.prepare("SELECT day, id, name, done FROM study_tasks WHERE visitor_id = ? AND day = ? ORDER BY created_at, id").bind(id,day)
    : db.prepare("SELECT day, id, name, done FROM study_tasks WHERE visitor_id = ? ORDER BY day, created_at, id").bind(id);
  const {results} = await query.all();
  return results.map(row => ({...row,done:Boolean(row.done)}));
}

async function insertTasks(db, user, rows) {
  const statements = [];
  const now = Date.now();
  for (let i=0; i<rows.length; i+=15) {
    const chunk = rows.slice(i,i+15);
    const values = chunk.map(() => "(?, ?, ?, ?, ?, ?)").join(", ");
    const params = chunk.flatMap((task, j) => [user,task.day,task.id,task.name,Number(task.done),now+i+j]);
    statements.push(db.prepare("INSERT OR IGNORE INTO study_tasks (visitor_id, day, id, name, done, created_at) VALUES " + values).bind(...params));
  }
  if (statements.length) await db.batch(statements);
}

async function resumeProfile(db, user, token) {
  await seen(db,user);
  return json({profile:{id:user.id,name:user.name},tasks:await tasks(db,user.id)},200,sessionHeaders(token));
}

async function register(request, env, token, current) {
  const db = env.DB;
  if (current) return resumeProfile(db,current,token);
  const data = await body(request);
  const name = clean(data?.name).normalize("NFC");
  if (!name || name.length > 60) return error(400,"اكتب اسمك في حدود ٦٠ حرف.");
  const id = crypto.randomUUID();
  const newToken = newSessionToken();
  const code = await fixedCode(env,id,name);
  const now = Date.now();
  await db.prepare(
    "INSERT INTO visitors (id,session_digest,name,created_at,last_seen_at,fixed_code_name,fixed_code_digest) VALUES (?,?,?,?,?,?,?)",
  ).bind(id,await digest(newToken),name,now,now,name,await digest(code)).run();
  return json({profile:{id,name},tasks:[],loginCode:code},201,sessionHeaders(newToken));
}

async function login(request, db, token, current) {
  if (current) return resumeProfile(db,current,token);
  const code = readLoginCode((await body(request))?.code);
  if (!code) return error(400,"اكتب كود الدخول كامل زي ما هو.");
  const newToken = newSessionToken();
  const codeDigest = await digest(code);
  const issued = await db.prepare(
    "INSERT INTO visitor_sessions (session_digest,visitor_id) " +
    "SELECT ?, id FROM visitors WHERE fixed_code_digest = ? OR login_code_digest = ? RETURNING visitor_id",
  ).bind(await digest(newToken),codeDigest,codeDigest).first();
  if (!issued) return error(401,"الكود غير صحيح. انسخ كود ملفك كامل وجرّب تاني.");
  const user = await db.prepare("SELECT id, name, last_seen_at FROM visitors WHERE id = ?")
    .bind(issued.visitor_id).first();
  return resumeProfile(db,user,newToken);
}
async function visitorApi(request, env, path) {
  const db = env.DB;
  const method = request.method;
  const token = sessionToken(request);
  const user = await visitor(db,token);
  if (path === "/api/profile" && method === "POST") return register(request,env,token,user);
  if (path === "/api/login" && method === "POST") return login(request,db,token,user);
  if (!user) return error(401,"سجّل اسمك أو ادخل بكود ملفك.");
  if (path === "/api/me" && method === "GET") return resumeProfile(db,user,token);
  if (path === "/api/profile/code" && method === "POST") {
    return json({loginCode:await showFixedCode(env,user)});
  }
  if (path === "/api/profile" && method === "DELETE") {
    const data = await body(request);
    if (data?.confirm !== "حذف") return error(400,"اكتب كلمة «حذف» للتأكيد.");
    await db.prepare("DELETE FROM visitors WHERE id = ?").bind(user.id).run();
    return json({deleted:true},200,{"Set-Cookie":COOKIE + "=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"});
  }

  if (path === "/api/profile" && method === "PATCH") {
    const data = await body(request);
    const name = clean(data?.name).normalize("NFC");
    if (!name || name.length > 60) return error(400,"اكتب اسم في حدود ٦٠ حرف.");
    await db.prepare("UPDATE visitors SET name = ?, last_seen_at = ? WHERE id = ?")
      .bind(name,Date.now(),user.id).run();
    return json({profile:{id:user.id,name}});
  }

  if (path === "/api/import" && method === "POST") {
    const data = await body(request);
    if (!Array.isArray(data?.tasks) || data.tasks.length > 75) return error(400,"تعذّر قراءة المهام القديمة.");
    const rows = data.tasks.map(item => {
      const task = taskData(item);
      return task && validDay(item.day) ? {...task,day:item.day} : null;
    });
    if (rows.some(row => !row)) return error(400,"فيه مهمة قديمة بياناتها غير صالحة.");
    await insertTasks(db,user.id,rows);
    await seen(db,user);
    return json({imported:true});
  }
  if (path === "/api/tasks" && method === "POST") {
    const data = await body(request);
    const day = data?.day;
    if (!validDay(day) || typeof data?.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.id)) {
      return error(400,"بيانات المهمة غير صالحة.");
    }
    if (data.action === "add") {
      const task = taskData({...data,done:false});
      if (!task) return error(400,"اكتب اسم المهمة في حدود ١٢٠ حرف.");
      await insertTasks(db,user.id,[{...task,day}]);
    } else if (data.action === "set" && typeof data.done === "boolean") {
      await db.prepare("UPDATE study_tasks SET done = ? WHERE visitor_id = ? AND day = ? AND id = ?")
        .bind(Number(data.done),user.id,day,data.id).run();
    } else if (data.action === "delete") {
      await db.prepare("DELETE FROM study_tasks WHERE visitor_id = ? AND day = ? AND id = ?")
        .bind(user.id,day,data.id).run();
    } else return error(400,"اختار إجراء صالح للمهمة.");
    await seen(db,user);
    return json({day,tasks:await tasks(db,user.id,day)});
  }
  return error(404,"الطلب غير متاح.");
}

async function readContent(db) {
  const row = await db.prepare("SELECT content FROM study_content WHERE id = 1").first();
  return row ? {...DEFAULTS,...JSON.parse(row.content)} : DEFAULTS;
}

async function ownerApi(request, env, path) {
  const access = ownerAccess(request,env);
  if (access !== "owner" && !await sharedDashboardAccess(request,env)) return error(access === "anonymous" ? 401 : 403,"افتح لوحة التحكم بحساب المالك أو برابط مشاركتها.");
  const db = env.DB;
  if (path === "/api/admin/visitors" && request.method === "GET") {
    const {results} = await db.prepare(
      "SELECT v.id,v.name,v.created_at,v.last_seen_at,COUNT(t.id) AS task_count,COALESCE(SUM(t.done),0) AS done_count " +
      "FROM visitors v LEFT JOIN study_tasks t ON t.visitor_id = v.id GROUP BY v.id ORDER BY v.last_seen_at DESC,v.id",
    ).all();
    return json({visitors:results});
  }
  const match = path.match(/^\/api\/admin\/visitors\/([a-f0-9-]{36})$/);
  if (match && request.method === "GET") {
    const user = await db.prepare("SELECT id,name,created_at,last_seen_at FROM visitors WHERE id = ?").bind(match[1]).first();
    if (!user) return error(404,"الملف غير موجود.");
    return json({visitor:user,tasks:await tasks(db,user.id)});
  }
  if (path === "/api/admin/settings" && request.method === "PUT") {
    const data = await body(request);
    const content = Object.fromEntries(["title","tagline","welcome","progress","complete"].map(key => [key,clean(data?.[key])]));
    if (!content.title || content.title.length > 42 || Object.entries(content).some(([,value]) => !value || value.length > 180)) {
      return error(400,"املا الاسم والرسائل، واكتب كل رسالة في حدود ١٨٠ حرف.");
    }
    if (!Array.isArray(data?.suggestions)) return error(400,"اكتب كل اقتراح في سطر.");
    content.suggestions = [...new Set(data.suggestions.map(clean).filter(Boolean))];
    if (content.suggestions.length > 6 || content.suggestions.some(value => value.length > 60)) {
      return error(400,"اكتب لحد ٦ اقتراحات في حدود ٦٠ حرف لكل واحد.");
    }
    await db.prepare("INSERT INTO study_content (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content")
      .bind(JSON.stringify(content)).run();
    return json(content);
  }
  return error(404,"الطلب غير متاح.");
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const head = method === "HEAD";
  if (path.startsWith("/api/")) {
    if (method !== "GET" && request.headers.get("Origin") !== url.origin) return error(403,"افتح التطبيق من رابط الموقع الأصلي.");
    if (path === "/api/content" && method === "GET") return json(await readContent(env.DB));
    if (path === "/api/admin/share" && method === "POST") return grantSharedDashboard(request,env);
    if (path.startsWith("/api/admin/")) return ownerApi(request,env,path);
    return visitorApi(request,env,path);
  }
  if (method !== "GET" && !head) return error(405,"الطلب غير متاح.");
  if (path === "/admin/shared") {
    const authorized = ownerAccess(request,env) === "owner" || await sharedDashboardAccess(request,env);
    return asset(authorized ? "/admin.html" : "/admin-share.html",{head,admin:true});
  }
  if (path === "/admin" || path === "/admin/" || path === "/admin.html") {
    const access = ownerAccess(request,env);
    if (access === "anonymous") return new Response(null,{status:302,headers:{...NO_CACHE,Location:"/signin-with-chatgpt?return_to=%2Fadmin"}});
    if (access !== "owner") return error(403,"لوحة الإدارة متاحة لمالك رفيق المذاكرة فقط.");
    return asset("/admin.html",{head,admin:true});
  }
  return asset(path === "/" ? "/index.html" : path,{head});
}

export default {
  async fetch(request, env) {
    try { return await handle(request,env); }
    catch (cause) {
      console.error("Study planner request failed",cause?.name);
      return error(500,"الخدمة غير متاحة مؤقتًا. جرّب مرة تانية.");
    }
  },
};







