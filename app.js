const STORE_KEYS = {
  exams: "finalExamTimer.exams",
  lastHall: "finalExamTimer.lastHall",
  screenHall: "finalExamTimer.screenHall",
  preview: "finalExamTimer.previewMode",
  semester: "finalExamTimer.semester",
  academicYear: "finalExamTimer.academicYear",
  fileName: "finalExamTimer.exams.fileName",
  examsMirror: "examTimerData",
  attendanceTime: "finalExamTimer.attendanceTime",
  hallMsg: "finalExamTimer.hallMsg",
  beepTones: "finalExamTimer.beepTones",
  supportChairName: "finalExamTimer.supportChairName",
  supportChairTitle: "finalExamTimer.supportChairTitle",
  beepStartDuration: "finalExamTimer.beepStartDuration",
  beepHalfDuration: "finalExamTimer.beepHalfDuration",
  beepFifteenDuration: "finalExamTimer.beepFifteenDuration",
  beepAbsenceDuration: "finalExamTimer.beepAbsenceDuration",
  beepAbsenceEnabled: "finalExamTimer.beepAbsenceEnabled",
  beepEndDuration: "finalExamTimer.beepEndDuration",
  beepStartEnabled: "finalExamTimer.beepStartEnabled",
  beepHalfEnabled: "finalExamTimer.beepHalfEnabled",
  beepFifteenEnabled: "finalExamTimer.beepFifteenEnabled",
  beepEndEnabled: "finalExamTimer.beepEndEnabled",
  timerPosition: "finalExamTimer.timerPosition",
  operationLog: "finalExamTimer.operationLog"
};

// تنبيه أمني: لا توجد كلمات مرور أو رموز افتراضية. الدخول للمسؤولين عبر Google فقط،
// ورمز لجنة الدعم يُتحقَّق منه في قواعد Firestore (انظر firestore.rules).
const FIRESTORE_DOCS = {
  settings: ["settings", "config"],
  exams: ["examData", "main"]
};

const PRIMARY_ADMIN_EMAIL = "ah.3rafat@gmail.com";
const OWNER_NAME = "د. أحمد عرفات حسن";
// الأدوار: مدير النظام (حساب Google) + أدوار حسابات البريد والرمز (يديرها الخادم). التنفيذ الفعلي في قواعد Firestore.
const ROLE_LABELS = {
  owner: "مدير النظام",
  deputy: "نائب رئيس لجنة دعم ومراقبة الامتحانات",
  chair: "رئيس لجنة دعم ومراقبة الامتحانات",
  dean: "عميد الكلية",
  asstdean: "مساعد العميد للشئون الأكاديمية والبحث العلمي",
  member: "عضو لجنة دعم ومراقبة الامتحانات",
  other: "أخرى"
};
const ROLE_KEYS = ["owner", "deputy", "chair", "dean", "asstdean", "member", "other"];
const TITLE_KEY_RE = /^t[0-9a-f]{10}$/;   // مفتاح المسمّى الوظيفي لدور «أخرى» (يحسبه الخادم ويخزّنه في مستند الحساب)
// اسم الدور كما يُعرض: دور «أخرى» يُعرض بمسماه الوظيفي
function roleLabelOf(role, title){ return role === "other" ? (String(title || "").trim() || ROLE_LABELS.other) : (ROLE_LABELS[role] || ""); }
// صلاحيات الأدوار القابلة للضبط من مدير النظام (مستند settings/permissions بمفاتيح مسطّحة مثل chair_stats).
// ما تفرضه قواعد Firestore فعليًا: stats (قراءة بيانات الإحصائيات) و notesRead / notesWrite و studentData (المفتاح المقفول؛ وتلزم معها كلمة السر). أما exportPdf / exportXlsx فتحكم الواجهة فقط
// (من يقرأ البيانات يستطيع تقنيًا تصديرها بأدواته الخاصة).
// «لجنة خاصة» في ملاحظات اللجنة موقوفة إلى أن تُنقل البيانات إلى سيرفر الجامعة.
// لإعادتها: أضف في firebase-config.js السطر  window.UTAS_SPECIAL_COMMITTEE = true;
const SPECIAL_COMMITTEE = window.UTAS_SPECIAL_COMMITTEE === true;
const PERM_ITEMS = [
  ["stats", "عرض الإحصائيات والتقارير"],
  ["exportPdf", "طباعة التقرير وتنزيله (PDF)"],
  ["exportXlsx", "تنزيل ملفات Excel و CSV"],
  ["notesRead", "عرض ملاحظات اللجنة"],
  ["notesWrite", "كتابة ملاحظات اللجنة"],
  ...(SPECIAL_COMMITTEE ? [["studentData", "بيانات طلبة اللجان الخاصة"]] : []),
  ["manage", "إدارة النظام والحسابات والإعدادات"]   // يضبطها مدير النظام وحده؛ تفتح أقسام الإدارة وكتابة الإعدادات وحسابات الأعضاء
];
const PERM_ROLE_COLS = ["deputy", "chair", "dean", "asstdean", "member"];   // أعمدة الأدوار الثابتة؛ تُضاف إليها أعمدة المسمّيات الوظيفية لدور «أخرى»
const PERM_DEFAULTS = {   // يجب أن تطابق permDefault() في firestore.rules
  deputy: { stats: 1, exportPdf: 1, exportXlsx: 1, notesRead: 1, notesWrite: 1, studentData: 0, manage: 1 },
  chair:  { stats: 1, exportPdf: 1, exportXlsx: 1, notesRead: 1, notesWrite: 0, studentData: 0, manage: 0 },
  dean:   { stats: 1, exportPdf: 1, exportXlsx: 1, notesRead: 1, notesWrite: 0, studentData: 0, manage: 0 },
  asstdean: { stats: 0, exportPdf: 0, exportXlsx: 0, notesRead: 1, notesWrite: 0, studentData: 0, manage: 0 },
  other:  { stats: 0, exportPdf: 0, exportXlsx: 0, notesRead: 1, notesWrite: 0, studentData: 0, manage: 0 },
  member: { stats: 0, exportPdf: 0, exportXlsx: 0, notesRead: 1, notesWrite: 1, studentData: 0, manage: 0 }
};
let rolePerms = {};
let customPerms = {};   // صلاحيات المسمّيات الوظيفية (دور «أخرى»): titleKey → { title, stats, exportPdf, … }
let adminTitle = "";
let adminTitleKey = "";
let adminPermRole = "";   // معرّف الدور في الصلاحيات: الدور نفسه، أو other:<titleKey>
let permsUnsubscribe = null;
const NOTE_TYPES = {
  primary_absent: "غياب مراقب أساسي",
  reserve_absent: "غياب مراقب احتياطي",
  reserve_call: "استدعاء احتياطي",
  cheating: "حالة غش",
  special: "لجنة خاصة",
  other: "أخرى"
};
const STAFF_API_PATH = "/api/staff";
/** عنوان دالة الحسابات: على Vercel (أو محليًا) نفس الموقع؛ وإن فُتح الموقع من سيرفر آخر (مثل سيرفر الجامعة) تُستدعى الدالة على
    العنوان المضبوط في firebase-config.js (STAFF_API_BASE). قيمة فارغة = نفس الموقع. */
function staffApiBase(){
  const base = typeof window.STAFF_API_BASE === "string" ? window.STAFF_API_BASE.trim().replace(/\/+$/, "") : "";
  const host = String(window.UTAS_API_HOST_OVERRIDE || location.hostname || "").toLowerCase();
  const sameHost = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".vercel.app");
  if (!base || sameHost || !/^https?:\/\/[^\/\s]+$/i.test(base)) return "";
  if (base.toLowerCase() === location.origin.toLowerCase()) return "";
  return base;
}
function staffApiUrl(){ return staffApiBase() + STAFF_API_PATH; }

// حدود الأمان للملفات والبيانات
const MAX_EXCEL_BYTES = 8 * 1024 * 1024;     // أقصى حجم لملف Excel
const MAX_EXCEL_ROWS = 6000;                 // أقصى عدد صفوف يُقرأ من الملف
const MAX_CELL_LENGTH = 300;                 // أقصى طول لقيمة الخلية
const EXAM_DOC_MAX_BYTES = 900000;           // حد مستند Firestore ≈ 1MiB — نترك هامشًا
const SUPPORT_SESSION_MS = 11 * 60 * 60 * 1000;
const EXAM_COLUMNS = ["رمز المقرر", "اسم المقرر", "الشعبة", "اليوم", "التاريخ", "الفترة", "عدد الطلاب", "القاعة"];
const LEGACY_SECRET_LOCAL_KEYS = ["finalExamTimer.password", "finalExamTimer.supportCode", "finalExamTimer.adminLoggedIn", "finalExamTimer.supportLoggedIn"];
try { LEGACY_SECRET_LOCAL_KEYS.forEach(k => { localStorage.removeItem(k); sessionStorage.removeItem(k); }); } catch {}

let cloudDb = null;
let cloudReady = false;
let cloudListenersAttached = false;
let cloudInitialLoadDone = false;
let suppressCloudSave = false;
let cloudStatusText = "";
let cloudSettingsCache = {};
let cloudRowsCache = null;
let cloudFirstSyncResolved = false;
let pendingCloudUploadAfterInit = false;
let cloudAuth = null;
let cloudAuthReady = false;
let authInitialResolved = false;
let supportAccessGranted = false;
let lastKnownExamsUpdatedAt = 0;
let hallRequestWatchers = new Map();
let adminUserEmail = "";
let adminAuthorized = false;
let adminRole = "";
let adminName = "";
let staffUnsubscribe = null;
let notesUnsubscribe = null;
let committeeNotesCache = [];
let wakeLock = null;
let wakeLockRequested = false;
let supportRequestsUnsubscribe = null;
let hallRequestsUnsubscribe = null;
let supportKnownRequestIds = new Set();
let currentSupportDraft = null;
let attendanceModalShown = false;
let attendanceSubmitted = false;
let attendanceSubmitInProgress = false;
let supportAbsenceRequestsCache = [];
let supportAttendanceReportsCache = [];
let attendanceReportsUnsubscribe = null;
let supportRequestsCache = [];
let earlyFinishDraft = null;
let attendanceReopened = null;          // تقرير الغياب الذي أعادت اللجنة فتحه لهذه القاعة
let supportRowsCache = [];
let hallMessagesCache = [];
let hallMessagesUnsubscribe = null;
let supportWakeInterval = null;
let currentHallLockId = "";
let currentHallLockKey = "";
let currentSessionId = sessionStorage.getItem("finalExamTimer.sessionId") || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
sessionStorage.setItem("finalExamTimer.sessionId", currentSessionId);
// نسخ التبويب ينسخ هوية الجلسة معه: لكل تبويب حيّ هوية وحده، وإلا فُتحت القاعة في تبويبين
const sessionIdReady = (async () => {
  if (!navigator.locks) return;
  const hold = (id, waitMs) => new Promise(done => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), waitMs);
    navigator.locks.request("utas-session-" + id, { signal: c.signal }, () => { clearTimeout(t); done(true); return new Promise(() => {}); }).catch(() => { clearTimeout(t); done(false); });
  });
  if (await hold(currentSessionId, 2000)) return;      // المهلة: تحديث الصفحة قد يسبق تحرير الهوية من الصفحة السابقة
  currentSessionId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  sessionStorage.setItem("finalExamTimer.sessionId", currentSessionId);
  await hold(currentSessionId, 500);
})().catch(() => {});
let hallLockHeartbeatTimer = null;
let hallLocksUnsubscribe = null;
let currentHallLockUnsubscribe = null;
let hallLockPollTimer = null;
let suppressHallLockForceClose = false;
let currentHallLockOpenedAt = 0;
let lastForceReleaseHandledSerial = "";

function hasFirebaseConfig(){
  const cfg = window.FIREBASE_CONFIG;
  return !!(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
}
function firestoreDoc(pathParts){
  if (!cloudDb || !window.firebase || !window.firebase.firestore) return null;
  return cloudDb.collection(pathParts[0]).doc(pathParts[1]);
}

function hasFirebaseAuth(){
  return !!(window.firebase && window.firebase.auth);
}
function normalizeEmail(email){
  return String(email || "").trim().toLowerCase();
}
function staffDoc(email){
  if (!cloudDb) return null;
  return cloudDb.collection("staff").doc(normalizeEmail(email));
}
function committeeNotesCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("committeeNotes");
}
function supportRequestsCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("supportRequests");
}

// إشعار اللجنة إلى قاعة: مستند واحد لكل قاعة يحمل آخر إشعار
function hallMessagesCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("hallMessages");
}

function operationLogsCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("operationLogs");
}

async function deleteCollectionDocs(collectionRef, chunkSize = 450){
  if (!collectionRef || !window.firebase || !window.firebase.firestore) return 0;
  let deleted = 0;
  while (true) {
    const snap = await collectionRef.limit(chunkSize).get();
    if (snap.empty) break;
    const batch = cloudDb.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < chunkSize) break;
  }
  return deleted;
}

function clearLocalExamRelatedStorage(){
  const prefixes = [
    'finalExamTimer.attendanceSubmitted.',
    'finalExamTimer.absenceTotal.',
    'finalExamTimer.earlyFinished.',
    'finalExamTimer.finishedSections',
    'finalExamTimer.finishedAt',
    'finalExamTimer.hallLock.',
    'finalExamTimer.supportRequest.'
  ];
  const exact = [STORE_KEYS.exams, STORE_KEYS.examsMirror, STORE_KEYS.fileName, 'finalExamTimer.exams.updatedAt', 'examTimerData.updatedAt'];
  try {
    exact.forEach(k => localStorage.removeItem(k));
    Object.keys(localStorage).forEach(k => { if (prefixes.some(p => k.startsWith(p))) localStorage.removeItem(k); });
  } catch {}
}
function getCurrentAdminLabel(){
  const u = cloudAuth && cloudAuth.currentUser;
  return (u && u.email) ? normalizeEmail(u.email) : (adminUserEmail || "مسؤول");   // السجل يحفظ البريد (تفرضه القواعد)؛ الاسم للعرض فقط
}
function pushLocalOperationLog(entry){
  try {
    const rows = JSON.parse(localStorage.getItem(STORE_KEYS.operationLog) || "[]");
    rows.unshift(entry);
    localStorage.setItem(STORE_KEYS.operationLog, JSON.stringify(rows.slice(0, 100)));
  } catch {}
}
function logAdminOperation(action, details=""){
  const entry = { action:String(action || "").slice(0, 120), details:String(details || "").slice(0, 600), user:getCurrentAdminLabel(), atMs:Date.now(), at:new Date().toISOString() };
  pushLocalOperationLog(entry);
  // السجل السحابي غير قابل للتعديل أو الحذف، وتفرض القواعد أن يطابق user بريد الحساب الموثّق.
  if (operationLogsCollection() && adminSessionActive()) operationLogsCollection().add(entry).catch(()=>{});
  renderOperationLog();
}
async function renderOperationLog(){
  const box = document.getElementById("operationLogList");
  if (!box) return;
  let rows = [];
  if (operationLogsCollection()) {
    try {
      const snap = await operationLogsCollection().orderBy("atMs", "desc").limit(80).get();
      snap.forEach(doc => rows.push(doc.data() || {}));
    } catch {}
  }
  if (!rows.length) { try { rows = JSON.parse(localStorage.getItem(STORE_KEYS.operationLog) || "[]"); } catch { rows = []; } }
  const body = rows.map(r => {
    const d = r.atMs ? new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), { dateStyle:"short", timeStyle:"short" }).format(new Date(Number(r.atMs))) : "";
    return `<tr><td>${escapeHtml(toArabicDigits(d))}</td><td>${escapeHtml(r.user||"")}</td><td>${escapeHtml(r.action||"")}</td><td>${escapeHtml(r.details||"")}</td></tr>`;
  }).join("");
  box.innerHTML = `<table class="support-hall-table"><thead><tr><th>التاريخ</th><th>المستخدم</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>${body || '<tr><td colspan="4">لا توجد عمليات مسجلة بعد.</td></tr>'}</tbody></table>`;
}
// اشتقاق بصمة الرمز في المتصفح (PBKDF2). لا يُخزَّن الرمز نفسه في أي مكان؛
// والبصمة تُحفظ في مستند private/supportAccess الذي لا يقرؤه العملاء أبدًا،
// وتقارنها قواعد Firestore نفسها عند إنشاء جلسة الدعم.
async function deriveSupportCodeHash(code){
  if (!window.crypto || !window.crypto.subtle) throw new Error("CRYPTO_UNAVAILABLE");
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(String(code)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name:"PBKDF2", hash:"SHA-256", salt: enc.encode("utas-exam-timer/support-code/v1"), iterations: 150000 }, keyMaterial, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function getAttendanceTimeMinutes(){
  const raw = (cloudSettingsCache && cloudSettingsCache.attendanceTime) || localStorage.getItem(STORE_KEYS.attendanceTime) || "30";
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 30;
}
function getBeepDurationSetting(kind){
  const map = { start: [STORE_KEYS.beepStartDuration, "beepStartDuration", 3], half: [STORE_KEYS.beepHalfDuration, "beepHalfDuration", 3], fifteen: [STORE_KEYS.beepFifteenDuration, "beepFifteenDuration", 1], end: [STORE_KEYS.beepEndDuration, "beepEndDuration", 10], absence: [STORE_KEYS.beepAbsenceDuration, "beepAbsenceDuration", 1] };
  const item = map[kind] || map.half;
  const raw = (cloudSettingsCache && cloudSettingsCache[item[1]]) || localStorage.getItem(item[0]) || String(item[2]);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : item[2];
}
function isBeepEnabled(kind){
  const map = { start: [STORE_KEYS.beepStartEnabled, "beepStartEnabled"], half: [STORE_KEYS.beepHalfEnabled, "beepHalfEnabled"], fifteen: [STORE_KEYS.beepFifteenEnabled, "beepFifteenEnabled"], end: [STORE_KEYS.beepEndEnabled, "beepEndEnabled"], absence: [STORE_KEYS.beepAbsenceEnabled, "beepAbsenceEnabled"] };
  const item = map[kind] || map.half;
  const cloudVal = cloudSettingsCache ? cloudSettingsCache[item[1]] : undefined;
  const localVal = localStorage.getItem(item[0]);
  const raw = cloudVal !== undefined ? String(cloudVal) : (localVal !== null ? localVal : "true");
  return raw !== "false" && raw !== "0";
}
function playConfiguredBeep(kind){
  if (isBeepEnabled(kind)) playBeep(getBeepDurationSetting(kind), getBeepTone(kind));
}
function attendanceReportsCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("attendanceReports");
}
function hallLocksCollection(){
  if (!cloudDb) return null;
  return cloudDb.collection("hallLocks");
}
// جلسة عضو موثّقة بأي دور (مدير/نائب/رئيس/عميد/عضو لجنة)
function staffSessionActive(){
  const u = cloudAuth && cloudAuth.currentUser;
  return !!(u && !u.isAnonymous && adminAuthorized && ROLE_KEYS.includes(adminRole));
}
// جلسة بصلاحية الإدارة الكاملة (مدير النظام، أو دور منحه مدير النظام «إدارة النظام والحسابات»؛ افتراضيًا نائب الرئيس فقط):
// كل بوابات الكتابة المشتركة تمرّ من هنا. المنع الفعلي تفرضه قواعد Firestore ودالة الخادم.
function adminSessionActive(){
  return staffSessionActive() && can("manage");
}
function permValue(role, key){
  if (typeof role === "string" && role.startsWith("other:")) {   // مسمّى وظيفي مخصّص
    const c = customPerms[role.slice(6)];
    if (c && typeof c[key] === "boolean") return c[key];
    return !!PERM_DEFAULTS.other[key];
  }
  const k = role + "_" + key;
  if (Object.prototype.hasOwnProperty.call(rolePerms, k) && typeof rolePerms[k] === "boolean") return rolePerms[k];
  return !!(PERM_DEFAULTS[role] && PERM_DEFAULTS[role][key]);
}
// صلاحية الجلسة الحالية: المدير كل شيء؛ غيره حسب مصفوفة الصلاحيات (والافتراضي إن لم تُضبط).
function can(key){
  if (!staffSessionActive()) return false;
  if (adminRole === "owner") return true;
  const pr = adminPermRole || adminRole;
  if (key === "notesRead" || key === "notesAny") return permValue(pr, "notesRead") || permValue(pr, "notesWrite");
  if (key === "studentData") return permValue(pr, key) && (permValue(pr, "notesRead") || permValue(pr, "notesWrite"));
  if (key === "exportPdf" || key === "exportXlsx") return permValue(pr, "stats") && permValue(pr, key);
  return permValue(pr, key);
}
function sessionCanViewStats(){ return can("stats"); }
function sessionCanWriteNotes(){ return can("notesWrite"); }
function sessionCanReadNotes(){ return can("notesRead"); }
function sessionIsOwner(){ return staffSessionActive() && adminRole === "owner"; }
function supportSessionActive(){
  return !!(supportAccessGranted || adminSessionActive());
}
function isSupportLoggedIn(){ return supportSessionActive(); }
function setAdminSupportButtonVisible(visible){
  const btn = document.getElementById("adminOpenSupportBtn");
  if (btn) btn.classList.toggle("hidden", !visible);
}
// يحدد هوية العضو ودوره: المالك = حساب Google الموثّق؛ غيره = حساب بريد/رمز له مستند دور فعّال وجلسة أحدث من آخر تغيير لرمزه.
async function resolveStaffIdentity(user){
  const email = normalizeEmail(user && user.email);
  if (!email || !cloudDb || user.emailVerified === false) return null;
  const providers = (user.providerData || []).map(p => p && p.providerId);
  if (email === PRIMARY_ADMIN_EMAIL) {
    return providers.includes("google.com") ? { role: "owner", name: OWNER_NAME } : null;
  }
  if (!providers.includes("password")) return null;
  try {
    const snap = await staffDoc(email).get();
    if (!snap.exists) return null;
    const d = snap.data() || {};
    if (d.disabled !== false || !ROLE_KEYS.includes(d.role) || d.role === "owner") return null;
    const tr = await user.getIdTokenResult();
    const authTime = Number(tr && tr.claims && tr.claims.auth_time) || 0;
    if (authTime && authTime < Number(d.tokensValidAfter || 0)) return null;   // جلسة أقدم من تغيير الرمز/الدور
    const title = d.role === "other" ? String(d.title || "").slice(0, 60) : "";
    const titleKey = d.role === "other" && TITLE_KEY_RE.test(String(d.titleKey || "")) ? String(d.titleKey) : "";
    return { role: d.role, name: String(d.name || "").slice(0, 80) || email, title, titleKey, mustChange: d.mustChangePassword === true };
  } catch (err) {
    console.error(err);
    return null;
  }
}
async function checkOwnSupportSession(uid){
  if (!cloudDb || !uid) return false;
  try {
    const snap = await cloudDb.collection("supportSessions").doc(uid).get();
    if (!snap.exists) return false;
    const exp = snap.data() && snap.data().expiresAt;
    const ms = exp && typeof exp.toMillis === "function" ? exp.toMillis() : 0;
    return ms > Date.now();
  } catch { return false; }
}
let authStateSerial = 0;
let pendingLoginCode = "";   // الرمز الذي كتبه صاحب الحساب للتو (يُحفظ في الذاكرة لحظات لإعادة التوثيق عند تغيير رمزه المؤقت فقط)
let supportLoginInFlight = false;   // أثناء إنشاء جلسة الدعم لا يُسمح لفحص قديم بالكتابة فوق النتيجة
async function handleAuthStateChanged(user){
  const serial = ++authStateSerial;
  if (user && user.isAnonymous && supportLoginInFlight) { authInitialResolved = true; return; }
  adminAuthorized = false;
  adminUserEmail = "";
  adminRole = "";
  adminName = "";
  // لا تُخفَّض صلاحية جلسة الدعم قبل اكتمال الفحص؛ وإلا حوّلت الصفحةُ اللجنةَ إلى الدخول أثناء الفحص.
  if (!user || !user.isAnonymous) supportAccessGranted = false;
  if (!user) {
    authInitialResolved = true;
    setCloudStatus(cloudStatusText || "متصل بالمزامنة السحابية عبر Firestore.");
    syncAuthDependentUi();
    return;
  }
  if (user.isAnonymous) {
    // جلسة لجنة الدعم (مجهولة) — ليست صلاحية مسؤول.
    const granted = await checkOwnSupportSession(user.uid);
    if (serial !== authStateSerial) return;
    supportAccessGranted = granted;
    authInitialResolved = true;
    syncAuthDependentUi();
    return;
  }
  const email = normalizeEmail(user.email);
  const ident = await resolveStaffIdentity(user);
  if (serial !== authStateSerial) return;
  authInitialResolved = true;
  if (!ident) {
    setCloudStatus("تم تسجيل الدخول بحساب غير مصرح له.");
    if (location.hash === "#admin") alert("هذا الحساب غير مصرح له بالدخول، أو جرى تعطيله أو تغيير رمزه. تواصل مع مدير النظام.");
    try { await cloudAuth.signOut(); } catch {}
    return;
  }
  if (ident.mustChange) {
    // رمز مؤقت وضعه المدير: لا جلسة إدارة ولا قراءة لأي بيانات (القواعد تمنعها أيضًا) حتى يختار صاحب الحساب رمزًا جديدًا
    setCloudStatus("يلزم تغيير الرمز المؤقت قبل المتابعة.");
    syncAuthDependentUi();
    openPasswordModal(true);
    return;
  }
  pendingLoginCode = "";
  adminAuthorized = true;
  adminUserEmail = email;
  adminRole = ident.role;
  adminName = ident.name;
  adminTitle = ident.title || "";
  adminTitleKey = ident.titleKey || "";
  adminPermRole = adminRole === "other" ? "other:" + adminTitleKey : adminRole;
  await loadPermsOnce();                 // الصلاحيات قبل رسم الواجهة كي لا تظهر أقسام ثم تختفي
  if (serial !== authStateSerial) return;
  setCloudStatus(`متصل بالمزامنة السحابية: ${ident.name} (${roleLabelOf(ident.role, ident.title)})`);
  syncAuthDependentUi();
  if (Date.now() - Date.parse(user.metadata?.lastSignInTime || "") < 60000) setLastActivity(Date.now());   // دخول جديد الآن
  clearAdminInactivityTimers(); resetAdminInactivity();   // تبدأ مراقبة الخمول مع الجلسة نفسها، لا مع أول حركة
  adminIdleTick();
  maybeAutoBackup();
}
function initCloudAuth(){
  if (!hasFirebaseConfig() || !hasFirebaseAuth()) { authInitialResolved = true; return; }
  try {
    cloudAuth = window.firebase.auth();
    cloudAuthReady = true;
    cloudAuth.onAuthStateChanged(user => { handleAuthStateChanged(user).catch(err => { console.error(err); authInitialResolved = true; }); });
  } catch (err) {
    console.error(err);
    cloudAuthReady = false;
    authInitialResolved = true;
  }
}
// الفشل مغلق: بدون جلسة مسؤول حقيقية وموثّقة لا يُسمح بأي كتابة مشتركة.
function isAdminAuthenticatedForWrite(){
  return adminSessionActive();
}
function cloudValueToArray(value){
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort((a,b) => Number(a) - Number(b))
      .map(k => value[k])
      .filter(Boolean);
  }
  return null;
}
function extractRowsFromCloudDoc(data){
  if (!data) return null;
  // الصيغة الجديدة: rowsJson فقط (تجنّب تكرار البيانات داخل مستند حدّه 1MiB).
  if (typeof data.rowsJson === "string" && data.rowsJson.trim()) {
    try { const parsed = JSON.parse(data.rowsJson); if (Array.isArray(parsed)) return parsed; } catch {}
  }
  const rowsDirect = cloudValueToArray(data.rows);
  if (rowsDirect) return rowsDirect;
  const rowsData = cloudValueToArray(data.examsData);
  if (rowsData) return rowsData;
  if (typeof data.examsJson === "string" && data.examsJson.trim()) {
    try { const parsed = JSON.parse(data.examsJson); return Array.isArray(parsed) ? parsed : null; } catch { return null; }
  }
  return null;
}
function isCloudEnabled(){ return cloudReady && hasFirebaseConfig(); }
function requireCloudForSharedSave(){
  if (!isCloudEnabled()) {
    alert("المزامنة السحابية غير مفعلة. لن تنتقل التعديلات بين الأجهزة. تأكد من firebase-config.js وقواعد Firestore.");
    return false;
  }
  if (!isAdminAuthenticatedForWrite()) {
    alert("يجب تسجيل الدخول بحساب إدارة مصرّح له قبل حفظ التعديلات (قد تكون الجلسة انتهت أو لا تملك صلاحية التعديل).");
    return false;
  }
  return true;
}
function isCloudStatusOnlineMessage(message){
  const text = String(message || "");
  if (!text) return !!cloudReady;
  if (/تعذر|غير مفعّل|غير مفعل|خطأ|تحقق|تنبيه|لم يتم|غير مصرح|فشل/.test(text)) return false;
  return /متصل|تم حفظ|مزامنة|سحابي|مسؤول/.test(text) || !!cloudReady;
}
function setCloudStatus(message){
  cloudStatusText = message || "";
  const online = isCloudStatusOnlineMessage(cloudStatusText);
  document.querySelectorAll("#cloudStatus,.cloud-status,.cloud-status-dot").forEach(el => {
    el.textContent = "";
    el.title = cloudStatusText || (online ? "متصل بالمزامنة السحابية" : "غير متصل بالمزامنة السحابية");
    el.setAttribute("aria-label", el.title);
    el.classList.toggle("cloud-online", online);
    el.classList.toggle("cloud-offline", !online);
  });
}

function shouldApplyForceRelease(settings){
  return false;
}
function applyForceReleaseFromSettings(settings){
  return;
}

function applyCloudRows(rows, stamp){
  rows = cloudValueToArray(rows);
  if (!Array.isArray(rows)) return false;
  cloudRowsCache = rows;
  suppressCloudSave = true;
  localStorage.setItem(STORE_KEYS.exams, JSON.stringify(rows));
  localStorage.setItem(STORE_KEYS.examsMirror, JSON.stringify(rows));
  localStorage.setItem("finalExamTimer.exams.updatedAt", String(stamp || Date.now()));
  localStorage.setItem("examTimerData.updatedAt", String(stamp || Date.now()));
  suppressCloudSave = false;
  cloudInitialLoadDone = true;
  refreshAllExams();
  if (currentHall) renderHall(currentHall); else populateHalls();
  updateStats();
  populateEditDates();
  updateDataFileInfo();
  return true;
}
function parseCloudRowsFromSettings(settings){
  return extractRowsFromCloudDoc(settings);
}
function initCloudSync(){
  if (cloudListenersAttached) return;
  if (!hasFirebaseConfig()) {
    cloudFirstSyncResolved = true;
    setCloudStatus("تنبيه: Firebase غير مفعّل. البيانات وكلمة المرور محفوظة محليًا فقط ولن تنتقل بين المتصفحات.");
    return;
  }
  if (!window.firebase || !window.firebase.firestore) {
    cloudFirstSyncResolved = true;
    setCloudStatus("تعذر تحميل Firestore. تحقق من اتصال الإنترنت أو إعدادات السكربت.");
    return;
  }
  try {
    if (!window.firebase.apps.length) window.firebase.initializeApp(window.FIREBASE_CONFIG);
    initCloudAuth();
    cloudDb = window.firebase.firestore();
    cloudReady = true;
    cloudListenersAttached = true;
    setCloudStatus("متصل بالمزامنة السحابية عبر Firestore.");

    firestoreDoc(FIRESTORE_DOCS.exams).onSnapshot(snap => {
      // القراءة فقط: لا تقوم شاشات العرض بأي كتابة على بيانات الامتحانات (ثغرة سابقة: رفع تلقائي من أي زائر).
      if (snap.exists) {
        const data = snap.data() || {};
        const rows = extractRowsFromCloudDoc(data);
        lastKnownExamsUpdatedAt = Number(data.updatedAt || 0) || 0;
        if (rows) applyCloudRows(rows, data.updatedAt || Date.now());
      }
      cloudFirstSyncResolved = true;
      try { if (!currentHall) populateHalls(); } catch (e) { console.error(e); }   // بعد وصول بيانات السحابة الأولى: حدّث رسالة الشاشة الرئيسية
    }, err => {
      console.error(err);
      cloudFirstSyncResolved = true;
      try { if (!currentHall) populateHalls(); } catch (e2) { console.error(e2); }
      setCloudStatus("تعذر قراءة بيانات Firestore. تحقق من Rules أو إعدادات المشروع.");
    });

    firestoreDoc(FIRESTORE_DOCS.settings).onSnapshot(snap => {
      const settings = snap.exists ? (snap.data() || {}) : {};
      // (حُذف الإنشاء التلقائي لمستند الإعدادات من أي زائر — كان يكتب كلمة المرور الافتراضية ورمز الدعم علنًا)
      cloudSettingsCache = settings;
      purgeLegacySecretsIfNeeded();
      applyForceReleaseFromSettings(settings);
      suppressCloudSave = true;
      if (settings.semester) localStorage.setItem(STORE_KEYS.semester, String(settings.semester));
      if (settings.academicYear) localStorage.setItem(STORE_KEYS.academicYear, String(settings.academicYear));
      if (settings.fileName) localStorage.setItem(STORE_KEYS.fileName, String(settings.fileName));
      if (settings.beepTones) localStorage.setItem(STORE_KEYS.beepTones, JSON.stringify(settings.beepTones));
      if (settings.hallMsg) localStorage.setItem(STORE_KEYS.hallMsg, JSON.stringify(settings.hallMsg));
      if (settings.attendanceTime) localStorage.setItem(STORE_KEYS.attendanceTime, String(settings.attendanceTime));
      if (settings.supportChairName) localStorage.setItem(STORE_KEYS.supportChairName, String(settings.supportChairName));
      if (settings.supportChairTitle) localStorage.setItem(STORE_KEYS.supportChairTitle, String(settings.supportChairTitle));
      if (settings.beepStartDuration) localStorage.setItem(STORE_KEYS.beepStartDuration, String(settings.beepStartDuration));
      if (settings.beepHalfDuration) localStorage.setItem(STORE_KEYS.beepHalfDuration, String(settings.beepHalfDuration));
      if (settings.beepFifteenDuration) localStorage.setItem(STORE_KEYS.beepFifteenDuration, String(settings.beepFifteenDuration));
      if (settings.beepEndDuration) localStorage.setItem(STORE_KEYS.beepEndDuration, String(settings.beepEndDuration));
      if (settings.timerPosition) localStorage.setItem(STORE_KEYS.timerPosition, String(settings.timerPosition));
      if (settings.beepAbsenceDuration) localStorage.setItem(STORE_KEYS.beepAbsenceDuration, String(settings.beepAbsenceDuration));
      ["Start","Half","Fifteen","End","Absence"].forEach(k => { const prop = "beep" + k + "Enabled"; const key = STORE_KEYS["beep" + k + "Enabled"]; if (settings[prop] !== undefined && key) localStorage.setItem(key, String(settings[prop])); });
      if (settings.updatedAt) localStorage.setItem("finalExamTimer.exams.updatedAt", String(settings.updatedAt));
      suppressCloudSave = false;
      const cloudRows = parseCloudRowsFromSettings(settings);
      if (cloudRows) applyCloudRows(cloudRows, settings.updatedAt || Date.now());
      setTitles();
      applyTimerPositionSetting();
      updateDataFileInfo();
      updateStats();
      populateEditDates();
      if (!currentHall) populateHalls();
    }, err => {
      console.error(err);
      setCloudStatus("تعذر قراءة إعدادات Firestore. تحقق من Rules أو إعدادات المشروع.");
    });
  } catch (err) {
    console.error(err);
    cloudReady = false;
    cloudFirstSyncResolved = true;
    setCloudStatus("خطأ في الاتصال بالمزامنة السحابية. تحقق من firebase-config.js وقواعد Firestore.");
  }
}
// حذف الحقول السرية القديمة (password / supportCode) من المستند العام مرة واحدة عند دخول مسؤول.
let legacyPurgeRunning = false;
// أي كتابة إلى settings/config يجب ألا تُبقي password/supportCode القديمين (تمنعها القواعد)؛ نُضمّن حذفهما إن كانا ما زالا موجودين.
function withLegacySecretDeletes(payload){
  const s = cloudSettingsCache || {};
  if (s.password === undefined && s.supportCode === undefined) return payload;
  const del = window.firebase.firestore.FieldValue.delete();
  return Object.assign({}, payload, { password: del, supportCode: del });
}
async function purgeLegacySecretsIfNeeded(){
  if (legacyPurgeRunning || !cloudReady || !adminSessionActive()) return;
  const s = cloudSettingsCache || {};
  if (s.password === undefined && s.supportCode === undefined) return;
  legacyPurgeRunning = true;
  try {
    const del = window.firebase.firestore.FieldValue.delete();
    await firestoreDoc(FIRESTORE_DOCS.settings).set({ password: del, supportCode: del }, { merge: true });
    delete cloudSettingsCache.password; delete cloudSettingsCache.supportCode;
    logAdminOperation("تنظيف أمني", "حذف كلمة المرور القديمة ورمز الدعم القديم من الإعدادات العامة");
    showAppToast("تم حذف الرموز القديمة المكشوفة. عيّن رمز دخول جديدًا للجنة الدعم من «إدارة المنصة».", 6000);
  } catch (err) { console.error(err); }
  finally { legacyPurgeRunning = false; }
}

async function saveCloudExams(rows){
  if (!cloudReady || suppressCloudSave) return false;
  if (!isAdminAuthenticatedForWrite()) { setCloudStatus("غير مصرح: لا توجد جلسة مسؤول صالحة."); return false; }
  try {
    const safeRows = Array.isArray(rows) ? rows : [];
    const rowsJson = JSON.stringify(safeRows);
    const bytes = new Blob([rowsJson]).size;
    if (bytes > EXAM_DOC_MAX_BYTES) {
      alert(`حجم بيانات الامتحانات (${Math.round(bytes/1024)} ك.ب) يتجاوز الحد المسموح في Firestore (حوالي 900 ك.ب). قلّل الأعمدة غير الضرورية أو قسّم الجدول.`);
      return false;
    }
    const stamp = Date.now();
    const fileName = localStorage.getItem(STORE_KEYS.fileName) || (cloudSettingsCache && cloudSettingsCache.fileName) || "";
    const ref = firestoreDoc(FIRESTORE_DOCS.exams);
    // معاملة تمنع الكتابة فوق تعديلات جهاز آخر (lost update). الكتابة كاملة (بلا merge) فتزول أي حقول قديمة لا تقبلها القواعد.
    await cloudDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const remote = snap.exists ? Number((snap.data() || {}).updatedAt || 0) : 0;
      if (lastKnownExamsUpdatedAt > 0 && remote > lastKnownExamsUpdatedAt) throw new Error("EXAM_CONFLICT");
      tx.set(ref, { rowsJson, rowCount: safeRows.length, updatedAt: stamp, fileName });
    });
    lastKnownExamsUpdatedAt = stamp;
    await firestoreDoc(FIRESTORE_DOCS.settings).set(withLegacySecretDeletes({ updatedAt: stamp, fileName }), { merge: true });
    setCloudStatus("تم حفظ البيانات سحابيًا ومزامنتها.");
    return true;
  } catch (err) {
    console.error(err);
    if (String(err && err.message).includes("EXAM_CONFLICT")) {
      setCloudStatus("تعارض: عُدّلت البيانات من جهاز آخر.");
      alert("عُدّلت بيانات الامتحانات من جهاز أو مسؤول آخر أثناء عملك، لذلك لم يُحفظ تعديلك حمايةً لتلك التعديلات.\nسيتم تحميل أحدث نسخة تلقائيًا؛ راجعها ثم أعد تنفيذ تعديلك.");
      return false;
    }
    setCloudStatus("تعذر حفظ البيانات في Firestore. تحقق من Rules.");
    alert("لم يتم حفظ البيانات سحابيًا. تحقق من قواعد Firestore وصلاحيات حسابك.");
    return false;
  }
}
function saveCloudSettings(partial){
  if (!cloudReady || suppressCloudSave) return Promise.resolve(false);
  if (!isAdminAuthenticatedForWrite()) return Promise.resolve(false);
  try {
    const payload = { ...(partial || {}), settingsUpdatedAt: Date.now() };
    delete payload.password; delete payload.supportCode;
    cloudSettingsCache = { ...(cloudSettingsCache || {}), ...payload };
    return firestoreDoc(FIRESTORE_DOCS.settings).set(withLegacySecretDeletes(payload), { merge: true }).then(() => true).catch(err => {
      console.error(err);
      setCloudStatus("تعذر حفظ الإعدادات في Firestore.");
      alert("لم يتم حفظ الإعدادات سحابيًا. تحقق من Firestore Rules.");
      return false;
    });
  }
  catch (err) { console.error(err); setCloudStatus("تعذر حفظ الإعدادات في Firestore."); return Promise.resolve(false); }
}
let allExams = [];
let currentHall = "";
let activePeriodExams = [];
let currentPeriod = null;
let timerInterval = null;
let refreshInterval = null;
let endHandled = false;
let halfHandled = false;
let fifteenMinuteHandled = false;
let startHandled = false;
let modalResolve = null;
let audioCtx = null;
let pendingExcelRows = null;
let pendingExcelFileName = "";

function pad(n){ return String(n).padStart(2,"0"); }
function clean(v){ return String(v ?? "").trim(); }
function toNumber(v){ const n = Number(String(v ?? "0").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))); return Number.isFinite(n) ? n : 0; }
function unique(arr){ return [...new Set(arr.filter(Boolean))]; }
function LOC(tag){ return (window.UTASI18N && window.UTASI18N.intl) ? window.UTASI18N.intl(tag) : tag; }
function toArabicDigits(value){
  // Display western Arabic numerals (0-9), not Eastern Arabic/Indic numerals.
  return String(value)
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
}

function getStoredExams(){
  // مصدر البيانات الأساسي للعرض والإعدادات واحد فقط.
  // نقرأ من المفتاح الأساسي، ثم من مفتاح احتياطي للتوافق مع النسخ السابقة.
  const keys = [STORE_KEYS.exams, STORE_KEYS.examsMirror];
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // توحيد المصدر فورًا حتى تقرأ الصفحة الرئيسية نفس البيانات المعدلة.
          if (key !== STORE_KEYS.exams) saveExamsLocal(parsed);
          return parsed;
        }
      }
    } catch {}
  }

  // أول تشغيل فقط: نستخدم البيانات التجريبية، ثم نحفظها في المفتاح الأساسي.
  const sample = Array.isArray(window.SAMPLE_EXAMS) ? window.SAMPLE_EXAMS : [];
  if (sample.length) saveExamsLocal(sample);
  return sample;
}
function saveExamsLocal(rows){
  // كتابة محلية فقط (لا تلمس السحابة أبدًا) — تُستعمل عند القراءة من نسخ قديمة.
  const payload = JSON.stringify(Array.isArray(rows) ? rows : []);
  try {
    localStorage.setItem(STORE_KEYS.exams, payload);
    localStorage.setItem(STORE_KEYS.examsMirror, payload);
  } catch {}
}
function notifyDataChanged(){
  try {
    window.dispatchEvent(new CustomEvent("exam-data-changed"));
    const bc = new BroadcastChannel("finalExamTimer");
    bc.postMessage({ type:"exam-data-changed", at:Date.now() });
    setTimeout(() => bc.close(), 200);
  } catch {}
}
async function saveExams(rows, shouldNotify = true){
  const normalizedRows = Array.isArray(rows) ? rows : [];
  const payload = JSON.stringify(normalizedRows);
  const stamp = String(Date.now());
  // نكتب في مفتاحين لمنع مشكلة قراءة صفحة من مفتاح وصفحة أخرى من مفتاح مختلف.
  localStorage.setItem(STORE_KEYS.exams, payload);
  localStorage.setItem(STORE_KEYS.examsMirror, payload);
  localStorage.setItem("finalExamTimer.exams.updatedAt", stamp);
  localStorage.setItem("examTimerData.updatedAt", stamp);

  let cloudSaved = true;
  if (cloudReady && !suppressCloudSave) {
    const examsSaved = await saveCloudExams(normalizedRows);
    const settingsSaved = await saveCloudSettings({ updatedAt: stamp });
    cloudSaved = !!(examsSaved && settingsSaved);
  }

  if (shouldNotify) notifyDataChanged();
  return cloudSaved;
}
async function saveExamsWithMeta(rows, fileName = "", shouldNotify = true){
  let metaSaved = true;
  if (fileName) {
    localStorage.setItem(STORE_KEYS.fileName, fileName);
    if (cloudReady && !suppressCloudSave) metaSaved = await saveCloudSettings({ fileName });
  }
  const rowsSaved = await saveExams(rows, shouldNotify);
  return !!(metaSaved && rowsSaved);
}
function getLastUpdateText(){
  const stamp = localStorage.getItem("finalExamTimer.exams.updatedAt") || localStorage.getItem("examTimerData.updatedAt") || "";
  if (!stamp) return "غير محدد";
  const d = new Date(Number(stamp));
  if (Number.isNaN(d.getTime())) return "غير محدد";
  return toArabicDigits(new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), {year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit"}).format(d));
}
function updateDataFileInfo(){
  const nameEl = document.getElementById("currentFileName");
  const updatedEl = document.getElementById("currentFileUpdated");
  if (nameEl) nameEl.textContent = localStorage.getItem(STORE_KEYS.fileName) || "غير محدد";
  if (updatedEl) updatedEl.textContent = getLastUpdateText();
}
function clearExamStorage(){
  [
    STORE_KEYS.exams,
    STORE_KEYS.examsMirror,
    "finalExamTimer.exams.updatedAt",
    "examTimerData.updatedAt",
    STORE_KEYS.fileName,
    "finalExamTimer.exams.v13",
    "finalExamTimer.exams.v12",
    "finalExamTimer.exams.v11",
    "finalExamTimer.exams.v10",
    "finalExamTimer.exams.v9",
    "finalExamTimer.exams.v8",
    "finalExamTimer.exams.v7",
    "finalExamTimer.exams.v6",
    "finalExamTimer.exams.v5",
    "finalExamTimer.exams.v4",
    "finalExamTimer.exams.v3",
    "finalExamTimer.exams.v2"
  ].forEach(k => localStorage.removeItem(k));
  notifyDataChanged();
}


function formatTopDate(date = new Date()){
  const greg = new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), { weekday:"long", year:"numeric", month:"long", day:"numeric" }).format(date);
  let hijri = "";
  try { hijri = new Intl.DateTimeFormat(LOC("ar-SA-u-nu-latn-ca-islamic-umalqura"), { day:"numeric", month:"long", year:"numeric" }).format(date); }
  catch { hijri = new Intl.DateTimeFormat(LOC("ar-SA-u-nu-latn-ca-islamic"), { day:"numeric", month:"long", year:"numeric" }).format(date); }
  return `${toArabicDigits(greg)}<br>${toArabicDigits(hijri)}`;
}
function updateTopDate(){
  document.querySelectorAll("#dateLine,.date-line").forEach(el => el.innerHTML = formatTopDate());
}
function updateCopyright(){
  document.querySelectorAll(".copyright").forEach(el => { el.textContent = `© Dr. Ahmed Arafat ${toArabicDigits(new Date().getFullYear())}`; });
}
function updateFullscreenButtons(){
  const isFull = !!document.fullscreenElement;
  document.body.classList.toggle("is-fullscreen", isFull);
  document.querySelectorAll(".fullscreen-btn").forEach(btn => {
    const label = isFull ? "تصغير الشاشة" : "ملء الشاشة";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.querySelector(".fs-open")?.classList.toggle("hidden", isFull);
    btn.querySelector(".fs-close")?.classList.toggle("hidden", !isFull);
  });
}

async function enableWakeLock(){
  if (wakeLockRequested || wakeLock) return;
  if (!("wakeLock" in navigator)) return;
  try {
    wakeLockRequested = true;
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; wakeLockRequested = false; });
  } catch (err) {
    wakeLock = null;
    wakeLockRequested = false;
    console.warn("Wake Lock unavailable", err);
  }
}
async function disableWakeLock(){
  try {
    if (wakeLock) await wakeLock.release();
  } catch {}
  wakeLock = null;
  wakeLockRequested = false;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && currentPeriod) {
    const now = new Date();
    if (now.getTime() >= currentPeriod.start.getTime() - EXAM_GATE_MS && now < currentPeriod.end && !endHandled) enableWakeLock();
  }
});

function unlockAudio(){
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch {}
}
// نغمات التنبيه: تُولَّد في المتصفح بلا ملفات. كل نغمة نوتات [التردد، البداية، الطول، القوة] تتكرر كل period ثانية حتى انتهاء المدة
const BEEP_TONES = {
  beep: { label: "صفارة قصيرة", type: "sine", period: 0.45, notes: [[900, 0, 0.34, 0.35]] },
  chime: { label: "دينغ دونغ", type: "sine", period: 1.7, ring: true, notes: [[784, 0, 0.7, 0.38], [587, 0.5, 1, 0.38]] },
  triple: { label: "ثلاث نغمات", type: "sine", period: 1.4, notes: [[523, 0, 0.28, 0.35], [659, 0.24, 0.28, 0.35], [784, 0.48, 0.55, 0.38]] },
  bell: { label: "جرس", type: "sine", period: 1.7, ring: true, notes: [[880, 0, 1.5, 0.32], [1760, 0, 0.9, 0.12], [2429, 0, 0.5, 0.08]] },
  soft: { label: "نغمة هادئة", type: "sine", period: 1.6, soft: true, notes: [[440, 0, 1.2, 0.3], [660, 0.1, 1.1, 0.12]] },
  whisper: { label: "هادئة جدًا", type: "sine", period: 2, soft: true, notes: [[392, 0, 1.6, 0.07], [523, 0.15, 1.4, 0.03]] },
  digital: { label: "منبّه رقمي", type: "square", period: 0.9, notes: [[1175, 0, 0.12, 0.2], [1175, 0.18, 0.12, 0.2], [1175, 0.36, 0.12, 0.2]] },
  alarm: { label: "إنذار", type: "triangle", period: 0.6, notes: [[960, 0, 0.28, 0.4], [720, 0.3, 0.28, 0.4]] }
};
let beepOutput = null;
function playBeep(durationSeconds = 1, tone = "beep"){
  try {
    unlockAudio();
    if (!audioCtx || audioCtx.state === "suspended") return;
    const d = BEEP_TONES[tone] || BEEP_TONES.beep, now = audioCtx.currentTime;
    if (beepOutput) { try { beepOutput.disconnect(); } catch {} }   // نغمة جديدة توقف السابقة
    const out = beepOutput = audioCtx.createGain();
    out.connect(audioCtx.destination);
    for (let t = now; t < now + durationSeconds - 0.01; t += d.period) {
      for (const [freq, at, len, power] of d.notes) {
        const a = t + at, attack = d.soft ? 0.25 : 0.02;
        if (at && t > now && a >= now + durationSeconds) continue;    // الدورة الأولى كاملة دائمًا
        const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
        osc.type = d.type;
        osc.frequency.setValueAtTime(freq, a);
        gain.gain.setValueAtTime(0.0001, a);
        gain.gain.exponentialRampToValueAtTime(power, a + attack);
        if (!d.ring) gain.gain.setValueAtTime(power, a + Math.max(attack, len - (d.soft ? 0.5 : 0.08)));   // ثابتة ثم تخفت؛ والجرس يخفت تدريجيًا
        gain.gain.exponentialRampToValueAtTime(0.0001, a + len);
        osc.connect(gain); gain.connect(out);
        osc.start(a); osc.stop(a + len + 0.03);
      }
    }
  } catch {}
}
const BEEP_KINDS = ["start", "half", "fifteen", "end", "absence", "support"];   // absence: طلب إعادة إدخال الغياب في القاعة، support: إشعار جديد في صفحة اللجنة
function getBeepTone(kind){
  let m = cloudSettingsCache && cloudSettingsCache.beepTones;
  if (!m) { try { m = JSON.parse(localStorage.getItem(STORE_KEYS.beepTones) || "null"); } catch {} }
  return m && BEEP_TONES[m[kind]] ? m[kind] : "beep";
}
function toneOptions(value){ return Object.entries(BEEP_TONES).map(([k, t]) => `<option value="${k}"${k === value ? " selected" : ""}>${escapeHtml(t.label)}</option>`).join(""); }
function fillBeepTones(){ BEEP_KINDS.forEach(k => { const s = document.querySelector(`[data-tone="${k}"]`); if (s) s.innerHTML = toneOptions(getBeepTone(k)); }); }
function initBeepTones(){
  document.querySelector('[data-settings-section="timer-alerts"]')?.addEventListener("click", e => {
    const b = e.target.closest("[data-tone-play]"); if (!b) return;
    const row = b.closest(".alert-setting-row, .hall-msg-row"), sec = row.matches(".hall-msg-row") ? Number(document.getElementById("hallMsgSoundSec").value) || 1 : Number(row.querySelector('input[type="number"]')?.value) || 2;
    playBeep(Math.min(sec, 3), row.querySelector("[data-tone]").value);
  });
}
function bindAudioUnlock(){
  ["pointerdown", "keydown", "touchstart"].forEach(evt => {
    document.addEventListener(evt, unlockAudio, { once:false, passive:true });
  });
}
function bindFullscreenButton(){
  bindAudioUnlock();
  document.querySelectorAll("#fullScreenBtn,.fullscreen-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      unlockAudio();
      try {
        if (document.fullscreenElement) { if (screenLocked()) return; await document.exitFullscreen(); }
        else await document.documentElement.requestFullscreen();
        updateFullscreenButtons();
      } catch {}
    });
  });
  document.addEventListener("fullscreenchange", updateFullscreenButtons);
  updateFullscreenButtons();
}

// ===== شاشة القاعة: القاعة التي تخصّ هذا الجهاز، والقفل على ملء الشاشة أثناء اختبارها، والخمول بعد انتهائه بعشر دقائق
const EXAM_GATE_MS = 15 * 60 * 1000;
const HALL_IDLE_AFTER_MS = 10 * 60 * 1000;
const HALL_IDLE_TOUCH_MS = 2 * 60 * 1000;      // لمس الشاشة الخاملة يُظهرها دقيقتين
const FINISHED_AT_KEY = "finalExamTimer.finishedAt";
let hallIdleTouchedAt = 0;
let hallSwitching = false;
function getScreenHall(){
  const h = localStorage.getItem(STORE_KEYS.screenHall) || "";
  return h && allExams.some(e => e.hall === h) ? h : "";
}
function setScreenHall(hall){
  if (!hall || localStorage.getItem(STORE_KEYS.screenHall) === hall) return;
  try { localStorage.setItem(STORE_KEYS.screenHall, hall); localStorage.setItem(HALL_MOVE_SEEN, String(Math.max(0, ...Object.values(hallMoves()).map(m => Number(m && m.at) || 0)))); } catch {}
}
// نقل الشاشات عن بُعد: المدير يطلب من جهازه نقل شاشة قاعة إلى أخرى، فتنفّذه الشاشة بنفسها متى لم يكن عليها امتحان.
// كل أمر يسري مرة واحدة، وعلى الشاشات التي خُصصت للقاعة قبله فقط.
const HALL_MOVE_SEEN = "finalExamTimer.hallMoveSeen";
function hallMoves(){ const m = cloudSettingsCache && cloudSettingsCache.hallMoves; return m && typeof m === "object" ? m : {}; }
function applyHallMove(){
  const own = localStorage.getItem(STORE_KEYS.screenHall) || "", m = own && !currentHall && hallMoves()[own];
  if (!m || !(Number(m.at) > (Number(localStorage.getItem(HALL_MOVE_SEEN)) || 0))) return;
  [STORE_KEYS.screenHall, STORE_KEYS.lastHall].forEach(k => localStorage.removeItem(k));
  const select = document.getElementById("hallSelect"); if (select) select.value = "";
  if (m.to) { localStorage.setItem(STORE_KEYS.screenHall, m.to); localStorage.setItem(STORE_KEYS.lastHall, m.to); }
  localStorage.setItem(HALL_MOVE_SEEN, String(m.at));
}
function getFinishedAtMap(){ try { return JSON.parse(localStorage.getItem(FINISHED_AT_KEY) || "{}") || {}; } catch { return {}; } }
function hallExamRunning(hall, now = Date.now()){
  return !!hall && allExams.some(e => e.hall === hall && getExamStart(e) <= now && getExamEnd(e) > now && !isSectionFinished(e));
}
function hallExamOpen(hall, now = Date.now()){   // من ربع ساعة قبل الاختبار حتى نهايته
  return !!hall && allExams.some(e => e.hall === hall && getExamStart(e).getTime() - EXAM_GATE_MS <= now && getExamEnd(e) > now && !isSectionFinished(e));
}
function hallHasLaterToday(hall, now = Date.now()){
  return !!hall && !isPreviewMode() && allExams.some(e => { if (e.hall !== hall || isSectionFinished(e)) return false; const s = getExamStart(e); return s > now && isSameDay(s, new Date(now)); });
}
// هل يسمح المتصفح بملء الشاشة بلا لمسة؟ (سياسة AutomaticFullscreenAllowedForUrls في Chrome وEdge)
let autoFullscreenAllowed = false;
function detectAutoFullscreen(){
  try { navigator.permissions.query({ name: "fullscreen", allowWithoutGesture: true }).then(s => { const set = () => { autoFullscreenAllowed = s.state === "granted"; }; set(); s.onchange = set; }).catch(() => {}); } catch {}
}
// نهاية الاختبار: عودة إلى الوضع الطبيعي. إن كان للقاعة اختبار لاحق اليوم والمتصفح لا يملأ الشاشة إلا بلمسة، تبقى ممتلئة (مع زر التصغير) ليبدأ التالي ممتلئًا
function leaveFullscreenAfterExam(hall){
  if (document.fullscreenElement && (autoFullscreenAllowed || !hallHasLaterToday(hall))) document.exitFullscreen().catch(() => {});
}
function isScreenFull(){ return !!document.fullscreenElement || !!window.matchMedia?.("(display-mode: fullscreen)").matches; }
// لا تصغير من فتح القاعة قبل اختبارها بربع ساعة حتى نهايته (حسابات اللجنة والإدارة بعد دخولها غير مقيّدة)
function screenLocked(){
  return !isPreviewMode() && !staffSessionActive() && !supportAccessGranted && hallExamOpen(currentHall || getScreenHall());
}
// متى انتهى آخر اختبار اليوم في القاعة؟ صفر إن كان فيها اختبار جارٍ أو قريب
function hallEndedAt(hall, now = Date.now()){
  const today = new Date(now), at = getFinishedAtMap();
  let last = 0;
  for (const e of allExams) {
    if (e.hall !== hall) continue;
    const s = getExamStart(e), t = getExamEnd(e).getTime(), done = isSectionFinished(e);
    if (!done && now >= s.getTime() - EXAM_GATE_MS && now < t) return 0;
    if (!isSameDay(s, today) || s.getTime() > now) continue;
    last = Math.max(last, done ? Math.min(t, Number(at[sectionExamKey(e)]) || t) : t);
  }
  return last <= now ? last : 0;
}
function hallIdleDue(now = Date.now()){
  if (isPreviewMode() || location.hash === "#admin" || location.hash === "#support") return false;
  const hall = currentHall || getScreenHall();
  const ended = hall ? hallEndedAt(hall, now) : 0;
  return !!ended && now - ended >= HALL_IDLE_AFTER_MS;
}
function setHallIdle(on){
  const box = document.getElementById("idleScreen");
  if (!box || box.classList.contains("hidden") === !on) return;
  box.classList.toggle("hidden", !on);
  document.body.classList.toggle("hall-idle", on);
}
function hallScreenTick(){
  const now = Date.now(), locked = screenLocked(), full = isScreenFull();
  document.body.classList.toggle("fs-locked", locked && full);
  const onDisplay = location.hash !== "#admin" && location.hash !== "#support", hall = currentHall || getScreenHall();
  if (locked && !full && currentHall && onDisplay) {   // تلقائيًا إن سمح المتصفح، وإلا مع أي لمسة للشاشة
    armAutoFullscreen();
    if (autoFullscreenAllowed || navigator.userActivation?.isActive) enterAutoFullscreen();
  }
  // بين اختبارين في اليوم نفسه يبقى الجهاز مستيقظًا (بشاشة سوداء) لتُفتح القاعة وحدها؛ وبعد آخر اختبار يُترك لينام
  if (!currentHall) { if (onDisplay && hallHasLaterToday(hall, now)) enableWakeLock(); else disableWakeLock(); }
  // اختبار تالٍ حان وقت فتحه والشاشة ما زالت على «انتهى الوقت»
  if (currentHall && endHandled && currentPeriod && onDisplay && now >= currentPeriod.end.getTime() + 2 * 60000 && !hallSwitching && getExamsForHall(currentHall).length) {
    hallSwitching = true; renderHall(currentHall).finally(() => { hallSwitching = false; }); return;
  }
  if (!hallIdleDue(now)) { hallIdleTouchedAt = 0; setHallIdle(false); return; }
  if (currentHall) {                            // انتهت الدقائق العشر والقاعة ما زالت مفتوحة على «انتهى الوقت»
    document.querySelectorAll("#attendanceModal,#supportRequestModal,#earlyFinishModal,#hallMessageBar").forEach(el => el.classList.add("hidden"));
    goHome(false);
  }
  if (now - hallIdleTouchedAt < HALL_IDLE_TOUCH_MS) { setHallIdle(false); return; }
  setHallIdle(true);
}
function initHallScreen(){
  const wake = () => { hallIdleTouchedAt = Date.now(); setHallIdle(false); };
  document.getElementById("idleScreen")?.addEventListener("click", wake);
  document.addEventListener("keydown", () => { if (document.body.classList.contains("hall-idle")) wake(); });
  document.addEventListener("pointerdown", () => { if (hallIdleTouchedAt) hallIdleTouchedAt = Date.now(); }, { passive: true });
  detectAutoFullscreen();
  document.addEventListener("fullscreenchange", hallScreenTick);
  setInterval(hallScreenTick, 1000);
}
// الشاشة تُخصَّص وحدها للقاعة التي فُتحت عليها، وتُنقل إلى غيرها من هنا (من جهاز المدير) بلا لمسها
function paintHallMove(){
  const from = document.getElementById("hallMoveFrom"), to = document.getElementById("hallMoveTo"); if (!from || !to) return;
  const halls = unique(allExams.map(e => e.hall)).sort((a,b)=>a.localeCompare(b,"ar",{numeric:true})).map(h => `<option value="${escapeHtml(h)}" data-no-i18n>${escapeHtml(h)}</option>`).join("");
  const keep = [from.value, to.value];                 // تحديث الصفحة لا يمسح اختيارًا لم يُرسل بعد
  from.innerHTML = `<option value="">اختر القاعة</option>` + halls;
  to.innerHTML = `<option value="">اختر القاعة</option><option value="-">بلا تخصيص</option>` + halls;
  [from, to].forEach((sel, i) => { sel.value = keep[i]; if (sel.selectedIndex < 0) sel.value = ""; });
}
async function sendHallMove(){
  const from = document.getElementById("hallMoveFrom").value, target = document.getElementById("hallMoveTo").value, to = target === "-" ? "" : target;
  if (!from || !target) return alert("اختر القاعتين أولًا.");
  if (from === to) return alert("اختر قاعة مختلفة.");
  if (!requireCloudForSharedSave()) return;
  try {
    await saveCloudSettings({ hallMoves: { ...hallMoves(), [from]: { to, at: Date.now() } } });
    ["hallMoveFrom", "hallMoveTo"].forEach(id => { document.getElementById(id).value = ""; });
    logAdminOperation("نقل شاشة قاعة", `${from} ← ${to || "بلا تخصيص"}`);
    showAppToast("أُرسل الأمر، وتنفّذه الشاشة خلال ثوانٍ إن لم يكن عليها امتحان.", 4000);
  } catch (err) { console.error(err); alert("تعذر إرسال الأمر."); }
}

// ملء الشاشة تلقائيًا عند فتح القاعة. المتصفح لا يسمح بذلك إلا مع لمسة من المستخدم؛
// فإن رفض (أو أُعيد فتح القاعة بعد تحديث الصفحة) تُستخدم أول لمسة تالية مرة واحدة فقط، ولا يُفرض بعد خروج المستخدم بنفسه.
let autoFullscreenArmed = false;
async function enterAutoFullscreen(){
  if (document.fullscreenElement) return true;
  if (!document.documentElement.requestFullscreen) return false;
  try { await document.documentElement.requestFullscreen(); updateFullscreenButtons(); return true; }
  catch { return false; }
}
function onAutoFullscreenTouch(event){
  if (event.target.closest?.(".fullscreen-btn,#homeBtn,#topHomeBtn,.settings-link")) { disarmAutoFullscreen(); return; }
  disarmAutoFullscreen();
  if (currentHall) enterAutoFullscreen();
}
function armAutoFullscreen(){
  if (autoFullscreenArmed || document.fullscreenElement) return;
  autoFullscreenArmed = true;
  document.addEventListener("click", onAutoFullscreenTouch, true);
}
function disarmAutoFullscreen(){
  autoFullscreenArmed = false;
  document.removeEventListener("click", onAutoFullscreenTouch, true);
}
async function openHallFullscreen(hall){
  const wasFull = !!document.fullscreenElement;
  const entering = enterAutoFullscreen();   // قبل أي انتظار حتى لا تنتهي صلاحية اللمسة
  await renderHall(hall);
  const entered = await entering;
  if (currentHall !== hall) {               // القاعة مفتوحة على جهاز آخر أو لا امتحان لها
    if (entered && !wasFull && document.fullscreenElement && !screenLocked()) document.exitFullscreen().catch(() => {});
    return;
  }
  if (!entered) armAutoFullscreen();
}

function getExamSeason(date = new Date()){
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 12 && d >= 16) || (m === 1 && d <= 15)) {
    const semYear = m === 1 ? y - 1 : y;
    return { active:true, semester:`خريف ${semYear}`, academicYear:`${semYear} - ${semYear + 1}` };
  }
  if ((m === 5 && d >= 16) || (m === 6 && d <= 15)) {
    return { active:true, semester:`ربيع ${y}`, academicYear:`${y - 1} - ${y}` };
  }
  if ((m === 8 && d >= 16) || (m === 9 && d <= 7)) {
    return { active:true, semester:`صيف ${y}`, academicYear:`${y - 1} - ${y}` };
  }
  return { active:false };
}

// العام الأكاديمي: يُقبل بأي ترتيب («2026 - 2025» أو «2025/2026») ويُوحَّد إلى «2025 - 2026».
// سنة الفصل: الخريف = السنة الأولى، والربيع والصيفي = السنة الثانية.
function normalizeAcademicYear(value){
  const raw = String(value == null ? "" : value).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  const years = (raw.match(/\d{4}/g) || []).map(Number);
  if (!years.length) return null;
  if (years.length === 1) return { start: years[0], end: years[0], text: String(years[0]), consecutive: false, swapped: false };
  const a = Math.min(years[0], years[1]), b = Math.max(years[0], years[1]);
  return { start: a, end: b, text: `${a} - ${b}`, consecutive: b === a + 1, swapped: years[0] > years[1] };
}
function termYearFor(semester, ay){
  return String(semester || "").trim().startsWith("خريف") ? ay.start : ay.end;
}
function getDisplayTerm(){
  const fallback = getExamSeason();
  const storedSemester = localStorage.getItem(STORE_KEYS.semester);
  const storedAcademicYear = localStorage.getItem(STORE_KEYS.academicYear);
  if (storedSemester && storedAcademicYear) {
    const ay = normalizeAcademicYear(storedAcademicYear);
    if (ay) return { active:true, semester:`${storedSemester} ${termYearFor(storedSemester, ay)}`, academicYear: ay.text };
    return { active:true, semester:`${storedSemester} ${new Date().getFullYear()}`, academicYear: storedAcademicYear };
  }
  return fallback;
}

function setTitles(){
  const season = getDisplayTerm();
  const title = document.getElementById("pageTitle");
  const year = document.getElementById("academicYearTitle");
  if (!title) return;
  if (season.active) {
    title.textContent = `الامتحانات النهائية للفصل الدراسي (${season.semester})`;
    year.textContent = `للعام الأكاديمي ${season.academicYear}`;
  } else {
    title.textContent = "لا توجد امتحانات نهائية في الوقت الحالي";
    year.textContent = "";
  }
}

// أسماء الأشهر (إنجليزي مختصر + عربي بالتسميتين الشائعتين) لقراءة التواريخ المكتوبة بالحروف.
const MONTH_WORDS = [
  [1, /\b(jan|january)\b|يناير|كانون\s*الثاني|جانفي/i], [2, /\b(feb|february)\b|فبراير|شباط|فيفري/i],
  [3, /\b(mar|march)\b|مارس|آذار|اذار/i], [4, /\b(apr|april)\b|أبريل|ابريل|نيسان|أفريل/i],
  [5, /\b(may)\b|مايو|أيار|ايار/i], [6, /\b(jun|june)\b|يونيو|يونيه|حزيران|جوان/i],
  [7, /\b(jul|july)\b|يوليو|يوليه|تموز|جويلية/i], [8, /\b(aug|august)\b|أغسطس|اغسطس|(?<![\u0600-\u06FF])آب(?![\u0600-\u06FF])|غشت/i],
  [9, /\b(sep|sept|september)\b|سبتمبر|أيلول|ايلول/i], [10, /\b(oct|october)\b|أكتوبر|اكتوبر|تشرين\s*الأول|تشرين\s*الاول/i],
  [11, /\b(nov|november)\b|نوفمبر|تشرين\s*الثاني/i], [12, /\b(dec|december)\b|ديسمبر|كانون\s*الأول|كانون\s*الاول/i]
];
function isoFromYMD(y, m, d){
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
  return `${y}-${pad(m)}-${pad(d)}`;
}
// رقم تسلسلي لتاريخ Excel (أيام منذ 1899-12-30) ← YYYY-MM-DD؛ يُقبل بين سنتي 2000 و2100 فقط.
function isoFromExcelSerial(n){
  if (!(n >= 36526 && n <= 73415)) return "";
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return isoFromYMD(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
function normalizeDate(value){
  const raw = clean(value);
  if (!raw) return "";
  const arabicDigits = raw.replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  if (/^\d{5}(\.\d+)?$/.test(arabicDigits)) { const iso = isoFromExcelSerial(Number(arabicDigits)); if (iso) return iso; }
  const parts = arabicDigits.split(/[\/\-\.]/).map(p => p.trim()).filter(Boolean);
  if (parts.length === 3 && parts.every(p => /^\d+$/.test(p))) {
    let [a,b,c] = parts.map(Number);
    if (a > 31) return `${a}-${pad(b)}-${pad(c)}`;
    if (c < 100) {                       // سنة من خانتين (مثل 12/21/26 الناتجة عن تنسيق Excel الافتراضي شهر/يوم/سنة)
      const y = 2000 + c;
      if (a > 12) return isoFromYMD(y, b, a) || `${y}-${pad(b)}-${pad(a)}`;
      return isoFromYMD(y, a, b) || `${y}-${pad(a)}-${pad(b)}`;
    }
    if (b > 12 && a <= 12) return `${c}-${pad(a)}-${pad(b)}`;   // شهر/يوم/سنة صريح (اليوم لا يتجاوز 12 في خانة الشهر)
    return `${c}-${pad(b)}-${pad(a)}`;
  }
  // تاريخ بالحروف: «21-Dec-26» أو «الاثنين 21 ديسمبر 2026» أو «21 كانون الأول 2026»
  const mw = MONTH_WORDS.find(([, re]) => re.test(arabicDigits));
  if (mw) {
    const nums = (arabicDigits.match(/\d+/g) || []).map(Number);
    const dayN = nums.find(n => n >= 1 && n <= 31);
    const yearN = nums.filter(n => n !== dayN || nums.length === 1).find(n => n >= 100 || (n > 31 && n < 100)) || (nums.length >= 2 ? nums[nums.length - 1] : 0);
    const y = yearN && yearN < 100 ? 2000 + yearN : yearN;
    const iso = isoFromYMD(y, mw[0], dayN);
    if (iso) return iso;
  }
  const dt = new Date(raw);
  if (!isNaN(dt)) return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}`;
  return raw;
}

function parseTimePart(part){
  let s = clean(part).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  s = s.replace(/ص|صباحا|صباحًا/gi, " AM").replace(/م|مساء|مساءً/gi, " PM");
  const pm = /PM/i.test(s);
  const am = /AM/i.test(s);
  s = s.replace(/AM|PM/ig, "").trim();
  const m = s.match(/(\d{1,2})(?::(\d{1,2}))?/);
  if (!m) return null;
  let h = Number(m[1]);
  let min = Number(m[2] || 0);
  const explicitMeridiem = pm || am;
  // «04:55» بصفر بادئ وبخانتين = نمط 24 ساعة صريح (لا يُفسَّر مساءً). أما «4:55» أو «4» فتبقى قاعدة الفترة المسائية.
  const literal24 = !explicitMeridiem && m[1].length === 2 && m[1][0] === "0";
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  return { h, min, explicitMeridiem, literal24 };
}

function parsePeriod(period){
  const raw = clean(period).replace(/[–—−]/g, "-");
  const parts = raw.split("-").map(s => s.trim());
  if (parts.length < 2) return null;
  const start = parseTimePart(parts[0]);
  const end = parseTimePart(parts[1]);
  if (!start || !end) return null;

  // Exam schedules often write afternoon periods as 1 - 3 instead of 13:00 - 15:00.
  // If there is no AM/PM and the start hour is 1-7, treat it as afternoon — unless it is written
  // 24-hour style with a leading zero (04:55 - 05:15), which is taken literally.
  if (!start.explicitMeridiem && !start.literal24 && start.h >= 1 && start.h <= 7) start.h += 12;
  if (!end.explicitMeridiem && !end.literal24 && start.h >= 12 && end.h >= 1 && end.h <= 7) end.h += 12;

  let sMin = start.h * 60 + start.min;
  let eMin = end.h * 60 + end.min;
  if (eMin <= sMin) eMin += 12 * 60;
  if (eMin <= sMin) eMin += 12 * 60;
  return { startMinutes:sMin, endMinutes:eMin, startText:formatMinutes(sMin), endText:formatMinutes(eMin) };
}
function formatMinutes(total){
  total = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total/60))}:${pad(total%60)}`;
}
function combineDateTime(dateStr, minutes){
  const [y,m,d] = normalizeDate(dateStr).split("-").map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  dt.setMinutes(minutes);
  return dt;
}
function getSectionValue(row){
  return row && Object.prototype.hasOwnProperty.call(row, "الشعبة") ? row["الشعبة"] : row.section;
}
function getStudentsValue(row){
  return row && Object.prototype.hasOwnProperty.call(row, "عدد الطلاب") ? row["عدد الطلاب"] : row.students;
}
function setSectionValue(row, value){
  row["الشعبة"] = value;
}
function setStudentsValue(row, value){
  row["عدد الطلاب"] = value;
}

function normalizeExam(row){
  const period = parsePeriod(row["الفترة"] || row.period || "");
  return {
    courseCode: clean(row["رمز المقرر"] || row.courseCode),
    courseName: clean(row["اسم المقرر"] || row.courseName),
    section: clean(getSectionValue(row)),
    day: clean(row["اليوم"] || row.day),
    date: normalizeDate(row["التاريخ"] || row.examDate),
    periodRaw: clean(row["الفترة"] || row.period),
    students: toNumber(getStudentsValue(row)),
    hall: clean(row["القاعة"] || row.hall),
    period
  };
}
function refreshAllExams(){
  const rawRows = getStoredExams();
  allExams = rawRows.map(normalizeExam).filter(e => e.hall && e.date && e.period);
  return allExams;
}
function isSameDay(a,b){ return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate(); }
function isExamAvailable(exam, now = new Date()){
  if (!exam.period || !exam.date || !exam.hall) return false;
  const start = combineDateTime(exam.date, exam.period.startMinutes);
  const end = combineDateTime(exam.date, exam.period.endMinutes);
  const gate = new Date(start.getTime() - 15 * 60 * 1000);
  return now >= gate && now <= end;
}
function isPreviewMode(){ return localStorage.getItem(STORE_KEYS.preview) === "1"; }
function getAvailableHalls(){
  const now = new Date();
  if (isPreviewMode()) return unique(allExams.map(e => e.hall)).sort((a,b)=>a.localeCompare(b,"ar"));
  return unique(allExams.filter(e => isExamAvailable(e, now) && !isSectionFinished(e)).map(e => e.hall)).sort((a,b)=>a.localeCompare(b,"ar"));
}

function getExamStart(exam){ return combineDateTime(exam.date, exam.period.startMinutes); }
function getExamEnd(exam){ return combineDateTime(exam.date, exam.period.endMinutes); }
function formatShortDateTime(date){
  const day = new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), { weekday:"long" }).format(date);
  const d = `${pad(date.getDate())} / ${pad(date.getMonth()+1)} / ${date.getFullYear()}`;
  const t = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return { day: toArabicDigits(day), date: toArabicDigits(d), time: toArabicDigits(t) };
}
function getNearestFutureExam(now = new Date(), hall = ""){
  return allExams
    .filter(e => e.period && getExamStart(e) > now && (!hall || (e.hall === hall && !isSectionFinished(e))))
    .sort((a,b) => getExamStart(a) - getExamStart(b))[0] || null;
}
function getLastExamEnd(){
  const ends = allExams.filter(e => e.period).map(getExamEnd).filter(d => !isNaN(d));
  if (!ends.length) return null;
  return new Date(Math.max(...ends.map(d => d.getTime())));
}
function getFirstExamStart(){
  const starts = allExams.filter(e => e.period).map(getExamStart).filter(d => !isNaN(d));
  if (!starts.length) return null;
  return new Date(Math.min(...starts.map(d => d.getTime())));
}
// رمز الفصل: خريف/ربيع/صيف (يقبل «صيفي») + سنة الفصل نفسه (الخريف = السنة الأولى من العام، والباقي الثانية).
function termNameKey(name){
  const s = String(name || "").trim();
  if (s.startsWith("خر")) return "fall";
  if (s.startsWith("رب")) return "spring";
  if (s.startsWith("صي")) return "summer";
  return "";
}
function termPartsFromText(text){
  const m = String(text || "").replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim().match(/^(\S+)\s+(\d{4})$/);
  const key = m ? termNameKey(m[1]) : "";
  return key ? { key, year: Number(m[2]) } : null;
}
// فصل التاريخ: أكتوبر–منتصف مارس خريف، منتصف مارس–منتصف يوليو ربيع، منتصف يوليو–سبتمبر صيف (التواريخ غير المفهومة تُهمَل).
function termPartsOfDate(dateStr){
  const m0 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalizeDate(dateStr));
  if (!m0) return null;
  const y = Number(m0[1]), m = Number(m0[2]), d = Number(m0[3]);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const md = m * 100 + d;
  if (md >= 1001) return { key: "fall", year: y };
  if (md <= 315) return { key: "fall", year: y - 1 };
  if (md <= 715) return { key: "spring", year: y };
  return { key: "summer", year: y };
}
// فصل الجدول المرفوع = فصل التاريخ الأوسط بين تواريخه المفهومة؛ null إن لم يوجد تاريخ مفهوم.
function getScheduleTermParts(){
  const dates = allExams.map(e => normalizeDate(e.date)).filter(d => termPartsOfDate(d)).sort();
  if (!dates.length) return null;
  return termPartsOfDate(dates[Math.floor(dates.length / 2)]);
}
function scheduleMatchesTerm(registered){
  const sched = getScheduleTermParts();
  return !!sched && !!registered && sched.key === registered.key && sched.year === registered.year;
}
// هل مضت فترة امتحانات الفصل؟ (خريف: حتى نهاية يناير، ربيع: حتى نهاية يونيو، صيف: حتى منتصف سبتمبر).
function termExamPeriodEnded(term, now){
  if (!term) return false;
  const end = term.key === "fall" ? new Date(term.year + 1, 0, 31, 23, 59, 59)
    : term.key === "spring" ? new Date(term.year, 5, 30, 23, 59, 59)
    : new Date(term.year, 8, 15, 23, 59, 59);
  return now > end;
}
function getCurrentTermText(){
  const term = getDisplayTerm();
  if (term && term.active) return term;
  const fallback = getExamSeason(new Date());
  return fallback && fallback.active ? fallback : { active:true, semester:"الحالي", academicYear: localStorage.getItem(STORE_KEYS.academicYear) || "" };
}
function renderNoExamState(){
  const setup = document.getElementById("setupPanel");
  const view = document.getElementById("examView");
  const empty = document.getElementById("emptyState");
  if (!empty) return;
  setup?.classList.add("hidden");
  view?.classList.add("hidden");
  try { const select = document.getElementById("hallSelect"); if (select) select.value = ""; } catch {}
  empty.classList.remove("hidden");
  const now = new Date();
  const hall = getScreenHall();
  const nextInHall = hall ? getNearestFutureExam(now, hall) : null;
  const hallLine = () => {
    if (!nextInHall) return `<p>لا توجد امتحانات قادمة في هذه القاعة</p>`;
    const f = formatShortDateTime(getExamStart(nextInHall));
    return `<p>أقرب امتحان في هذه القاعة يوم ${escapeHtml(f.day)} ${escapeHtml(f.date)}</p><p>الساعة ${escapeHtml(f.time)}</p>`;
  };
  const term = getCurrentTermText();
  const ayLine = `<p>للعام الأكاديمي ${escapeHtml(term.academicYear || "")}</p>`;
  // الجدول المرفوع غير مرتبط بفصل: نستنتج فصله من تواريخ اختباراته ونقارنه بالفصل المسجل في الإعدادات.
  const registered = termPartsFromText(term.semester);
  const endedHtml = `<h2>انتهت الامتحانات النهائية للفصل الدراسي (${escapeHtml(term.semester)})</h2>${ayLine}`;
  if (registered) {
    const sched = getScheduleTermParts();
    const noScheduleForTerm = !allExams.length || (sched && !scheduleMatchesTerm(registered));
    if (noScheduleForTerm) {
      if (!allExams.length && cloudReady && !cloudFirstSyncResolved) { empty.innerHTML = ""; empty.classList.add("hidden"); return; }   // بيانات السحابة لم تصل بعد: لا نُظهر «لم يُرفع» مؤقتًا
      // فصل مضى: «انتهت»؛ فصل حالي أو قادم بلا جدول له: «لم يُرفع جدول».
      empty.innerHTML = termExamPeriodEnded(registered, now)
        ? endedHtml
        : `<h2>لم يُرفع جدول الامتحانات النهائية للفصل الدراسي (${escapeHtml(term.semester)}) بعد</h2>${ayLine}`;
      return;
    }
  }
  const lastEnd = getLastExamEnd();
  if (lastEnd && now > lastEnd) {
    empty.innerHTML = endedHtml;
    return;
  }
  const firstStart = getFirstExamStart();
  if (firstStart && now < firstStart) {
    const f = formatShortDateTime(firstStart);
    empty.innerHTML = `<h2>لم تبدأ الامتحانات النهائية للفصل الدراسي (${escapeHtml(term.semester)}) بعد</h2>${ayLine}` + (hall ? `<p class="empty-hall">قاعة ${escapeHtml(hall)}</p>${hallLine()}` : `<p>وتبدأ يوم ${escapeHtml(f.day)} ${escapeHtml(f.date)}</p>`);
    return;
  }
  const next = hall ? null : getNearestFutureExam(now);
  if (hall) empty.innerHTML = `<h2>لا يوجد امتحان حاليًا في قاعة ${escapeHtml(hall)}</h2>${hallLine()}`;
  else if (next) {                              // الصفحة الرئيسية غير المخصصة لقاعة: أقرب امتحان في الجدول كله
    const f = formatShortDateTime(getExamStart(next));
    empty.innerHTML = `<h2>لا يوجد امتحانات حاليًا</h2><p>أقرب امتحان سيكون بتاريخ ${escapeHtml(f.day)} ${escapeHtml(f.date)}</p><p>الساعة ${escapeHtml(f.time)}</p>`;
  } else empty.innerHTML = `<h2>لا توجد امتحانات حاليًا</h2>`;
}
function getExamsForHall(hall){
  const now = new Date();
  const halls = allExams.filter(e => e.hall === hall && e.period && !isSectionFinished(e));
  if (isPreviewMode()) {
    const today = halls.find(e => isSameDay(combineDateTime(e.date, e.period.startMinutes), now));
    const selectedDate = today ? today.date : (halls[0] && halls[0].date);
    const selectedPeriod = today ? today.periodRaw : (halls[0] && halls[0].periodRaw);
    return halls.filter(e => e.date === selectedDate && e.periodRaw === selectedPeriod);
  }
  const open = halls.filter(e => isExamAvailable(e, now)).sort((a, b) => getExamStart(a) - getExamStart(b));
  return open.filter(e => getExamStart(e) < getExamEnd(open[0]));   // اختباران متتاليان بلا فاصل: الحالي وحده حتى ينتهي
}
function chooseCurrentPeriod(exams){
  if (!exams.length) return null;
  const e = exams[0];
  const start = combineDateTime(e.date, e.period.startMinutes);
  const end = combineDateTime(e.date, e.period.endMinutes);
  return { start, end, startText:e.period.startText, endText:e.period.endText, durationMs:end-start };
}
function groupCourses(exams){
  const map = new Map();
  exams.forEach(e => {
    const key = `${e.courseCode}|${e.courseName}`;
    if (!map.has(key)) map.set(key, { courseCode:e.courseCode, courseName:e.courseName, sections:[] });
    map.get(key).sections.push({ section:e.section, students:e.students });
  });
  return [...map.values()].map(c => ({ ...c, sections:c.sections.sort((a,b)=>String(a.section).localeCompare(String(b.section),"ar",{numeric:true})) }));
}
function fitCourseColumns(count){
  const cards = document.getElementById("courseCards");
  if (!cards) return;
  if (count <= 1) cards.style.gridTemplateColumns = "1fr";
  else if (count === 2) cards.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
  else if (count === 3) cards.style.gridTemplateColumns = "repeat(3, minmax(0, 1fr))";
  else if (count === 5 || count === 6) cards.style.gridTemplateColumns = "repeat(3, minmax(0, 1fr))";
  else cards.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
  cards.closest(".exam-view")?.classList.toggle("two-rows", count > 4);
  cards.style.gridAutoFlow = "row";
}

function getSectionTypeLabel(section){
  const digits = toArabicDigits(section).replace(/\D/g, "");
  if (!digits) return String(section || "");
  return `${digits.length > 1 ? "SIS" : "CIMS"}(${digits})`;
}
function safeDocId(value){
  return String(value || "").replace(/[^A-Za-z0-9_؀-ۿ-]/g, "_").slice(0, 500);
}
function sectionExamKey(e){
  if (!e) return "";
  return [e.date, e.periodRaw, e.hall, e.courseCode, e.courseName, e.section].map(x => String(x || "").trim()).join("|");
}
function finishedSectionsKey(){
  return "finalExamTimer.finishedSections";
}
function getFinishedSectionsSet(){
  try { return new Set(JSON.parse(localStorage.getItem(finishedSectionsKey()) || "[]")); } catch { return new Set(); }
}
function saveFinishedSectionsSet(set){
  localStorage.setItem(finishedSectionsKey(), JSON.stringify([...set]));
}
function isSectionFinished(e){
  return getFinishedSectionsSet().has(sectionExamKey(e));
}
function attendanceKeyForCurrentPeriod(){
  if (!currentHall || !currentPeriod || !activePeriodExams.length) return "";
  const first = activePeriodExams[0];
  return `finalExamTimer.attendanceSubmitted.${first.date}.${currentPeriod.startText}-${currentPeriod.endText}.${currentHall}`;
}
function getStoredAbsenceTotal(){
  const key = attendanceKeyForCurrentPeriod();
  if (!key) return 0;
  return Number(localStorage.getItem(key + ".total") || 0) || 0;
}
function updateAbsenceSummaryCard(total){
  const card = document.getElementById("absenceSummaryCard");
  const value = document.getElementById("absenceTotalValue");
  if (!card || !value) return;
  const n = Number(total || 0);
  value.textContent = toArabicDigits(n);
  card.classList.toggle("hidden", !attendanceSubmitted && n <= 0);
}
function computeCommitteeCount(exams){
  const set = new Set();
  (exams || []).forEach(e => set.add(`${e.date}|${e.periodRaw}|${e.hall}`));
  return set.size;
}
function getAbsenceTotalForExams(exams){
  // مصدر واحد للحقيقة: محرك الإحصائيات (stats-engine.js)
  const E = window.UTASStats;
  return E ? E.absenceTotalForExams(exams, supportAttendanceReportsCache, supportAbsenceRequestsCache, sectionExamKey) : 0;
}

function updateSupportCallButtonVisibility(){
  const btn = document.getElementById("supportCallBtn");
  if (!btn) return;
  const now = new Date();
  const active = !!(currentHall && currentPeriod && now <= currentPeriod.end && activePeriodExams.length);
  btn.classList.toggle("hidden", !active);
}
function updateEarlyEndButtonVisibility(){
  const btn = document.getElementById("earlyEndBtn");
  if (!btn) return;
  const now = new Date();
  const half = currentPeriod ? new Date(currentPeriod.start.getTime() + currentPeriod.durationMs / 2) : null;
  const active = !!(currentHall && currentPeriod && activePeriodExams.length && half && now >= half && now < currentPeriod.end);
  btn.classList.toggle("hidden", !active);
}
function buildSupportRequestLabel(req){
  if (req && req.kind === "absence") return req.message || "تنبيه غياب";
  if (req && req.kind === "earlyFinish") return req.message || "انتهى اختبار";
  const type = req.type || "استدعاء";
  if (type === "استدعاء مدرس المقرر") {
    const course = `${req.courseName || ""}${req.courseCode ? " - " + req.courseCode : ""}`;
    const reason = req.teacherReason ? ` — ${req.teacherReason}` : "";
    return `${type} (${course})${reason}`;
  }
  if (type === "دورة مياه" || type === "حالة مرضية") return `${type} (${req.gender || ""})`;
  return type;
}
function closeSupportRequestModal(){
  document.getElementById("supportRequestModal")?.classList.add("hidden");
  currentSupportDraft = null;
}
function setSupportRequestContentStep(step, data={}){
  const box = document.getElementById("supportRequestContent");
  const submit = document.getElementById("supportRequestSubmit");
  if (!box || !submit) return;
  currentSupportDraft = { ...(currentSupportDraft || {}), ...data };
  submit.classList.add("hidden");
  box.dataset.step = step;
  if (step === "confirm") {
    box.innerHTML = `<p class="support-question">هل تريد استدعاء لجنة دعم ومراقبة الامتحانات؟</p>
      <div class="support-options-grid"><button data-step="types" class="primary-btn" type="button">نعم</button><button data-close="1" class="secondary-btn" type="button">لا</button></div>`;
  } else if (step === "types") {
    box.innerHTML = `<div class="support-options-grid support-types">
      <button data-type="حالة غش" class="secondary-btn" type="button">حالة غش</button>
      <button data-type="استدعاء مدرس المقرر" class="secondary-btn" type="button">استدعاء مدرس المقرر</button>
      <button data-type="دورة مياه" class="secondary-btn" type="button">دورة مياه</button>
      <button data-type="حالة مرضية" class="secondary-btn" type="button">حالة مرضية</button>
      <button data-type="تعديل الغياب" class="secondary-btn" type="button">تعديل الغياب</button>
      <button data-type="استفسار" class="secondary-btn" type="button">استفسار</button>
    </div>`;
  } else if (step === "course") {
    const courses = groupCourses(activePeriodExams);
    box.innerHTML = `<p class="support-question">اختر المقرر المطلوب استدعاء مدرسه</p><div class="support-options-grid">${courses.map(c => `<button class="secondary-btn" data-course-code="${escapeHtml(c.courseCode)}" data-course-name="${escapeHtml(c.courseName)}" type="button"><span>${dataHtml(c.courseName)}</span><small dir="ltr">${escapeHtml(c.courseCode)}</small></button>`).join("")}</div>`;
  } else if (step === "teacherReason") {
    box.innerHTML = `<p class="support-question">اختر سبب استدعاء مدرس المقرر</p><div class="support-options-grid"><button data-teacher-reason="التعرف على طالب" class="secondary-btn" type="button">التعرف على طالب</button><button data-teacher-reason="استفسار متعلق بالامتحان" class="secondary-btn" type="button">استفسار متعلق بالامتحان</button></div>`;
  } else if (step === "gender") {
    box.innerHTML = `<p class="support-question">اختر الفئة</p><div class="support-options-grid"><button data-gender="طالب" class="secondary-btn" type="button">طالب</button><button data-gender="طالبة" class="secondary-btn" type="button">طالبة</button></div>`;
  } else if (step === "ready") {
    const label = buildSupportRequestLabel(currentSupportDraft);
    box.innerHTML = `<p class="support-question">نوع الاستدعاء: <strong>${escapeHtml(label)}</strong></p><p class="soft-note">سيتم إرسال الطلب من قاعة ${escapeHtml(currentHall)} إلى لجنة الدعم.</p>`;
    submit.classList.remove("hidden");
  }
}
function showAppToast(message, duration=3000){
  let toast = document.getElementById("appToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "appToast";
    toast.className = "app-toast hidden";
    document.body.appendChild(toast);
  }
  toast.textContent = message || "تم";
  toast.classList.remove("hidden");
  clearTimeout(showAppToast._timer);
  showAppToast._timer = setTimeout(() => toast.classList.add("hidden"), duration);
}

function openSupportRequestModal(){
  if (!currentHall || !currentPeriod || !activePeriodExams.length) return;
  currentSupportDraft = { hall: currentHall };
  document.getElementById("supportRequestModal")?.classList.remove("hidden");
  setSupportRequestContentStep("confirm");
}
async function submitSupportRequest(){
  if (!currentSupportDraft || !currentHall || !currentPeriod) return;
  if (!isCloudEnabled() || !supportRequestsCollection()) return alert("لا يمكن إرسال الاستدعاء بدون اتصال Firestore.");
  const req = {
    hall: currentHall,
    type: currentSupportDraft.type || "استدعاء",
    courseName: currentSupportDraft.courseName || "",
    courseCode: currentSupportDraft.courseCode || "",
    gender: currentSupportDraft.gender || "",
    teacherReason: currentSupportDraft.teacherReason || "",
    createdAtMs: Date.now(),
    examEndMs: currentPeriod.end.getTime(),
    periodText: `${currentPeriod.startText} - ${currentPeriod.endText}`,
    status: "pending",
    acknowledged: false,
    acknowledgedAtMs: 0,
    displaySeenAck: false
  };
  try {
    const ref = await supportRequestsCollection().add(req);
    rememberSentRequest(ref.id, req.examEndMs);
    closeSupportRequestModal();
    showAppToast("تم إرسال طلب الاستدعاء إلى لجنة الدعم.");
  } catch (err) {
    console.error(err);
    alert("تعذر إرسال طلب الاستدعاء. تحقق من قواعد Firestore.");
  }
}
function initSupportRequestModal(){
  document.getElementById("supportCallBtn")?.addEventListener("click", openSupportRequestModal);
  document.getElementById("supportRequestCancel")?.addEventListener("click", closeSupportRequestModal);
  document.getElementById("supportRequestSubmit")?.addEventListener("click", submitSupportRequest);
  document.getElementById("supportRequestContent")?.addEventListener("click", event => {
    const btn = event.target.closest("button"); if (!btn) return;
    if (btn.dataset.close) return closeSupportRequestModal();
    if (btn.dataset.step === "types") return setSupportRequestContentStep("types");
    if (btn.dataset.type) {
      const type = btn.dataset.type;
      if (type === ABSENCE_CALL && !attendanceSubmitted) return showAppToast("لم يُسجَّل غياب هذه القاعة بعد.", 3000);
      currentSupportDraft = { ...(currentSupportDraft || {}), type };
      if (type === "استدعاء مدرس المقرر" && groupCourses(activePeriodExams).length > 1) return setSupportRequestContentStep("course");
      if (type === "استدعاء مدرس المقرر") {
        const c = groupCourses(activePeriodExams)[0] || {};
        currentSupportDraft.courseName = c.courseName || ""; currentSupportDraft.courseCode = c.courseCode || "";
        return setSupportRequestContentStep("teacherReason");
      }
      if (type === "دورة مياه" || type === "حالة مرضية") return setSupportRequestContentStep("gender");
      return setSupportRequestContentStep("ready");
    }
    if (btn.dataset.courseCode) {
      currentSupportDraft.courseCode = btn.dataset.courseCode;
      currentSupportDraft.courseName = btn.dataset.courseName || "";
      return setSupportRequestContentStep("teacherReason");
    }
    if (btn.dataset.teacherReason) {
      currentSupportDraft.teacherReason = btn.dataset.teacherReason;
      return setSupportRequestContentStep("ready");
    }
    if (btn.dataset.gender) {
      currentSupportDraft.gender = btn.dataset.gender;
      return setSupportRequestContentStep("ready");
    }
  });
  document.getElementById("ackModalClose")?.addEventListener("click", () => document.getElementById("ackModal")?.classList.add("hidden"));
}
// الشاشة لا تقرأ قائمة الاستدعاءات (محصورة على اللجنة والمسؤولين)، بل تتابع كل مستند أرسلته بمعرّفه.
const SENT_REQ_KEY = "finalExamTimer.sentRequests";
function getSentRequests(){
  try {
    const arr = JSON.parse(localStorage.getItem(SENT_REQ_KEY) || "[]");
    const floor = Date.now() - 60000;
    return (Array.isArray(arr) ? arr : []).filter(x => x && x.id && Number(x.examEndMs || 0) >= floor);
  } catch { return []; }
}
function rememberSentRequest(id, examEndMs){
  if (!id) return;
  try {
    const arr = getSentRequests().filter(x => x.id !== id);
    arr.push({ id, examEndMs: Number(examEndMs) || 0 });
    localStorage.setItem(SENT_REQ_KEY, JSON.stringify(arr.slice(-100)));
  } catch {}
  watchHallSupportAcks();
}
function watchHallSupportAcks(){
  if (!supportRequestsCollection()) return;
  const wanted = new Set(getSentRequests().map(x => x.id).filter(id => currentHall || id.startsWith("earlyFinish_")));
  hallRequestWatchers.forEach((unsub, id) => { if (!wanted.has(id)) { try { unsub(); } catch {} hallRequestWatchers.delete(id); } });
  wanted.forEach(id => {
    if (hallRequestWatchers.has(id)) return;
    const ref = supportRequestsCollection().doc(id);
    const unsub = ref.onSnapshot(snap => {
      if (!snap.exists) return;
      const data = snap.data() || {};
      if (data.cancelled) { if (data.kind === "earlyFinish") undoEarlyFinish(data.examKey); return; }
      if (data.acknowledged && !data.displaySeenAck) {
        const ackMsg = data.kind === "absence"
          ? "تم استلام الغياب من قبل اللجنة"
          : data.type === ABSENCE_CALL ? "أتاحت اللجنة تعديل الغياب"
          : (data.kind === "earlyFinish" ? "تم علم اللجنة بانتهاء الاختبار المحدد" : "تم استلام طلبك من لجنة الدعم.");
        showAppToast(ackMsg, 3000);
        ref.set({ displaySeenAck: true }, { merge:true }).catch(()=>{});
      }
    }, () => {});
    hallRequestWatchers.set(id, unsub);
  });
}
function stopHallSupportAcks(){
  hallRequestWatchers.forEach(unsub => { try { unsub(); } catch {} });
  hallRequestWatchers.clear();
}
function supportRequestHtml(id, req, live){
  const label = buildSupportRequestLabel(req);
  const time = req.createdAtMs ? new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), { hour:"2-digit", minute:"2-digit" }).format(new Date(req.createdAtMs)) : "";
  const editable = req.kind !== "absence" && adminSessionActive();   // مدير النظام أو حساب له «إدارة النظام والحسابات والإعدادات»
  const was = req.originalType && req.originalType !== req.type ? ` — عُدّل من: ${escapeHtml(req.originalType)}` : "";
  const acts = !editable ? "" : req.cancelled
    ? `<button type="button" class="note-act" data-restore-id="${escapeHtml(id)}">تراجع</button>`
    : `${req.kind === "earlyFinish" || req.type === ABSENCE_CALL ? "" : `<button type="button" class="note-act" data-edit-id="${escapeHtml(id)}">تعديل</button>`}<button type="button" class="note-act danger" data-cancel-id="${escapeHtml(id)}">حذف</button>`;
  const badge = req.cancelled ? '<span class="received-badge is-off">محذوف</span>' : req.acknowledged ? `<span class="received-badge">${req.type === ABSENCE_CALL ? "أُتيح التعديل" : "تم الاستلام"}</span>` : live === false ? "" : req.type === ABSENCE_CALL ? `<button type="button" class="ack-btn reopen-btn" data-reopen-call="${escapeHtml(id)}">إعادة الغياب</button>` : `<button type="button" class="ack-btn" data-ack-id="${escapeHtml(id)}" title="استلام">✓</button>`;
  return `<article class="support-notification ${req.cancelled ? 'is-cancelled' : ''} ${req.acknowledged ? 'is-acknowledged' : ''} ${req.kind === 'absence' ? 'is-absence' : ''} ${req.kind === 'earlyFinish' ? 'is-early-finish' : ''}">
    <div><strong>قاعة ${escapeHtml(req.hall || "")}</strong><span>${escapeHtml(label)}</span><small>${escapeHtml(toArabicDigits(time))} — ${escapeHtml(req.periodText || "")}${was}</small></div>
    <div class="note-acts">${badge}${acts}</div>
  </article>`;
}
// ---- دخول لجنة الدعم: جلسة مجهولة تُنشأ فقط إذا طابق الرمز ما تحفظه القواعد (لا مقارنة في المتصفح)
const SUPPORT_FAIL_KEY = "finalExamTimer.supportLoginFails";
function supportLoginThrottle(){
  try {
    const st = JSON.parse(sessionStorage.getItem(SUPPORT_FAIL_KEY) || "{}");
    if (st.until && st.until > Date.now()) return `محاولات كثيرة غير صحيحة. حاول بعد ${Math.ceil((st.until - Date.now())/1000)} ثانية.`;
  } catch {}
  return "";
}
function supportLoginFail(){
  try {
    const st = JSON.parse(sessionStorage.getItem(SUPPORT_FAIL_KEY) || "{}");
    const n = (st.n || 0) + 1;
    sessionStorage.setItem(SUPPORT_FAIL_KEY, JSON.stringify({ n, until: n >= 5 ? Date.now() + 60000 * Math.min(10, n - 4) : 0 }));
  } catch {}
}
async function supportLogin(code){
  if (!cloudAuthReady || !cloudAuth || !cloudDb) throw new Error("AUTH_UNAVAILABLE");
  let user = cloudAuth.currentUser;
  if (user && !user.isAnonymous) throw new Error("ALREADY_ADMIN");
  const hash = await deriveSupportCodeHash(code);
  supportLoginInFlight = true;
  try {
    if (!user) {
      await cloudAuth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL);
      user = (await cloudAuth.signInAnonymously()).user;
    }
    const ref = cloudDb.collection("supportSessions").doc(user.uid);
    try { await ref.delete(); } catch {}
    const fs = window.firebase.firestore;
    await ref.set({ codeHash: hash, createdAt: fs.FieldValue.serverTimestamp(), expiresAt: fs.Timestamp.fromMillis(Date.now() + SUPPORT_SESSION_MS) });
    authStateSerial++;            // أي فحص جلسة بدأ قبل اكتمال الكتابة يُهمَل نتيجته
    authInitialResolved = true;
    supportAccessGranted = true;
  } finally { supportLoginInFlight = false; }
}
async function supportLogout(silent){
  supportAccessGranted = false;
  stopSupportWakeMode();
  detachSupportRequestsListener();
  detachAttendanceReportsListener();
  detachHallMessagesListener();
  const u = cloudAuth && cloudAuth.currentUser;
  if (u && u.isAnonymous) {
    try { await cloudDb.collection("supportSessions").doc(u.uid).delete(); } catch {}
    try { await cloudAuth.signOut(); } catch {}
  }
  if (!silent) location.hash = "admin";
}
function handleSupportListenError(err){
  console.error(err);
  if (err && err.code === "permission-denied" && !adminSessionActive()) {   // (جلسة المدير/النائب لا تُفصل هنا)
    supportLogout(true).then(() => { alert("انتهت جلسة لجنة الدعم أو تغيّر رمز الدخول. أدخل الرمز من جديد."); setSupportLoginOpen(true); location.hash = "admin"; });
  }
}
// مدخل شاشة الاستدعاءات مطوي حتى لا يختلط بدخول أصحاب الحسابات
function setSupportLoginOpen(open){
  document.getElementById("supportLoginBody")?.classList.toggle("hidden", !open);
  document.getElementById("supportLoginToggle")?.setAttribute("aria-expanded", String(!!open));
}
function initSupportPage(){
  document.getElementById("supportLogoutBtn")?.addEventListener("click", () => supportLogout(false));
  document.getElementById("supportLoginToggle")?.addEventListener("click", () => { const open = document.getElementById("supportLoginBody").classList.contains("hidden"); setSupportLoginOpen(open); if (open) document.getElementById("supportAccessCode").focus(); });
  document.getElementById("supportAccessCode")?.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("supportLoginBtn")?.click(); } });
  document.getElementById("supportLoginBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("supportAccessCode");
    const code = input?.value.trim() || "";
    if (!code) return alert("أدخل رمز الدخول.");
    const locked = supportLoginThrottle();
    if (locked) return alert(locked);
    const btn = document.getElementById("supportLoginBtn");
    if (btn) btn.disabled = true;
    try {
      await supportLogin(code);
      if (input) input.value = "";
      try { sessionStorage.removeItem(SUPPORT_FAIL_KEY); } catch {}
      setSupportLoginOpen(false);
      if (location.hash === "#support") showAppPage(); else location.hash = "support";
    } catch (err) {
      const c = String((err && (err.code || err.message)) || "");
      if (c.includes("ALREADY_ADMIN")) { location.hash = "support"; return; }
      if (c.includes("permission-denied")) { supportLoginFail(); return alert("الرمز المشترك للشاشة غير صحيح. إن كان لديك حساب، فادخل بالبريد الإلكتروني ورمزك من أعلى الصفحة."); }
      if (c.includes("operation-not-allowed") || c.includes("admin-restricted")) return alert("لم يُفعَّل تسجيل الدخول المجهول (Anonymous) في Firebase Authentication. يجب على المسؤول تفعيله مرة واحدة.");
      if (c.includes("CRYPTO_UNAVAILABLE")) return alert("المتصفح لا يدعم التشفير المطلوب. استخدم اتصال HTTPS ومتصفحًا حديثًا.");
      alert("تعذر تسجيل دخول لجنة الدعم. تحقق من الاتصال بالإنترنت. (" + c.slice(0, 80) + ")");
    } finally { if (btn) btn.disabled = false; }
  });
  document.getElementById("supportNotifications")?.addEventListener("click", async e => {
    const btn = e.target.closest("[data-ack-id]"); if (!btn || !supportRequestsCollection()) return;
    try { await supportRequestsCollection().doc(btn.dataset.ackId).set({ acknowledged:true, status:"acknowledged", acknowledgedAtMs:Date.now() }, { merge:true }); }
    catch(err){ console.error(err); alert("تعذر تأكيد الاستلام."); }
  });
  document.getElementById("supportNotifications")?.addEventListener("click", e => { const b = e.target.closest("[data-reopen-call]"); if (b) reopenByCall(b); });
  document.getElementById("supportNotifications")?.addEventListener("click", e => onCallAction(e, supportRowsCache));
  document.getElementById("supportHallStats")?.addEventListener("click", e => {
    const b = e.target.closest("[data-hall-msg],[data-hall-reopen]"); if (!b) return;
    if (!adminSessionActive()) return;
    if (b.dataset.hallMsg) openHallMessageForm(b.dataset.hallMsg); else reopenHallAttendance(b.dataset.hallReopen);
  });
  initCallEditModal(); initHallMessageForm();
}

// ===== تعديل الاستدعاءات وحذفها (من له صلاحية الإدارة وحده). المحذوف يبقى في السجل ولا يدخل الإحصائيات والتقارير
const ABSENCE_CALL = "تعديل الغياب";   // تطلبه القاعة، فيتيح أي عضو في صفحة اللجنة إدخال الغياب من جديد
const CALL_TYPES = ["حالة غش", "اشتباه غش", "استدعاء مدرس المقرر", "دورة مياه", "حالة مرضية", "استفسار"];
const TEACHER_REASONS = ["التعرف على طالب", "استفسار متعلق بالامتحان"];
let callEditing = null;
function opsActor(){ return getCurrentAdminLabel(); }
async function saveCallChange(id, patch, log){
  await supportRequestsCollection().doc(id).set({ ...patch, editedAtMs: Date.now(), changedBy: opsActor() }, { merge: true });
  logAdminOperation(log[0], log[1]);
}
async function onCallAction(event, rows){
  const b = event.target.closest("[data-edit-id],[data-cancel-id],[data-restore-id]"); if (!b || !supportRequestsCollection() || !adminSessionActive()) return;
  const id = b.dataset.editId || b.dataset.cancelId || b.dataset.restoreId, req = rows.find(r => r.id === id); if (!req) return;
  if (b.dataset.editId) { openCallEdit(req); return; }
  const label = `قاعة ${req.hall} — ${buildSupportRequestLabel(req)}`, off = !!b.dataset.cancelId;
  if (off && !(await showConfirmModal("هل تريد حذف هذا الإشعار؟ لن يُحسب في الإحصائيات والتقارير.", "حذف الإشعار", { danger: true }))) return;
  try { await saveCallChange(id, { cancelled: off }, [off ? "حذف إشعار" : "استعادة إشعار", label]); showAppToast(off ? "حُذف الإشعار" : "استُعيد الإشعار", 2500); }
  catch (err) { console.error(err); alert("تعذر حفظ التغيير."); }
}
function callEditCourses(req){
  const day = new Date(Number(req.createdAtMs) || Date.now());
  const list = getAllNormalizedExams().filter(e => e.period && e.hall === req.hall && isSameDay(getExamStart(e), day) && periodMatchesFilter(req, periodKeyForExam(e)));
  const out = groupCourses(list).map(c => [c.courseCode, c.courseName]);
  if (req.courseCode && !out.some(c => c[0] === req.courseCode)) out.unshift([req.courseCode, req.courseName || ""]);
  return out;
}
function paintCallEdit(){
  const type = document.getElementById("callEditType").value;
  document.getElementById("callEditCourseWrap").classList.toggle("hidden", type !== "استدعاء مدرس المقرر");
  document.getElementById("callEditReasonWrap").classList.toggle("hidden", type !== "استدعاء مدرس المقرر");
  document.getElementById("callEditGenderWrap").classList.toggle("hidden", type !== "دورة مياه" && type !== "حالة مرضية");
}
function openCallEdit(req){
  callEditing = { ...req, courses: callEditCourses(req) };
  const opts = (l, v) => l.map(x => `<option value="${escapeHtml(x)}"${x === v ? " selected" : ""}>${escapeHtml(x)}</option>`).join("");
  document.getElementById("callEditInfo").textContent = `قاعة ${req.hall} — ${req.periodText || ""}`;
  document.getElementById("callEditType").innerHTML = opts(CALL_TYPES, req.type);
  document.getElementById("callEditCourse").innerHTML = callEditing.courses.map((c, i) => `<option value="${i}" data-no-i18n${c[0] === req.courseCode ? " selected" : ""}>${escapeHtml(c[1])} — ${escapeHtml(c[0])}</option>`).join("");
  document.getElementById("callEditReason").innerHTML = opts(TEACHER_REASONS, req.teacherReason);
  document.getElementById("callEditGender").innerHTML = opts(["طالب", "طالبة"], req.gender);
  paintCallEdit();
  document.getElementById("callEditModal").classList.remove("hidden");
}
function initCallEditModal(){
  const close = () => { callEditing = null; document.getElementById("callEditModal")?.classList.add("hidden"); };
  document.getElementById("callEditType")?.addEventListener("change", paintCallEdit);
  document.getElementById("callEditClose")?.addEventListener("click", close);
  document.getElementById("callEditSave")?.addEventListener("click", async () => {
    const req = callEditing; if (!req) return;
    const val = id => document.getElementById(id).value, type = val("callEditType"), teacher = type === "استدعاء مدرس المقرر";
    const c = teacher ? req.courses[Number(val("callEditCourse"))] : null;
    if (teacher && !c) return alert("لا يوجد مقرر لهذه القاعة في هذه الفترة.");
    const patch = { type, courseCode: c ? c[0] : "", courseName: c ? c[1] : "", teacherReason: teacher ? val("callEditReason") : "", gender: type === "دورة مياه" || type === "حالة مرضية" ? val("callEditGender") : "", originalType: req.originalType || req.type };
    try { await saveCallChange(req.id, patch, ["تعديل إشعار", `قاعة ${req.hall}: ${req.type} ← ${type}`]); close(); showAppToast("حُفظ التعديل", 2500); }
    catch (err) { console.error(err); alert("تعذر حفظ التغيير."); }
  });
}
// إدارة استدعاءات الأيام (من الإعدادات): للتصحيح بعد انتهاء الفترة
let adminCallsUnsubscribe = null, adminCallsCache = [];
function stopAdminCalls(){ if (adminCallsUnsubscribe) { try { adminCallsUnsubscribe(); } catch {} adminCallsUnsubscribe = null; } adminCallsCache = []; }
function startAdminCalls(){
  const sel = document.getElementById("adminCallsDate"), box = document.getElementById("adminCallsList"), c = supportRequestsCollection();
  if (!sel || !box || !c || !adminSessionActive()) return;
  refreshAllExams();
  const today = localDateKey(new Date()), days = unique([today, ...allExams.map(e => e.date).filter(d => d <= today)]).sort().reverse(), prev = days.includes(sel.value) ? sel.value : today;
  sel.innerHTML = days.map(d => `<option value="${d}"${d === prev ? " selected" : ""}>${escapeHtml(formatShortDateTime(combineDateTime(d, 0)).day)} ${d.split("-").reverse().join("/")}</option>`).join("");
  stopAdminCalls();
  const from = combineDateTime(prev, 0).getTime();
  adminCallsUnsubscribe = c.where("createdAtMs", ">=", from).where("createdAtMs", "<", from + 86400000).onSnapshot(snap => {
    adminCallsCache = snap.docs.map(d => ({ id: d.id, ...(d.data() || {}) })).filter(r => r.kind !== "absence").sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    box.innerHTML = adminCallsCache.length ? adminCallsCache.map(r => supportRequestHtml(r.id, r, false)).join("") : '<p class="soft-note">لا توجد إشعارات في هذا اليوم.</p>';
  }, err => { console.error(err); box.innerHTML = '<p class="soft-note">تعذر تحميل الإشعارات.</p>'; });
}
function localDateKey(d){ return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

// ===== إشعار من اللجنة إلى قاعة محددة
function supportSelectedPeriod(){ return supportPeriodEntriesCache[Number(document.getElementById("supportPeriodSelect")?.value || 0)] || null; }
function periodActionWindow(exams){
  const e = exams && exams[0]; if (!e) return false;
  const now = Date.now();
  return now >= getExamStart(e).getTime() - EXAM_GATE_MS && now <= getExamEnd(e).getTime() + HALL_IDLE_AFTER_MS;
}
function hallReportOf(hall, exams){
  const e = (exams || []).find(x => x.hall === hall); if (!e) return null;
  return supportAttendanceReportsCache.filter(r => r.hall === hall && (r.date || "") === e.date && periodMatchesFilter(r, periodKeyForExam(e))).sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0))[0] || null;
}
function hallActionsHtml(hall, exams){
  if (!periodActionWindow(exams)) return "";
  const rep = hallReportOf(hall, exams), pk = periodKeyForExam(exams[0]);
  const m = hallMessagesCache.find(x => x.hall === hall && x.periodText === pk && isSameDay(new Date(x.createdAtMs || 0), new Date()));
  const tm = ms => escapeHtml(formatShortDateTime(new Date(ms)).time);
  const st = !m ? "" : m.seenAtMs ? `<small class="ok">اطّلعت ${tm(m.seenAtMs)}</small>` : m.shownAtMs ? `<small>ظهر ${tm(m.shownAtMs)}</small>` : `<small>لم يظهر بعد</small>`;
  return (getHallMsgSettings().enabled ? `<button type="button" class="note-act" data-hall-msg="${escapeHtml(hall)}">إشعار</button>${st}` : "") +
    (!rep ? "" : attendanceIsReopened(rep) ? "<small>بانتظار الغياب</small>" : `<button type="button" class="note-act" data-hall-reopen="${escapeHtml(hall)}">إعادة الغياب</button>`);
}
let hallMessageTarget = "";
function openHallMessageForm(hall){
  hallMessageTarget = hall;
  document.getElementById("hallMsgTitle").textContent = `إشعار إلى قاعة ${hall}`;
  document.getElementById("hallMsgText").value = "";
  document.getElementById("hallMsgQuick").innerHTML = getHallMsgSettings().items.map(i => `<button type="button" class="note-act" data-text="${escapeHtml(i.text)}">${escapeHtml(i.label)}</button>`).join("");
  document.getElementById("hallMsgCount").textContent = "0 / 120";
  document.getElementById("hallMsgForm").classList.remove("hidden");
  document.getElementById("hallMsgText").focus();
}
function initHallMessageForm(){
  const close = () => { hallMessageTarget = ""; document.getElementById("hallMsgForm")?.classList.add("hidden"); };
  const count = () => { document.getElementById("hallMsgCount").textContent = `${document.getElementById("hallMsgText").value.length} / 120`; };
  document.getElementById("hallMsgClose")?.addEventListener("click", close);
  document.getElementById("hallMsgText")?.addEventListener("input", count);
  document.getElementById("hallMsgQuick")?.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { const t = document.getElementById("hallMsgText"); t.value = b.dataset.text; count(); t.focus(); } });
  document.getElementById("hallMsgSend")?.addEventListener("click", async () => {
    const hall = hallMessageTarget, text = document.getElementById("hallMsgText").value.trim().slice(0, 120), entry = supportSelectedPeriod(), btn = document.getElementById("hallMsgSend");
    if (!hall || !entry || !hallMessagesCollection() || !adminSessionActive()) return;
    if (!text) return alert("اكتب نص الإشعار.");
    const ex = entry[1].find(e => e.hall === hall); if (!ex) return;
    btn.disabled = true;
    try {
      const old = hallMessagesCache.find(x => x.hall === hall && x.periodText === entry[0] && !x.seenAtMs && !x.shownAtMs && Date.now() - (x.createdAtMs || 0) < 3 * 3600000);
      if (old && !(await showConfirmModal("لم يظهر الإشعار السابق في القاعة بعد. هل تريد استبداله؟", "إشعار إلى القاعة"))) return;
      let open = true;
      try { const l = await hallLocksCollection().doc(hallLockKeyFor(hall, ex.period)).get(), d = l.exists ? l.data() : null; open = !!d && !d.forceClose && Date.now() - Number(d.updatedAtMs || 0) < 180000; } catch {}
      if (!open && !(await showConfirmModal("شاشة القاعة غير مفتوحة الآن، وسيظهر الإشعار عند فتحها. هل تريد إرساله؟", "إشعار إلى القاعة"))) return;
      await hallMessagesCollection().doc(safeDocId(hall)).set({ hall, text, periodText: entry[0], createdAtMs: Date.now(), durationSec: Number(document.getElementById("hallMsgDuration").value) || 0, shownAtMs: 0, seenAtMs: 0, sentBy: opsActor() }, { merge: false });
      logAdminOperation("إشعار إلى قاعة", `قاعة ${hall}: ${text}`);
      close(); showAppToast(`أُرسل الإشعار إلى قاعة ${hall}`, 3000);
    } catch (err) { console.error(err); alert("تعذر إرسال الإشعار."); }
    finally { btn.disabled = false; }
  });
}
async function reopenHallAttendance(hall){
  const entry = supportSelectedPeriod(), rep = entry && hallReportOf(hall, entry[1]); if (!rep || !adminSessionActive()) return;
  if (!(await showConfirmModal(`هل تريد إتاحة إدخال الغياب مرة أخرى لقاعة ${hall}؟`, "إعادة إدخال الغياب"))) return;
  const keys = new Set((rep.details || []).map(d => d.examKey));
  try {
    const batch = cloudDb.batch(), now = Date.now(), by = opsActor();
    batch.set(attendanceReportsCollection().doc(rep.id), { reopenedAtMs: Math.max(now, Number(rep.submittedAtMs || 0) + 1), reopenedBy: by }, { merge: true });
    supportAbsenceRequestsCache.filter(r => r.hall === hall && keys.has(r.examKey)).forEach(r => batch.set(supportRequestsCollection().doc(r.id), { cancelled: true, editedAtMs: now, changedBy: by }, { merge: true }));
    supportRowsCache.filter(r => r.hall === hall && r.type === ABSENCE_CALL && !r.acknowledged && !r.cancelled).forEach(r => batch.set(supportRequestsCollection().doc(r.id), { acknowledged: true, status: "acknowledged", acknowledgedAtMs: now }, { merge: true }));
    await batch.commit();
    logAdminOperation("إعادة فتح الغياب", `قاعة ${hall} — ${entry[0]}`);
    showAppToast(`أُتيح إدخال الغياب لقاعة ${hall}`, 3000);
  } catch (err) { console.error(err); alert("تعذر إعادة فتح الغياب."); }
}
// استدعاء «تعديل الغياب»: زر «إعادة الغياب» على الإشعار نفسه لكل من في صفحة اللجنة (بالرمز المشترك أو بحساب).
// القواعد لا تسمح لحامل الرمز بإعادة الفتح إلا لقاعة لها استدعاء من هذا النوع لم يُعالج بعد (reopenCallId).
async function reopenByCall(btn){
  const call = supportRowsCache.find(r => r.id === btn.dataset.reopenCall); if (!call || !cloudDb || !supportSessionActive()) return;
  const rep = supportAttendanceReportsCache.filter(r => r.hall === call.hall && r.periodText === call.periodText && Number(r.examEndMs) === Number(call.examEndMs)).sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0))[0];
  if (!rep) return alert("لا يوجد غياب مسجّل لهذه القاعة.");
  btn.disabled = true;
  const manager = adminSessionActive(), by = manager ? opsActor() : "لجنة الدعم", now = Date.now();
  const ack = { acknowledged: true, status: "acknowledged", acknowledgedAtMs: now }, ref = id => supportRequestsCollection().doc(id);
  const others = supportRowsCache.filter(r => r.id !== call.id && r.type === ABSENCE_CALL && r.hall === call.hall && !r.acknowledged && !r.cancelled);
  const keys = new Set((rep.details || []).map(d => d.examKey));
  const notices = supportAbsenceRequestsCache.filter(r => r.hall === call.hall && keys.has(r.examKey));
  try {
    const batch = cloudDb.batch();
    if (!attendanceIsReopened(rep)) batch.set(attendanceReportsCollection().doc(rep.id), { reopenedAtMs: Math.max(now, Number(rep.submittedAtMs || 0) + 1), reopenedBy: by, reopenCallId: call.id }, { merge: true });
    batch.set(ref(call.id), ack, { merge: true });
    await batch.commit();
    // بلاغات الغياب السابقة تُلغى لتحل محلها الجديدة
    await Promise.all([...notices.map(r => ref(r.id).set({ cancelled: true, editedAtMs: now, changedBy: by }, { merge: true })), ...others.map(r => ref(r.id).set(ack, { merge: true }))]);
    if (manager) logAdminOperation("إعادة فتح الغياب", `قاعة ${call.hall} — ${call.periodText}`);
    showAppToast(`أُتيح إدخال الغياب لقاعة ${call.hall}`, 3000);
  } catch (err) { console.error(err); btn.disabled = false; alert("تعذر إعادة فتح الغياب."); }
}
// شاشة القاعة: عرض الإشعار حتى يضغط المراقب «تم الاطلاع»
function watchHallMessage(){
  const c = hallMessagesCollection(); if (!c || !currentHall || !currentPeriod) return;
  const key = `${currentHall}|${hallLockLabel(currentPeriod)}`; if (hallMessageWatch.key === key) return;
  if (hallMessageWatch.stop) hallMessageWatch.stop();
  hallMessageWatch.key = key;
  const hall = currentHall, period = hallLockLabel(currentPeriod);
  const stop = c.doc(safeDocId(hall)).onSnapshot(snap => {
    const m = snap.exists ? (snap.data() || {}) : null;
    hallManualMessage = m && !m.seenAtMs && m.hall === hall && m.periodText === period && isSameDay(new Date(m.createdAtMs || 0), new Date()) ? { ...m } : null;
    paintHallMessage();
  }, err => console.warn("Hall message watcher failed", err));
  hallMessageWatch.stop = () => { hallManualMessage = null; stop(); };
}

// ===== الرسائل الجاهزة: تُرسل يدويًا لقاعة، أو تظهر وحدها في كل القاعات بعد البدء بدقائق محددة (الإعدادات ← المؤقت والتنبيهات)
const HALL_MSGS = [
  { id: "phone", label: "ترك الهاتف", text: "الزملاء المراقبون الكرام، نقدّر تعاونكم في وضع الهاتف جانبًا حتى نهاية الاختبار. شكرًا لكم.", auto: true, minute: 5, sec: 60 },
  { id: "attendance", label: "مراجعة الغياب", text: "يرجى مراجعة بيانات الغياب.", auto: false, minute: 35, sec: 60 },
  { id: "coming", label: "عضو اللجنة في الطريق", text: "سيصل إليكم أحد أعضاء اللجنة الآن.", manual: true },
  { id: "contact", label: "يرجى التواصل مع اللجنة", text: "يرجى التواصل مع لجنة دعم ومراقبة الامتحانات.", manual: true }
];
const HALL_MSG_TIMES = [[0, "حتى الضغط على «تم الاطلاع»"], [30, "30 ثانية"], [60, "دقيقة"], [120, "دقيقتان"], [300, "5 دقائق"], [600, "10 دقائق"]];
const AUTO_MSG_KEY = "finalExamTimer.autoMessages";
let hallManualMessage = null;   // آخر رسالة من اللجنة لم يُضغط «تم الاطلاع» عليها
let hallMessageShownId = "";
function getHallMsgSettings(){
  let c = cloudSettingsCache && cloudSettingsCache.hallMsg;
  if (!c) { try { c = JSON.parse(localStorage.getItem(STORE_KEYS.hallMsg) || "null"); } catch { c = null; } }
  c = c || {};
  const num = (v, d, max) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), max) : d; };
  return {
    enabled: c.enabled !== false, sound: c.sound !== false, soundSec: num(c.soundSec, 1, 10) || 1, tone: BEEP_TONES[c.tone] ? c.tone : "chime",
    items: HALL_MSGS.map(d => { const x = (c.items && c.items[d.id]) || {}; return { ...d, tone: BEEP_TONES[x.tone] ? x.tone : (BEEP_TONES[c.tone] ? c.tone : "chime"), text: String(x.text || "").trim().slice(0, 120) || d.text, auto: !d.manual && (typeof x.auto === "boolean" ? x.auto : !!d.auto), minute: num(x.minute, d.minute || 0, 600), sec: num(x.sec, d.sec || 0, 3600) }; })
  };
}
function autoMessageState(){
  const key = attendanceKeyForCurrentPeriod(); let s = null;
  try { s = JSON.parse(localStorage.getItem(AUTO_MSG_KEY) || "null"); } catch {}
  return s && s.key === key && s.items ? s : { key, items: {} };
}
function saveAutoMessageState(s){ try { localStorage.setItem(AUTO_MSG_KEY, JSON.stringify(s)); } catch {} }
// ما الذي يُعرض الآن؟ رسالة اللجنة أولًا، ثم الرسائل التلقائية واحدة بعد الأخرى
function hallMessageNow(cfg, now){
  if (!cfg.enabled || !currentHall || !currentPeriod || isPreviewMode()) return null;
  const m = hallManualMessage;
  if (m && (!m.durationSec || !m.shownAtMs || now < m.shownAtMs + m.durationSec * 1000)) return { id: `m${m.createdAtMs}`, text: m.text || "" };
  const start = currentPeriod.start.getTime(), end = currentPeriod.end.getTime();
  if (now < start || now > end - 5 * 60000) return null;
  const st = autoMessageState().items;
  const x = cfg.items.filter(i => i.auto && now >= start + i.minute * 60000).sort((a, b) => a.minute - b.minute)
    .find(i => { const s = st[i.id] || {}; return !s.done && (!s.shown || !i.sec || now < s.shown + i.sec * 1000); });
  if (!x) return null;
  const d = HALL_MSGS.find(h => h.id === x.id);
  return { id: x.id, auto: true, tone: x.tone, text: x.text === d.text && window.UTASI18N ? UTASI18N.t(x.text) : x.text };
}
function paintHallMessage(){
  const box = document.getElementById("hallMessageBar"); if (!box) return;
  const cfg = getHallMsgSettings(), now = Date.now(), m = hallMessageNow(cfg, now), before = hallMessageShownId;
  box.classList.toggle("hidden", !m);
  hallMessageShownId = m ? m.id : "";
  if (!m) return;
  const t = document.getElementById("hallMessageText");
  if (m.id === before && t.textContent === m.text) return;
  t.textContent = m.text; placeHallMessage();
  if (m.id === before) return;
  const st = autoMessageState();
  if (m.auto) { if (!(st.items[m.id] || {}).shown) { st.items[m.id] = { shown: now }; saveAutoMessageState(st); } }
  else {
    if (st.items[before] && !st.items[before].done) { delete st.items[before]; saveAutoMessageState(st); }   // قاطعتها رسالة اللجنة: تُعرض بعدها من جديد
    if (!hallManualMessage.shownAtMs) {
      hallManualMessage.shownAtMs = now;
      hallMessagesCollection()?.doc(safeDocId(currentHall)).set({ shownAtMs: now }, { merge: true }).catch(err => console.warn(err));
    }
  }
  if (cfg.sound) playBeep(cfg.soundSec, m.tone || cfg.tone);
}
function dismissHallMessage(){
  const id = hallMessageShownId; if (!id) return;
  if (hallManualMessage && id === `m${hallManualMessage.createdAtMs}`) {
    hallManualMessage = null;
    if (currentHall) hallMessagesCollection()?.doc(safeDocId(currentHall)).set({ seenAtMs: Date.now() }, { merge: true }).catch(err => console.warn(err));
  } else { const st = autoMessageState(); st.items[id] = { ...(st.items[id] || {}), done: true }; saveAutoMessageState(st); }
  paintHallMessage();
}
// الإعدادات
function fillHallMsgSettings(){
  const box = document.getElementById("hallMsgRows"); if (!box) return;
  const cfg = getHallMsgSettings();
  document.getElementById("hallMsgEnabled").checked = cfg.enabled;
  document.getElementById("hallMsgSound").checked = cfg.sound;
  document.getElementById("hallMsgSoundSec").value = cfg.soundSec;
  document.querySelector('[data-tone="message"]').innerHTML = toneOptions(cfg.tone);
  box.innerHTML = cfg.items.map(i => `<div class="hall-msg-row" data-msg="${i.id}"><strong>${escapeHtml(i.label)}</strong><input type="text" maxlength="120" data-f="text" aria-label="نص الإشعار" value="${escapeHtml(i.text)}" />` + (i.manual ? "" :
    `<div class="hall-msg-auto"><label class="switch-line"><input type="checkbox" data-f="auto"${i.auto ? " checked" : ""} /> تظهر تلقائيًا</label><label>بعد البدء (دقيقة)<input type="number" min="0" max="600" step="1" data-f="minute" value="${i.minute}" /></label><label>مدة الظهور<select data-f="sec">${HALL_MSG_TIMES.map(([v, t]) => `<option value="${v}"${v === i.sec ? " selected" : ""}>${t}</option>`).join("")}</select></label><label>النغمة<select data-f="tone" data-tone="msg-${i.id}">${toneOptions(i.tone)}</select></label><button type="button" class="secondary-btn" data-tone-play>استماع</button></div>`) + `</div>`).join("");
}
function saveHallMsgSettings(){
  const items = {};
  document.querySelectorAll("#hallMsgRows [data-msg]").forEach(r => {
    const f = k => r.querySelector(`[data-f="${k}"]`), x = { text: f("text").value.trim().slice(0, 120) };
    if (f("auto")) { x.auto = f("auto").checked; x.minute = Math.max(0, Math.min(600, Math.round(Number(f("minute").value) || 0))); x.sec = Number(f("sec").value) || 0; x.tone = f("tone").value; }
    items[r.dataset.msg] = x;
  });
  const hallMsg = { enabled: document.getElementById("hallMsgEnabled").checked, sound: document.getElementById("hallMsgSound").checked, soundSec: Math.max(1, Math.min(10, Math.round(Number(document.getElementById("hallMsgSoundSec").value) || 1))), tone: document.querySelector('[data-tone="message"]').value, items };
  localStorage.setItem(STORE_KEYS.hallMsg, JSON.stringify(hallMsg));
  saveCloudSettings({ hallMsg });
  logAdminOperation("حفظ رسائل القاعات", hallMsg.enabled ? "مفعلة" : "موقوفة");
  fillHallMsgSettings();
  alert("تم حفظ رسائل القاعات.");
}
// مكان الرسالة: فوق عنوان الصفحة بين الشعار والتاريخ. طبقة مستقلة لا تحرّك المؤقت ولا غيره، فيعود العنوان كما كان بعد اختفائها
function placeHallMessage(){
  const box = document.getElementById("hallMessageBar"), head = document.querySelector("#displayPage .main-header");
  if (!box || box.classList.contains("hidden") || !head) return;
  const h = head.getBoundingClientRect(), [a, b] = [head.querySelector(".college-logo"), head.querySelector(".header-date-wrap")].map(e => e.getBoundingClientRect()).sort((x, y) => x.left - y.left);
  const wide = b.left - a.right > 460, left = wide ? a.right + 20 : h.left + 8, right = wide ? b.left - 20 : h.right - 8;
  Object.assign(box.style, { top: `${Math.max(6, h.top + 8)}px`, left: `${left}px`, width: `${right - left}px`, height: `${h.bottom - 8 - Math.max(6, h.top + 8)}px` });
  const t = document.getElementById("hallMessageText"), body = t.parentElement;
  for (let px = 32; px >= 13; px--) { t.style.fontSize = px + "px"; if (body.scrollHeight <= body.clientHeight && t.scrollWidth <= t.clientWidth) break; }
}
function initHallMessageModal(){
  ["resize", "scroll"].forEach(ev => window.addEventListener(ev, placeHallMessage, { passive: true }));
  document.addEventListener("fullscreenchange", () => setTimeout(placeHallMessage, 200));
  document.getElementById("hallMessageOk")?.addEventListener("click", dismissHallMessage);
}
function attachHallMessagesListener(){
  const c = hallMessagesCollection(); if (!c || hallMessagesUnsubscribe || !adminSessionActive()) return;
  hallMessagesUnsubscribe = c.onSnapshot(snap => { hallMessagesCache = snap.docs.map(d => d.data() || {}); repaintSupportHalls(); }, err => console.warn("Hall messages listener failed", err));
}
function detachHallMessagesListener(){ if (hallMessagesUnsubscribe) { try { hallMessagesUnsubscribe(); } catch {} hallMessagesUnsubscribe = null; } hallMessagesCache = []; }
function repaintSupportHalls(){ const entry = supportSelectedPeriod(); if (entry) renderSupportHallTable(entry[1]); }
function periodKeyForExam(e){
  return e && e.period ? `${e.period.startText} - ${e.period.endText}` : "غير محدد";
}
function normalizePeriodFilterText(value){
  return String(value || "")
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/من\s*/g, "")
    .replace(/إلى|الى|–|—|−/g, "-")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}
function getRequestPeriodCandidates(r){
  const candidates = [];
  if (r && r.periodText) candidates.push(r.periodText);
  if (r && r.examKey) {
    const parts = String(r.examKey).split('|');
    if (parts[1]) candidates.push(parts[1]);
  }
  if (r && r.periodRaw) candidates.push(r.periodRaw);
  return candidates.filter(Boolean);
}
function periodMatchesFilter(requestObj, filterValue){
  if (!filterValue) return true;
  const target = normalizePeriodFilterText(filterValue);
  const targetParsed = parsePeriod(target);
  return getRequestPeriodCandidates(requestObj).some(p => {
    const norm = normalizePeriodFilterText(p);
    if (norm === target) return true;
    const parsed = parsePeriod(norm);
    return parsed && targetParsed && parsed.startMinutes === targetParsed.startMinutes && parsed.endMinutes === targetParsed.endMinutes;
  });
}
function makeExamKey(row){
  if (!row) return "";
  const date = String(row["التاريخ"] || row.date || "").trim();
  const period = String(row["الفترة"] || row.period || "").trim();
  const hall = String(row["القاعة"] || row.hall || "").trim();
  const code = String(row["رمز المقرر"] || row.courseCode || "").trim();
  const section = String(row["الشعبة"] || row.section || "").trim();
  return [date, period, hall, code, section].join("|");
}

function findExamForAbsenceRequest(r){
  const exams = getAllNormalizedExams();
  if (!r) return null;
  if (r.examKey) {
    const hit = exams.find(e => makeExamKey(e) === r.examKey);
    if (hit) return hit;
  }
  const reqSec = clean(r.section || '').replace(/\D/g,'') || clean(r.section || '');
  return exams.find(e => {
    const sec = clean(e.section || '').replace(/\D/g,'') || clean(e.section || '');
    return (!r.courseCode || clean(e.courseCode).toUpperCase() === clean(r.courseCode).toUpperCase()) &&
      (!r.hall || clean(e.hall) === clean(r.hall)) &&
      (!r.examDate || clean(e.date) === normalizeDate(r.examDate)) &&
      (!reqSec || sec === reqSec);
  }) || null;
}

function getTodayExamsForSupport(){
  refreshAllExams();
  const now = new Date();
  return allExams.filter(e => isSameDay(combineDateTime(e.date, e.period.startMinutes), now));
}
function periodName(index){
  const names = ["الفترة الأولى", "الفترة الثانية", "الفترة الثالثة", "الفترة الرابعة", "الفترة الخامسة"];
  return names[index] || `الفترة ${toArabicDigits(index + 1)}`;
}
let supportTodayExamsCache = [];
let supportPeriodEntriesCache = [];

function buildSupportPeriodEntries(todayExams){
  const periods = new Map();
  todayExams.forEach(e => {
    const key = periodKeyForExam(e);
    if (!periods.has(key)) periods.set(key, []);
    periods.get(key).push(e);
  });
  return [...periods.entries()].sort((a,b) => {
    const ea = a[1][0], eb = b[1][0];
    return (ea?.period?.startMinutes || 0) - (eb?.period?.startMinutes || 0);
  });
}

function renderSupportPeriodSelector(todayExams){
  supportTodayExamsCache = Array.isArray(todayExams) ? todayExams : [];
  supportPeriodEntriesCache = buildSupportPeriodEntries(supportTodayExamsCache);
  const select = document.getElementById("supportPeriodSelect");
  const details = document.getElementById("supportPeriodStats");
  const hallsBox = document.getElementById("supportHallStats");
  if (!select || !details || !hallsBox) return;
  if (!supportPeriodEntriesCache.length) {
    select.innerHTML = `<option value="">لا توجد فترات اليوم</option>`;
    details.innerHTML = `<div class="empty-mini-stat">لا توجد فترات اختبار اليوم</div>`;
    hallsBox.innerHTML = `<div class="empty-mini-stat">لا توجد قاعات مستخدمة اليوم</div>`;
    return;
  }
  const previous = select.value;
  select.innerHTML = supportPeriodEntriesCache.map(([period, exams], idx) => {
    const label = `${periodName(idx)} — ${period}`;
    return `<option value="${idx}">${escapeHtml(label)}</option>`;
  }).join("");
  const selectedIndex = previous && Number(previous) < supportPeriodEntriesCache.length ? Number(previous) : 0;
  select.value = String(selectedIndex);
  select.onchange = () => { renderSelectedSupportPeriod(Number(select.value || 0)); hallsBox.scrollTop = 0; };
  renderSelectedSupportPeriod(selectedIndex);
}

function renderSelectedSupportPeriod(idx){
  const details = document.getElementById("supportPeriodStats");
  const hallsBox = document.getElementById("supportHallStats");
  if (!details || !hallsBox) return;
  const entry = supportPeriodEntriesCache[idx];
  if (!entry) {
    details.innerHTML = `<div class="empty-mini-stat">لا توجد بيانات للفترة المختارة</div>`;
    hallsBox.innerHTML = `<div class="empty-mini-stat">لا توجد قاعات مستخدمة</div>`;
    return;
  }
  const [period, exams] = entry;
  const halls = unique(exams.map(e => e.hall));
  const courses = uniqueCourseCount(exams);
  const sections = exams.map(e => clean(e.section)).filter(Boolean).length;
  const students = sumStudents(exams);
  const absence = getAbsenceTotalForExams(exams);
  const absenceRate = students ? ((absence / students) * 100).toFixed(2) : "0.00";
  details.innerHTML = `<div class="support-period-summary compact">
    <div><strong>${toArabicDigits(courses)}</strong><span>مقررات</span></div>
    <div><strong>${toArabicDigits(sections)}</strong><span>شعب</span></div>
    <div><strong>${toArabicDigits(halls.length)}</strong><span>قاعات</span></div>
    <div><strong>${toArabicDigits(students)}</strong><span>طلبة</span></div>
    <div><strong>${toArabicDigits(absence)}</strong><span>غياب</span></div>
    <div><strong>${toArabicDigits(absenceRate)}%</strong><span>نسبة الغياب</span></div>
  </div>`;
  renderSupportHallTable(exams);
}

function renderSupportHallTable(exams){
  const box = document.getElementById("supportHallStats");
  if (!box) return;
  if (!exams || !exams.length) {
    box.innerHTML = `<div class="empty-mini-stat">لا توجد قاعات مستخدمة في الفترة المختارة</div>`;
    return;
  }
  const rows = [...exams].sort((a,b) =>
    String(a.hall).localeCompare(String(b.hall), "ar", {numeric:true}) ||
    String(a.courseName).localeCompare(String(b.courseName), "ar") ||
    String(a.section).localeCompare(String(b.section), "ar", {numeric:true})
  );
  const hallCounts = new Map();
  rows.forEach(e => hallCounts.set(e.hall, (hallCounts.get(e.hall) || 0) + 1));
  const hallSeen = new Map(), acts = adminSessionActive();
  const body = rows.map(e => {
    const count = hallCounts.get(e.hall) || 1;
    const seen = hallSeen.get(e.hall) || 0;
    hallSeen.set(e.hall, seen + 1);
    const hallCell = seen === 0 ? `<td class="support-hall-merged" rowspan="${count}">${dataHtml(e.hall)}</td>` : "";
    const actCell = acts && seen === 0 ? `<td class="support-hall-acts" rowspan="${count}"><div>${hallActionsHtml(e.hall, exams)}</div></td>` : "";
    return `<tr>${hallCell}
      <td>${dataHtml(e.courseName)}</td>
      <td>${escapeHtml(e.courseCode)}</td>
      <td>${escapeHtml(getSectionTypeLabel(e.section))}</td>
      <td>${toArabicDigits(e.students)}</td>${actCell}
    </tr>`;
  }).join("");
  box.innerHTML = `<table class="support-hall-table${acts ? " with-acts" : ""}">
    <thead><tr><th>القاعة</th><th>اسم المقرر</th><th>كود المقرر</th><th>الشعبة</th><th>عدد الطلبة</th>${acts ? "<th>إجراء</th>" : ""}</tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function renderSupportPeriodStats(todayExams){
  renderSupportPeriodSelector(todayExams);
}
function renderSupportHallStats(todayExams){
  // Rendered through the selected-period table to avoid horizontal overflow.
}
function updateSupportStats(){
  const todayExams = getTodayExamsForSupport();
  setStat("supportTodayCourses", uniqueCourseCount(todayExams));
  setStat("supportTodaySections", todayExams.map(e => clean(e.section)).filter(Boolean).length);
  setStat("supportTodayHalls", computeCommitteeCount(todayExams));
  setStat("supportTodayStudents", sumStudents(todayExams));
  setStat("supportTodayAbsence", getAbsenceTotalForExams(todayExams));
  renderSupportPeriodStats(todayExams);
  renderSupportHallStats(todayExams);
}
function archiveExpiredSupportRequests(snapshot, now = Date.now()){
  if (!supportRequestsCollection() || !snapshot || !snapshot.docs) return;
  snapshot.docs.forEach(doc => {
    const data = doc.data() || {};
    const end = Number(data.examEndMs || 0);
    if (end && end < now && !data.archived) {
      supportRequestsCollection().doc(doc.id).set({ archived:true, status:"archived", archivedAtMs: now }, { merge:true }).catch(()=>{});
    }
  });
}


function attachAttendanceReportsListener(){
  if (attendanceReportsUnsubscribe || !attendanceReportsCollection()) return;
  attendanceReportsUnsubscribe = attendanceReportsCollection().onSnapshot(snap => {
    const rows = [];
    snap.docs.forEach(doc => rows.push({ id: doc.id, ...(doc.data() || {}) }));
    supportAttendanceReportsCache = rows;
    updateSupportStats();
  }, handleSupportListenError);
}
function detachAttendanceReportsListener(){
  if (attendanceReportsUnsubscribe) { try { attendanceReportsUnsubscribe(); } catch {} attendanceReportsUnsubscribe = null; }
}

function attachSupportRequestsListener(){
  if (supportRequestsUnsubscribe || !supportRequestsCollection()) return;
  supportRequestsUnsubscribe = supportRequestsCollection().onSnapshot(snap => {
    const now = Date.now();
    archiveExpiredSupportRequests(snap, now);
    const rows = [];
    snap.docs.forEach(doc => {
      const data = doc.data() || {};
      if (!data.archived && Number(data.examEndMs || 0) >= now) rows.push({ id: doc.id, ...data });
    });
    supportAbsenceRequestsCache = rows.filter(r => r.kind === "absence" && !r.cancelled);
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].kind === "absence" && rows[i].cancelled) rows.splice(i, 1);   // ألغيت بإعادة فتح الغياب
    supportRowsCache = rows;
    rows.sort((a,b) => (!!a.cancelled - !!b.cancelled) || (a.acknowledged === b.acknowledged ? 0 : a.acknowledged ? 1 : -1) || (b.createdAtMs || 0) - (a.createdAtMs || 0));
    updateSupportStats();
    const box = document.getElementById("supportNotifications");
    if (box) box.innerHTML = rows.length ? rows.map(r => supportRequestHtml(r.id, r)).join("") : '<div class="empty-mini-stat">لا توجد إشعارات حاليًا</div>';
    const currentIds = new Set(rows.map(r => r.id));
    rows.forEach(r => {
      if (!supportKnownRequestIds.has(r.id) && !r.acknowledged && !r.cancelled && location.hash === "#support") { playBeep(2, getBeepTone("support")); if (box) box.scrollTop = 0; }   // الجديد أعلى القائمة: يظهر حتى لو كانت ممرَّرة لأسفل
    });
    supportKnownRequestIds = currentIds;
  }, handleSupportListenError);
}
function detachSupportRequestsListener(){
  if (supportRequestsUnsubscribe) { try { supportRequestsUnsubscribe(); } catch {} supportRequestsUnsubscribe = null; }
}

async function openAttendanceModalIfNeeded(){
  if (!currentHall || !currentPeriod || !activePeriodExams.length) return;
  if (attendanceModalShown || attendanceSubmitted) return;
  const alreadySubmitted = await checkAttendanceAlreadySubmitted();
  if (alreadySubmitted) { attendanceSubmitted = true; updateAbsenceSummaryCard(getStoredAbsenceTotal()); return; }
  const key = attendanceKeyForCurrentPeriod();
  if (key && localStorage.getItem(key) === "1") {
    attendanceSubmitted = true;
    updateAbsenceSummaryCard(getStoredAbsenceTotal());
    return;
  }
  attendanceModalShown = true;
  renderAttendanceModalRows();
  document.getElementById("attendanceModal")?.classList.remove("hidden");
}
// ---- إعادة فتح إدخال الغياب: تضع اللجنة reopenedAtMs على تقرير القاعة، فتفتح شاشتها النافذة من جديد بالأعداد السابقة
let hallAttendanceWatch = { key: "", stop: null };
let hallMessageWatch = { key: "", stop: null };
function attendanceIsReopened(d){ return !!d && Number(d.reopenedAtMs || 0) > Number(d.submittedAtMs || 0); }
function stopHallWatchers(){
  [hallAttendanceWatch, hallMessageWatch].forEach(w => { if (w.stop) { try { w.stop(); } catch {} } w.stop = null; w.key = ""; });
  attendanceReopened = null;
  hallMessageShownId = "";
  document.getElementById("hallMessageBar")?.classList.add("hidden");
}
function watchHallAttendance(){
  const key = attendanceKeyForCurrentPeriod(), c = attendanceReportsCollection();
  if (!key || !c || hallAttendanceWatch.key === key) return;
  if (hallAttendanceWatch.stop) hallAttendanceWatch.stop();
  hallAttendanceWatch.key = key;
  hallAttendanceWatch.stop = c.doc(safeDocId(key)).onSnapshot(snap => {
    const d = snap.exists ? (snap.data() || {}) : null;
    if (!attendanceIsReopened(d) || attendanceKeyForCurrentPeriod() !== key || attendanceSubmitInProgress && !attendanceSubmitted) return;
    if (attendanceReopened && attendanceReopened.reopenedAtMs === d.reopenedAtMs && attendanceModalShown) return;
    localStorage.removeItem(key);
    attendanceSubmitted = false; attendanceSubmitInProgress = false; attendanceReopened = d; attendanceModalShown = true;
    renderAttendanceModalRows();
    document.getElementById("attendanceModal")?.classList.remove("hidden");
    playConfiguredBeep("absence");
  }, err => console.warn("Attendance watcher failed", err));
}
function renderAttendanceModalRows(){
  const box = document.getElementById("attendanceRows");
  if (!box) return;
  const before = new Map(((attendanceReopened && attendanceReopened.details) || []).map(d => [d.examKey, Number(d.absenceCount) || 0]));
  const val = e => Math.min(Number(e.students) || 0, before.get(sectionExamKey(e)) || 0);
  const rows = activePeriodExams.map(e => `<tr data-exam-key="${escapeHtml(sectionExamKey(e))}">
    <td>${dataHtml(e.courseName)}</td><td>${escapeHtml(e.courseCode)}</td><td>${escapeHtml(getSectionTypeLabel(e.section))}</td>
    <td><div class="absence-stepper"><button type="button" class="absence-step" data-absence-step="-1" aria-label="نقصان"${val(e) > 0 ? "" : " disabled"}>−</button><input type="number" inputmode="numeric" min="0" max="${escapeHtml(e.students)}" step="1" value="${val(e)}" data-absence-input="1" data-max-students="${escapeHtml(e.students)}" /><button type="button" class="absence-step" data-absence-step="1" aria-label="زيادة"${Number(e.students) > val(e) ? "" : " disabled"}>+</button></div></td>
  </tr>`).join("");
  box.innerHTML = `<table class="attendance-table"><thead><tr><th>اسم المقرر</th><th>كود المقرر</th><th>الشعبة</th><th>عدد الغياب</th></tr></thead><tbody>${rows}</tbody></table>`;
  attendanceSubmitInProgress = false;
  const btn = document.getElementById("attendanceSubmitBtn");
  if (btn) btn.disabled = false;
}
async function submitAttendanceReport(){
  if (attendanceSubmitInProgress || attendanceSubmitted) return;
  const key = attendanceKeyForCurrentPeriod();
  if (key && localStorage.getItem(key) === "1") { attendanceSubmitted = true; document.getElementById("attendanceModal")?.classList.add("hidden"); return; }
  if (!isCloudEnabled() || !supportRequestsCollection()) return alert("لا يمكن إرسال الغياب بدون اتصال Firestore.");
  attendanceSubmitInProgress = true;
  const btn = document.getElementById("attendanceSubmitBtn");
  if (btn) btn.disabled = true;
  const inputs = [...document.querySelectorAll('#attendanceRows tr[data-exam-key]')];
  let total = 0;
  const batch = [];
  const absenceValues = new Map();
  let validationError = "";
  inputs.forEach(tr => {
    if (validationError) return;
    const examKey = tr.dataset.examKey;
    const e = activePeriodExams.find(x => sectionExamKey(x) === examKey);
    const n = Math.max(0, Math.floor(Number(tr.querySelector('[data-absence-input]')?.value || 0) || 0));
    if (e) absenceValues.set(examKey, n);
    if (e && n > Number(e.students || 0)) {
      validationError = `لا يمكن أن يتجاوز عدد الغياب عدد الطلبة المسجلين بالشعبة (${toArabicDigits(e.students)} طالبًا).`;
      return;
    }
    if (e && n > 0) {
      total += n;
      const msg = `يوجد غياب عدد ${toArabicDigits(n)} طالب في مقرر (${e.courseName} - ${e.courseCode}) شعبة ${getSectionTypeLabel(e.section)}`;
      batch.push({
        hall: currentHall,
        type: "تنبيه غياب",
        kind: "absence",
        message: msg,
        absenceCount: n,
        examKey,
        courseName: e.courseName,
        courseCode: e.courseCode,
        section: e.section,
        sectionLabel: getSectionTypeLabel(e.section),
        createdAtMs: Date.now(),
        examEndMs: currentPeriod.end.getTime(),
        periodText: `${currentPeriod.startText} - ${currentPeriod.endText}`,
        status: "pending",
        acknowledged: false,
        acknowledgedAtMs: 0,
        displaySeenAck: false
      });
    }
  });
  if (validationError) {
    attendanceSubmitInProgress = false;
    if (btn) btn.disabled = false;
    return alert(validationError);
  }
  try {
    for (const req of batch) {
      const docId = `absence_${safeDocId(key)}_${safeDocId(req.examKey)}`;
      await supportRequestsCollection().doc(docId).set(req, { merge:false });
      rememberSentRequest(docId, req.examEndMs);
    }
    if (key) {
      localStorage.setItem(key, "1");
      localStorage.setItem(key + ".total", String(total));
      await attendanceReportsCollection()?.doc(safeDocId(key)).set({
        hall: currentHall,
        periodText: `${currentPeriod.startText} - ${currentPeriod.endText}`,
        totalAbsence: total,
        submittedAtMs: Date.now(),
        examEndMs: currentPeriod.end.getTime(),
        sessionId: currentSessionId,
        date: activePeriodExams[0]?.date || "",
        details: activePeriodExams.map(e => {
          const n = Number(absenceValues.get(sectionExamKey(e)) || 0) || 0;
          return {
            examKey: sectionExamKey(e),
            courseName: e.courseName,
            courseCode: e.courseCode,
            section: e.section,
            sectionLabel: getSectionTypeLabel(e.section),
            hall: e.hall,
            examDate: e.date,
            periodText: `${currentPeriod.startText} - ${currentPeriod.endText}`,
            students: Number(e.students || 0) || 0,
            absenceCount: n
          };
        })
      }, { merge:false });
    }
    attendanceSubmitted = true;
    attendanceReopened = null;
    document.getElementById("attendanceModal")?.classList.add("hidden");
    updateAbsenceSummaryCard(total);
    showAppToast(total > 0 ? "تم تسجيل الغياب بنجاح" : "تم تسجيل عدم وجود غياب", 3000);
  } catch (err) {
    console.error(err);
    attendanceSubmitInProgress = false;
    if (btn) btn.disabled = false;
    const msg = String(err && err.message || "");
    if (msg.startsWith("ABSENCE_OVER_LIMIT:")) {
      const parts = msg.split(":");
      return alert(`لا يمكن أن يتجاوز عدد الغياب عدد الطلبة المسجلين بالشعبة (${toArabicDigits(parts[4] || "0")} طالبًا).`);
    }
    alert("تعذر إرسال بيانات الغياب. تحقق من قواعد Firestore.");
  }
}
function initAttendanceModal(){
  document.getElementById("attendanceSubmitBtn")?.addEventListener("click", submitAttendanceReport);
  const box = document.getElementById("attendanceRows");
  if (!box) return;
  // زرّا الزيادة والنقصان: شاشات القاعات اللمسية لا تعرض أسهم حقل الأرقام.
  const syncStepper = stepper => {
    const input = stepper.querySelector("[data-absence-input]");
    const max = Number(input.dataset.maxStudents) || 0, n = Math.floor(Number(input.value) || 0);
    stepper.querySelector('[data-absence-step="-1"]').disabled = n <= 0;
    stepper.querySelector('[data-absence-step="1"]').disabled = n >= max;
  };
  box.addEventListener("click", e => {
    const btn = e.target.closest("[data-absence-step]"); if (!btn) return;
    const stepper = btn.closest(".absence-stepper"), input = stepper.querySelector("[data-absence-input]");
    const max = Number(input.dataset.maxStudents) || 0;
    const n = Math.floor(Number(input.value) || 0) + Number(btn.dataset.absenceStep);
    input.value = String(Math.min(max, Math.max(0, n)));
    syncStepper(stepper);
  });
  box.addEventListener("input", e => { const st = e.target.closest(".absence-stepper"); if (st) syncStepper(st); });
  box.addEventListener("focusin", e => { if (e.target.matches("[data-absence-input]")) e.target.select(); });   // الكتابة تستبدل الصفر مباشرة
}
function openEarlyFinishModal(){
  if (!currentHall || !currentPeriod || !activePeriodExams.length) return;
  const modal = document.getElementById("earlyFinishModal");
  const options = document.getElementById("earlyFinishOptions");
  const confirm = document.getElementById("earlyFinishConfirm");
  if (!modal || !options || !confirm) return;
  earlyFinishDraft = null;
  confirm.classList.add("hidden");
  options.classList.remove("hidden");
  options.innerHTML = activePeriodExams.map(e => `<button type="button" class="secondary-btn" data-finish-key="${escapeHtml(sectionExamKey(e))}">${dataHtml(e.courseName)}<small>${escapeHtml(e.courseCode)} — ${escapeHtml(getSectionTypeLabel(e.section))}</small></button>`).join("");
  modal.classList.remove("hidden");
}
function closeEarlyFinishModal(){
  document.getElementById("earlyFinishModal")?.classList.add("hidden");
  earlyFinishDraft = null;
}
async function submitEarlyFinish(){
  if (!earlyFinishDraft || !currentHall || !currentPeriod) return;
  const e = earlyFinishDraft;
  const examKey = sectionExamKey(e);
  const finishKey = `finalExamTimer.earlyFinished.${examKey}`;
  const set = getFinishedSectionsSet();
  if (set.has(examKey) || localStorage.getItem(finishKey) === "1") {
    closeEarlyFinishModal();
    showAppToast("تم إنهاء هذه الشعبة مسبقًا.", 3000);
    return;
  }
  localStorage.setItem(finishKey, "1");
  set.add(examKey);
  saveFinishedSectionsSet(set);
  try { localStorage.setItem(FINISHED_AT_KEY, JSON.stringify({ ...getFinishedAtMap(), [examKey]: Date.now() })); } catch {}
  const msg = `انتهى اختبار مقرر (${e.courseName} - ${e.courseCode}) شعبة ${getSectionTypeLabel(e.section)} وتم خروج جميع الطلبة.`;
  const docId = `earlyFinish_${safeDocId(examKey)}`;
  try {
    if (supportRequestsCollection()) await supportRequestsCollection().doc(docId).set({
      hall: currentHall,
      type: "انتهاء اختبار",
      kind: "earlyFinish",
      message: msg,
      courseName: e.courseName,
      courseCode: e.courseCode,
      section: e.section,
      sectionLabel: getSectionTypeLabel(e.section),
      examKey,
      createdAtMs: Date.now(),
      examEndMs: currentPeriod.end.getTime(),
      periodText: `${currentPeriod.startText} - ${currentPeriod.endText}`,
      status:"pending", acknowledged:false, acknowledgedAtMs:0, displaySeenAck:false
    }, { merge:false });
    rememberSentRequest(docId, currentPeriod.end.getTime());
  } catch(err){ console.error(err); }
  closeEarlyFinishModal();
  showAppToast("تم إنهاء الاختبار المحدد بنجاح", 3000);
  const remaining = activePeriodExams.filter(x => !set.has(sectionExamKey(x)));
  if (!remaining.length) { leaveFullscreenAfterExam(currentHall); goHome(false); } else renderHall(currentHall);
}
// ألغت اللجنة إنهاء الشعبة: يعود اختبارها إلى الشاشة إن لم ينته وقته
function undoEarlyFinish(examKey){
  const set = getFinishedSectionsSet();
  if (!set.delete(examKey)) return;
  saveFinishedSectionsSet(set);
  const at = getFinishedAtMap(); delete at[examKey];
  try { localStorage.setItem(FINISHED_AT_KEY, JSON.stringify(at)); localStorage.removeItem(`finalExamTimer.earlyFinished.${examKey}`); } catch {}
  const hall = currentHall || getScreenHall();
  if (currentHall) renderHall(currentHall);
  else if (hallExamRunning(hall) && location.hash !== "#admin" && location.hash !== "#support") renderHall(hall).then(() => { if (currentHall) armAutoFullscreen(); });
  else if (location.hash !== "#admin" && location.hash !== "#support") populateHalls(false);
  showAppToast("ألغت اللجنة إنهاء الاختبار", 4000);
}
function initEarlyFinishTools(){
  document.getElementById("earlyEndBtn")?.addEventListener("click", openEarlyFinishModal);
  document.getElementById("earlyFinishCancelBtn")?.addEventListener("click", closeEarlyFinishModal);
  document.getElementById("earlyFinishNoBtn")?.addEventListener("click", () => {
    earlyFinishDraft = null;
    document.getElementById("earlyFinishConfirm")?.classList.add("hidden");
    document.getElementById("earlyFinishOptions")?.classList.remove("hidden");
  });
  document.getElementById("earlyFinishYesBtn")?.addEventListener("click", submitEarlyFinish);
  document.getElementById("earlyFinishOptions")?.addEventListener("click", e => {
    const btn = e.target.closest("[data-finish-key]"); if (!btn) return;
    const ex = activePeriodExams.find(x => sectionExamKey(x) === btn.dataset.finishKey); if (!ex) return;
    earlyFinishDraft = ex;
    document.getElementById("earlyFinishOptions")?.classList.add("hidden");
    const txt = document.getElementById("earlyFinishConfirmText");
    if (txt) txt.textContent = `هل تريد إنهاء اختبار مقرر (${ex.courseName} - ${ex.courseCode}) شعبة ${getSectionTypeLabel(ex.section)}؟`;
    document.getElementById("earlyFinishConfirm")?.classList.remove("hidden");
  });
}

function hallLockKeyFor(hall, period){
  if (!hall || !period) return "";
  return safeDocId(`${hall}|${period.startText}-${period.endText}`);
}
function hallLockLabel(period){
  return period ? `${period.startText} - ${period.endText}` : "";
}
function hallFromLockDoc(row){
  if (row && row.hall) return String(row.hall);
  const raw = String((row && row.id) || "");
  if (!raw) return "";
  const parts = raw.split("_").filter(Boolean);
  return parts.length ? parts[0] : "";
}
function periodFromLockDoc(row){
  if (row && row.periodText) return String(row.periodText);
  const raw = String((row && row.id) || "");
  const m = raw.match(/_(\d{1,2})_(\d{2})_(\d{1,2})_(\d{2})/);
  return m ? `${m[1]}:${m[2]} - ${m[3]}:${m[4]}` : "";
}

function stopCurrentHallLockWatcher(){
  if (currentHallLockUnsubscribe) {
    try { currentHallLockUnsubscribe(); } catch {}
    currentHallLockUnsubscribe = null;
  }
  if (hallLockPollTimer) {
    clearInterval(hallLockPollTimer);
    hallLockPollTimer = null;
  }
}
async function checkCurrentHallLockStillOwned(lockId){
  if (!lockId || !hallLocksCollection()) return;
  if (suppressHallLockForceClose) return;
  if (!currentHallLockId || currentHallLockId !== lockId) return;
  try {
    const snap = await hallLocksCollection().doc(lockId).get();
    if (!currentHallLockId || currentHallLockId !== lockId) return;
    if (!snap.exists) return handleForcedHallRelease("deleted");
    const data = snap.data() || {};
    if (data.forceClose) return handleForcedHallRelease("released");
    if (data.sessionId && data.sessionId !== currentSessionId) return handleForcedHallRelease("taken");
  } catch (err) {
    console.warn("Hall lock polling failed", err);
  }
}
function startCurrentHallLockPolling(lockId){
  if (hallLockPollTimer) clearInterval(hallLockPollTimer);
  hallLockPollTimer = setInterval(() => checkCurrentHallLockStillOwned(lockId), 2000);
}
function showAutoHomeState(message, seconds = 5){
  disableWakeLock();
  clearInterval(timerInterval);
  currentHall = "";
  activePeriodExams = [];
  currentPeriod = null;
  try { localStorage.removeItem(STORE_KEYS.lastHall); } catch {}
  const setup = document.getElementById("setupPanel");
  const view = document.getElementById("examView");
  const empty = document.getElementById("emptyState");
  setup?.classList.add("hidden");
  view?.classList.add("hidden");
  try { const select = document.getElementById("hallSelect"); if (select) select.value = ""; } catch {}
  if (!empty) return;
  empty.classList.remove("hidden");
  let remaining = Math.max(1, Number(seconds) || 5);
  const render = () => {
    empty.innerHTML = `<h2>${escapeHtml(message)}</h2><p>سيتم الرجوع إلى الصفحة الرئيسية خلال ${toArabicDigits(remaining)} ثوانٍ...</p><div class="auto-home-countdown">${toArabicDigits(remaining)}</div>`;
  };
  render();
  const countdown = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(countdown);
      try { localStorage.removeItem(STORE_KEYS.lastHall); } catch {}
      const select = document.getElementById("hallSelect");
      if (select) select.value = "";
      location.hash = "display";
      goHome(false);
      setTimeout(() => { const s = document.getElementById("hallSelect"); if (s) s.value = ""; }, 50);
      return;
    }
    render();
  }, 1000);
}

function handleForcedHallRelease(reason=""){
  if (hallLockHeartbeatTimer) { clearInterval(hallLockHeartbeatTimer); hallLockHeartbeatTimer = null; }
  stopCurrentHallLockWatcher();
  try { sessionStorage.removeItem("finalExamTimer.supportLoggedIn"); } catch {}
  try { document.querySelectorAll("#attendanceModal,#supportRequestModal,#earlyFinishModal,#ackModal,#hallMessageBar").forEach(el => el.classList.add("hidden")); } catch {}
  currentHallLockId = "";
  currentHallLockKey = "";
  currentHallLockOpenedAt = 0;
  stopHallWatchers();
  currentHall = "";
  activePeriodExams = [];
  currentPeriod = null;
  endHandled = false;
  halfHandled = false;
  startHandled = false;
  fifteenMinuteHandled = false;
  try { localStorage.removeItem(STORE_KEYS.lastHall); } catch {}
  try { const select = document.getElementById("hallSelect"); if (select) select.value = ""; } catch {}
  showAutoHomeState(reason === "taken" ? "القاعة مفتوحة على شاشة أخرى." : "تم تحرير هذه القاعة من قبل المسؤول.", 5);
}
function watchCurrentHallLock(lockId){
  stopCurrentHallLockWatcher();
  if (!lockId || !hallLocksCollection()) return;
  try {
    currentHallLockUnsubscribe = hallLocksCollection().doc(lockId).onSnapshot(snap => {
      if (suppressHallLockForceClose) return;
      if (!currentHallLockId || currentHallLockId !== lockId) return;
      if (!snap.exists) {
        handleForcedHallRelease("deleted");
        return;
      }
      const data = snap.data() || {};
      if (data.forceClose) {
        handleForcedHallRelease("released");
        return;
      }
      if (data.sessionId && data.sessionId !== currentSessionId) {
        handleForcedHallRelease("taken");
      }
    }, err => console.warn("Hall lock watcher failed", err));
    startCurrentHallLockPolling(lockId);
  } catch (err) {
    console.warn("Could not watch hall lock", err);
  }
}

let hallLockReleasing = Promise.resolve();
function releaseCurrentHallLock(){ return (hallLockReleasing = doReleaseHallLock()); }
async function doReleaseHallLock(){
  if (!currentHallLockId || !hallLocksCollection()) { currentHallLockId = ""; currentHallLockKey = ""; stopCurrentHallLockWatcher(); return; }
  const lockId = currentHallLockId;
  currentHallLockId = "";
  currentHallLockKey = "";
  currentHallLockOpenedAt = 0;
  if (hallLockHeartbeatTimer) { clearInterval(hallLockHeartbeatTimer); hallLockHeartbeatTimer = null; }
  suppressHallLockForceClose = true;
  stopCurrentHallLockWatcher();
  try {
    const ref = hallLocksCollection().doc(lockId);
    const snap = await ref.get();
    const data = snap.exists ? (snap.data() || {}) : {};
    if (!snap.exists || data.sessionId === currentSessionId) await ref.delete();
  } catch (err) { console.warn("Could not release hall lock", err); }
  finally { setTimeout(() => { suppressHallLockForceClose = false; }, 300); }
}
async function heartbeatHallLock(){
  if (!currentHallLockId || !hallLocksCollection()) return;
  try { await hallLocksCollection().doc(currentHallLockId).set({ updatedAtMs: Date.now() }, { merge:true }); }
  catch (err) { console.warn("Hall lock heartbeat failed", err); }
}
function startHallLockHeartbeat(){
  if (hallLockHeartbeatTimer) clearInterval(hallLockHeartbeatTimer);
  hallLockHeartbeatTimer = setInterval(heartbeatHallLock, 30000);
}
let hallLockRetryTimer = null;
// القاعة في مكان واحد فقط، أيًا كان الرابط الذي فُتحت منه (سيرفر الجامعة أو Vercel): القفل في قاعدة البيانات المشتركة بينهما.
// own: حجزناها، busy: مفتوحة على شاشة أخرى، unknown: تعذر التحقق (انقطاع الإنترنت)
async function tryHallLock(hall, period){
  const id = hallLockKeyFor(hall, period), col = hallLocksCollection();
  const limit = job => Promise.race([job, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 8000))]);
  const taken = d => !!d && !d.forceClose && !!d.sessionId && d.sessionId !== currentSessionId;
  const fresh = d => Date.now() - Number(d.updatedAtMs || d.openedAtMs || 0) <= 3 * 60 * 1000;
  const read = async k => { const snap = await limit(col.doc(k).get()); return snap.exists ? (snap.data() || {}) : null; };
  try {
    // كل فترات القاعة اليوم لا هذه الفترة وحدها: الشاشة التي انتهت فترتها ما زالت صاحبة القاعة
    const ids = unique([id, ...allExams.filter(e => e.hall === hall && isSameDay(getExamStart(e), new Date())).map(e => hallLockKeyFor(hall, e.period))]);
    for (const d of await Promise.all(ids.map(read))) if (taken(d) && fresh(d)) return { state: "busy", data: d };
    const now = Date.now();
    await limit(col.doc(id).set({ hall, periodText: hallLockLabel(period), sessionId: currentSessionId, openedAtMs: now, updatedAtMs: now, forceClose:false, userAgent: String(navigator.userAgent || "").slice(0, 300) }));
    return { state: "own", id, at: now };
  } catch (err) {
    console.warn("Hall lock failed", err);
    if (!/permission-denied/.test(String(err && err.code))) return { state: "unknown" };
    // رفضت القواعد الحجز (بساعة الخادم لا بساعة هذا الجهاز): سبقنا إليها جهاز آخر
    try { const d = await read(id); if (taken(d)) return { state: "busy", data: d }; } catch {}
    return { state: "unknown" };
  }
}
function keepHallLock(hall, period, res){
  currentHallLockId = res.id;
  currentHallLockKey = `${hall}|${hallLockLabel(period)}`;
  currentHallLockOpenedAt = res.at;
  startHallLockHeartbeat();
  watchCurrentHallLock(res.id);
}
// فُتحت بلا حجز لانقطاع الاتصال: يُعاد الحجز كل 10 ثوانٍ، فإن تبيّن أنها مفتوحة في مكان آخر أُغلقت هنا
function retryHallLock(hall, period){
  clearInterval(hallLockRetryTimer);
  const id = hallLockKeyFor(hall, period); let busy = false;
  const stop = timer => { clearInterval(timer); if (hallLockRetryTimer === timer) hallLockRetryTimer = null; };
  const timer = hallLockRetryTimer = setInterval(async () => {
    const mine = () => hallLockRetryTimer === timer && currentHall === hall && !currentHallLockId && hallLockKeyFor(hall, currentPeriod) === id;
    if (busy) return;
    if (!mine()) { stop(timer); return; }
    busy = true;
    const res = await tryHallLock(hall, period);
    busy = false;
    if (!mine()) { stop(timer); if (res.state === "own" && currentHallLockId !== id) hallLocksCollection().doc(id).delete().catch(() => {}); return; }
    if (res.state === "own") { stop(timer); keepHallLock(hall, period, res); }
    else if (res.state === "busy") { stop(timer); handleForcedHallRelease("taken"); }
  }, 10000);
}
async function acquireHallLock(hall, period){
  if (!hall || !period || !hallLocksCollection()) return { ok:true };
  const id = hallLockKeyFor(hall, period);
  if (currentHallLockId === id) { heartbeatHallLock(); return { ok:true }; }
  await sessionIdReady;
  await Promise.race([hallLockReleasing, new Promise(done => setTimeout(done, 3000))]);   // تحرير سابق لم يكتمل قد يحذف الحجز الجديد
  if (currentHallLockId && currentHallLockId !== id) await releaseCurrentHallLock();
  const res = await tryHallLock(hall, period);
  if (res.state === "busy") return { ok:false, data: res.data };
  if (res.state === "own") keepHallLock(hall, period, res); else retryHallLock(hall, period);
  return { ok:true };
}
function showHallLockedState(hall, lockData={}){
  currentHall = "";
  activePeriodExams = [];
  currentPeriod = null;
  try { localStorage.removeItem(STORE_KEYS.lastHall); } catch {}
  showAutoHomeState("القاعة مفتوحة على شاشة أخرى.", 5);
}
async function checkAttendanceAlreadySubmitted(){
  const key = attendanceKeyForCurrentPeriod();
  if (!key) return false;
  if (localStorage.getItem(key) === "1") return true;
  try {
    const ref = attendanceReportsCollection()?.doc(safeDocId(key));
    if (!ref) return false;
    const snap = await ref.get();
    if (snap.exists) {
      const data = snap.data() || {};
      if (attendanceIsReopened(data)) { attendanceReopened = data; return false; }
      localStorage.setItem(key, "1");
      localStorage.setItem(key + ".total", String(data.totalAbsence || 0));
      return true;
    }
  } catch (err) { console.warn("Attendance status check failed", err); }
  return false;
}
function renderHallLocksList(docs){
  const box = document.getElementById("hallLocksList");
  if (!box) return;
  const rows = docs.map(doc => {
      const data = { id: doc.id, ...(doc.data ? doc.data() : doc) };
      data.hall = hallFromLockDoc(data);
      data.periodText = periodFromLockDoc(data);
      return data;
    })
    .filter(r => r && r.hall && !r.forceClose)
    .sort((a,b)=>String(a.hall||"").localeCompare(String(b.hall||""),'ar',{numeric:true}));
  if (!rows.length) { box.innerHTML = '<p class="soft-note">لا توجد قاعات مفتوحة حاليًا.</p>'; return; }
  box.innerHTML = `<table class="admin-locks-table"><thead><tr><th>القاعة</th><th>الفترة</th><th>وقت الفتح</th><th>إجراء</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.hall||"")}</td><td>${escapeHtml(r.periodText||"")}</td><td>${r.openedAtMs ? escapeHtml(toArabicDigits(new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), {hour:"2-digit",minute:"2-digit"}).format(new Date(r.openedAtMs)))) : ""}</td><td><button class="danger-btn small-danger" data-release-lock="${escapeHtml(r.id)}" data-release-hall="${escapeHtml(r.hall||"")}" type="button">تحرير القاعة</button></td></tr>`).join("")}</tbody></table>`;
  box.querySelectorAll("[data-release-lock]").forEach(btn => btn.addEventListener("click", async () => {
    const ok = await showConfirmModal("هل تريد تحرير هذه القاعة والسماح بفتحها من جهاز آخر؟", "تحرير القاعة");
    if (!ok || !hallLocksCollection()) return;
    try {
      const ref = hallLocksCollection().doc(btn.dataset.releaseLock);
      const snap = await ref.get();
      const data = snap.exists ? (snap.data() || {}) : {};
      const hall = data.hall || btn.dataset.releaseHall || hallFromLockDoc({ id: btn.dataset.releaseLock });
      const stamp = Date.now();
      await ref.set({ hall, forceClose:true, releasedAtMs:stamp, releasedBy:adminUserEmail || "" }, { merge:true });
      await saveCloudSettings({
        lastForceClosedLockId: btn.dataset.releaseLock,
        lastForceClosedHall: hall || "",
        lastForceClosedAtMs: stamp,
        forceReleaseSerial: `${stamp}_${btn.dataset.releaseLock}`
      });
      setTimeout(() => ref.delete().catch(()=>{}), 7000);
      showAppToast("تم تحرير القاعة بنجاح.", 3000);
    }
    catch (err) { console.error(err); alert("تعذر تحرير القاعة."); }
  }));
}
function startHallLocksListener(){
  const box = document.getElementById("hallLocksList");
  if (!box || !hallLocksCollection() || !adminSessionActive() || hallLocksUnsubscribe) return;
  hallLocksUnsubscribe = hallLocksCollection().onSnapshot(snap => renderHallLocksList(snap.docs), err => { console.error(err); box.innerHTML = '<p class="soft-note">تعذر تحميل القاعات المفتوحة.</p>'; });
}
function stopHallLocksListener(){
  if (hallLocksUnsubscribe) { try { hallLocksUnsubscribe(); } catch {} hallLocksUnsubscribe = null; }
}
function initHallLockAdmin(){
  document.getElementById("hallMoveBtn")?.addEventListener("click", sendHallMove);
  document.getElementById("adminCallsDate")?.addEventListener("change", startAdminCalls);
  document.getElementById("adminCallsList")?.addEventListener("click", e => onCallAction(e, adminCallsCache));
  if (!hallLocksCollection()) return;
  document.getElementById("releaseAllHallLocksBtn")?.addEventListener("click", async () => {
    const ok = await showConfirmModal("هل تريد تحرير جميع القاعات المفتوحة؟", "تحرير جميع القاعات");
    if (!ok || !hallLocksCollection()) return;
    try {
      const snap = await hallLocksCollection().get();
      const stamp = Date.now();
      await Promise.all(snap.docs.map(d=>d.ref.set({ forceClose:true, releasedAtMs:stamp, releasedBy:adminUserEmail || "" }, { merge:true })));
      await saveCloudSettings({ lastForceCloseAllAtMs: stamp, forceReleaseSerial: `all_${stamp}` });
      setTimeout(async () => {
        try {
          const fresh = await hallLocksCollection().get();
          await Promise.all(fresh.docs.map(d=>d.ref.delete()));
        } catch {}
      }, 9000);
      showAppToast("تم تحرير جميع القاعات بنجاح.", 3000);
    }
    catch (err) { console.error(err); alert("تعذر تحرير جميع القاعات."); }
  });
}

async function renderHall(hall){
  refreshAllExams();
  const nextExams = getExamsForHall(hall);
  const nextPeriod = chooseCurrentPeriod(nextExams);
  const setup = document.getElementById("setupPanel");
  const view = document.getElementById("examView");
  const empty = document.getElementById("emptyState");
  if (!nextExams.length || !nextPeriod) {
    setup?.classList.add("hidden");
    renderNoExamState();
    return;
  }
  const lock = await acquireHallLock(hall, nextPeriod);
  if (!lock.ok) { showHallLockedState(hall, lock.data || {}); return; }
  currentHall = hall;
  localStorage.setItem(STORE_KEYS.lastHall, hall);
  setScreenHall(hall);
  activePeriodExams = nextExams;
  currentPeriod = nextPeriod;
  setup.classList.add("hidden"); empty.classList.add("hidden"); view.classList.remove("hidden");
  document.body.classList.remove("display-running", "single-course", "multi-course", "many-courses");
  document.getElementById("hallName").textContent = hall;
  document.getElementById("totalStudents").textContent = toArabicDigits(activePeriodExams.reduce((s,e)=>s+e.students,0));
  document.getElementById("periodText").textContent = `من ${currentPeriod.startText} إلى ${currentPeriod.endText}`;
  const attendanceKey = attendanceKeyForCurrentPeriod();
  attendanceSubmitted = await checkAttendanceAlreadySubmitted();
  attendanceModalShown = attendanceSubmitted;
  updateAbsenceSummaryCard(attendanceSubmitted ? getStoredAbsenceTotal() : 0);
  const groups = groupCourses(activePeriodExams);
  document.body.classList.toggle("single-course", groups.length === 1);
  document.body.classList.toggle("multi-course", groups.length > 1);
  document.body.classList.toggle("many-courses", groups.length >= 4);
  fitCourseColumns(groups.length);
  document.getElementById("courseCards").innerHTML = groups.map(course => `
    <article class="course-card ${groups.length === 1 ? 'single' : ''}">
      <div class="course-info">
        <div class="info-row">
          <span class="info-label">اسم المقرر:</span>
          <span class="info-value course-name">${dataHtml(course.courseName)}</span>
        </div>
        <div class="info-row">
          <span class="info-label">كود المقرر:</span>
          <span class="info-value course-code">${escapeHtml(course.courseCode)}</span>
        </div>
        <div class="sections-list">
          ${course.sections.map(s => `
            <div class="section-line">
              <div class="info-row">
                <span class="info-label">الشعبة:</span>
                <span class="info-value">${toArabicDigits(escapeHtml(s.section))}</span>
              </div>
              <div class="info-row">
                <span class="info-label">عدد الطلبة:</span>
                <span class="info-value">${toArabicDigits(s.students)}</span>
              </div>
            </div>`).join("")}
        </div>
      </div>
    </article>`).join("");
  // تهيئة أعلام التنبيهات حسب لحظة فتح القاعة؛
  // حتى لا يعمل الصوت عند التنقل أو اختيار قاعة اختبار بدأ سابقًا.
  const nowForFlags = new Date();
  startHandled = nowForFlags >= currentPeriod.start;
  halfHandled = nowForFlags >= new Date(currentPeriod.start.getTime() + currentPeriod.durationMs / 2);
  fifteenMinuteHandled = nowForFlags >= new Date(currentPeriod.end.getTime() - 15 * 60 * 1000);
  endHandled = nowForFlags >= currentPeriod.end;
  document.getElementById("homeBtn")?.classList.remove("hidden");
  document.getElementById("timer")?.classList.remove("timer-ended", "timer-waiting");
  document.getElementById("earlyEndBtn")?.classList.add("hidden");
  updateSupportCallButtonVisibility();
  updateEarlyEndButtonVisibility();
  startTimer();
  updateSupportCallButtonVisibility();
  watchHallSupportAcks();
  watchHallAttendance();
  watchHallMessage();
  hallScreenTick();
}
function dataHtml(s){ return String(s) === OWNER_NAME ? escapeHtml(s) : `<span data-no-i18n>${escapeHtml(s)}</span>`; }   // اسم المالك له ترجمة ثابتة؛ بقية الأسماء والمقررات تبقى كما أُدخلت
function escapeHtml(s){ return String(s ?? "").replace(/[&<>"'`]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;","`":"&#96;"}[c])); }

function showConfirmModal(message, title="تأكيد", options={}){
  const modal = document.getElementById("confirmModal");
  const titleEl = document.getElementById("confirmModalTitle");
  const msgEl = document.getElementById("confirmModalMessage");
  const yesBtn = document.getElementById("confirmYesBtn");
  const noBtn = document.getElementById("confirmNoBtn");
  if (!modal || !titleEl || !msgEl || !yesBtn || !noBtn) {
    return Promise.resolve(window.confirm(message));
  }
  if (modalResolve) modalResolve(false);
  modalResolve = null;
  titleEl.textContent = title;
  msgEl.textContent = message;
  yesBtn.textContent = options.yesText || "نعم";
  noBtn.textContent = options.noText || "لا";
  // كلمة تأكيد تُكتب داخل النافذة (بديل prompt المتصفح الذي قد يحجبه المتصفح بعد تكرار النوافذ)
  let typeInput = document.getElementById("confirmModalInput");
  const typeWord = options.typeWord ? String(options.typeWord) : "";
  if (typeWord && !typeInput) {
    typeInput = document.createElement("input");
    typeInput.id = "confirmModalInput"; typeInput.type = "text"; typeInput.autocomplete = "off"; typeInput.spellcheck = false;
    typeInput.style.cssText = "display:block;width:100%;box-sizing:border-box;height:48px;margin:0 0 20px;padding:0 14px;font-size:20px;font-weight:700;text-align:center;border:1px solid #B8C4D4;border-radius:12px;font-family:inherit";
    msgEl.insertAdjacentElement("afterend", typeInput);
  }
  if (typeInput) {
    typeInput.style.display = typeWord ? "block" : "none";
    typeInput.value = "";
    typeInput.placeholder = options.typeHint || "";
    typeInput.setAttribute("aria-label", options.typeHint || "كلمة التأكيد");
  }
  const paintYes = () => { yesBtn.style.opacity = yesBtn.disabled ? "0.45" : ""; yesBtn.style.cursor = yesBtn.disabled ? "not-allowed" : ""; };
  yesBtn.style.background = options.danger ? "#B42318" : "";
  yesBtn.disabled = !!typeWord; paintYes();
  modal.classList.remove("hidden");
  if (typeWord && typeInput) setTimeout(() => { try { typeInput.focus(); } catch {} }, 30);
  return new Promise(resolve => {
    modalResolve = resolve;
    let autoTimer = null;
    let cleanup = (answer) => {
      if (autoTimer) clearTimeout(autoTimer);
      yesBtn.removeEventListener("click", onYes);
      noBtn.removeEventListener("click", onNo);
      if (typeInput) { typeInput.removeEventListener("input", onType); typeInput.removeEventListener("keydown", onKey); typeInput.style.display = "none"; typeInput.value = ""; }
      yesBtn.disabled = false; yesBtn.style.background = ""; paintYes();
      modal.classList.add("hidden");
      modalResolve = null;
      resolve(answer);
    };
    const typedOk = () => {
      if (!typeWord) return true;
      const v = typeInput ? typeInput.value.trim() : "";
      const en = window.UTASI18N ? window.UTASI18N.tr(typeWord) : typeWord;   // في الواجهة الإنجليزية تُقبل الكلمة الإنجليزية (Clear) بأي حالة أحرف
      return v === typeWord || (window.UTASI18N && window.UTASI18N.lang() === "en" && v.toLowerCase() === String(en).toLowerCase());
    };
    const onYes = () => { if (typedOk()) cleanup(true); };
    const onNo = () => cleanup(false);
    const onType = () => { yesBtn.disabled = !typedOk(); paintYes(); };
    const onKey = ev => { if (ev.key === "Enter") { ev.preventDefault(); onYes(); } else if (ev.key === "Escape") onNo(); };
    yesBtn.addEventListener("click", onYes);
    noBtn.addEventListener("click", onNo);
    if (typeWord && typeInput) { typeInput.addEventListener("input", onType); typeInput.addEventListener("keydown", onKey); }
    const autoMs = options.autoAfterMs || options.autoYesAfterMs || 0;
    const autoAnswer = options.autoAnswer === undefined ? true : !!options.autoAnswer;
    if (autoMs) {
      const startedAt = Date.now();
      let tick = null;
      if (typeof options.countdownText === "function") {
        const paint = () => { msgEl.textContent = options.countdownText(Math.max(0, Math.ceil((autoMs - (Date.now() - startedAt)) / 1000))); };
        paint();
        tick = setInterval(() => { if (Date.now() - startedAt >= autoMs) cleanup(autoAnswer); else paint(); }, 1000);   // بالساعة: يشمل وقت نوم الجهاز
      }
      autoTimer = setTimeout(() => { if (tick) clearInterval(tick); cleanup(autoAnswer); }, autoMs);
      const origCleanup = cleanup;
      cleanup = (answer) => { if (tick) clearInterval(tick); origCleanup(answer); };
    }
  });
}

function isExamViewVisible(){
  const view = document.getElementById("examView");
  return !!currentHall || (view && !view.classList.contains("hidden"));
}

async function handleHomeRequest(event){
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (isExamViewVisible()) {
    const ok = await showConfirmModal("هل تريد الذهاب إلى الصفحة الرئيسية؟", "تأكيد الخروج");
    if (!ok) return;
  }
  if (document.fullscreenElement && !screenLocked()) {
    try { await document.exitFullscreen(); } catch {}
  }
  location.hash = "display";
  localStorage.removeItem(STORE_KEYS.lastHall);
  goHome(false);
}

function adminLogout(){
  adminAuthorized = false;
  adminRole = "";
  adminName = "";
  adminTitle = "";
  adminTitleKey = "";
  adminPermRole = "";
  customPerms = {};
  if (staffUnsubscribe) { try { staffUnsubscribe(); } catch {} staffUnsubscribe = null; }
  if (notesUnsubscribe) { try { notesUnsubscribe(); } catch {} notesUnsubscribe = null; }
  if (permsUnsubscribe) { try { permsUnsubscribe(); } catch {} permsUnsubscribe = null; }
  rolePerms = {};
  managerFeaturesOn = false;
  committeeNotesCache = [];
  resetStudentKeys(); paintStudentLock();
  stopAdminCalls();
  stopHallLocksListener();
  const u = cloudAuth && cloudAuth.currentUser;
  if (u && !u.isAnonymous) cloudAuth.signOut().catch(()=>{});   // لا نُنهي جلسة لجنة الدعم المجهولة هنا
  try { sessionStorage.removeItem(ACTIVITY_KEY); } catch {}
  clearAdminInactivityTimers();
  applyAdminPanelVisibility();
  if (window.UTASStatsUI) window.UTASStatsUI.onLogout();
}
function clearAdminInactivityTimers(){
  if (adminIdleCheckTimer) clearInterval(adminIdleCheckTimer);
  adminIdleCheckTimer = null;
}
// مهلة الخمول: 5 دقائق في الإعدادات (وساعة في صفحة لجنة الدعم لمن دخلها بحسابه)، ثم تنبيه لمدة دقيقة قبل الخروج.
// كل الحساب بالساعة الفعلية منذ آخر نشاط: وقت نوم الجهاز محسوب، وأول حركة بعد الاستيقاظ لا تُصفّر المهلة.
// وللجلسة سقف 12 ساعة من وقت الدخول مهما كان النشاط (تفرضه القواعد ودالة الخادم أيضًا).
const ADMIN_IDLE_MS = 5 * 60 * 1000;
const SUPPORT_STAFF_IDLE_MS = 60 * 60 * 1000;
const ADMIN_IDLE_WARN_MS = 60 * 1000;
const STAFF_SESSION_MAX_MS = 12 * 3600 * 1000;
const ACTIVITY_KEY = "finalExamTimer.lastActivity";
let adminIdleWarningOpen = false;
let adminLastActivity = 0;
let adminIdleCheckTimer = null;
let staffSessionEnding = false;
function adminIdleLimits(){
  const o = window.UTAS_IDLE_OVERRIDE;                 // ربط للاختبارات الآلية فقط (يقصّر المهلة)
  return { idle: (o && o.idleMs > 0) ? o.idleMs : (location.hash === "#support" ? SUPPORT_STAFF_IDLE_MS : ADMIN_IDLE_MS), warn: (o && o.warnMs > 0) ? o.warnMs : ADMIN_IDLE_WARN_MS };
}
function idleWatchOn(){ return (location.hash === "#admin" || location.hash === "#support") && staffSessionActive(); }
function setLastActivity(ms){ adminLastActivity = ms; try { sessionStorage.setItem(ACTIVITY_KEY, String(ms)); } catch {} }
function staffSessionTooOld(){
  const t = Date.parse(cloudAuth?.currentUser?.metadata?.lastSignInTime || "");
  return Number.isFinite(t) && Date.now() - t >= STAFF_SESSION_MAX_MS;
}
function resetAdminInactivity(){
  if (!idleWatchOn() || adminIdleWarningOpen || staffSessionEnding) return;   // أثناء التنبيه: لا يُلغيه إلا ضغط "البقاء متصلًا"
  if (!adminIdleCheckTimer) {
    // بداية المراقبة: بعد تحديث الصفحة يُستكمل العدّ من آخر نشاط محفوظ، لا من الصفر
    let saved = 0; try { saved = Number(sessionStorage.getItem(ACTIVITY_KEY)) || 0; } catch {}
    setLastActivity(saved > 0 && saved <= Date.now() ? saved : Date.now());
    adminIdleCheckTimer = setInterval(adminIdleTick, 2000);
  }
  if (Date.now() - adminLastActivity >= adminIdleLimits().idle) { adminIdleTick(); return; }   // استيقظ الجهاز بعد انقضاء المهلة
  setLastActivity(Date.now());
}
let adminIdleTickAt = 0;
function adminIdleTick(){
  if (!staffSessionActive()) { clearAdminInactivityTimers(); return; }
  if (!idleWatchOn() || adminIdleWarningOpen) return;
  // متابعة الاستدعاءات أثناء اختبار جارٍ استخدامٌ فعلي وإن لم تتحرك الفأرة؛ أما فترة نوم الجهاز (فجوة بين الفحوص) فتُحسب خمولًا
  const now = Date.now(), awake = now - adminIdleTickAt < 120000;
  adminIdleTickAt = now;
  if (awake && location.hash === "#support" && document.visibilityState === "visible" && now - adminLastActivity < adminIdleLimits().idle && allExams.some(e => getExamStart(e) - EXAM_GATE_MS <= now && getExamEnd(e) > now)) setLastActivity(now);
  const gap = Date.now() - adminLastActivity, lim = adminIdleLimits();
  if (staffSessionTooOld()) endStaffSession("انتهت مدة الجلسة (12 ساعة). سجّل الدخول من جديد.");
  else if (gap >= lim.idle + lim.warn) endStaffSession("انتهت الجلسة لعدم النشاط. سجّل الدخول من جديد.");
  else if (gap >= lim.idle) showAdminInactivityWarning();
}
function endStaffSession(message){
  if (staffSessionEnding) return;
  staffSessionEnding = true;
  try {
    if (modalResolve) document.getElementById("confirmNoBtn")?.click();   // نافذة تأكيد مفتوحة: تُغلق بالرفض
    adminLogout();
    if (location.hash === "#support") location.hash = "admin";
    setStaffLoginError(message);
    if (message) showAppToast(message, 5000);
  } finally { staffSessionEnding = false; }
}
async function showAdminInactivityWarning(){
  if (!idleWatchOn() || adminIdleWarningOpen) return;
  adminIdleWarningOpen = true;
  const lim = adminIdleLimits(), endAt = adminLastActivity + lim.idle + lim.warn;
  if (location.hash === "#support") playBeep(1);
  let stay = false;
  try {
    stay = await showConfirmModal("", "تنبيه الخصوصية", {
      yesText: "البقاء متصلًا", noText: "تسجيل الخروج",
      autoAfterMs: Math.max(1, endAt - Date.now()), autoAnswer: false,
      countdownText: sec => `لم يُسجَّل أي نشاط منذ فترة. سيتم تسجيل خروجك تلقائيًا بعد ${sec} ثانية حفاظًا على خصوصية البيانات. هل تريد البقاء متصلًا؟`
    });
  } catch (err) { console.error(err); stay = false; }
  finally { adminIdleWarningOpen = false; }
  if (!staffSessionActive()) return;
  if (stay && Date.now() < endAt) { setLastActivity(Date.now()); return; }
  endStaffSession(Date.now() >= endAt ? "انتهت الجلسة لعدم النشاط. سجّل الدخول من جديد." : "");
}
["visibilitychange", "pageshow", "focus", "online"].forEach(ev => (ev === "visibilitychange" ? document : window).addEventListener(ev, () => adminIdleTick()));
function attachAdminActivityWatchers(){
  // نشاط المستخدم الحقيقي فقط: حركة المؤشر تُحتسب إن تغيّر موضعه فعلًا (المتصفح قد يُطلق mousemove وهميًا عند تغيّر محتوى الصفحة
  // تحت مؤشر ساكن، وهذا كان يمنع انتهاء المهلة)، ولا يُحتسب scroll لأنه قد يحدث برمجيًا.
  let lx = null, ly = null;
  const mark = () => {
    if (idleWatchOn()) resetAdminInactivity();
  };
  ["mousemove", "pointermove"].forEach(ev => document.addEventListener(ev, e => {
    const x = e.screenX, y = e.screenY;
    if (lx === x && ly === y) return;
    const first = lx === null;
    lx = x; ly = y;
    if (!first) mark();
  }, { passive: true, capture: true }));
  ["mousedown", "pointerdown", "keydown", "touchstart", "touchmove", "click", "input", "change", "wheel"].forEach(ev => document.addEventListener(ev, mark, { passive: true, capture: true }));
}
// لوحة الإعدادات تظهر فقط عند وجود جلسة عضو حقيقية وموثّقة (وليس بناءً على علامة في sessionStorage).
// ما يظهر منها يتبع الدور (data-roles)، والمنع الفعلي تفرضه قواعد Firestore.
function applyRoleVisibility(){
  document.querySelectorAll("[data-roles]").forEach(el => {
    const allowed = String(el.dataset.roles || "").split(",").map(x => x.trim());
    el.classList.toggle("hidden", !allowed.includes(adminRole));
  });
  document.querySelectorAll("[data-perm]").forEach(el => el.classList.toggle("hidden", !can(el.dataset.perm)));
  const noteForm = document.getElementById("noteFormCard");
  if (noteForm) noteForm.classList.toggle("hidden", !can("notesWrite"));
}
function paintAdminIdentity(){
  const box = document.getElementById("adminIdentity");
  const out = document.getElementById("adminLogoutBtn");
  const on = staffSessionActive();
  if (box) box.innerHTML = on ? `${dataHtml(adminName)} — ${adminRole === "other" ? dataHtml(roleLabelOf(adminRole, adminTitle)) : escapeHtml(ROLE_LABELS[adminRole] || "")}` : "";
  if (out) out.classList.toggle("hidden", !on);
  document.getElementById("changeOwnCodeBtn")?.classList.toggle("hidden", !on || adminRole === "owner");   // المالك يدخل بحساب Google: لا رمز له
}
function defaultSectionForRole(){
  // أول قسم ظاهر في الشريط الجانبي لهذا الدور
  const first = [...document.querySelectorAll("[data-settings-section-target]")].find(b => !b.classList.contains("hidden"));
  return first ? first.dataset.settingsSectionTarget : "exam-file";
}
// ميزات الإدارة تبدأ حين تتوفر صلاحية «إدارة النظام» وتتوقف حين تُسحب (من مدير النظام أثناء الجلسة)
let managerFeaturesOn = false;
function syncManagerFeatures(){
  const manager = adminSessionActive();
  setAdminSupportButtonVisible(manager);
  if (manager) {
    if (!managerFeaturesOn) {
      managerFeaturesOn = true;
      fillReportSettingInputs();
      populateEditDates();
    }
    startHallLocksListener();
    paintHallMove();
    if (!adminCallsUnsubscribe) startAdminCalls();
    loadStaffList();
    purgeLegacySecretsIfNeeded();
  } else if (managerFeaturesOn) {
    managerFeaturesOn = false;
    stopAdminCalls();
    stopHallLocksListener();
    if (staffUnsubscribe) { try { staffUnsubscribe(); } catch {} staffUnsubscribe = null; }
    staffRowsCache = [];
  }
}
function applyAdminPanelVisibility(){
  const login = document.getElementById("loginPanel");
  const settings = document.getElementById("settingsPanel");
  if (staffSessionActive()) {
    login?.classList.add("hidden");
    settings?.classList.remove("hidden");
    applyRoleVisibility();
    paintAdminIdentity();
    syncManagerFeatures();
    startPermsListener();
    if (sessionCanReadNotes()) { startNotesListener(); initNoteForm(); }
    if (sessionCanViewStats() && window.UTASStatsUI) window.UTASStatsUI.onAdminReady();
    if (showSettingsSectionFn) showSettingsSectionFn(localStorage.getItem("finalExamTimer.settings.activeSection") || defaultSectionForRole());
    resetAdminInactivity();
  } else {
    login?.classList.remove("hidden");
    settings?.classList.add("hidden");
    setAdminSupportButtonVisible(false);
    paintAdminIdentity();
  }
}
function syncAuthDependentUi(){
  if (location.hash === "#admin") applyAdminPanelVisibility();
  else if (location.hash === "#support") showAppPage();
  else if (staffSessionActive()) adminLogout();   // جلسة عضو استُعيدت خارج صفحة الإعدادات (جهاز عرض) → إنهاؤها
}

function startTimer(){
  clearInterval(timerInterval);
  updateTimer();
  timerInterval = setInterval(updateTimer, 1000);
}
function updateTimer(){
  if (!currentPeriod) return;
  const now = new Date();
  const timerEl = document.getElementById("timer");
  paintHallMessage();
  updateSupportCallButtonVisibility();
  updateEarlyEndButtonVisibility();

  if (endHandled) {
    if (!hallHasLaterToday(currentHall)) disableWakeLock();
    timerEl.textContent = "انتهى الوقت";
    timerEl.classList.add("timer-ended");
    document.body.classList.remove("display-running", "single-course", "multi-course", "many-courses");
    document.getElementById("homeBtn")?.classList.remove("hidden");
    return;
  }

  if (now < currentPeriod.start) {
    enableWakeLock();                           // القاعة مفتوحة قبل الاختبار بربع ساعة: لا ينام الجهاز قبل بدئه
    document.body.classList.remove("display-running", "single-course", "multi-course", "many-courses");
    timerEl.textContent = "لم يبدأ الوقت";
    timerEl.classList.add("timer-waiting");
    return;
  }

  if (!startHandled) {
    startHandled = true;
    playConfiguredBeep("start");
    enterAutoFullscreen();
  }
  document.body.classList.add("display-running");
  enableWakeLock();
  timerEl.classList.remove("timer-waiting");
  const rawRemaining = currentPeriod.end - now;
  const remaining = Math.max(0, rawRemaining);
  const elapsed = now - currentPeriod.start;
  if (elapsed >= getAttendanceTimeMinutes() * 60000 && rawRemaining > 0) openAttendanceModalIfNeeded();

  if (!halfHandled && elapsed >= currentPeriod.durationMs / 2 && rawRemaining > 0) {
    halfHandled = true;
    playConfiguredBeep("half");
  }

  if (!fifteenMinuteHandled && rawRemaining <= 15 * 60 * 1000 && rawRemaining > 0) {
    fifteenMinuteHandled = true;
    playConfiguredBeep("fifteen");
  }

  if (!endHandled && rawRemaining <= 0) {
    endHandled = true;
    disableWakeLock();
    timerEl.textContent = "انتهى الوقت";
    timerEl.classList.add("timer-ended");
    playConfiguredBeep("end");
    document.body.classList.remove("display-running", "single-course", "multi-course", "many-courses");
    document.getElementById("homeBtn")?.classList.remove("hidden");
    leaveFullscreenAfterExam(currentHall);
    hallScreenTick();
    return;
  }

  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const s = Math.floor((remaining % 60000) / 1000);
  timerEl.classList.remove("timer-ended");
  timerEl.textContent = toArabicDigits(`${pad(h)}:${pad(m)}:${pad(s)}`);
}
function goHome(restoreLastHall = true){
  releaseCurrentHallLock();
  disableWakeLock();
  clearInterval(timerInterval);
  currentHall = "";
  stopHallSupportAcks();
  stopHallWatchers();
  activePeriodExams = [];
  currentPeriod = null;
  watchHallSupportAcks();                       // يبقى منها ما يخص إنهاء الشعب: قد تلغيه اللجنة فيعود الاختبار
  endHandled = false;
  halfHandled = false;
  fifteenMinuteHandled = false;
  startHandled = false;
  document.body.classList.remove("display-running", "single-course", "multi-course", "many-courses");
  document.getElementById("examView")?.classList.add("hidden");
  document.getElementById("emptyState")?.classList.add("hidden");
  document.getElementById("setupPanel")?.classList.remove("hidden");
  document.getElementById("timer")?.classList.remove("timer-ended", "timer-waiting");
  document.getElementById("earlyEndBtn")?.classList.add("hidden");
  document.getElementById("absenceSummaryCard")?.classList.add("hidden");
  const select = document.getElementById("hallSelect");
  if (select) select.value = "";
  populateHalls(restoreLastHall);
}
function populateHalls(restoreLastHall = true){
  refreshAllExams();
  applyHallMove();
  const select = document.getElementById("hallSelect"); if (!select) return;
  const halls = getAvailableHalls();
  const setup = document.getElementById("setupPanel");
  const empty = document.getElementById("emptyState");
  const view = document.getElementById("examView");
  const own = getScreenHall();
  if (!halls.length || (own && !halls.includes(own) && !isPreviewMode())) {   // قاعة هذه الشاشة بلا امتحان الآن وإن كان في غيرها
    if (own) { try { localStorage.setItem(STORE_KEYS.lastHall, own); } catch {} }               // تُفتح وحدها قبل اختبارها بربع ساعة
    renderNoExamState();
    return;
  }
  empty?.classList.add("hidden");
  view?.classList.add("hidden");
  setup?.classList.remove("hidden");
  const previous = restoreLastHall ? (select.value || localStorage.getItem(STORE_KEYS.lastHall) || "") : "";
  select.innerHTML = `<option value="">اختر القاعة</option>` + halls.map(h => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join("");
  if (previous && halls.includes(previous)) { select.value = previous; renderHall(previous).then(() => { if (currentHall) armAutoFullscreen(); }); }
  const note = document.getElementById("setupNote");
  if (note) note.textContent = "تظهر القاعات التي لديها اختبار حالي أو يبدأ خلال 15 دقيقة فقط.";
}
function initDisplay(){
  updateTopDate();
  updateCopyright();
  bindFullscreenButton();
  initSupportRequestModal();
  initAttendanceModal();
  initEarlyFinishTools();
  initHallScreen();
  initHallMessageModal();
  setTitles();
  applyTimerPositionSetting();
  refreshAllExams();
  const season = getDisplayTerm();
  if (!season.active) {
    renderNoExamState();
    return;
  }
  populateHalls();
  watchHallSupportAcks();
  document.getElementById("hallSelect")?.addEventListener("change", e => { unlockAudio(); if(e.target.value) openHallFullscreen(e.target.value); });
  document.getElementById("homeBtn")?.addEventListener("click", handleHomeRequest);
  document.getElementById("topHomeBtn")?.addEventListener("click", handleHomeRequest);
  document.addEventListener("click", (event) => {
    const btn = event.target.closest?.("#homeBtn,#topHomeBtn");
    if (btn) handleHomeRequest(event);
  });
  const reloadDisplayData = () => { if (currentHall) renderHall(currentHall); else populateHalls(); };
  window.addEventListener("storage", e => {
    if (!e.key || e.key.startsWith("finalExamTimer.exams")) reloadDisplayData();
  });
  window.addEventListener("exam-data-changed", reloadDisplayData);
  try {
    const bc = new BroadcastChannel("finalExamTimer");
    bc.onmessage = (event) => { if (event.data?.type === "exam-data-changed") reloadDisplayData(); };
  } catch {}
  let lastSeenUpdate = localStorage.getItem("finalExamTimer.exams.updatedAt") || "";
  window.addEventListener("focus", () => { reloadDisplayData(); });
  refreshInterval = setInterval(() => {
    const currentUpdate = localStorage.getItem("finalExamTimer.exams.updatedAt") || "";
    if (currentUpdate !== lastSeenUpdate) { lastSeenUpdate = currentUpdate; reloadDisplayData(); return; }
    if (!currentHall) populateHalls();
  }, 5000);
}


function getTimerPosition(){
  return String(localStorage.getItem(STORE_KEYS.timerPosition) || (cloudSettingsCache && cloudSettingsCache.timerPosition) || "bottom") === "top" ? "top" : "bottom";
}
function applyTimerPositionSetting(){
  const pos = getTimerPosition();
  const examView = document.getElementById("examView");
  if (examView) {
    examView.classList.toggle("timer-position-top", pos === "top");
    examView.classList.toggle("timer-position-bottom", pos !== "top");
  }
  const topRadio = document.getElementById("timerPositionTop");
  const bottomRadio = document.getElementById("timerPositionBottom");
  if (topRadio) topRadio.checked = pos === "top";
  if (bottomRadio) bottomRadio.checked = pos !== "top";
}

function initTermSettings(){
  const semesterSelect = document.getElementById("semesterSelect");
  const academicYearInput = document.getElementById("academicYearInput");
  const saveBtn = document.getElementById("saveTermBtn");
  const attendanceTimeInput = document.getElementById("attendanceTimeInput");
  const beepStartDurationInput = document.getElementById("beepStartDurationInput");
  const beepHalfDurationInput = document.getElementById("beepHalfDurationInput");
  const beepFifteenDurationInput = document.getElementById("beepFifteenDurationInput");
  const beepEndDurationInput = document.getElementById("beepEndDurationInput");
  const beepStartEnabledInput = document.getElementById("beepStartEnabledInput");
  const beepHalfEnabledInput = document.getElementById("beepHalfEnabledInput");
  const beepFifteenEnabledInput = document.getElementById("beepFifteenEnabledInput");
  const beepEndEnabledInput = document.getElementById("beepEndEnabledInput");
  const saveAlertsBtn = document.getElementById("saveAlertsBtn");
  const timerPositionTop = document.getElementById("timerPositionTop");
  const timerPositionBottom = document.getElementById("timerPositionBottom");
  const saveTimerPositionBtn = document.getElementById("saveTimerPositionBtn");
  const saveAbsenceSettingsBtn = document.getElementById("saveAbsenceSettingsBtn");
  const supportNewCodeInput = document.getElementById("supportNewCodeInput");
  const supportConfirmCodeInput = document.getElementById("supportConfirmCodeInput");
  const saveSupportCodeBtn = document.getElementById("saveSupportCodeBtn");
  if (!semesterSelect || !academicYearInput || !saveBtn) return;
  const fallback = getExamSeason();
  const fallbackSemester = fallback.active ? String(fallback.semester).split(" ")[0] : "ربيع";
  const fallbackAcademicYear = fallback.active ? fallback.academicYear : `${new Date().getFullYear()} - ${new Date().getFullYear()+1}`;
  semesterSelect.value = localStorage.getItem(STORE_KEYS.semester) || fallbackSemester;
  { const storedAy = localStorage.getItem(STORE_KEYS.academicYear); const nAy = normalizeAcademicYear(storedAy); academicYearInput.value = (nAy && nAy.text) || storedAy || fallbackAcademicYear; }
  if (attendanceTimeInput) attendanceTimeInput.value = localStorage.getItem(STORE_KEYS.attendanceTime) || (cloudSettingsCache && cloudSettingsCache.attendanceTime) || "30";
  if (beepStartDurationInput) beepStartDurationInput.value = localStorage.getItem(STORE_KEYS.beepStartDuration) || (cloudSettingsCache && cloudSettingsCache.beepStartDuration) || "3";
  if (beepHalfDurationInput) beepHalfDurationInput.value = localStorage.getItem(STORE_KEYS.beepHalfDuration) || (cloudSettingsCache && cloudSettingsCache.beepHalfDuration) || "3";
  if (beepFifteenDurationInput) beepFifteenDurationInput.value = localStorage.getItem(STORE_KEYS.beepFifteenDuration) || (cloudSettingsCache && cloudSettingsCache.beepFifteenDuration) || "1";
  if (beepEndDurationInput) beepEndDurationInput.value = localStorage.getItem(STORE_KEYS.beepEndDuration) || (cloudSettingsCache && cloudSettingsCache.beepEndDuration) || "10";
  if (beepStartEnabledInput) beepStartEnabledInput.checked = isBeepEnabled("start");
  if (beepHalfEnabledInput) beepHalfEnabledInput.checked = isBeepEnabled("half");
  if (beepFifteenEnabledInput) beepFifteenEnabledInput.checked = isBeepEnabled("fifteen");
  const beepAbsenceDurationInput = document.getElementById("beepAbsenceDurationInput"), beepAbsenceEnabledInput = document.getElementById("beepAbsenceEnabledInput");
  if (beepAbsenceDurationInput) beepAbsenceDurationInput.value = String(getBeepDurationSetting("absence"));
  if (beepAbsenceEnabledInput) beepAbsenceEnabledInput.checked = isBeepEnabled("absence");
  if (beepEndEnabledInput) beepEndEnabledInput.checked = isBeepEnabled("end");
  fillBeepTones();
  fillHallMsgSettings();
  [supportNewCodeInput, supportConfirmCodeInput].forEach(el => { if (el) el.value = ""; });
  applyTimerPositionSetting();

  saveBtn.addEventListener("click", () => {
    const sem = semesterSelect.value;
    const ayRaw = academicYearInput.value.trim();
    if (!sem || !ayRaw) return alert("يرجى اختيار الفصل الدراسي وإدخال العام الأكاديمي.");
    const ayN = normalizeAcademicYear(ayRaw);
    if (!ayN || !ayN.consecutive) return alert("اكتب العام الأكاديمي بسنتين متتاليتين، مثل: 2025 - 2026");
    const ay = ayN.text;
    if (!requireCloudForSharedSave()) return;
    academicYearInput.value = ay;
    localStorage.setItem(STORE_KEYS.semester, sem);
    localStorage.setItem(STORE_KEYS.academicYear, ay);
    saveCloudSettings({ semester: sem, academicYear: ay });
    logAdminOperation("حفظ إعدادات النظام", `${sem} - ${ay}`);
    setTitles();
    alert(ayN.swapped ? `تم حفظ إعدادات النظام. صُحّح ترتيب العام الأكاديمي إلى ${ay}.` : "تم حفظ إعدادات النظام.");
  });

  // رسالة حالة ظاهرة داخل البطاقة (لا تعتمد على نوافذ alert التي قد يحجبها المتصفح)
  const setClearStatus = (text, kind) => {
    const btn = document.getElementById("clearExamDataBtn");
    if (!btn) return;
    let el = document.getElementById("clearExamStatus");
    if (!el) {
      el = document.createElement("p");
      el.id = "clearExamStatus"; el.setAttribute("role", "status"); el.className = "soft-note";
      (btn.closest(".actions-row") || btn.parentElement).insertAdjacentElement("afterend", el);
    }
    el.textContent = text || "";
    el.style.fontWeight = "700";
    el.style.color = kind === "err" ? "#B91C1C" : (kind === "ok" ? "#166534" : "");
  };
  const errText = err => { const c = err && (err.code || err.name); return c ? `${c}` : String((err && err.message) || err || "خطأ غير معروف").slice(0, 120); };

  document.getElementById("clearExamDataBtn")?.addEventListener("click", async () => {
    setClearStatus("", "");
    if (!isCloudEnabled()) return setClearStatus("المزامنة السحابية غير مفعلة، فلا يمكن التفريغ. تأكد من firebase-config.js وقواعد Firestore.", "err");
    if (!isAdminAuthenticatedForWrite()) return setClearStatus("انتهت جلسة الإدارة أو لا تملك صلاحية التفريغ. سجّل الدخول من جديد.", "err");
    const go = await showConfirmModal(
      "سيتم تفريغ الامتحانات الحالية بالكامل مع الإشعارات وتقارير الغياب والقاعات المفتوحة. لا يمكن التراجع إلا بإعادة رفع ملف الامتحانات.",
      "تفريغ قاعدة البيانات",
      { yesText: "تفريغ", noText: "إلغاء", danger: true, typeWord: "تفريغ", typeHint: "اكتب كلمة «تفريغ» للمتابعة" });
    if (!go) return;
    const stamp = Date.now();
    setClearStatus("جارٍ التفريغ…", "");
    const failures = [];
    // 1) السحابة أولًا: إن رُفض حذف جدول الامتحانات نفسه نتوقف دون المساس بالنسخة المحلية.
    try {
      if (cloudReady && firestoreDoc(FIRESTORE_DOCS.exams)) {
        await firestoreDoc(FIRESTORE_DOCS.exams).set({ rowsJson: "[]", rowCount: 0, updatedAt: stamp, fileName: "", clearedAt: stamp }, { merge: false });
        lastKnownExamsUpdatedAt = stamp;
      }
    } catch (err) {
      console.error(err);
      return setClearStatus(`لم يتم التفريغ: رفضت قاعدة البيانات حذف جدول الامتحانات (${errText(err)}). تأكد من نشر قواعد Firestore الجديدة ومن دخولك بحساب مدير النظام أو نائب الرئيس.`, "err");
    }
    try {
      if (cloudReady && firestoreDoc(FIRESTORE_DOCS.settings)) {
        const del = window.firebase && window.firebase.firestore ? window.firebase.firestore.FieldValue.delete() : null;
        await firestoreDoc(FIRESTORE_DOCS.settings).set(withLegacySecretDeletes(del ? { updatedAt: stamp, fileName: "", rows: del, rowsJson: del, examsData: del, examsJson: del } : { updatedAt: stamp, fileName: "" }), { merge: true });
      }
    } catch (err) { console.error(err); failures.push(`الإعدادات (${errText(err)})`); }
    if (cloudReady) {
      const jobs = [["الاستدعاءات", supportRequestsCollection()], ["تقارير الغياب", attendanceReportsCollection()], ["أقفال القاعات", hallLocksCollection()], ["إشعارات القاعات", hallMessagesCollection()]];
      // سجل العمليات (operationLogs) لا يُحذف أبدًا: هو أثر التدقيق الوحيد غير القابل للتعديل.
      const results = await Promise.allSettled(jobs.map(j => deleteCollectionDocs(j[1])));
      results.forEach((r, i) => { if (r.status === "rejected") { console.error(r.reason); failures.push(`${jobs[i][0]} (${errText(r.reason)})`); } });
    }
    // 2) ثم النسخة المحلية والواجهة
    clearLocalExamRelatedStorage();
    localStorage.setItem(STORE_KEYS.exams, JSON.stringify([]));
    localStorage.setItem(STORE_KEYS.examsMirror, JSON.stringify([]));
    localStorage.setItem("finalExamTimer.exams.updatedAt", String(stamp));
    localStorage.setItem("examTimerData.updatedAt", String(stamp));
    supportAbsenceRequestsCache = [];
    supportRequestsCache = [];
    suppressCloudSave = true;
    applyCloudRows([], stamp);
    suppressCloudSave = false;
    refreshAllExams();
    populateSettingsFilterOptions();
    populateEditDates();
    updateStats("تم تفريغ بيانات الامتحانات الحالية.");
    logAdminOperation("تفريغ بيانات الامتحانات الحالية", failures.length ? `تفريغ جزئي: تعذر حذف ${failures.join("، ")}` : "تم حذف الامتحانات والإشعارات وتقارير الغياب والقاعات المفتوحة (سجل العمليات محفوظ)");
    if (failures.length) setClearStatus(`فُرّغت الامتحانات، لكن تعذر حذف: ${failures.join("، ")}. تحقق من قواعد Firestore.`, "err");
    else setClearStatus("تم تفريغ بيانات الامتحانات وكل البيانات المرتبطة بها بنجاح.", "ok");
  });

  saveTimerPositionBtn?.addEventListener("click", () => {
    const timerPosition = timerPositionTop?.checked ? "top" : "bottom";
    if (!requireCloudForSharedSave()) return;
    localStorage.setItem(STORE_KEYS.timerPosition, timerPosition);
    saveCloudSettings({ timerPosition });
    logAdminOperation("حفظ موضع المؤقت", timerPosition === "top" ? "أعلى" : "أسفل");
    applyTimerPositionSetting();
    alert("تم حفظ موضع المؤقت.");
  });

  initBeepTones();
  document.getElementById("saveHallMsgBtn")?.addEventListener("click", () => { if (requireCloudForSharedSave()) saveHallMsgSettings(); });
  saveAlertsBtn?.addEventListener("click", () => {
    const beepStartDuration = beepStartDurationInput ? beepStartDurationInput.value.trim() : "3";
    const beepHalfDuration = beepHalfDurationInput ? beepHalfDurationInput.value.trim() : "3";
    const beepFifteenDuration = beepFifteenDurationInput ? beepFifteenDurationInput.value.trim() : "1";
    const beepEndDuration = beepEndDurationInput ? beepEndDurationInput.value.trim() : "10";
    const beepAbsenceDuration = beepAbsenceDurationInput ? beepAbsenceDurationInput.value.trim() : "1", beepAbsenceEnabled = beepAbsenceEnabledInput ? beepAbsenceEnabledInput.checked : true;
    if (!beepStartDuration || Number(beepStartDuration) <= 0 || !beepHalfDuration || Number(beepHalfDuration) <= 0 || !beepFifteenDuration || Number(beepFifteenDuration) <= 0 || !beepEndDuration || Number(beepEndDuration) <= 0 || !(Number(beepAbsenceDuration) > 0)) return alert("يرجى إدخال مدد التنبيه الصوتي بالثواني.");
    if (!requireCloudForSharedSave()) return;
    const beepStartEnabled = !!beepStartEnabledInput?.checked;
    const beepHalfEnabled = !!beepHalfEnabledInput?.checked;
    const beepFifteenEnabled = !!beepFifteenEnabledInput?.checked;
    const beepEndEnabled = !!beepEndEnabledInput?.checked;
    localStorage.setItem(STORE_KEYS.beepStartDuration, beepStartDuration);
    localStorage.setItem(STORE_KEYS.beepHalfDuration, beepHalfDuration);
    localStorage.setItem(STORE_KEYS.beepFifteenDuration, beepFifteenDuration);
    localStorage.setItem(STORE_KEYS.beepEndDuration, beepEndDuration);
    localStorage.setItem(STORE_KEYS.beepAbsenceDuration, beepAbsenceDuration);
    localStorage.setItem(STORE_KEYS.beepAbsenceEnabled, String(beepAbsenceEnabled));
    localStorage.setItem(STORE_KEYS.beepStartEnabled, String(beepStartEnabled));
    localStorage.setItem(STORE_KEYS.beepHalfEnabled, String(beepHalfEnabled));
    localStorage.setItem(STORE_KEYS.beepFifteenEnabled, String(beepFifteenEnabled));
    localStorage.setItem(STORE_KEYS.beepEndEnabled, String(beepEndEnabled));
    const beepTones = Object.fromEntries(BEEP_KINDS.map(k => [k, document.querySelector(`[data-tone="${k}"]`)?.value || "beep"]));
    localStorage.setItem(STORE_KEYS.beepTones, JSON.stringify(beepTones));
    saveCloudSettings({ beepTones, beepStartDuration, beepHalfDuration, beepFifteenDuration, beepEndDuration, beepStartEnabled, beepHalfEnabled, beepFifteenEnabled, beepEndEnabled, beepAbsenceDuration, beepAbsenceEnabled });
    logAdminOperation("حفظ إعدادات التنبيهات الصوتية");
    alert("تم حفظ إعدادات التنبيهات الصوتية.");
  });

  saveAbsenceSettingsBtn?.addEventListener("click", () => {
    const attendanceTime = attendanceTimeInput ? attendanceTimeInput.value.trim() : "30";
    if (!attendanceTime || Number(attendanceTime) <= 0) return alert("يرجى إدخال وقت تسجيل الغياب بالدقائق.");
    if (!requireCloudForSharedSave()) return;
    localStorage.setItem(STORE_KEYS.attendanceTime, attendanceTime);
    saveCloudSettings({ attendanceTime });
    logAdminOperation("حفظ إعدادات الغياب", `وقت التسجيل: ${attendanceTime} دقيقة`);
    alert("تم حفظ إعدادات الغياب.");
  });

  saveSupportCodeBtn?.addEventListener("click", async () => {
    const newSupportCode = supportNewCodeInput ? supportNewCodeInput.value.trim() : "";
    const confirmSupportCode = supportConfirmCodeInput ? supportConfirmCodeInput.value.trim() : "";
    if (!requireCloudForSharedSave()) return;
    if (newSupportCode.length < 10) return alert("رمز لجنة الدعم يجب ألا يقل عن 10 خانات (الرموز القصيرة يمكن تخمينها بسهولة).");
    if (/^[0-9٠-٩]+$/.test(newSupportCode)) return alert("الرمز ضعيف: أضف حروفًا مع الأرقام.");
    if (new Set(newSupportCode.split("")).size < 5) return alert("الرمز ضعيف: استخدم 5 محارف مختلفة على الأقل.");
    if (/^(?:0123|1234|2345|3456|4567|5678|6789|abcd|qwer)/i.test(newSupportCode) || /^(.)\1+$/.test(newSupportCode)) return alert("الرمز ضعيف (تسلسل أو تكرار). اختر رمزًا أقوى.");
    if (newSupportCode !== confirmSupportCode) return alert("الرمز الجديد وتأكيده غير متطابقين.");
    try {
      const codeHash = await deriveSupportCodeHash(newSupportCode);
      await firestoreDoc(["private", "supportAccess"]).set({ codeHash, updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(), updatedBy: adminUserEmail });
    } catch (err) {
      console.error(err);
      return alert("تعذر حفظ الرمز. تأكد من نشر قواعد Firestore المحدّثة (firestore.rules) ومن اتصالك.");
    }
    [supportNewCodeInput, supportConfirmCodeInput].forEach(el => { if (el) el.value = ""; });
    logAdminOperation("تغيير رمز لجنة الدعم", "تم الحفظ كبصمة مشتقة؛ أُلغيت جميع جلسات الدعم السابقة");
    const st = document.getElementById("reportStatus"); if (st) st.textContent = "تم تغيير رمز لجنة الدعم. أُلغيت الجلسات السابقة ويجب على اللجنة إدخال الرمز الجديد.";
    alert("تم تغيير رمز دخول لجنة الدعم بنجاح. أُلغيت جميع الجلسات السابقة.");
  });
}



function getAllNormalizedExams(){
  return getStoredExams().map(normalizeExam).filter(e => e.hall && e.date && e.period);
}
function populateSettingsFilterOptions(){ /* انتقلت عوامل التصفية إلى وحدة الإحصائيات (stats-ui.js) */ }

let showSettingsSectionFn = null;
function initSettingsSidebar(){
  const buttons = [...document.querySelectorAll('[data-settings-section-target]')];
  const sections = [...document.querySelectorAll('[data-settings-section]')];
  if (!buttons.length || !sections.length) return;
  populateSettingsFilterOptions();
  function roleAllows(name){
    if (!adminRole) return true;   // قبل الدخول اللوحة مخفية أصلًا
    const b = buttons.find(x => x.dataset.settingsSectionTarget === name);
    return !!b && !b.classList.contains("hidden");   // الإخفاء يحسبه applyRoleVisibility من الدور والصلاحيات
  }
  function showSection(name){
    if (!sections.some(s => s.dataset.settingsSection === name) || !roleAllows(name)) name = defaultSectionForRole();
    buttons.forEach(b => b.classList.toggle('active', b.dataset.settingsSectionTarget === name));
    sections.forEach(s => s.classList.toggle('active', s.dataset.settingsSection === name));
    localStorage.setItem('finalExamTimer.settings.activeSection', name);
    if (name === 'statistics' && window.UTASStatsUI) window.UTASStatsUI.onShow();
    if (name === 'archive-log') renderOperationLog();
    if (name === 'committee-notes') renderNotesUi();
    if (name === 'platform') renderStudentKeyCard();
  }
  showSettingsSectionFn = showSection;
  buttons.forEach(btn => btn.addEventListener('click', () => showSection(btn.dataset.settingsSectionTarget)));
  const storedSettingsSection = localStorage.getItem('finalExamTimer.settings.activeSection');
  showSection(storedSettingsSection || buttons.find(b=>b.classList.contains('active'))?.dataset.settingsSectionTarget || 'exam-file');
  document.getElementById("studentCountsPdfFile")?.addEventListener("change", prepareStudentCountsFile);
  document.getElementById("analyzeStudentCountsBtn")?.addEventListener("click", analyzeStudentCountsFile);
  document.getElementById("applySelectedStudentCountsBtn")?.addEventListener("click", applySelectedStudentCountUpdates);
  document.getElementById("cancelStudentCountsBtn")?.addEventListener("click", async () => {
    const ok = await showConfirmModal("هل تريد إلغاء العملية؟ سيتم مسح ملف القوائم ونتائج التحليل الحالية.", "إلغاء تحديث أعداد الطلبة", { yesText:"نعم، إلغاء", noText:"العودة" });
    if (!ok) return;
    resetStudentCountsUpdateSection();
  });
  document.getElementById("selectAllStudentDiffsBtn")?.addEventListener("click", () => document.querySelectorAll('[data-student-diff-index]:not(:disabled)').forEach(el => el.checked = true));
  document.getElementById("clearAllStudentDiffsBtn")?.addEventListener("click", () => document.querySelectorAll('[data-student-diff-index]:not(:disabled)').forEach(el => el.checked = false));
  renderOperationLog();

}

let pendingStudentCountDiffs = [];
let pendingStudentCountWorkbookRows = [];
let pendingStudentCountHeaders = [];
let pendingStudentCountFileName = "";
function normalizeCourseCodeForKey(code){
  const raw = clean(code).toUpperCase();
  const match = raw.match(/[A-Z]{2,8}\s*\d{3,5}/);
  return (match ? match[0] : raw).replace(/\s+/g, '');
}
function normalizeSectionForKey(section){
  const s = clean(section);
  const m = s.match(/\d{1,4}/);
  return m ? m[0] : s.toUpperCase();
}
function studentCountKey(code, section){
  return `${normalizeCourseCodeForKey(code)}|${normalizeSectionForKey(section)}`;
}
function normalizeStudentStatus(value){
  return String(value || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
}
function extractCourseCodeFromText(text){
  const m = String(text || '').toUpperCase().match(/\b[A-Z]{2,6}\d{3,5}\b/);
  return m ? m[0] : '';
}
function extractSectionFromText(text){
  const s = String(text || '');
  const patterns = [
    /(?:SECTION\s*(?:NO\.?|NUMBER)?|SEC\.?|CRN\s*SECTION|الشعبة|شعبه)\s*[:\-#]?\s*(\d{1,4})/i,
    /(?:Section|Sec)\s*(\d{1,4})/i,
    /\bSIS\s*\(?\s*(\d{1,4})\s*\)?/i,
    /\bCIMS\s*\(?\s*(\d{1,4})\s*\)?/i
  ];
  for (const p of patterns) { const m = s.match(p); if (m) return m[1]; }
  return '';
}
function looksLikeStudentRow(cells){
  const joined = (cells || []).map(clean).join(' ');
  if (looksLikeCourseHeader(joined)) return false;
  return (cells || []).some(c => {
    const v = clean(c).replace(/\s+/g,'');
    return /^\d{7,12}$/.test(v) || /^\d{3,6}[A-Z]\d{2,6}$/i.test(v) || /^\d{4,}[A-Z]?\d{2,}$/.test(v);
  }) || /\b\d{3,6}[A-Z]\d{2,6}\b/i.test(joined);
}
function cleanCourseNameFromStudentHeader(raw, code){
  const original = String(raw || '').trim();
  if (!original) return '';
  let suffix = '';
  const suffixMatch = original.match(/\b[A-Z]{2,8}\s*\d{3,5}\s*-\s*(\d{1,3})\b/i);
  if (suffixMatch) suffix = suffixMatch[1];

  let s = original;
  s = s.replace(/Course\s*Name\s*[:\-]?/ig, '').replace(/Course\s*Title\s*[:\-]?/ig, '').replace(/اسم\s*المقرر\s*[:\-]?/ig, '');
  // Remove course codes such as EDMA2213-3 but preserve the trailing course number as part of the course name.
  s = s.replace(/\b[A-Z]{2,8}\s*\d{3,5}\s*-\s*\d{1,3}\b/gi, '');
  s = s.replace(/\b[A-Z]{2,8}\s*\d{3,5}\b/gi, '');
  if (code) s = s.replace(new RegExp(code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '\\s*-?\\s*\\d*', 'i'), '');
  s = s.replace(/[：:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const arabic = s.match(/[\u0600-\u06FF][\u0600-\u06FF\s\d()\-–]+/);
  let name = arabic ? arabic[0].replace(/^[-–\s]+|[-–\s]+$/g, '').trim() : s.replace(/^[:\-\s]+|[:\-\s]+$/g, '').trim();
  if (suffix && name && !new RegExp('(^|\\s)' + suffix + '$').test(name)) name = `${name} ${suffix}`;
  return name;
}

function rowHasExclusion(cells, exclusion){
  const rawCells = (cells || []).map(x => String(x || '').trim()).filter(Boolean);
  const rawJoined = rawCells.join(' ');
  const normalizedCells = rawCells.map(normalizeStudentStatus).filter(Boolean);
  const exclusionList = (exclusion || []).map(normalizeStudentStatus).filter(Boolean);

  // Exact-cell matching is always allowed. This prevents single-letter codes such as W from matching names like AL-WAHEIBI.
  if (normalizedCells.some(c => exclusionList.includes(c))) return true;

  for (const ex of exclusionList) {
    if (!ex) continue;
    if (ex === 'W') {
      if (rawCells.some(c => /^W$/i.test(c))) return true;
      continue;
    }
    if (ex === 'FW') {
      if (rawCells.some(c => /^FW$/i.test(c))) return true;
      continue;
    }
    if (ex === 'WD') {
      if (rawCells.some(c => /^WD$/i.test(c))) return true;
      continue;
    }
    if (ex === 'WITHDRAW') {
      if (/\bWITHDRAW(?:N|AL)?\b/i.test(rawJoined)) return true;
      continue;
    }
    if (ex === 'FAILINGFORUNEXCUSEDABSENCE') {
      if (/FAILING\s+FOR\s+UNEXCUSED\s+ABSENCE/i.test(rawJoined)) return true;
      continue;
    }
    // Longer exclusion phrases can be matched as normalized substrings.
    if (ex.length >= 3 && normalizeStudentStatus(rawJoined).includes(ex)) return true;
  }
  return false;
}

function looksLikeCourseHeader(text){
  return /Course\s*Name|Course\s*Department|Section\s*No|Lecturer\s*Name|No\s*Of\s*Student|اسم\s*المقرر|الشعبة/i.test(String(text||''));
}

function detectHeaderIndex(cells, patterns){
  const normalized = (cells || []).map(c => clean(c).toLowerCase());
  for (let i=0; i<normalized.length; i++) {
    if (patterns.some(p => p.test(normalized[i]))) return i;
  }
  return -1;
}

function updateHeaderMapFromRow(cells){
  const map = {};
  (cells || []).forEach((c,i) => {
    const v = clean(c).toLowerCase();
    if (/student\s*no|student\s*number|رقم\s*الطالب/.test(v)) map.studentNo = i;
    if (/student\s*name|اسم\s*الطالب/.test(v)) map.studentName = i;
    if (/remarks|remark|student'?s\s*signature|signature|الملاحظات|ملاحظات|توقيع/.test(v)) map.remarks = i;
    if (/course\s*code|رمز\s*المقرر|الكود/.test(v)) map.courseCode = i;
    if (/course\s*name|اسم\s*المقرر|المقرر/.test(v)) map.courseName = i;
    if (/section|section\s*no|الشعبة|شعبه/.test(v)) map.section = i;
  });
  return map;
}

function getRemarksFromRow(cells, headerMap){
  if (headerMap && headerMap.remarks !== undefined) return clean(cells[headerMap.remarks]);
  // In UTAS reports the exclusion status may appear in Remarks or Student's Signature columns.
  const joined = (cells || []).map(clean).join(' ');
  const m = joined.match(/(Withdraw|Failing\s+for\s+unexcused\s+absence|FW|\bW\b)/i);
  return m ? m[0] : '';
}

function normalizeHeaderName(value){
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}
function isLikelyStudentNumber(value){
  const v = String(value || '').trim().replace(/\s+/g, '');
  // يستخدم هذا القسم عمود تسلسل الطالب. لذلك نقبل الأرقام القصيرة مثل 1، 2، 36،
  // ونستمر أيضًا في قبول أرقام الطلبة الطويلة في حال اختار المستخدم ذلك العمود.
  return /^\d{1,15}$/.test(v) || /^\d{3,8}[A-Z]\d{2,8}$/i.test(v);
}
function findHeaderRowInSheet(rows){
  let best = { index:-1, score:0, headers:[] };
  (rows || []).forEach((row, idx) => {
    const cells = (Array.isArray(row) ? row : [row]).map(clean);
    const joined = cells.join(' ').toLowerCase();
    let score = 0;
    if (/student\s*no|student\s*number|serial|sequence|^\s*no\.?\s*$|\bno\.?\b|تسلسل|مسلسل|الرقم\s*المسلسل|رقم\s*الطالب/i.test(joined)) score += 4;
    if (/remarks|remark|signature|student'?s\s*signature|ملاحظات|الملاحظات|توقيع/i.test(joined)) score += 3;
    if (/student\s*name|اسم\s*الطالب/i.test(joined)) score += 1;
    if (cells.filter(Boolean).length >= 3) score += 1;
    if (score > best.score) best = { index:idx, score, headers:cells };
  });
  return best.score >= 4 ? best : { index:-1, score:0, headers:[] };
}
function collectStudentCountHeadersFromWorkbookRows(workbookRows){
  const set = new Map();
  (workbookRows || []).forEach(sheet => {
    const found = findHeaderRowInSheet(sheet.rows || []);
    (found.headers || []).forEach(h => {
      const c = clean(h);
      if (c) set.set(c, c);
    });
  });
  return [...set.values()];
}
function chooseDefaultHeader(headers, patterns){
  return (headers || []).find(h => patterns.some(p => p.test(h))) || (headers || [])[0] || '';
}
function buildHeaderMapFromHeaders(headers){
  const selectedStudent = clean(document.getElementById('studentNumberColumnSelect')?.value || '');
  const selectedStatus = clean(document.getElementById('studentStatusColumnSelect')?.value || '');
  const map = {};
  (headers || []).forEach((h,i)=>{
    if (clean(h) === selectedStudent) map.studentNo = i;
    if (clean(h) === selectedStatus) map.status = i;
  });
  if (map.studentNo === undefined) {
    const i = (headers || []).findIndex(h => /student\s*no|student\s*number|serial|sequence|^\s*no\.?\s*$|\bno\.?\b|تسلسل|مسلسل|الرقم\s*المسلسل|رقم\s*الطالب/i.test(h));
    if (i >= 0) map.studentNo = i;
  }
  if (map.status === undefined) {
    const i = (headers || []).findIndex(h => /remarks|remark|signature|student'?s\s*signature|ملاحظات|الملاحظات|توقيع/i.test(h));
    if (i >= 0) map.status = i;
  }
  return map;
}
function extractCourseMetaFromRows(rows, sheetName=''){
  let code = extractCourseCodeFromText(sheetName) || '';
  let name = '';
  let section = extractSectionFromText(sheetName) || '';
  const limit = Math.min((rows || []).length, 40);
  for (let i=0; i<limit; i++) {
    const cells = (rows[i] || []).map(clean);
    const joined = cells.join(' ');
    const c = extractCourseCodeFromText(joined);
    if (c && !code) code = c;
    const sec = extractSectionFromText(joined);
    if (sec && !section) section = sec;
    if (/Course\s*Name|Course\s*Title|اسم\s*المقرر/i.test(joined) || (c && /[\u0600-\u06FF]/.test(joined))) {
      const nm = cleanCourseNameFromStudentHeader(joined, c || code);
      if (nm && (!name || nm.length > name.length)) name = nm;
    }
  }
  // If sheet name is EDMA2213-1, the last number is often section, not course title.
  const sheetSec = String(sheetName||'').match(/[A-Z]{2,8}\s*\d{3,5}\s*[-_ ]\s*(\d{1,4})/i);
  if (!section && sheetSec) section = sheetSec[1];
  return { courseCode: normalizeCourseCodeForKey(code), courseName: name, section: normalizeSectionForKey(section) };
}
function classifyStudentStatus(value){
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\s*W\s*$/i.test(raw) || /\bWITHDRAW(?:N|AL)?\b/i.test(raw)) return 'W';
  if (/^\s*FW\s*$/i.test(raw) || /FAILING\s+FOR\s+UNEXCUSED\s+ABSENCE/i.test(raw)) return 'FW';
  return '';
}
function summarizeStudentCountsFromWorkbookRows(workbookRows){
  const map = new Map();
  function ensure(meta){
    const k = studentCountKey(meta.courseCode, meta.section);
    if (!map.has(k)) map.set(k, { courseCode:meta.courseCode, courseName:meta.courseName || '', section:meta.section, total:0, wCount:0, fwCount:0, excluded:0, actual:0 });
    const item = map.get(k);
    if (meta.courseName && (!item.courseName || item.courseName.length < 3)) item.courseName = meta.courseName;
    return item;
  }
  (workbookRows || []).forEach(sheet => {
    const rows = sheet.rows || [];
    const found = findHeaderRowInSheet(rows);
    if (found.index < 0) return;
    const headerMap = buildHeaderMapFromHeaders(found.headers);
    if (headerMap.studentNo === undefined) return;
    const meta = extractCourseMetaFromRows(rows, sheet.name || '');
    if (!meta.courseCode || !meta.section) return;
    const item = ensure(meta);
    for (let r = found.index + 1; r < rows.length; r++) {
      const cells = (rows[r] || []).map(clean);
      // Stop at next course header only; ignore empty/footer rows.
      const joined = cells.join(' ');
      if (looksLikeCourseHeader(joined) && extractCourseCodeFromText(joined) && r > found.index + 2) break;
      const studentNo = clean(cells[headerMap.studentNo] || '');
      if (!isLikelyStudentNumber(studentNo)) continue;
      const statusRaw = headerMap.status !== undefined ? clean(cells[headerMap.status] || '') : '';
      const status = classifyStudentStatus(statusRaw);
      item.total++;
      if (status === 'W') item.wCount++;
      if (status === 'FW') item.fwCount++;
    }
  });
  return [...map.values()].map(x => ({ ...x, excluded:x.wCount + x.fwCount, actual:x.total - x.wCount - x.fwCount }));
}
function summarizeStudentCountsFromFlatRows(rows){
  // Legacy fallback for very old callers; Excel analysis now uses summarizeStudentCountsFromWorkbookRows.
  return summarizeStudentCountsFromWorkbookRows([{ name:'Sheet1', rows: rows || [] }]);
}
async function loadStudentCountsWorkbook(file){
  const problem = validateExcelFile(file) || await excelContentProblem(file);
  if (problem) throw new Error(problem);
  const data = new Uint8Array(await file.arrayBuffer());
  const wb = XLSX.read(data, XLSX_SAFE_READ_OPTS);
  return wb.SheetNames.slice(0, 400).map(sn => ({ name:String(sn).slice(0, 120), rows:XLSX.utils.sheet_to_json(wb.Sheets[sn], { header:1, defval:'', raw:false }) }));
}
function resetStudentCountsUpdateSection(message='سيتم عرض الفروقات هنا بعد تحليل الملف.'){
  pendingStudentCountDiffs = [];
  pendingStudentCountWorkbookRows = [];
  pendingStudentCountHeaders = [];
  pendingStudentCountFileName = '';
  const fileInput = document.getElementById('studentCountsPdfFile');
  if (fileInput) fileInput.value = '';
  const mapBox = document.getElementById('studentColumnMappingBox');
  if (mapBox) mapBox.classList.add('hidden');
  const stSel = document.getElementById('studentNumberColumnSelect');
  const statusSel = document.getElementById('studentStatusColumnSelect');
  if (stSel) stSel.innerHTML = '';
  if (statusSel) statusSel.innerHTML = '';
  const summary = document.getElementById('studentCountsDiffSummary');
  if (summary) summary.textContent = message;
  const table = document.getElementById('studentCountsDiffTable');
  if (table) table.innerHTML = '';
}
async function prepareStudentCountsFile(){
  const file = document.getElementById('studentCountsPdfFile')?.files?.[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  if (!(name.endsWith('.xlsx') || name.endsWith('.xls'))) {
    resetStudentCountsUpdateSection('يرجى اختيار ملف Excel فقط.');
    alert('يرجى اختيار ملف Excel فقط.');
    return;
  }
  try {
    pendingStudentCountWorkbookRows = await loadStudentCountsWorkbook(file);
    pendingStudentCountFileName = file.name;
    pendingStudentCountHeaders = collectStudentCountHeadersFromWorkbookRows(pendingStudentCountWorkbookRows);
    const stSel = document.getElementById('studentNumberColumnSelect');
    const statusSel = document.getElementById('studentStatusColumnSelect');
    const opts = pendingStudentCountHeaders.map(h => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join('');
    if (stSel) {
      stSel.innerHTML = opts;
      stSel.value = chooseDefaultHeader(pendingStudentCountHeaders, [/^\s*no\.?\s*$/i,/serial/i,/sequence/i,/تسلسل/i,/مسلسل/i,/student\s*no/i,/student\s*number/i,/رقم\s*الطالب/i]) || stSel.value;
    }
    if (statusSel) {
      statusSel.innerHTML = opts;
      statusSel.value = chooseDefaultHeader(pendingStudentCountHeaders, [/remarks/i,/remark/i,/signature/i,/ملاحظات/i,/توقيع/i]) || statusSel.value;
    }
    document.getElementById('studentColumnMappingBox')?.classList.remove('hidden');
    const summary = document.getElementById('studentCountsDiffSummary');
    if (summary) summary.textContent = `تم اختيار ملف Excel: ${file.name}. اختر عمود تسلسل الطالب وعمود حالة الطالب ثم اضغط تحليل ومقارنة الأعداد.`;
  } catch (err) {
    console.error(err);
    resetStudentCountsUpdateSection('تعذر قراءة ملف Excel.');
    alert('تعذر قراءة ملف Excel.');
  }
}
async function analyzeStudentCountsFile(){
  const file = document.getElementById('studentCountsPdfFile')?.files?.[0];
  const summary = document.getElementById('studentCountsDiffSummary');
  const table = document.getElementById('studentCountsDiffTable');
  if (!file) return alert('يرجى اختيار ملف Excel أولًا.');
  if (!pendingStudentCountWorkbookRows.length || pendingStudentCountFileName !== file.name) await prepareStudentCountsFile();
  if (!pendingStudentCountWorkbookRows.length) return;
  if (summary) summary.textContent = 'جاري تحليل ملف Excel ومقارنة الأعداد...';
  if (table) table.innerHTML = '';
  try {
    const counts = summarizeStudentCountsFromWorkbookRows(pendingStudentCountWorkbookRows);
    const examRows = getStoredExams();
    const examMap = new Map();
    examRows.forEach((r, idx) => {
      const e = normalizeExam(r);
      if (e.courseCode && e.section) examMap.set(studentCountKey(e.courseCode, e.section), { index:idx, exam:e });
    });
    pendingStudentCountDiffs = counts.map(c => {
      const hit = examMap.get(studentCountKey(c.courseCode, c.section));
      const current = hit ? Number(hit.exam.students)||0 : null;
      return { ...c,
        courseName: hit ? hit.exam.courseName : c.courseName,
        sectionLabel: hit ? getSectionTypeLabel(hit.exam.section) : getSectionTypeLabel(c.section),
        current,
        rowIndex: hit ? hit.index : -1,
        diff: hit ? c.actual - current : null,
        selected: !!(hit && c.actual !== current)
      };
    }).filter(x => x.current !== null);
    const diffCount = pendingStudentCountDiffs.filter(x => x.diff !== 0).length;
    const unmatched = counts.filter(c => !examMap.has(studentCountKey(c.courseCode, c.section))).length;
    if (summary) summary.textContent = `تم تحليل ${toArabicDigits(counts.length)} شعبة. توجد ${toArabicDigits(diffCount)} شعبة بها اختلاف في الأعداد. غير المطابق مع ملف الامتحانات: ${toArabicDigits(unmatched)}.`;
    if (table) {
      const controls = pendingStudentCountDiffs.some(x=>x.diff!==0) ? `<div class="student-diff-controls"><button id="selectAllStudentDiffsInlineBtn" class="secondary-btn" type="button">تحديد الكل</button><button id="clearAllStudentDiffsInlineBtn" class="secondary-btn" type="button">إلغاء تحديد الكل</button></div>` : '';
      const body = pendingStudentCountDiffs.map((x,i) => `<tr class="${x.diff===0?'diff-ok':Math.abs(Number(x.diff)||0)>1?'diff-strong':'diff-soft'}"><td><input type="checkbox" data-student-diff-index="${i}" ${x.selected?'checked':''} ${x.diff===0?'disabled':''}></td><td>${dataHtml(x.courseName||'')}</td><td>${escapeHtml(x.courseCode)}</td><td>${escapeHtml(getSectionTypeLabel(x.section))}</td><td>${toArabicDigits(x.current)}</td><td>${toArabicDigits(x.total)}</td><td>${toArabicDigits(x.wCount)}</td><td>${toArabicDigits(x.fwCount)}</td><td>${toArabicDigits(x.excluded)}</td><td>${toArabicDigits(x.actual)}</td><td>${toArabicDigits(x.diff)}</td></tr>`).join('');
      const unmatchedRows = counts.filter(c => !examMap.has(studentCountKey(c.courseCode, c.section))).map(c => `<tr class="diff-unmatched"><td>—</td><td>${dataHtml(c.courseName||'')}</td><td>${escapeHtml(c.courseCode)}</td><td>${escapeHtml(getSectionTypeLabel(c.section))}</td><td>غير مطابق</td><td>${toArabicDigits(c.total)}</td><td>${toArabicDigits(c.wCount)}</td><td>${toArabicDigits(c.fwCount)}</td><td>${toArabicDigits(c.excluded)}</td><td>${toArabicDigits(c.actual)}</td><td>—</td></tr>`).join('');
      table.innerHTML = `${controls}<table class="student-count-diff-table"><thead><tr><th>تحديد</th><th>المقرر</th><th>الكود</th><th>الشعبة</th><th>العدد الحالي</th><th>إجمالي الملف</th><th>W</th><th>FW</th><th>إجمالي المستبعدين</th><th>العدد الفعلي</th><th>الفرق</th></tr></thead><tbody>${body || ''}${unmatchedRows || ''}${(!body && !unmatchedRows) ? '<tr><td colspan="11">لم يتم العثور على شعب قابلة للتحليل. تأكد من اختيار عمود تسلسل الطالب وعمود حالة الطالب بشكل صحيح.</td></tr>' : ''}</tbody></table>`;
      const selectAll = () => document.querySelectorAll('[data-student-diff-index]:not(:disabled)').forEach(el => el.checked = true);
      const clearAll = () => document.querySelectorAll('[data-student-diff-index]:not(:disabled)').forEach(el => el.checked = false);
      document.getElementById('selectAllStudentDiffsInlineBtn')?.addEventListener('click', selectAll);
      document.getElementById('clearAllStudentDiffsInlineBtn')?.addEventListener('click', clearAll);
    }
    logAdminOperation('تحليل أعداد الطلبة', file.name);
  } catch (err) {
    console.error(err);
    if (summary) summary.textContent = 'تعذر تحليل ملف Excel. تأكد من اختيار الأعمدة الصحيحة.';
    alert('تعذر تحليل ملف Excel.');
  }
}
async function applySelectedStudentCountUpdates(){
  if (!pendingStudentCountDiffs.length) return alert('لا توجد فروقات لاعتمادها.');
  if (!requireCloudForSharedSave()) return;
  const rows = getStoredExams();
  const selected = [...document.querySelectorAll('[data-student-diff-index]:checked')].map(el => pendingStudentCountDiffs[Number(el.dataset.studentDiffIndex)]).filter(x => x && x.diff !== 0);
  if (!selected.length) return alert('يرجى تحديد شعبة واحدة على الأقل للتحديث.');
  const ok = await showConfirmModal("هل تريد اعتماد التحديث؟ سيتم تحديث أعداد الطلبة للشعب المحددة ثم مسح ملف القوائم ونتائج التحليل الحالية.", "اعتماد التحديث", { yesText:"اعتماد التحديث", noText:"إلغاء" });
  if (!ok) return;
  selected.forEach(x => { if (rows[x.rowIndex]) setStudentsValue(rows[x.rowIndex], x.actual); });
  saveExams(rows); refreshAllExams(); updateStats('تم تحديث أعداد الطلبة المحددة.'); populateEditDates(); populateSettingsFilterOptions();
  logAdminOperation('اعتماد التحديث', `${selected.length} شعبة`);
  resetStudentCountsUpdateSection('تم اعتماد تحديث الأعداد المحددة ومسح ملف التحليل من الواجهة.');
  alert('تم اعتماد التحديث ومسح ملف القوائم من الواجهة بنجاح.');
}

// بيانات الترويسة والاعتماد في التقارير (غير سرية؛ تُحفظ في مستند الإعدادات العام)
const REPORT_SETTING_FIELDS = {
  supportChairName: "supportChairNameInput",
  supportChairTitle: "supportChairTitleInput",
  supportDeputyName: "supportDeputyNameInput",
  supportDeputyTitle: "supportDeputyTitleInput",
  reportApprover2Name: "reportApprover2NameInput",
  reportApprover2Title: "reportApprover2TitleInput"
};
function reportModel(){ return window.UTASReportModel || null; }
// خانات الموقّعين: reportSign<Slot> (اختيار الشخص) و reportShowTitle<Slot> (إظهار المسمّى)
function reportSlots(){ const M = reportModel(); return M ? M.SIGN_SLOTS : []; }
function getReportSetting(key){
  const cloud = cloudSettingsCache && cloudSettingsCache[key];
  if (cloud !== undefined && cloud !== null) return String(cloud);
  const local = localStorage.getItem("finalExamTimer.report." + key);
  if (local !== null) return local;
  if (key === "supportChairName") return localStorage.getItem(STORE_KEYS.supportChairName) || "";
  if (key === "supportChairTitle") return localStorage.getItem(STORE_KEYS.supportChairTitle) || "";
  return "";
}
function fillReportSettingInputs(){
  Object.entries(REPORT_SETTING_FIELDS).forEach(([key, id]) => { const el = document.getElementById(id); if (el && document.activeElement !== el) el.value = getReportSetting(key); });
  const M = reportModel();
  if (!M) return;
  M.SIGN_SLOTS.forEach(sl => {
    const sel = document.getElementById(`reportSign${sl.key}Sel`);
    if (sel) {
      if (!sel.options.length) sel.innerHTML = M.SIGN_PEOPLE.map(([v, t]) => `<option value="${v}">${escapeHtml(t)}</option>`).join("");
      if (document.activeElement !== sel) { const v = getReportSetting("reportSign" + sl.key); sel.value = M.SIGN_PEOPLE.some(x => x[0] === v) ? v : sl.dflt; }
    }
    const cb = document.getElementById(`reportShowTitle${sl.key}`);
    if (cb && document.activeElement !== cb) { const v = getReportSetting("reportShowTitle" + sl.key); cb.checked = v === "1" ? true : v === "0" ? false : sl.title; }
  });
}
function initReportTools(){
  fillReportSettingInputs();
  document.getElementById("saveReportSettingsBtn")?.addEventListener("click", () => {
    if (!requireCloudForSharedSave()) return;
    const payload = {};
    Object.entries(REPORT_SETTING_FIELDS).forEach(([key, id]) => {
      const v = String(document.getElementById(id)?.value || "").replace(/\s+/g, " ").trim().slice(0, 120);
      payload[key] = v;
    });
    reportSlots().forEach(sl => {
      payload["reportSign" + sl.key] = String(document.getElementById(`reportSign${sl.key}Sel`)?.value || sl.dflt);
      payload["reportShowTitle" + sl.key] = document.getElementById(`reportShowTitle${sl.key}`)?.checked ? "1" : "0";
    });
    Object.entries(payload).forEach(([k, v]) => localStorage.setItem("finalExamTimer.report." + k, v));
    localStorage.setItem(STORE_KEYS.supportChairName, payload.supportChairName);
    localStorage.setItem(STORE_KEYS.supportChairTitle, payload.supportChairTitle);
    saveCloudSettings(payload);
    logAdminOperation("حفظ بيانات الترويسة والاعتماد في التقارير", payload.supportChairName);
    // تنبيه إن اختير شخص بلا اسم (سيظهر سطر توقيع فارغ)
    const nameOf = { chair: payload.supportChairName, deputy: payload.supportDeputyName, other: payload.reportApprover2Name };
    const labelOf = { chair: "رئيس اللجنة", deputy: "نائب الرئيس", other: "شخص آخر" };
    const empty = reportSlots().map(sl => payload["reportSign" + sl.key]).filter(v => v in nameOf && !nameOf[v]);
    const status = document.getElementById("reportStatus");
    if (status) status.textContent = empty.length ? `تم الحفظ. تنبيه: لم تُدخل اسم «${labelOf[empty[0]]}» المختار للتوقيع، فسيظهر سطر فارغ للتوقيع اليدوي.` : "تم حفظ بيانات التقارير.";
  });
}

// ---------------------------------------------------------------- نسخة احتياطية (لمن له صلاحية الإدارة)
// ملف JSON على جهاز المدير: كل البيانات عدا الرموز والمفاتيح (private/*). بيانات الطلبة المشفّرة تبقى مشفّرة داخله.
const BACKUP_AUTO_KEY = "finalExamTimer.backupAuto", BACKUP_LAST_KEY = "finalExamTimer.backupLast";
async function buildBackup(){
  const out = { app: "utastimer", at: new Date().toISOString(), by: getCurrentAdminLabel(), data: {} };
  for (const path of ["settings/config", "settings/permissions", "examData/main"]) { const s = await firestoreDoc(path.split("/")).get(); if (s.exists) out.data[path] = s.data(); }
  for (const c of ["supportRequests", "attendanceReports", ...(sessionCanReadNotes() ? ["committeeNotes"] : []), "hallMessages", "operationLogs", "staff"]) { const s = await cloudDb.collection(c).get(); s.docs.forEach(d => { out.data[`${c}/${d.id}`] = d.data(); }); }
  return out;
}
async function downloadBackup(auto){
  const st = document.getElementById("backupStatus"), btn = document.getElementById("backupBtn");
  if (!cloudDb || !adminSessionActive()) return false;
  if (btn) btn.disabled = true;
  if (st) st.textContent = "جارٍ تجهيز النسخة الاحتياطية…";
  try {
    const b = await buildBackup(), a = document.createElement("a"), url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
    a.href = url; a.download = `نسخة احتياطية - منصة الامتحانات - ${localDateKey(new Date())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    localStorage.setItem(BACKUP_LAST_KEY, String(Date.now()));
    paintBackupStatus();
    if (!auto) logAdminOperation("نسخة احتياطية", `${Object.keys(b.data).length} مستند`);
    return true;
  } catch (err) { console.error(err); if (st) st.textContent = "تعذر إنشاء النسخة الاحتياطية."; return false; }
  finally { if (btn) btn.disabled = false; }
}
function paintBackupStatus(){
  const st = document.getElementById("backupStatus"), cb = document.getElementById("backupAuto"), last = Number(localStorage.getItem(BACKUP_LAST_KEY)) || 0;
  if (cb) cb.checked = localStorage.getItem(BACKUP_AUTO_KEY) === "1";
  if (!st) return;
  const f = last ? formatShortDateTime(new Date(last)) : null;
  st.textContent = f ? `آخر نسخة على هذا الجهاز: ${f.date} — ${f.time}` : "لا توجد نسخة على هذا الجهاز بعد.";
}
function maybeAutoBackup(){
  paintBackupStatus();
  if (!adminSessionActive() || localStorage.getItem(BACKUP_AUTO_KEY) !== "1") return;
  const last = Number(localStorage.getItem(BACKUP_LAST_KEY)) || 0;
  if (!isSameDay(new Date(last), new Date())) downloadBackup(true);
}

function initAdmin(){
  document.getElementById("backupBtn")?.addEventListener("click", () => downloadBackup(false));
  document.getElementById("backupAuto")?.addEventListener("change", e => { localStorage.setItem(BACKUP_AUTO_KEY, e.target.checked ? "1" : "0"); if (e.target.checked) maybeAutoBackup(); });
  updateTopDate();
  updateCopyright();
  bindFullscreenButton();
  setTitles();
  initTermSettings();
  initReportTools();
  initHallLockAdmin();
  initSettingsSidebar();
  setAdminSupportButtonVisible(false);
  document.getElementById("loginBtn")?.addEventListener("click", async () => {
    try {
      if (!(cloudAuthReady && cloudAuth)) return alert("تعذر تحميل Firebase Authentication. تحقق من الاتصال بالإنترنت ثم أعد تحميل الصفحة.");
      // جلسة المسؤول تنتهي بإغلاق التبويب (لا تُحفظ في المتصفح بعده)
      await cloudAuth.setPersistence(window.firebase.auth.Auth.Persistence.SESSION);
      setLastActivity(Date.now());
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      // التحقق من الصلاحية وإظهار لوحة الإعدادات يتمّان داخل handleAuthStateChanged فقط (مصدر واحد للحقيقة).
      await cloudAuth.signInWithPopup(provider);
    } catch (err) {
      console.error(err);
      if (err && (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request")) return;
      alert("تعذر تسجيل الدخول باستخدام Google. تحقق من تفعيل Google في Firebase ومن إضافة نطاق Vercel في Authorized domains.");
    }
  });
  document.getElementById("staffLoginForm")?.addEventListener("submit", ev => { ev.preventDefault(); staffLogin(); });
  document.getElementById("adminLogoutBtn")?.addEventListener("click", () => adminLogout());
  updateDataFileInfo();
  setCloudStatus(cloudStatusText);
  document.getElementById("adminOpenSupportBtn")?.addEventListener("click", () => {
    // المسؤول الموثّق يدخل صفحة الدعم دون رمز (تمنحه القواعد صلاحية القراءة).
    if (adminSessionActive()) location.hash = "support";
  });
  document.getElementById("excelFile")?.addEventListener("change", handleExcelUpload);
  document.getElementById("replaceDataBtn")?.addEventListener("click", replaceCurrentData);
  initEditTools();
  initCourseDepts();
  initManualExamForm();
  initStaffManagement();
  initPasswordChange();
  initPermMatrix();
}

// ---------------------------------------------------------------- دخول الأعضاء (بريد + رمز)
function setStaffLoginError(msg){
  const el = document.getElementById("staffLoginError");
  if (el) el.textContent = msg || "";
}
async function staffLogin(){
  const emailEl = document.getElementById("staffEmailInput");
  const codeEl = document.getElementById("staffCodeInput");
  const btn = document.getElementById("staffLoginBtn");
  const email = normalizeEmail(emailEl && emailEl.value);
  const code = codeEl ? codeEl.value : "";
  setStaffLoginError("");
  if (!(cloudAuthReady && cloudAuth)) return setStaffLoginError("تعذر تحميل Firebase Authentication. تحقق من الاتصال بالإنترنت ثم أعد تحميل الصفحة.");
  if (!email || !code) return setStaffLoginError("أدخل البريد الإلكتروني ورمز الدخول.");
  if (btn) btn.disabled = true;
  try {
    // الجلسة تنتهي بإغلاق التبويب. التحقق من الدور يتم في handleAuthStateChanged (مصدر واحد للحقيقة).
    await cloudAuth.setPersistence(window.firebase.auth.Auth.Persistence.SESSION);
    setLastActivity(Date.now());
    await cloudAuth.signInWithEmailAndPassword(email, code);
    pendingLoginCode = code;
    if (codeEl) codeEl.value = "";
  } catch (err) {
    const c = err && err.code;
    if (codeEl) codeEl.value = "";
    if (c === "auth/too-many-requests") setStaffLoginError("محاولات كثيرة خاطئة. انتظر قليلًا ثم أعد المحاولة.");
    else if (c === "auth/network-request-failed") setStaffLoginError("تعذر الاتصال بالإنترنت. أعد المحاولة.");
    else if (c === "auth/user-disabled") setStaffLoginError("هذا الحساب معطّل. تواصل مع مدير النظام.");
    else setStaffLoginError("بيانات الدخول غير صحيحة.");   // رسالة موحّدة: لا نكشف وجود البريد من عدمه
  } finally {
    if (btn) btn.disabled = false;
  }
}
// ---------------------------------------------------------------- تغيير رمز الدخول الشخصي (كل أصحاب حسابات البريد/الرمز)
// إلزامي عند الدخول برمز مؤقت (حساب جديد أو رمز أعاده المدير)، ومتاح لاحقًا من زر «تغيير رمز الدخول».
// الخطوات: إعادة توثيق بالرمز الحالي (يتحقق منه Firebase نفسه) ← دالة الخادم changePassword (تفرض شروط الرمز وتُبطل الجلسات القديمة) ← دخول جديد بالرمز الجديد.
let passwordModalForced = false;
function pwEls(){ return { modal: document.getElementById("passwordModal"), cur: document.getElementById("pwCurrent"), curWrap: document.getElementById("pwCurrentWrap"), neu: document.getElementById("pwNew"), conf: document.getElementById("pwConfirm"), err: document.getElementById("pwError"), note: document.getElementById("passwordModalNote"), save: document.getElementById("pwSaveBtn"), cancel: document.getElementById("pwCancelBtn") }; }
function openPasswordModal(forced){
  const e = pwEls();
  if (!e.modal) return;
  passwordModalForced = !!forced;
  e.cur.value = ""; e.neu.value = ""; e.conf.value = ""; e.err.textContent = ""; e.err.style.color = "";
  e.note.classList.toggle("hidden", !forced);
  e.curWrap.classList.toggle("hidden", !!(forced && pendingLoginCode));   // وصل للتو برمزه المؤقت: لا حاجة لإعادة كتابته
  e.cancel.textContent = forced ? "تسجيل الخروج" : "إلغاء";
  e.modal.classList.remove("hidden");
  (forced && pendingLoginCode ? e.neu : e.cur).focus();
}
function closePasswordModal(){
  const e = pwEls();
  if (e.modal) e.modal.classList.add("hidden");
  [e.cur, e.neu, e.conf].forEach(x => { if (x) x.value = ""; });
  pendingLoginCode = "";
  passwordModalForced = false;
}
async function submitPasswordChange(){
  const e = pwEls();
  const u = cloudAuth && cloudAuth.currentUser;
  if (!u || u.isAnonymous || !u.email) { e.err.textContent = "انتهت الجلسة. سجّل الدخول من جديد."; return; }
  const current = e.curWrap.classList.contains("hidden") ? pendingLoginCode : e.cur.value;
  const next = e.neu.value, again = e.conf.value;
  if (!current) { e.err.textContent = "أدخل الرمز الحالي."; return; }
  const ce = validateStaffCodeClient(next);
  if (ce) { e.err.textContent = ce.replace("رمز الدخول", "الرمز الجديد"); return; }
  if (next !== again) { e.err.textContent = "تأكيد الرمز لا يطابق الرمز الجديد."; return; }
  if (next === current) { e.err.textContent = "اختر رمزًا مختلفًا عن الحالي."; return; }
  e.save.disabled = true; e.err.textContent = "";
  const email = normalizeEmail(u.email);
  try {
    try { await u.reauthenticateWithCredential(window.firebase.auth.EmailAuthProvider.credential(email, current)); }
    catch (err) {
      const c = err && err.code;
      e.err.textContent = c === "auth/too-many-requests" ? "محاولات كثيرة خاطئة. انتظر قليلًا ثم أعد المحاولة." : (c === "auth/network-request-failed" ? "تعذر الاتصال بالإنترنت. أعد المحاولة." : "الرمز الحالي غير صحيح.");
      return;
    }
    await postStaffApi(await u.getIdToken(true), { action: "changePassword", password: next });
    // الخادم أبطل الجلسات القديمة: ندخل فورًا بالرمز الجديد
    const forced = passwordModalForced;
    await cloudAuth.signInWithEmailAndPassword(email, next);
    if (forced) { closePasswordModal(); await handleAuthStateChanged(cloudAuth.currentUser); }   // نفس المستخدم: لا يُطلق المتصفح حدث تغيّر جديد، فنعيد فحص الهوية الآن
    else {
      [e.cur, e.neu, e.conf].forEach(x => { x.value = ""; });
      e.err.style.color = "#166534"; e.err.textContent = "تم تغيير رمز الدخول.";
      setTimeout(() => { if (!e.modal.classList.contains("hidden")) { closePasswordModal(); e.err.style.color = ""; e.err.textContent = ""; } }, 1500);
    }
  } catch (err) {
    e.err.textContent = (err && err.message) || "تعذر تغيير الرمز.";
  } finally { e.save.disabled = false; }
}
function initPasswordChange(){
  const e = pwEls();
  document.getElementById("changeOwnCodeBtn")?.addEventListener("click", () => openPasswordModal(false));
  e.save?.addEventListener("click", submitPasswordChange);
  e.cancel?.addEventListener("click", () => {
    const forced = passwordModalForced;
    closePasswordModal();
    if (forced && cloudAuth && cloudAuth.currentUser) cloudAuth.signOut().catch(() => {});
  });
  [e.cur, e.neu, e.conf].forEach(x => x?.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); submitPasswordChange(); } }));
}
// ---- حقول التاريخ: التقويم يظهر عند الضغط على الحقل، والقيمة بصيغة YYYY-MM-DD، ويُملأ اسم اليوم تلقائيًا
const ARABIC_WEEKDAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
function weekdayNameOf(iso){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return "";
  return ARABIC_WEEKDAYS[new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay()] || "";
}
function openDatePicker(el){ try { if (el && typeof el.showPicker === "function") el.showPicker(); } catch {} }
function initManualExamForm(){
  const mDate = document.getElementById("manualDate");
  const mDay = document.getElementById("manualDay");
  const mPeriod = document.getElementById("manualPeriod");
  // حقلا التاريخ والفترة هنا مطابقان لما في «تعديل بيانات الامتحانات»: تقويم للتاريخ، وفترة تُعرض من اليسار لليمين.
  // يُضبط ذلك من الشيفرة أيضًا حتى لا يتأثر بنسخة قديمة من index.html.
  if (mDate) { if (mDate.type !== "date") mDate.type = "date"; mDate.removeAttribute("placeholder"); }
  if (mPeriod) mPeriod.setAttribute("dir", "ltr");
  let lastAutoDay = "";
  mDate?.addEventListener("click", () => openDatePicker(mDate));
  mDate?.addEventListener("change", () => {
    const name = weekdayNameOf(mDate.value);
    if (name && mDay && (!mDay.value.trim() || mDay.value === lastAutoDay)) { mDay.value = name; lastAutoDay = name; }
  });
  document.getElementById("editRows")?.addEventListener("click", ev => { const t = ev.target; if (t && t.matches && t.matches('input[type="date"][data-field]')) openDatePicker(t); });
  document.getElementById("editRows")?.addEventListener("change", ev => {
    const t = ev.target;
    if (!(t && t.matches && t.matches('input[type="date"][data-field]'))) return;
    const name = weekdayNameOf(t.value);
    const dayInput = t.closest(".edit-row-card")?.querySelector('input[data-field="اليوم"]');
    if (name && dayInput) dayInput.value = name;   // اسم اليوم يتبع التاريخ الجديد
  });
  document.getElementById("addManualExamBtn")?.addEventListener("click", () => {
    if (!requireCloudForSharedSave()) return;
    const row = {
      "رمز المقرر": clean(document.getElementById("manualCourseCode")?.value),
      "اسم المقرر": clean(document.getElementById("manualCourseName")?.value),
      "الشعبة": clean(document.getElementById("manualSection")?.value),
      "اليوم": clean(document.getElementById("manualDay")?.value),
      "التاريخ": clean(document.getElementById("manualDate")?.value),
      "الفترة": clean(document.getElementById("manualPeriod")?.value),
      "عدد الطلاب": clean(document.getElementById("manualStudents")?.value),
      "القاعة": clean(document.getElementById("manualHall")?.value)
    };
    const exam = normalizeExam(row);
    if (!exam.courseCode || !exam.courseName || !exam.section || !exam.date || !exam.period || !exam.hall) {
      return alert("يرجى تعبئة جميع بيانات الاختبار بصيغة صحيحة.");
    }
    const rows = getStoredExams();
    rows.push(row);
    saveExams(rows);
    logAdminOperation("إضافة امتحان مقرر", `${row["اسم المقرر"] || ""} - ${row["رمز المقرر"] || ""}`);
    refreshAllExams(); populateHalls(); populateEditDates(); updateStats("تمت إضافة الاختبار يدويًا."); updateSupportStats();
    ["manualCourseCode","manualCourseName","manualSection","manualDay","manualDate","manualPeriod","manualStudents","manualHall"].forEach(id => { const el=document.getElementById(id); if(el) el.value=""; });
    lastAutoDay = "";
    const st = document.getElementById("manualExamStatus");
    if (st) st.textContent = `تمت إضافة الاختبار وجدولته بنجاح. الفترة المسجّلة: ${exam.period.startText} - ${exam.period.endText} (نمط 24 ساعة).`;
  });
}

// ---------------------------------------------------------------- إدارة حسابات الأعضاء (عبر دالة الخادم /api/staff)
// إنشاء الحسابات وتغيير الرموز وتعطيلها وحذفها تتمّ كلها على الخادم بـ Admin SDK؛ المتصفح لا يكتب في staff ولا يرى الرموز.
const STAFF_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
function generateStaffCode(len = 14){
  // رمز عشوائي بمولّد التشفير في المتصفح؛ حروف لا تلتبس (بلا O/0/l/1/I) ومن 14 خانة.
  const max = Math.floor(256 / STAFF_CODE_ALPHABET.length) * STAFF_CODE_ALPHABET.length;
  let out = "";
  const buf = new Uint8Array(32);
  while (out.length < len) {
    crypto.getRandomValues(buf);
    for (const n of buf) { if (n < max && out.length < len) out += STAFF_CODE_ALPHABET[n % STAFF_CODE_ALPHABET.length]; }
  }
  return out;
}
// ---------------------------------------------------------------- صلاحيات الأدوار (settings/permissions)
const PERMS_DOC = ["settings", "permissions"];
function sanitizePerms(d){
  const out = {};
  PERM_ROLE_COLS.forEach(r => PERM_ITEMS.forEach(([k]) => { const v = d && d[r + "_" + k]; if (typeof v === "boolean") out[r + "_" + k] = v; }));
  return out;
}
function sanitizeCustomPerms(d){
  const out = {};
  const c = d && d.custom;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    Object.keys(c).slice(0, 40).forEach(k => {
      const e = c[k];
      if (!TITLE_KEY_RE.test(k) || !e || typeof e !== "object") return;
      const o = { title: String(e.title || "").slice(0, 60) };
      PERM_ITEMS.forEach(([pk]) => { if (typeof e[pk] === "boolean") o[pk] = e[pk]; });
      out[k] = o;
    });
  }
  return out;
}
function applyPermsData(data){ rolePerms = sanitizePerms(data); customPerms = sanitizeCustomPerms(data); }
async function loadPermsOnce(){
  rolePerms = {}; customPerms = {};
  const d = firestoreDoc(PERMS_DOC);
  if (!d) return;
  try {
    const snap = await Promise.race([d.get(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]);
    applyPermsData(snap && snap.exists ? snap.data() : null);
  } catch (err) { console.error(err); rolePerms = {}; customPerms = {}; }   // يُعتمد الافتراضي عند تعذّر القراءة
}
function startPermsListener(){
  if (permsUnsubscribe) return;
  const d = firestoreDoc(PERMS_DOC);
  if (!d) return;
  permsUnsubscribe = d.onSnapshot(snap => {
    applyPermsData(snap.exists ? snap.data() : null);
    onPermissionsChanged();
  }, err => console.error(err));
}
function onPermissionsChanged(){
  if (!staffSessionActive()) return;
  applyRoleVisibility();
  syncManagerFeatures();
  if (can("notesRead")) { startNotesListener(); initNoteForm(); renderNotesUi(); }
  else if (notesUnsubscribe) { try { notesUnsubscribe(); } catch {} notesUnsubscribe = null; committeeNotesCache = []; }
  const active = document.querySelector(".settings-section.active")?.dataset.settingsSection;
  const btn = active && document.querySelector(`[data-settings-section-target="${active}"]`);
  if (showSettingsSectionFn && (!btn || btn.classList.contains("hidden"))) showSettingsSectionFn(defaultSectionForRole());
  if (studentUnlocked && !can("studentData")) { lockStudents(); afterStudentLockChange(); }   // سُحبت الصلاحية أثناء الجلسة
  paintStudentLock();
  if (window.UTASStatsUI) { if (can("stats")) window.UTASStatsUI.onAdminReady(); if (window.UTASStatsUI.onPermsChanged) window.UTASStatsUI.onPermsChanged(); }
  if (!permMatrixDirty) renderPermMatrix();
}
let permMatrixDirty = false;
// أعمدة المسمّيات الوظيفية لدور «أخرى»: عمود لكل مسمّى مختلف بين الحسابات الحالية (يأتي من قائمة الحسابات التي يراها مدير النظام)
function customColumns(){
  const seen = new Map();
  staffRowsCache.forEach(r => { if (r.role === "other" && TITLE_KEY_RE.test(String(r.titleKey || ""))) seen.set(r.titleKey, String(r.title || "").slice(0, 60)); });
  return [...seen].map(([key, title]) => ({ id: "other:" + key, key, title })).sort((a, b) => a.title.localeCompare(b.title, "ar"));
}
const permColsNow = () => PERM_ROLE_COLS.concat(customColumns().map(c => c.id));
function permDefaultFor(roleId, key){ return !!(PERM_DEFAULTS[String(roleId).startsWith("other:") ? "other" : roleId] || {})[key]; }
function permMatrixState(){
  const st = {};
  PERM_ROLE_COLS.forEach(r => PERM_ITEMS.forEach(([k]) => {
    const cb = document.querySelector(`[data-perm-cb="${r}_${k}"]`);
    st[r + "_" + k] = cb ? !!cb.checked : permValue(r, k);
  }));
  // المسمّيات الوظيفية: ما في الجدول يُحدَّث، وما غاب حسابه يُحتفظ بصلاحياته كما هي (يُعاد استعمالها إن عاد المسمّى)
  const custom = {};
  Object.keys(customPerms).forEach(k => { custom[k] = Object.assign({}, customPerms[k]); });
  customColumns().forEach(c => {
    const e = { title: c.title };
    PERM_ITEMS.forEach(([k]) => {
      const cb = document.querySelector(`[data-perm-cb="${c.id}_${k}"]`);
      e[k] = cb ? !!cb.checked : permValue(c.id, k);
    });
    custom[c.key] = e;
  });
  const keys = Object.keys(custom);
  if (keys.length > 40) {   // حدّ القواعد: 40 مسمّى؛ تُحذف أقدم المهجورة أولًا
    const live = new Set(customColumns().map(c => c.key));
    keys.filter(k => !live.has(k)).slice(0, keys.length - 40).forEach(k => { delete custom[k]; });
  }
  st.custom = custom;
  return st;
}
function renderPermMatrix(){
  const box = document.getElementById("permMatrix");
  if (!box || adminRole !== "owner") return;
  const roleName = { deputy: "نائب الرئيس", chair: "رئيس اللجنة", dean: "عميد الكلية", asstdean: "مساعد العميد", member: "عضو اللجنة" };
  const cols = PERM_ROLE_COLS.map(r => ({ id: r, name: escapeHtml(roleName[r]), plain: roleName[r] })).concat(customColumns().map(c => ({ id: c.id, name: dataHtml(c.title), plain: c.title })));
  const head = `<tr><th scope="col">الصلاحية</th><th scope="col" class="fixed-col">مدير النظام</th>${cols.map(c => `<th scope="col">${c.name}</th>`).join("")}</tr>`;
  const rows = PERM_ITEMS.map(([k, label]) => `<tr${k === "manage" ? ' class="perm-row-manage"' : ""}><th scope="row">${escapeHtml(label)}</th><td class="fixed-col"><span class="perm-fixed" title="ثابتة">✓</span></td>${cols.map(c => `<td><label class="perm-check"><input type="checkbox" data-perm-cb="${c.id}_${k}" ${permValue(c.id, k) ? "checked" : ""} aria-label="${escapeHtml(label)} — ${escapeHtml(c.plain)}"><span class="perm-box"></span></label></td>`).join("")}</tr>`).join("");
  box.innerHTML = `<table class="perm-table"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
  applyPermDependencies(null);
}
// كل الخانات قابلة للتغيير دائمًا (لا خانة مقفلة). الترابط تلقائي ومرئي: التصدير يحتاج عرض الإحصائيات،
// وكتابة الملاحظات تحتاج عرضها؛ فتفعيل التابع يفعّل المتطلَّب، وإلغاء المتطلَّب يلغي التابع.
function applyPermDependencies(changed){
  const notes = [];
  permColsNow().forEach(r => {
    const g = k => document.querySelector(`[data-perm-cb="${r}_${k}"]`);
    const stats = g("stats"), pdf = g("exportPdf"), xl = g("exportXlsx"), nr = g("notesRead"), nw = g("notesWrite"), sd = g("studentData");
    [stats, pdf, xl, nr, nw, sd].forEach(c => { if (c) c.disabled = false; });
    const who = changed ? (changed.dataset.permCb || "") : "";
    const key = who ? who.slice(who.indexOf("_") + 1) : "";
    const mine = who && who.startsWith(r + "_");
    if (stats && pdf && xl) {
      if (mine && (key === "exportPdf" || key === "exportXlsx") && changed.checked && !stats.checked) { stats.checked = true; notes.push("فُعّل «عرض الإحصائيات» لأن التصدير يحتاجه."); }
      if (!stats.checked) {
        if (pdf.checked || xl.checked) { if (mine && key === "stats") notes.push("أُلغي التصدير لأنه يحتاج عرض الإحصائيات."); pdf.checked = false; xl.checked = false; }
      }
    }
    if (nr && nw) {
      if (mine && key === "notesRead" && !nr.checked && nw.checked) { nw.checked = false; notes.push("أُلغيت «كتابة الملاحظات» لأنها تحتاج عرضها."); }
      if (nw.checked && !nr.checked) { nr.checked = true; if (mine && key === "notesWrite") notes.push("فُعّل «عرض ملاحظات اللجنة» لأن الكتابة تحتاجه."); }
      if (sd && mine && key === "notesRead" && !nr.checked && sd.checked) { sd.checked = false; notes.push("أُلغيت «بيانات طلبة اللجان الخاصة» لأنها تحتاج عرض الملاحظات."); }
      if (sd && sd.checked && !nr.checked) { nr.checked = true; if (mine && key === "studentData") notes.push("فُعّل «عرض ملاحظات اللجنة» لأن بيانات الطلبة تحتاجه."); }
    }
  });
  return notes;
}
function setPermsStatus(msg, isError){
  const el = document.getElementById("permsStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = isError ? "#B42318" : "";
}
async function savePermMatrix(){
  if (adminRole !== "owner") return setPermsStatus("هذه الصلاحية لمدير النظام فقط.", true);
  const d = firestoreDoc(PERMS_DOC);
  if (!d) return setPermsStatus("تعذر الاتصال بقاعدة البيانات.", true);
  applyPermDependencies(null);
  const payload = { ...permMatrixState(), updatedAtMs: Date.now(), updatedBy: adminUserEmail };
  const btn = document.getElementById("savePermsBtn");
  if (btn) btn.disabled = true;
  try {
    await d.set(payload);
    permMatrixDirty = false;
    logAdminOperation("تعديل صلاحيات الأدوار", "");
    setPermsStatus("تم حفظ الصلاحيات، وتُطبَّق فورًا على الجلسات المفتوحة.");
  } catch (err) {
    console.error(err);
    setPermsStatus(err && err.code === "permission-denied" ? "رُفض الحفظ: تأكد من نشر قواعد Firestore الجديدة." : "تعذر حفظ الصلاحيات.", true);
  } finally { if (btn) btn.disabled = false; }
}
function resetPermMatrix(){
  permColsNow().forEach(r => PERM_ITEMS.forEach(([k]) => { const cb = document.querySelector(`[data-perm-cb="${r}_${k}"]`); if (cb) { cb.checked = permDefaultFor(r, k); cb.disabled = false; } }));
  applyPermDependencies(null);
  permMatrixDirty = true;
  setPermsStatus("أُعيدت القيم الافتراضية في الجدول. اضغط «حفظ الصلاحيات» لاعتمادها.");
}
function initPermMatrix(){
  document.getElementById("savePermsBtn")?.addEventListener("click", savePermMatrix);
  document.getElementById("resetPermsBtn")?.addEventListener("click", resetPermMatrix);
  document.getElementById("permMatrix")?.addEventListener("change", ev => {
    permMatrixDirty = true;
    const notes = applyPermDependencies(ev.target && ev.target.matches && ev.target.matches("[data-perm-cb]") ? ev.target : null);
    setPermsStatus(notes.join(" "));
  });
}

async function callStaffApi(payload){
  const u = cloudAuth && cloudAuth.currentUser;
  if (!u || u.isAnonymous || !adminSessionActive()) throw Object.assign(new Error("انتهت الجلسة. سجّل الدخول من جديد."), { code: "no-session" });
  return postStaffApi(await u.getIdToken(true), payload);
}
async function postStaffApi(token, payload){
  let res;
  try {
    res = await fetch(staffApiUrl(), {
      method: "POST", cache: "no-store", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify(payload)
    });
  } catch {
    throw Object.assign(new Error(staffApiBase()
      ? "تعذر الاتصال بدالة الحسابات على Vercel. تحقق من الإنترنت، ومن أن عنوان هذا الموقع مدرج في ALLOWED_ORIGINS على Vercel."
      : "تعذر الاتصال بالخادم. تحقق من الإنترنت."), { code: "network" });
  }
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok || !data || data.ok !== true) {
    throw Object.assign(new Error(staffApiErrorMessage(data, res.status)), { code: (data && typeof data.code === "string" && data.code) || "server", status: res.status });
  }
  return data;
}
// رسالة خطأ مقروءة دائمًا: دالتنا ترجع نصًا عربيًا؛ أما أخطاء منصة Vercel (404 / 500 / حماية المعاينة) فتأتي بصيغ أخرى (كائن JSON أو HTML).
function staffApiErrorMessage(data, status){
  let raw = "";
  if (data && typeof data.error === "string") raw = data.error;
  else if (data && data.error && typeof data.error.message === "string") raw = data.error.message;
  if (raw && /[\u0600-\u06FF]/.test(raw)) return raw;                       // رسالتنا العربية
  const tail = ` (HTTP ${status}${raw ? " — " + raw.slice(0, 120) : ""})`;
  if (status === 404) return staffApiBase()
    ? "دالة الحسابات غير موجودة على عنوان Vercel المضبوط في firebase-config.js (STAFF_API_BASE). تأكد من العنوان ومن نشر المجلدين api و lib هناك." + tail
    : "دالة الخادم /api/staff غير موجودة في هذا النشر. تأكد أن المجلدين api و lib رُفعا إلى GitHub ثم أعد النشر. إن كان الموقع على سيرفر آخر فاضبط STAFF_API_BASE في firebase-config.js." + tail;
  if (status === 401) return "رفضت Vercel الطلب (غالبًا حماية النشر Deployment Protection للمعاينة)." + tail;
  if (status >= 500) return "تعطّلت دالة الخادم قبل تنفيذ الطلب. راجع Vercel ← Logs، وتأكد من رفع lib و package.json وضبط FIREBASE_SERVICE_ACCOUNT." + tail;
  return "تعذر تنفيذ الطلب على الخادم." + tail;
}
function setStaffStatus(msg, isError){
  const el = document.getElementById("staffMgmtStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = isError ? "#B42318" : "";
}
let staffRowsCache = [];
function renderStaffList(){
  const box = document.getElementById("staffList");
  if (!box) return;
  const rows = staffRowsCache.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
  const ownerRow = `<div class="staff-row"><div class="who"><strong>${escapeHtml(OWNER_NAME)}</strong><span>${escapeHtml(ROLE_LABELS.owner)} <span class="staff-badge">حساب Google</span></span><span class="mail">${escapeHtml(PRIMARY_ADMIN_EMAIL)}</span></div><div class="ops"></div></div>`;
  const me = adminUserEmail;
  box.innerHTML = ownerRow + rows.map(r => {
    const self = r.email === me;
    const off = r.disabled === true;
    return `<div class="staff-row${off ? " is-disabled" : ""}">
      <div class="who"><strong data-no-i18n>${escapeHtml(r.name || r.email)}</strong>
        <span>${r.role === "other" ? dataHtml(roleLabelOf(r.role, r.title)) : escapeHtml(ROLE_LABELS[r.role] || r.role)}${r.mustChangePassword === true ? ' <span class="staff-badge off">رمز مؤقت</span>' : ""}${off ? ' <span class="staff-badge off">معطّل</span>' : ""}${self ? ' <span class="staff-badge">حسابك</span>' : ""}</span>
        <span class="mail">${escapeHtml(r.email)}</span></div>
      <div class="ops">
        <button type="button" data-staff-edit="${escapeHtml(r.email)}">تعديل / رمز جديد</button>
        ${self ? "" : `<button type="button" data-staff-toggle="${escapeHtml(r.email)}">${off ? "تفعيل" : "تعطيل"}</button>
        <button type="button" class="danger-btn" data-staff-delete="${escapeHtml(r.email)}">حذف</button>`}
      </div></div>`;
  }).join("");
  box.querySelectorAll("[data-staff-edit]").forEach(b => b.addEventListener("click", () => openStaffEdit(b.getAttribute("data-staff-edit"))));
  box.querySelectorAll("[data-staff-toggle]").forEach(b => b.addEventListener("click", () => toggleStaffDisabled(b.getAttribute("data-staff-toggle"))));
  box.querySelectorAll("[data-staff-delete]").forEach(b => b.addEventListener("click", () => deleteStaffAccount(b.getAttribute("data-staff-delete"))));
}
function loadStaffList(){
  const box = document.getElementById("staffList");
  if (!box || !cloudDb || !adminSessionActive() || staffUnsubscribe) return;
  staffUnsubscribe = cloudDb.collection("staff").onSnapshot(snap => {
    staffRowsCache = snap.docs.map(d => ({ email: normalizeEmail(d.id), ...(d.data() || {}) })).filter(r => r.email);
    renderStaffList();
    if (!permMatrixDirty && adminRole === "owner") renderPermMatrix();   // مسمّى وظيفي جديد = عمود جديد في الصلاحيات
  }, err => {
    console.error(err);
    box.innerHTML = '<p class="soft-note">تعذر تحميل قائمة الحسابات. تحقق من قواعد Firestore.</p>';
  });
}
function findStaffRow(email){ return staffRowsCache.find(r => r.email === normalizeEmail(email)); }
function validateStaffCodeClient(code){
  if (typeof code !== "string" || code.length < 10) return "رمز الدخول 10 خانات على الأقل.";
  if (code.length > 128) return "رمز الدخول طويل جدًا.";
  if (/^(.)\1+$/.test(code)) return "رمز الدخول ضعيف؛ لا تكرّر الخانة نفسها.";
  return "";
}
async function addStaffAccount(){
  const nameEl = document.getElementById("staffNewName"), emailEl = document.getElementById("staffNewEmail");
  const roleEl = document.getElementById("staffNewRole"), codeEl = document.getElementById("staffNewCode");
  const btn = document.getElementById("staffAddBtn");
  const name = String(nameEl?.value || "").replace(/\s+/g, " ").trim();
  const email = normalizeEmail(emailEl?.value);
  const role = roleEl?.value;
  const code = codeEl?.value || "";
  if (!adminSessionActive()) return setStaffStatus("انتهت الجلسة. سجّل الدخول من جديد.", true);
  if (name.length < 2 || name.length > 80) return setStaffStatus("أدخل الاسم الكامل (حرفان على الأقل).", true);
  if (!/^[^@\s\/]+@[^@\s\/]+\.[^@\s\/]+$/.test(email) || email.length > 254) return setStaffStatus("أدخل بريدًا إلكترونيًا صحيحًا.", true);
  if (email === PRIMARY_ADMIN_EMAIL) return setStaffStatus("هذا بريد مدير النظام.", true);
  if (!["deputy", "chair", "dean", "asstdean", "member", "other"].includes(role)) return setStaffStatus("اختر الدور.", true);
  const title = role === "other" ? String(document.getElementById("staffNewTitle")?.value || "").replace(/\s+/g, " ").trim() : "";
  if (role === "other" && (title.length < 2 || title.length > 60)) return setStaffStatus("أدخل المسمى الوظيفي (حرفان على الأقل).", true);
  const codeErr = validateStaffCodeClient(code);
  if (codeErr) return setStaffStatus(codeErr, true);
  if (btn) btn.disabled = true;
  setStaffStatus("جارٍ إنشاء الحساب…");
  try {
    await callStaffApi(Object.assign({ action: "create", email, name, role, password: code }, role === "other" ? { title } : {}));
    setStaffStatus(`تم إنشاء حساب «${name}». انسخ رمز الدخول الظاهر في الخانة الآن وسلّمه لصاحبه بطريقة آمنة؛ لن يظهر مرة أخرى ويُمسح من الشاشة خلال دقيقتين.`);
    if (nameEl) nameEl.value = "";
    if (emailEl) emailEl.value = "";
    const te = document.getElementById("staffNewTitle"); if (te) te.value = "";
    scheduleStaffCodeWipe();
  } catch (err) {
    setStaffStatus(err.message || "تعذر إنشاء الحساب.", true);
  } finally { if (btn) btn.disabled = false; }
}
let staffCodeWipeTimer = null;
function scheduleStaffCodeWipe(){
  clearTimeout(staffCodeWipeTimer);
  staffCodeWipeTimer = setTimeout(() => { const el = document.getElementById("staffNewCode"); if (el) el.value = ""; }, 120000);
}
let staffEditing = null;
function openStaffEdit(email){
  const row = findStaffRow(email);
  const modal = document.getElementById("staffEditModal");
  if (!row || !modal) return;
  staffEditing = row;
  document.getElementById("staffEditEmail").textContent = row.email;
  document.getElementById("staffEditName").value = row.name || "";
  const roleSel = document.getElementById("staffEditRole");
  roleSel.value = row.role;
  roleSel.disabled = row.email === adminUserEmail;   // لا يغيّر المرء دور نفسه
  const ti = document.getElementById("staffEditTitle2"); if (ti) { ti.value = row.role === "other" ? String(row.title || "") : ""; ti.disabled = row.email === adminUserEmail; }
  toggleTitleField("staffEditRole", "staffEditTitleWrap");
  document.getElementById("staffEditCode").value = "";
  document.getElementById("staffEditError").textContent = "";
  modal.classList.remove("hidden");
  document.getElementById("staffEditName").focus();
}
function closeStaffEdit(){
  staffEditing = null;
  document.getElementById("staffEditModal")?.classList.add("hidden");
  const c = document.getElementById("staffEditCode"); if (c) c.value = "";
}
async function saveStaffEdit(){
  const row = staffEditing;
  if (!row) return;
  const errEl = document.getElementById("staffEditError");
  const name = String(document.getElementById("staffEditName").value || "").replace(/\s+/g, " ").trim();
  const role = document.getElementById("staffEditRole").value;
  const code = document.getElementById("staffEditCode").value || "";
  const title = String(document.getElementById("staffEditTitle2")?.value || "").replace(/\s+/g, " ").trim();
  const payload = { action: "update", email: row.email };
  if (name !== row.name) { if (name.length < 2 || name.length > 80) { errEl.textContent = "الاسم من حرفين إلى 80 حرفًا."; return; } payload.name = name; }
  if (role !== row.role && row.email !== adminUserEmail) payload.role = role;
  if (role === "other" && row.email !== adminUserEmail && (role !== row.role || title !== String(row.title || ""))) {
    if (title.length < 2 || title.length > 60) { errEl.textContent = "المسمى الوظيفي من حرفين إلى 60 حرفًا."; return; }
    payload.title = title;
  }
  if (code) { const ce = validateStaffCodeClient(code); if (ce) { errEl.textContent = ce; return; } payload.password = code; }
  if (Object.keys(payload).length === 2) { closeStaffEdit(); return; }
  const btn = document.getElementById("staffEditSaveBtn");
  btn.disabled = true; errEl.textContent = "";
  try {
    await callStaffApi(payload);
    closeStaffEdit();
    setStaffStatus(payload.password ? `تم تحديث «${row.name}». سُلّم الرمز الجديد لصاحبه بطريقة آمنة؛ أُنهيت جلساته القديمة.` : `تم تحديث «${row.name}».`);
  } catch (err) { errEl.textContent = err.message || "تعذر الحفظ."; }
  finally { btn.disabled = false; }
}
async function toggleStaffDisabled(email){
  const row = findStaffRow(email);
  if (!row) return;
  const disable = row.disabled !== true;
  const ok = await showConfirmModal(disable ? `تعطيل حساب «${row.name}»؟ ستُنهى جلساته فورًا ولن يستطيع الدخول حتى تعيد تفعيله.` : `إعادة تفعيل حساب «${row.name}»؟`, disable ? "تعطيل حساب" : "تفعيل حساب", { yesText: disable ? "تعطيل" : "تفعيل", noText: "إلغاء" });
  if (!ok) return;
  try { await callStaffApi({ action: "update", email: row.email, disabled: disable }); setStaffStatus(disable ? "تم تعطيل الحساب." : "تمت إعادة تفعيل الحساب."); }
  catch (err) { setStaffStatus(err.message || "تعذر تنفيذ العملية.", true); }
}
async function deleteStaffAccount(email){
  const row = findStaffRow(email);
  if (!row) return;
  const ok = await showConfirmModal(`حذف حساب «${row.name}» نهائيًا؟ لا يمكن التراجع، وستبقى ملاحظاته القديمة محفوظة باسمه.`, "حذف حساب", { yesText: "حذف نهائيًا", noText: "إلغاء" });
  if (!ok) return;
  try { await callStaffApi({ action: "delete", email: row.email }); setStaffStatus("تم حذف الحساب."); }
  catch (err) { setStaffStatus(err.message || "تعذر حذف الحساب.", true); }
}
// حقل «المسمى الوظيفي» يظهر فقط حين يكون الدور «أخرى»
function toggleTitleField(selectId, wrapId){
  const sel = document.getElementById(selectId), wrap = document.getElementById(wrapId);
  if (wrap && sel) wrap.classList.toggle("hidden", sel.value !== "other");
}
function initStaffManagement(){
  document.getElementById("staffNewRole")?.addEventListener("change", () => toggleTitleField("staffNewRole", "staffNewTitleWrap"));
  document.getElementById("staffEditRole")?.addEventListener("change", () => toggleTitleField("staffEditRole", "staffEditTitleWrap"));
  toggleTitleField("staffNewRole", "staffNewTitleWrap");
  document.getElementById("staffAddBtn")?.addEventListener("click", addStaffAccount);
  initStudentKeyUi();
  document.getElementById("staffGenCodeBtn")?.addEventListener("click", () => { const el = document.getElementById("staffNewCode"); if (el) el.value = generateStaffCode(); });
  document.getElementById("staffEditGenBtn")?.addEventListener("click", () => { const el = document.getElementById("staffEditCode"); if (el) el.value = generateStaffCode(); });
  document.getElementById("staffEditSaveBtn")?.addEventListener("click", saveStaffEdit);
  document.getElementById("staffEditCancelBtn")?.addEventListener("click", closeStaffEdit);
  initNoteForm();
}

// ---------------------------------------------------------------- ملاحظات لجنة دعم ومراقبة الامتحانات
let editingNoteId = "";
let noteFormReady = false;
function noteDatesFromSchedule(){
  return unique(getAllNormalizedExams().map(e => e.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))).sort();
}
function formatNoteDate(date){
  try {
    const d = new Date(date + "T12:00:00");
    const day = new Intl.DateTimeFormat(LOC("ar-OM-u-nu-latn-ca-gregory"), { weekday: "long" }).format(d);
    return `${day} ${date}`;
  } catch { return date; }
}
function localTodayISO(){ const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`; }
function fillNoteDateOptions(){
  const sel = document.getElementById("noteDateSelect");
  if (!sel) return;
  const today = localTodayISO();
  const dates = noteDatesFromSchedule().filter(d => d <= today);   // أيام الامتحانات السابقة واليوم الجاري فقط
  const keep = sel.value;
  sel.innerHTML = dates.length ? dates.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(formatNoteDate(d))}</option>`).join("") : '<option value="">لا توجد أيام امتحانات سابقة أو جارية</option>';
  if (keep && dates.includes(keep)) sel.value = keep;
  else if (dates.includes(today)) sel.value = today;
  else sel.value = dates[dates.length - 1] || "";
  fillNotePeriodOptions();
}
function fillNotePeriodOptions(){
  const date = document.getElementById("noteDateSelect")?.value || "";
  const sel = document.getElementById("notePeriodSelect");
  if (!sel) return;
  const exams = getAllNormalizedExams().filter(e => e.date === date);
  const periods = unique(exams.map(e => periodKeyForExam(e))).sort((a, b) => {
    const pa = exams.find(e => periodKeyForExam(e) === a), pb = exams.find(e => periodKeyForExam(e) === b);
    return ((pa && pa.period.startMinutes) || 0) - ((pb && pb.period.startMinutes) || 0);
  });
  const keep = sel.value;
  sel.innerHTML = periods.length ? periods.map(k => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join("") : '<option value="">—</option>';
  if (keep && periods.includes(keep)) sel.value = keep;
  fillNoteHallOptions();
}
function fillNoteHallOptions(){
  const date = document.getElementById("noteDateSelect")?.value || "";
  const pk = document.getElementById("notePeriodSelect")?.value || "";
  const sel = document.getElementById("noteHallSelect");
  if (!sel) return;
  const halls = unique(getAllNormalizedExams().filter(e => e.date === date && periodKeyForExam(e) === pk).map(e => e.hall)).sort((a, b) => a.localeCompare(b, "ar"));
  const keep = sel.value;
  sel.innerHTML = '<option value="">— عامّ للفترة —</option>' + halls.map(h => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join("");
  if (keep && halls.includes(keep)) sel.value = keep;
  fillNoteCourseOptions();
}
// ---- لجنة خاصة: بيانات الطالب والمقرر والمقر، وكلها إلزامية مع الملاحظات
// الاسم والرقم والملاحظات تُشفَّر في المتصفح قبل الحفظ (note-crypto.js) في الحقل enc؛ والبقية نصّ عادي.
const NOTE_SPECIAL_KEYS = ["enc", "courseCode", "courseName", "place"];
const NOTE_LEGACY_PLAIN = ["studentName", "studentId"];                       // v102 فقط: تُحذف عند أول تعديل
const STUDENT_NO_KEY = "يفعّل مدير النظام «تشفير بيانات الطلبة» من إدارة المنصة أولًا.";
let studentPub = null, studentUnlocked = null, studentPriv = null;             // المفتاح العام، والمفتاح المفتوح (في الذاكرة فقط)، والمفتاح المقفول
const studentPlain = new Map();                                               // enc ← البيانات المفتوحة في هذه الجلسة
const studentKeyDoc = k => cloudDb && cloudDb.collection("private").doc(k === "pub" ? "studentKeyPublic" : "studentKeyPrivate");
const noteStudent = n => (n && n.enc) ? (studentPlain.get(n.enc) || null) : { studentName: (n && n.studentName) || "", studentId: (n && n.studentId) || "", details: (n && n.details) || "" };
async function loadStudentPub(){
  try { const s = await studentKeyDoc("pub").get(); studentPub = s.exists ? s.data() : null; } catch (err) { console.error(err); }
  return studentPub;
}
async function decryptNotes(notes){
  if (!studentUnlocked) return;
  for (const n of notes) if (n.enc && !studentPlain.has(n.enc)) { const d = await window.UTASNoteCrypto.decrypt(studentUnlocked, n.enc); if (d) studentPlain.set(n.enc, d); }
}
/** نسخة من الملاحظات ببياناتها المفتوحة إن فُتحت، وإلا بعلامة القفل — للإحصائيات والتقارير */
const HIDDEN_MARK = "••••";
function notesForReports(notes){
  return notes.map(n => { if (!n.enc) return n; const s = noteStudent(n); return Object.assign({}, n, s || { studentName: HIDDEN_MARK, studentId: HIDDEN_MARK, details: HIDDEN_MARK }); });
}
function lockStudents(){ studentUnlocked = null; studentPlain.clear(); }
function resetStudentKeys(){
  lockStudents(); studentPub = studentPriv = null;
  document.getElementById("studentLockModal")?.classList.add("hidden");
  ["studentKeyCur", "studentKeyNew", "studentKeyConf", "studentKeyCode", "studentLockInput"].forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; });
  document.getElementById("studentKeyRecovery")?.classList.add("hidden");
}
function studentLockState(){ return { can: can("studentData") && committeeNotesCache.some(n => n.enc), open: !!studentUnlocked }; }
function paintStudentLock(){
  const b = document.getElementById("studentLockBtn"), st = studentLockState();
  if (b) { b.classList.toggle("hidden", !st.can); b.textContent = st.open ? "إخفاء بيانات الطلبة" : "إظهار بيانات الطلبة"; }
}
async function afterStudentLockChange(){
  await decryptNotes(committeeNotesCache);
  renderNotesList(); paintStudentLock();
  if (window.UTASStatsUI && window.UTASStatsUI.reloadNotes) window.UTASStatsUI.reloadNotes();
}
function toggleStudentLock(){
  if (!can("studentData")) return;
  if (studentUnlocked) { lockStudents(); afterStudentLockChange(); return; }
  const m = document.getElementById("studentLockModal"), i = document.getElementById("studentLockInput");
  document.getElementById("studentLockError").textContent = ""; i.value = ""; m.classList.remove("hidden"); i.focus();
}
async function submitStudentUnlock(){
  const i = document.getElementById("studentLockInput"), e = document.getElementById("studentLockError"), b = document.getElementById("studentLockOkBtn");
  if (!i.value) { e.textContent = "اكتب كلمة السر."; return; }
  b.disabled = true; e.textContent = "";
  try {
    const s = await studentKeyDoc("priv").get(); studentPriv = s.exists ? s.data() : null;
    const un = studentPriv && await window.UTASNoteCrypto.unlock(studentPriv, i.value);
    if (!can("studentData")) return;
    if (!un) { e.textContent = "كلمة السر غير صحيحة."; i.select(); return; }
    studentUnlocked = un; i.value = ""; document.getElementById("studentLockModal").classList.add("hidden");
    await afterStudentLockChange();
  } catch (err) { console.error(err); e.textContent = "تعذر فتح البيانات. أعد المحاولة."; }
  finally { b.disabled = false; }
}
// ---- بطاقة المفتاح في إدارة المنصة (مدير النظام وحده)
function setStudentKeyStatus(msg, bad){ const el = document.getElementById("studentKeyStatus"); if (el) { el.textContent = msg || ""; el.style.color = bad ? "#B42318" : ""; } }
async function renderStudentKeyCard(){
  const card = document.getElementById("studentKeyCard"); if (!card) return;
  const own = SPECIAL_COMMITTEE && sessionIsOwner(); card.classList.toggle("hidden", !own); if (!own) return;
  await loadStudentPub();
  const on = !!studentPub;
  document.getElementById("studentKeyState").textContent = on ? "التشفير مفعّل." : "التشفير غير مفعّل، ولا يمكن إضافة «لجنة خاصة» قبل تفعيله.";
  document.getElementById("studentKeyCurWrap").classList.toggle("hidden", !on);
  document.getElementById("studentKeyResetBtn").classList.toggle("hidden", !on);
  document.getElementById("studentKeySaveBtn").textContent = on ? "تغيير كلمة السر" : "تفعيل التشفير";
}
async function saveStudentKey(reset){
  if (!sessionIsOwner()) return;
  const NC = window.UTASNoteCrypto, cur = document.getElementById("studentKeyCur"), neu = document.getElementById("studentKeyNew"), conf = document.getElementById("studentKeyConf");
  if (!NC || !NC.supported()) return setStudentKeyStatus("المتصفح لا يدعم التشفير. افتح الموقع عبر https بمتصفح حديث.", true);
  if (neu.value.length < NC.MIN_PASS) { neu.focus(); return setStudentKeyStatus("كلمة السر أقل من 12 خانة.", true); }
  if (neu.value !== conf.value) { conf.focus(); return setStudentKeyStatus("كلمتا السر غير متطابقتين.", true); }
  const btns = ["studentKeySaveBtn", "studentKeyResetBtn"].map(id => document.getElementById(id)); btns.forEach(b => { b.disabled = true; });
  try {
    const s = await studentKeyDoc("priv").get(), old = s.exists ? s.data() : null, fresh = reset || !old;
    if (reset && old && !(await showConfirmModal("لن يستطيع أحد فتح بيانات الطلبة المسجّلة سابقًا بعد إنشاء مفتاح جديد. هل تريد المتابعة؟", "مفتاح جديد", { yesText: "إنشاء مفتاح جديد", noText: "إلغاء" }))) return;
    setStudentKeyStatus("جارٍ الحفظ…");
    if (!fresh) {
      const p = await NC.changePass(old, cur.value, neu.value);
      if (!p) { cur.focus(); return setStudentKeyStatus("كلمة السر الحالية غير صحيحة.", true); }
      await studentKeyDoc("priv").set({ ...p, updatedAtMs: Date.now() });
      setStudentKeyStatus("تم تغيير كلمة السر. رمز الاسترداد لم يتغير.");
    } else {
      const k = await NC.create(neu.value), at = Date.now(), batch = cloudDb.batch();   // المفتاحان معًا أو لا شيء
      batch.set(studentKeyDoc("priv"), { ...k.priv, updatedAtMs: at }); batch.set(studentKeyDoc("pub"), { ...k.pub, updatedAtMs: at });
      await batch.commit();
      lockStudents();
      document.getElementById("studentKeyCode").value = k.recovery; document.getElementById("studentKeyRecovery").classList.remove("hidden");
      setStudentKeyStatus("تم تفعيل التشفير.");
    }
    logAdminOperation("تشفير بيانات الطلبة", fresh ? "إنشاء مفتاح" : "تغيير كلمة السر");
    [cur, neu, conf].forEach(x => { x.value = ""; });
    await renderStudentKeyCard(); afterStudentLockChange();
  } catch (err) {
    console.error(err);
    setStudentKeyStatus(err && err.code === "permission-denied" ? "رُفض الحفظ: انشر ملف قواعد Firestore الجديد أولًا." : "تعذر الحفظ. أعد المحاولة.", true);
  } finally { btns.forEach(b => { b.disabled = false; }); }
}
function initStudentKeyUi(){
  const on = (id, ev, fn) => document.getElementById(id)?.addEventListener(ev, fn);
  on("studentKeySaveBtn", "click", () => saveStudentKey(false)); on("studentKeyResetBtn", "click", () => saveStudentKey(true));
  on("studentKeyCopyBtn", "click", async () => { const c = document.getElementById("studentKeyCode"); try { await navigator.clipboard.writeText(c.value); } catch { c.select(); document.execCommand("copy"); } setStudentKeyStatus("تم نسخ رمز الاسترداد."); });
  on("studentKeyDoneBtn", "click", () => { document.getElementById("studentKeyCode").value = ""; document.getElementById("studentKeyRecovery").classList.add("hidden"); setStudentKeyStatus(""); });
  on("studentLockBtn", "click", toggleStudentLock); on("studentLockOkBtn", "click", submitStudentUnlock);
  on("studentLockCancelBtn", "click", () => { document.getElementById("studentLockInput").value = ""; document.getElementById("studentLockModal").classList.add("hidden"); });
  on("studentLockInput", "keydown", e => { if (e.key === "Enter") submitStudentUnlock(); });
}
const NOTE_ID_RE = /^[A-Za-z0-9-]{3,20}$/;
/** مقررات الفترة المختارة بلا تكرار: [{ code, name }] */
function noteCoursesOfPeriod(){
  const date = document.getElementById("noteDateSelect")?.value || "", pk = document.getElementById("notePeriodSelect")?.value || "";
  const map = new Map();
  getAllNormalizedExams().filter(e => e.date === date && periodKeyForExam(e) === pk && e.courseCode).forEach(e => { if (!map.has(e.courseCode)) map.set(e.courseCode, e.courseName || e.courseCode); });
  return [...map].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
function fillNoteCourseOptions(extra){
  const sel = document.getElementById("noteCourseSelect");
  if (!sel) return;
  const keep = extra ? extra.code : sel.value, list = noteCoursesOfPeriod();
  if (extra && !list.some(c => c.code === extra.code)) list.push(extra);      // مقرر محفوظ لم يعد في الجدول: يبقى متاحًا عند التعديل
  const twin = n => list.filter(c => c.name === n).length > 1;                 // اسم واحد برمزين: يظهر الرمز للتمييز
  sel.innerHTML = `<option value="">${list.length ? "اختر المقرر" : "لا توجد مقررات في هذه الفترة"}</option>` + list.map(c => `<option value="${escapeHtml(c.code)}" data-name="${escapeHtml(c.name)}" data-no-i18n>${escapeHtml(twin(c.name) ? `${c.name} (${c.code})` : c.name)}</option>`).join("");
  sel.value = list.some(c => c.code === keep) ? keep : "";
  syncNoteCourseCode();
}
function syncNoteCourseCode(){
  const c = document.getElementById("noteCourseCode"); if (c) c.value = document.getElementById("noteCourseSelect")?.value || "";
}
function syncNoteTypeFields(){
  const special = document.getElementById("noteTypeSelect")?.value === "special";
  document.getElementById("noteSpecialWrap")?.classList.toggle("hidden", !special);
  document.getElementById("notePlaceWrap")?.classList.toggle("hidden", !special);
  document.getElementById("noteHallWrap")?.classList.toggle("hidden", special);   // مكانها «مقر اللجنة الخاصة»
  const l = document.getElementById("noteDetailsLabel"); if (l) l.textContent = special ? "الملاحظات" : "التفاصيل";
  if (special && !studentPub) loadStudentPub().then(k => { if (!k && document.getElementById("noteTypeSelect")?.value === "special") setNoteStatus(STUDENT_NO_KEY, true); });
  const d = document.getElementById("noteDetailsInput"); if (d) d.placeholder = special ? "" : "تفاصيل البند (إلزامية عند اختيار «أخرى»)";
}
function setNoteSpecialFields(n, keepPlace){
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ""; };
  const s = n ? noteStudent(n) : null, locked = !!(n && n.enc && !s);             // مشفّرة ولا تُعرض هنا: الترك فارغًا يبقيها كما هي
  set("noteStudentName", s && s.studentName); set("noteStudentId", s && s.studentId);
  ["noteStudentName", "noteStudentId"].forEach(id => { const el = document.getElementById(id); if (el) el.placeholder = locked ? "مشفّر — اتركه فارغًا للإبقاء عليه" : ""; });
  if (n && n.enc) { const d = document.getElementById("noteDetailsInput"); d.value = (s && s.details) || ""; if (locked) d.placeholder = "مشفّر — اتركه فارغًا للإبقاء عليه"; }
  if (!keepPlace) set("notePlace", n && n.place);
  set("noteCourseSelect", "");
  fillNoteCourseOptions(n && n.courseCode ? { code: n.courseCode, name: n.courseName || n.courseCode } : null);
}
// يعيد حقول اللجنة الخاصة الصالحة للحفظ، أو رسالة الخطأ
function readNoteSpecial(details, keepEnc){
  const v = id => sanitizeCell(document.getElementById(id)?.value || "").trim();
  const studentName = v("noteStudentName").slice(0, 100), studentId = window.UTASStats.toWestern(v("noteStudentId")).replace(/\s+/g, "").toUpperCase(), place = v("notePlace").slice(0, 80);
  const sel = document.getElementById("noteCourseSelect"), opt = sel && sel.selectedOptions[0];
  if (keepEnc && !studentName && !studentId && !details && sel && sel.value && place) return { keep: true, data: { courseCode: sel.value, courseName: opt.dataset.name || sel.value, place } };
  if (!studentName) return { error: "اكتب اسم الطالب.", focus: "#noteStudentName" };
  if (!NOTE_ID_RE.test(studentId)) return { error: "اكتب الرقم الجامعي صحيحًا (أرقام وحروف إنجليزية).", focus: "#noteStudentId" };
  if (!sel || !sel.value) return { error: "اختر المقرر.", focus: "#noteCourseSelect" };
  if (!place) return { error: "اكتب مقر اللجنة الخاصة.", focus: "#notePlace" };
  if (!details) return { error: "اكتب الملاحظات.", focus: "#noteDetailsInput" };
  return { secret: { studentName, studentId, details }, data: { courseCode: sel.value, courseName: opt.dataset.name || sel.value, place } };
}
// الجهات المعنية (واحدة أو أكثر): القسم يظهر مع الأقسام الأكاديمية، والوحدة مع العلوم، والنص مع «أخرى»
const noteChecks = id => [...document.querySelectorAll(`#${id} input:checked`)].map(x => x.value);
function syncNoteEntityFields(){
  const ent = noteChecks("noteEntityChecks"), academic = ent.includes("academic");
  document.getElementById("noteDeptWrap")?.classList.toggle("hidden", !academic);
  document.getElementById("noteUnitWrap")?.classList.toggle("hidden", !(academic && noteChecks("noteDeptChecks").includes("science")));
  document.getElementById("noteEntityOtherWrap")?.classList.toggle("hidden", !ent.includes("other"));
}
function setNoteEntityFields(n){
  const S = window.UTASStats, keys = S.noteKeys(n), units = keys.filter(k => S.SCIENCE_UNITS[k]);
  const depts = keys.filter(k => S.NOTE_DEPTS[k]); if (units.length && !depts.includes("science")) depts.push("science");
  const ents = keys.filter(k => S.NOTE_ENTITIES[k]); if (depts.length) ents.push("academic");
  const set = (id, vals) => document.querySelectorAll(`#${id} input`).forEach(x => { x.checked = vals.includes(x.value); });
  set("noteEntityChecks", ents); set("noteDeptChecks", depts); set("noteUnitChecks", units);
  const other = document.getElementById("noteEntityOther"); if (other) other.value = (n && n.entityOther) || "";
  syncNoteEntityFields();
}
// يعيد الحقول الصالحة للحفظ فقط، أو رسالة الخطأ
function readNoteEntity(){
  const S = window.UTASStats, ents = noteChecks("noteEntityChecks"), keys = [];
  if (!ents.length) return { error: "اختر الجهة المعنية.", focus: "#noteEntityChecks input" };
  if (ents.includes("academic")) {
    const depts = noteChecks("noteDeptChecks");
    // القسم والوحدة اختياريان: بلا قسم = كل الأقسام الأكاديمية، والعلوم بلا وحدة = قسم العلوم كله
    if (!depts.length) keys.push("academic");
    if (depts.includes("science")) { const units = noteChecks("noteUnitChecks"); keys.push(...(units.length ? units : ["science"])); }
    keys.push(...depts.filter(d => d !== "science"));
  }
  keys.push(...ents.filter(e => e === "admin" || e === "admission"));
  if (!ents.includes("other")) return { data: { entities: keys } };
  const entityOther = sanitizeCell(document.getElementById("noteEntityOther")?.value || "").slice(0, 80);
  if (!entityOther || !S) return { error: "حدد الجهة عند اختيار «أخرى».", focus: "#noteEntityOther" };
  return { data: { entities: [...keys, "other"], entityOther } };
}
function setNoteStatus(msg, isError){
  const el = document.getElementById("noteStatus");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = isError ? "#B42318" : "";
}
function resetNoteForm(keepPlace){
  editingNoteId = "";
  setNoteSpecialFields(null, keepPlace);
  setNoteEntityFields(null);
  const d = document.getElementById("noteDetailsInput"); if (d) d.value = "";
  const btn = document.getElementById("addNoteBtn"); if (btn) btn.textContent = "إضافة بند";
  ["noteDateSelect", "notePeriodSelect"].forEach(id => { const el = document.getElementById(id); if (el) el.disabled = false; });
  document.getElementById("cancelNoteEditBtn")?.remove();
}
function initNoteForm(){
  if (noteFormReady) { fillNoteDateOptions(); return; }
  const typeSel = document.getElementById("noteTypeSelect");
  if (!typeSel) return;
  noteFormReady = true;
  typeSel.innerHTML = Object.entries(NOTE_TYPES).filter(([k]) => SPECIAL_COMMITTEE || k !== "special").map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join("");
  const fillChecks = (id, map) => { const el = document.getElementById(id); if (el) { el.innerHTML = Object.entries(map).map(([k, v]) => `<label class="check-chip"><input type="checkbox" value="${k}"><span>${escapeHtml(v)}</span></label>`).join(""); el.addEventListener("change", syncNoteEntityFields); } };
  fillChecks("noteEntityChecks", window.UTASStats.NOTE_ENTITIES); fillChecks("noteDeptChecks", window.UTASStats.NOTE_DEPTS); fillChecks("noteUnitChecks", window.UTASStats.SCIENCE_UNITS);
  syncNoteEntityFields();
  typeSel.addEventListener("change", syncNoteTypeFields); syncNoteTypeFields();
  document.getElementById("noteCourseSelect")?.addEventListener("change", syncNoteCourseCode);
  document.getElementById("noteDateSelect")?.addEventListener("change", fillNotePeriodOptions);
  document.getElementById("notePeriodSelect")?.addEventListener("change", fillNoteHallOptions);
  document.getElementById("addNoteBtn")?.addEventListener("click", saveNote);
  document.getElementById("notesFilterDate")?.addEventListener("change", renderNotesList);
  fillNoteDateOptions();
}
async function saveNote(){
  if (!sessionCanWriteNotes()) return setNoteStatus("لا تملك صلاحية كتابة الملاحظات.", true);
  const col = committeeNotesCollection();
  if (!col) return setNoteStatus("المزامنة السحابية غير متاحة.", true);
  const date = document.getElementById("noteDateSelect")?.value || "";
  const periodKey = document.getElementById("notePeriodSelect")?.value || "";
  const hall = document.getElementById("noteHallSelect")?.value || "";
  const type = document.getElementById("noteTypeSelect")?.value || "";
  const details = String(document.getElementById("noteDetailsInput")?.value || "").replace(/\r\n/g, "\n").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !periodKey) return setNoteStatus("اختر اليوم والفترة أولًا.", true);
  if (!NOTE_TYPES[type] || (type === "special" && !SPECIAL_COMMITTEE)) return setNoteStatus("اختر نوع البند.", true);
  const editing = editingNoteId ? committeeNotesCache.find(x => x.id === editingNoteId) : null;
  const special = type === "special" ? readNoteSpecial(details, !!(editing && editing.enc && !noteStudent(editing))) : { data: {} };
  if (special.error) { document.querySelector(special.focus)?.focus(); return setNoteStatus(special.error, true); }
  if (type === "other" && !details) return setNoteStatus("اكتب تفاصيل البند عند اختيار «أخرى».", true);
  if (details.length > 1000) return setNoteStatus("التفاصيل أطول من 1000 حرف.", true);
  const ent = readNoteEntity();
  if (ent.error) { document.querySelector(ent.focus)?.focus(); return setNoteStatus(ent.error, true); }
  const btn = document.getElementById("addNoteBtn");
  btn.disabled = true;
  const wasEditing = !!editingNoteId;
  try {
    if (special.secret) {
      const pub = await loadStudentPub();                                       // أحدث مفتاح قبل كل تشفير
      if (!pub) return setNoteStatus(STUDENT_NO_KEY, true);
      special.data.enc = await window.UTASNoteCrypto.encrypt(pub, special.secret);
      studentPlain.set(special.data.enc, special.secret);                       // من أدخلها يراها في جلسته هذه فقط
    }
    const openDetails = type === "special" ? "" : details;
    if (editingNoteId) {
      const FV = window.firebase.firestore.FieldValue;
      const entFields = {}; ["entities", "entityOther", "entity", "dept", "unit"].forEach(k => { entFields[k] = ent.data[k] || FV.delete(); });
      NOTE_SPECIAL_KEYS.concat(NOTE_LEGACY_PLAIN).forEach(k => { if (!(k === "enc" && special.keep)) entFields[k] = special.data[k] || FV.delete(); });
      await col.doc(editingNoteId).update({ type, details: openDetails, hall: (type !== "special" && hall) || FV.delete(), ...entFields, updatedAtMs: Date.now() });
      setNoteStatus("تم حفظ التعديل.");
    } else {
      const doc = { date, periodKey, type, details: openDetails, ...ent.data, ...special.data, authorEmail: adminUserEmail, authorName: adminName, createdAtMs: Date.now() };
      if (hall && type !== "special") doc.hall = hall;
      await col.add(doc);
      setNoteStatus("تمت إضافة البند. يمكنك إضافة بند آخر لنفس الفترة.");
    }
    resetNoteForm(!wasEditing && type === "special");   // لجنة خاصة لعدة طلبة: المقر يبقى مكتوبًا للطالب التالي
  } catch (err) {
    console.error(err);
    setNoteStatus(err && err.code === "permission-denied" ? "رُفض الحفظ: تحقق من صلاحيتك أو أعد تسجيل الدخول." : "تعذر حفظ البند. أعد المحاولة.", true);
  } finally { btn.disabled = false; }
}
function startNotesListener(){
  const col = committeeNotesCollection();
  if (!col || notesUnsubscribe || !sessionCanReadNotes()) return;
  notesUnsubscribe = col.onSnapshot(snap => {
    committeeNotesCache = snap.docs.map(d => ({ id: d.id, ...(d.data() || {}) }));
    renderNotesUi();
    if (studentUnlocked) decryptNotes(committeeNotesCache).then(renderNotesList);
  }, err => {
    console.error(err);
    const box = document.getElementById("notesList");
    if (box) box.innerHTML = '<p class="soft-note">تعذر تحميل الملاحظات. تحقق من قواعد Firestore.</p>';
  });
}
function renderNotesUi(){
  if (!sessionCanReadNotes()) return;
  initNoteForm();
  const f = document.getElementById("notesFilterDate");
  if (f) {
    const days = unique(committeeNotesCache.map(n => n.date)).sort().reverse();
    const keep = f.value;
    f.innerHTML = '<option value="">كل الأيام</option>' + days.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(formatNoteDate(d))}</option>`).join("");
    if (keep && days.includes(keep)) f.value = keep;
  }
  renderNotesList(); paintStudentLock();
}
function periodStartMinutesFromKey(pk){
  const m = String(pk || "").match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}
function renderNotesList(){
  const box = document.getElementById("notesList");
  if (!box) return;
  const filter = document.getElementById("notesFilterDate")?.value || "";
  const notes = committeeNotesCache.filter(n => !filter || n.date === filter);
  if (!notes.length) { box.innerHTML = '<p class="soft-note">لا توجد ملاحظات مسجّلة بعد.</p>'; return; }
  const byDay = new Map();
  notes.forEach(n => { if (!byDay.has(n.date)) byDay.set(n.date, []); byDay.get(n.date).push(n); });
  const days = [...byDay.keys()].sort().reverse();
  box.innerHTML = days.map(day => {
    const periods = new Map();
    byDay.get(day).forEach(n => { if (!periods.has(n.periodKey)) periods.set(n.periodKey, []); periods.get(n.periodKey).push(n); });
    const pks = [...periods.keys()].sort((a, b) => periodStartMinutesFromKey(a) - periodStartMinutesFromKey(b));
    return `<div class="notes-day"><h3>${escapeHtml(formatNoteDate(day))}</h3>${pks.map(pk => `
      <div class="notes-day-period">الفترة: ${escapeHtml(pk)}</div>
      ${periods.get(pk).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)).map(n => {
        const mine = n.authorEmail === adminUserEmail;
        const canDel = mine || adminSessionActive();
        const stu = n.type === "special" ? noteStudent(n) : null, text = n.type === "special" ? (stu ? stu.details : "") : n.details;
        return `<div class="note-row">
          <span class="note-type t-${escapeHtml(n.type)}">${escapeHtml(NOTE_TYPES[n.type] || n.type)}</span>
          <div class="note-body">${n.type === "special" ? `${stu ? `<span class="note-special"><b>${dataHtml(stu.studentName)}</b> <span dir="ltr">${dataHtml(stu.studentId)}</span></span>` : `<span class="note-special note-locked">بيانات الطالب مشفّرة</span>`}<span class="note-special">المقرر: ${dataHtml(`${n.courseName || ""} (${n.courseCode || ""})`)} · المقر: ${dataHtml(n.place || "")}</span>` : ""}${text ? escapeHtml(text).replace(/\n/g, "<br>") : (n.type === "special" ? "" : '<em>—</em>')}
            <span class="note-meta">${n.hall ? "القاعة: " + escapeHtml(n.hall) + " · " : ""}${window.UTASStats.noteEntityLabel(n) ? `<span>${dataHtml(window.UTASStats.noteEntityLabel(n))}</span> · ` : ""}أعدّه: ${dataHtml(n.authorName || n.authorEmail || "")}</span></div>
          <div class="note-actions">${mine ? `<button type="button" data-note-edit="${escapeHtml(n.id)}">تعديل</button>` : ""}${canDel ? `<button type="button" class="danger-btn" data-note-del="${escapeHtml(n.id)}">حذف</button>` : ""}</div>
        </div>`;
      }).join("")}`).join("")}</div>`;
  }).join("");
  box.querySelectorAll("[data-note-edit]").forEach(b => b.addEventListener("click", () => beginNoteEdit(b.getAttribute("data-note-edit"))));
  box.querySelectorAll("[data-note-del]").forEach(b => b.addEventListener("click", () => deleteNote(b.getAttribute("data-note-del"))));
}
function beginNoteEdit(id){
  const n = committeeNotesCache.find(x => x.id === id);
  if (!n || n.authorEmail !== adminUserEmail) return;
  editingNoteId = id;
  const dateSel = document.getElementById("noteDateSelect"), perSel = document.getElementById("notePeriodSelect");
  if (dateSel) { if (![...dateSel.options].some(o => o.value === n.date)) dateSel.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(n.date)}">${escapeHtml(formatNoteDate(n.date))}</option>`); dateSel.value = n.date; }
  fillNotePeriodOptions();
  if (perSel) { if (![...perSel.options].some(o => o.value === n.periodKey)) perSel.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(n.periodKey)}">${escapeHtml(n.periodKey)}</option>`); perSel.value = n.periodKey; }
  fillNoteHallOptions();
  const hallSel = document.getElementById("noteHallSelect");
  if (hallSel) { if (n.hall && ![...hallSel.options].some(o => o.value === n.hall)) hallSel.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(n.hall)}">${dataHtml(n.hall)}</option>`); hallSel.value = n.hall || ""; }
  document.getElementById("noteTypeSelect").value = n.type;
  document.getElementById("noteDetailsInput").value = n.details || "";
  syncNoteTypeFields();
  setNoteSpecialFields(n);
  setNoteEntityFields(n);
  if (dateSel) dateSel.disabled = true;
  if (perSel) perSel.disabled = true;
  const btn = document.getElementById("addNoteBtn");
  btn.textContent = "حفظ التعديل";
  if (!document.getElementById("cancelNoteEditBtn")) {
    btn.insertAdjacentHTML("afterend", '<button id="cancelNoteEditBtn" class="secondary-btn" type="button">إلغاء التعديل</button>');
    document.getElementById("cancelNoteEditBtn").addEventListener("click", () => { resetNoteForm(); setNoteStatus(""); });
  }
  setNoteStatus("وضع التعديل: يمكن تغيير النوع والقاعة والجهة المعنية والتفاصيل.");
  document.getElementById("noteDetailsInput").focus();
}
async function deleteNote(id){
  const n = committeeNotesCache.find(x => x.id === id);
  const col = committeeNotesCollection();
  if (!n || !col) return;
  const ok = await showConfirmModal("حذف هذا البند من ملاحظات اللجنة؟", "حذف ملاحظة", { yesText: "حذف", noText: "إلغاء" });
  if (!ok) return;
  try { await col.doc(id).delete(); if (editingNoteId === id) resetNoteForm(); setNoteStatus("تم حذف البند."); }
  catch (err) { console.error(err); setNoteStatus("تعذر حذف البند.", true); }
}

// ---------------------------------------------------------------- مقررات الأقسام
// { رمز المقرر: { n: الاسم, d: [أقسام] } } محفوظة نصًّا في settings/config، والقائمة الابتدائية من course-depts.js
let courseDeptsMemo = { src: null, map: {} };
function getCourseDepts(){
  const src = (cloudSettingsCache && typeof cloudSettingsCache.courseDeptsJson === "string" && cloudSettingsCache.courseDeptsJson) || "";
  if (courseDeptsMemo.src === src) return courseDeptsMemo.map;
  let map = null;
  if (src) { try { map = JSON.parse(src); } catch (err) { console.error(err); } }
  if (!map || typeof map !== "object" || Array.isArray(map)) map = window.UTAS_COURSE_DEPTS || {};
  courseDeptsMemo = { src, map };
  return map;
}
async function updateCourseDepts(change){
  if (!requireCloudForSharedSave()) return false;
  const map = JSON.parse(JSON.stringify(getCourseDepts())), before = cloudSettingsCache && cloudSettingsCache.courseDeptsJson;
  change(map);
  const ok = await saveCloudSettings({ courseDeptsJson: JSON.stringify(map) });
  if (!ok && cloudSettingsCache) { if (before === undefined) delete cloudSettingsCache.courseDeptsJson; else cloudSettingsCache.courseDeptsJson = before; }
  renderCourseDepts();
  return ok;
}
function putCourse(map, code, name, dept){
  const e = map[code] || (map[code] = { n: "", d: [] });
  if (name && !e.n) e.n = name;
  if (e.d.includes(dept)) return false;
  e.d.push(dept); return true;
}
const COURSE_CODE_RE = /^[A-Z]{2,8}\d{2,6}[A-Z]?$/;
// يستخرج المقررات (بلا شعب) من سطر «Course : CODE - Name» أو «Course Name :»، أو من عمودي رمز المقرر واسمه. لا يُقرأ شيء من بيانات الطلبة.
function extractCoursesFromWorkbook(wb){
  const S = window.UTASStats, found = new Map();
  const add = (c, n) => { const k = S.courseKey(c); if (!COURSE_CODE_RE.test(k)) return false; const name = sanitizeCell(n).replace(/\s+/g, " ").slice(0, 120); if (!found.get(k)) found.set(k, name); return true; };
  wb.SheetNames.forEach(sn => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: "", raw: false, blankrows: false });
    let cols = null, hit = false;
    rows.forEach(r => {
      const line = r.map(clean).filter(Boolean).join(" ");
      const m = line.match(/^(?:Course(?: Name| Code| Title)?|رمز المقرر|اسم المقرر|المقرر)\s*:\s*([A-Za-z]{2,8}[\s-]?\d{2,6}[A-Za-z]?)\s*(?:[-–:]\s*(.*))?$/i);
      if (m) { hit = add(m[1], m[2] || "") || hit; return; }
      const hs = r.map(x => clean(x).toLowerCase()), ci = hs.findIndex(h => ["رمز المقرر", "كود المقرر", "course code", "course no", "code"].includes(h));
      if (ci >= 0) { cols = { ci, ni: hs.findIndex(h => ["اسم المقرر", "course name", "course title"].includes(h)) }; return; }
      if (cols && r[cols.ci]) hit = add(r[cols.ci], cols.ni >= 0 ? r[cols.ni] : "") || hit;
    });
    if (!hit) { const m = clean(sn).match(/^([A-Za-z]{2,8}\s?\d{3,6}[A-Za-z]?)\s*(?:[-_( ]|$)/); if (m) add(m[1], ""); }
  });
  return found;
}
function setCourseDeptStatus(t, isError){ const el = document.getElementById("cdStatus"); if (el) { el.textContent = t || ""; el.style.color = isError ? "#B42318" : ""; } }
async function importCourseDeptFiles(){
  const input = document.getElementById("cdFiles"), files = [...(input?.files || [])], dept = document.getElementById("cdDept")?.value || "";
  if (!files.length) return;
  const S = window.UTASStats, all = new Map(), bad = [];
  for (const f of files) {
    try {
      if (validateExcelFile(f) || await excelContentProblem(f)) { bad.push(f.name); continue; }
      const got = extractCoursesFromWorkbook(XLSX.read(new Uint8Array(await f.arrayBuffer()), { ...XLSX_SAFE_READ_OPTS, sheetRows: 0 }));
      if (!got.size) bad.push(f.name); got.forEach((n, c) => { if (!all.get(c)) all.set(c, n); });
    } catch (err) { console.error(err); bad.push(f.name); }
  }
  input.value = "";
  if (bad.length) return setCourseDeptStatus(`لم أجد مقررات في: ${bad.join("، ")}`, true);
  const fresh = [...all.keys()].filter(c => !S.courseDeptKeys(getCourseDepts(), c).includes(dept));
  if (!fresh.length) return setCourseDeptStatus(`كل المقررات (${all.size}) مدرجة في القسم من قبل.`);
  if (!await showConfirmModal(`إضافة ${fresh.length} مقررًا إلى قسم «${S.DEPTS[dept]}»؟ (${fresh.slice(0, 8).join("، ")}${fresh.length > 8 ? "…" : ""})`, "مقررات الأقسام", { yesText: "إضافة", noText: "إلغاء" })) return;
  if (await updateCourseDepts(map => fresh.forEach(c => putCourse(map, c, all.get(c), dept)))) { setCourseDeptStatus(`تمت إضافة ${fresh.length} مقررًا.`); logAdminOperation("مقررات الأقسام", `إضافة ${fresh.length} مقررًا إلى ${S.DEPTS[dept]}`); }
}
async function addCourseToDept(){
  const S = window.UTASStats, dept = document.getElementById("cdDept").value, codeEl = document.getElementById("cdCode"), nameEl = document.getElementById("cdName");
  const code = S.courseKey(sanitizeCell(codeEl.value)), exam = getAllNormalizedExams().find(e => S.courseKey(e.courseCode) === code), name = sanitizeCell(nameEl.value) || (exam && exam.courseName) || "";
  if (!COURSE_CODE_RE.test(code)) { codeEl.focus(); return setCourseDeptStatus("اكتب رمز المقرر صحيحًا، مثل EDMA1101.", true); }
  if (S.courseDeptKeys(getCourseDepts(), code).includes(dept)) return setCourseDeptStatus("المقرر مدرج في القسم من قبل.", true);
  if (await updateCourseDepts(map => { putCourse(map, code, name, dept); })) { codeEl.value = nameEl.value = ""; setCourseDeptStatus(`تمت إضافة ${code}.`); logAdminOperation("مقررات الأقسام", `إضافة ${code} إلى ${S.DEPTS[dept]}`); }
}
async function removeCourseFromDept(code, dept){
  const S = window.UTASStats;
  if (!await showConfirmModal(`إزالة ${code} من قسم «${S.DEPTS[dept]}»؟`, "مقررات الأقسام", { yesText: "إزالة", noText: "إلغاء" })) return;
  if (await updateCourseDepts(map => { const e = map[code]; if (!e) return; e.d = e.d.filter(d => d !== dept); if (!e.d.length) delete map[code]; })) { setCourseDeptStatus(`تمت إزالة ${code}.`); logAdminOperation("مقررات الأقسام", `إزالة ${code} من ${S.DEPTS[dept]}`); }
}
async function assignCheckedCourses(){
  const S = window.UTASStats, dept = document.getElementById("cdDept").value, codes = [...document.querySelectorAll("#cdUnassigned input:checked")].map(x => x.value);
  if (!codes.length) return setCourseDeptStatus("حدد مقررًا واحدًا على الأقل.", true);
  const names = new Map(getAllNormalizedExams().map(e => [S.courseKey(e.courseCode), e.courseName]));
  if (await updateCourseDepts(map => codes.forEach(c => putCourse(map, c, names.get(c) || "", dept)))) { setCourseDeptStatus(`تمت إضافة ${codes.length} مقررًا.`); logAdminOperation("مقررات الأقسام", `إضافة ${codes.join("، ")} إلى ${S.DEPTS[dept]}`); }
}
function renderCourseDepts(){
  const sel = document.getElementById("cdDept"), list = document.getElementById("cdList"), un = document.getElementById("cdUnassigned"), S = window.UTASStats;
  if (!sel || !list || !un || !S) return;
  if (!sel.options.length) sel.innerHTML = Object.entries(S.DEPTS).map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join("");
  const map = getCourseDepts(), dept = sel.value, exams = new Map();
  getAllNormalizedExams().forEach(e => { const k = S.courseKey(e.courseCode); if (k && !exams.has(k)) exams.set(k, e.courseName); });
  const none = [...exams].filter(([c]) => !S.courseDeptKeys(map, c).length).sort((a, b) => a[0].localeCompare(b[0]));
  const picked = new Set([...un.querySelectorAll("input:checked")].map(x => x.value));
  un.innerHTML = none.length ? `<h3 class="cd-title">مقررات في جدول الامتحانات بلا قسم (${none.length})</h3><div class="cd-chips">${none.map(([c, n]) => `<label class="check-chip"><input type="checkbox" value="${escapeHtml(c)}"${picked.has(c) ? " checked" : ""}><span><bdi dir="ltr">${dataHtml(c)}</bdi> ${dataHtml(n)}</span></label>`).join("")}</div><div class="actions-row"><button type="button" class="secondary-btn" data-cd-all>تحديد الكل</button><button type="button" class="primary-btn" data-cd-assign>إضافة المحدد إلى القسم</button></div>` : "";
  const mine = Object.keys(map).filter(c => (map[c].d || []).includes(dept)).sort();
  list.innerHTML = `<h3 class="cd-title">مقررات القسم (${mine.length})، لها امتحان في الجدول: ${mine.filter(c => exams.has(c)).length}</h3>` + (mine.length ? `<div class="support-hall-table-wrap cd-table"><table class="support-hall-table"><thead><tr><th>رمز المقرر</th><th>اسم المقرر</th><th>الامتحان</th><th></th></tr></thead><tbody>${mine.map(c => `<tr><td><bdi dir="ltr">${dataHtml(c)}</bdi></td><td>${dataHtml(map[c].n || exams.get(c) || "—")}</td><td>${exams.has(c) ? "✓" : "—"}</td><td><button type="button" class="danger-btn" data-cd-del="${escapeHtml(c)}">إزالة</button></td></tr>`).join("")}</tbody></table></div>` : "");
}
function initCourseDepts(){
  const card = document.getElementById("courseDeptCard"); if (!card) return;
  renderCourseDepts();
  document.getElementById("cdDept").addEventListener("change", () => { setCourseDeptStatus(""); renderCourseDepts(); });
  document.getElementById("cdFiles").addEventListener("change", importCourseDeptFiles);
  document.getElementById("cdAddBtn").addEventListener("click", addCourseToDept);
  card.addEventListener("click", e => {
    const del = e.target.closest("[data-cd-del]");
    if (del) removeCourseFromDept(del.getAttribute("data-cd-del"), document.getElementById("cdDept").value);
    else if (e.target.closest("[data-cd-assign]")) assignCheckedCourses();
    else if (e.target.closest("[data-cd-all]")) card.querySelectorAll("#cdUnassigned input").forEach(x => { x.checked = true; });
  });
}

function getEditableRows(){
  const rawRows = getStoredExams();
  return rawRows.map((row, index) => ({ index, row, exam: normalizeExam(row) })).filter(x => x.exam.hall && x.exam.date);
}
function initEditTools(){
  const dateSel = document.getElementById("editDateSelect");
  const hallSel = document.getElementById("editHallSelect");
  const saveBtn = document.getElementById("saveEditsBtn");
  if (!dateSel || !hallSel || !saveBtn) return;
  populateEditDates();
  dateSel.addEventListener("change", () => { populateEditHalls(); renderEditRows(); });
  hallSel.addEventListener("change", renderEditRows);
  saveBtn.addEventListener("click", saveEditedRows);
}
function populateEditDates(){
  const dateSel = document.getElementById("editDateSelect");
  if (!dateSel) return;
  const hallSel = document.getElementById("editHallSelect");
  const keepDate = dateSel.value, keepHall = hallSel ? hallSel.value : "";   // تحديث سحابي لا يمسح اختيار المستخدم
  const dates = unique(getEditableRows().map(x => x.exam.date)).sort();
  dateSel.innerHTML = `<option value="">اختر التاريخ</option>` + dates.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  if (keepDate && dates.includes(keepDate)) dateSel.value = keepDate;
  populateEditHalls();
  renderCourseDepts();   // الجدول أو الإعدادات تغيّرت
  if (hallSel && keepHall && dateSel.value === keepDate && [...hallSel.options].some(o => o.value === keepHall)) hallSel.value = keepHall;
}
function populateEditHalls(){
  const dateSel = document.getElementById("editDateSelect");
  const hallSel = document.getElementById("editHallSelect");
  if (!dateSel || !hallSel) return;
  const date = dateSel.value;
  const halls = unique(getEditableRows().filter(x => !date || x.exam.date === date).map(x => x.exam.hall)).sort((a,b)=>a.localeCompare(b,"ar"));
  hallSel.innerHTML = `<option value="">اختر القاعة</option>` + halls.map(h => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join("");
}
function renderEditRows(){
  const container = document.getElementById("editRows");
  const status = document.getElementById("editStatus");
  const date = document.getElementById("editDateSelect")?.value || "";
  const hall = document.getElementById("editHallSelect")?.value || "";
  if (!container) return;
  if (!date || !hall) {
    container.innerHTML = "";
    if (status) status.textContent = "اختر التاريخ والقاعة لعرض السجلات القابلة للتعديل.";
    return;
  }
  const rows = getEditableRows().filter(x => x.exam.date === date && x.exam.hall === hall);
  if (!rows.length) {
    container.innerHTML = "";
    if (status) status.textContent = "لا توجد سجلات مطابقة.";
    return;
  }
  container.innerHTML = rows.map((x, n) => `
    <article class="edit-row-card" data-index="${x.index}">
      <div class="edit-row-title"><span>سجل ${n + 1}</span><button type="button" class="danger-btn" data-exam-del>حذف الامتحان</button></div>
      <div class="edit-row-grid">
        <label>رمز المقرر<input data-field="رمز المقرر" value="${escapeHtml(x.exam.courseCode)}"></label>
        <label>اسم المقرر<input data-field="اسم المقرر" value="${escapeHtml(x.exam.courseName)}"></label>
        <label>الشعبة<input data-field="__section" value="${escapeHtml(x.exam.section)}"></label>
        <label>عدد الطلاب<input data-field="__students" value="${escapeHtml(x.exam.students)}"></label>
        <label>القاعة<input data-field="القاعة" value="${escapeHtml(x.exam.hall)}"></label>
        <label>التاريخ<input type="date" data-field="التاريخ" value="${escapeHtml(/^\d{4}-\d{2}-\d{2}$/.test(x.exam.date) ? x.exam.date : '')}" data-orig="${escapeHtml(x.exam.date)}"></label>
        <label>الفترة<input data-field="الفترة" dir="ltr" value="${escapeHtml(x.exam.periodRaw)}"></label>
        <label>اليوم<input data-field="اليوم" value="${escapeHtml(x.exam.day)}"></label>
      </div>
    </article>`).join("");
  [...container.querySelectorAll(".edit-row-card")].forEach((card, i) => {
    card.examRowJson = JSON.stringify(rows[i].row);   // بصمة السجل: تمنع حذف/حفظ سجل آخر إن تغيّر ترتيب الجدول من جهاز ثانٍ
    card.querySelector("[data-exam-del]").addEventListener("click", () => deleteExamRow(card));
  });
  if (status) status.textContent = `تم عرض ${toArabicDigits(rows.length)} سجل للتعديل.`;
}
function findExamRowIndex(rows, card){
  const i = Number(card.dataset.index), sig = card.examRowJson;
  return JSON.stringify(rows[i]) === sig ? i : rows.findIndex(r => JSON.stringify(r) === sig);
}
const EXAM_ROW_CHANGED = "تغيّر هذا السجل من جهاز آخر، فأُعيد عرض السجلات. راجعها ثم أعد المحاولة.";
function reloadChangedExamRows(){
  renderEditRows();
  const status = document.getElementById("editStatus"); if (status) status.textContent = EXAM_ROW_CHANGED;
}
async function deleteExamRow(card){
  if (!requireCloudForSharedSave()) return;
  const status = document.getElementById("editStatus");
  let rows = getStoredExams(), i = findExamRowIndex(rows, card);
  if (i < 0) return reloadChangedExamRows();
  const e = normalizeExam(rows[i]);
  const ok = await showConfirmModal(`حذف امتحان «${e.courseName || e.courseCode}» (${e.courseCode}) شعبة ${e.section || "—"}، يوم ${e.date.split("-").reverse().join("/")} الفترة ${e.periodRaw || "—"}، القاعة ${e.hall}؟ لا يمكن التراجع.`, "حذف امتحان", { yesText: "حذف", noText: "إلغاء", danger: true });
  if (!ok) return;
  rows = getStoredExams(); i = findExamRowIndex(rows, card);   // قد يتغيّر الجدول أثناء انتظار التأكيد
  if (i < 0) return reloadChangedExamRows();
  const before = JSON.stringify(rows);
  const btns = [...document.querySelectorAll("#editRows [data-exam-del], #saveEditsBtn")];
  btns.forEach(b => { b.disabled = true; });
  const saved = await saveExams(rows.filter((_, k) => k !== i));
  btns.forEach(b => { b.disabled = false; });
  if (!saved) {
    // لم يُقبل الحذف في السحابة: أعد النسخة المحلية ما لم تصل نسخة أحدث
    if (getStoredExams().length === rows.length - 1) { localStorage.setItem(STORE_KEYS.exams, before); localStorage.setItem(STORE_KEYS.examsMirror, before); refreshAllExams(); }
    if (status) status.textContent = "لم يُحذف الامتحان.";
    return;
  }
  logAdminOperation("حذف امتحان", `${e.courseCode} - ${e.courseName} / شعبة ${e.section} / ${e.date} / ${e.periodRaw} / ${e.hall}`);
  refreshAllExams(); populateHalls(); updateStats("تم حذف الامتحان."); updateSupportStats();
  populateEditDates();
  card.remove();   // تبقى بقية السجلات كما هي حتى لا تضيع تعديلات لم تُحفظ بعد
  const left = [...document.querySelectorAll("#editRows .edit-row-card")];
  left.forEach((c, n) => { c.querySelector(".edit-row-title span").textContent = `سجل ${n + 1}`; });
  if (!left.length) renderEditRows();
  if (status) status.textContent = "تم حذف الامتحان.";
}
async function saveEditedRows(){
  const cards = [...document.querySelectorAll(".edit-row-card")];
  if (!cards.length) return alert("لا توجد سجلات معروضة للحفظ.");
  if (!requireCloudForSharedSave()) return;
  const rows = getStoredExams();
  const targets = cards.map(card => findExamRowIndex(rows, card));
  if (targets.some(i => i < 0)) return reloadChangedExamRows();
  cards.forEach((card, n) => {
    const idx = targets[n];
    card.querySelectorAll("input[data-field]").forEach(input => {
      const field = input.dataset.field;
      let value = clean(input.value);
      if (field === "التاريخ" && !value) value = clean(input.dataset.orig || "") || clean(rows[idx][field]);   // التاريخ إلزامي: الحقل الفارغ لا يمسح التاريخ
      if (field === "__section") setSectionValue(rows[idx], value);
      else if (field === "__students") setStudentsValue(rows[idx], value);
      else rows[idx][field] = value;
    });
  });
  const previousDate = document.getElementById("editDateSelect")?.value || "";
  const previousHall = document.getElementById("editHallSelect")?.value || "";
  const savedToCloud = await saveExams(rows);
  if (!savedToCloud) return;
  refreshAllExams();
  populateHalls();
  updateStats("تم حفظ التعديلات في مصدر البيانات الأساسي. ستظهر في صفحة العرض مباشرة إذا كانت ضمن تاريخ ووقت الاختبار.");
  populateEditDates();
  const dateSel = document.getElementById("editDateSelect");
  const hallSel = document.getElementById("editHallSelect");
  if (dateSel && [...dateSel.options].some(o => o.value === previousDate)) dateSel.value = previousDate;
  populateEditHalls();
  if (hallSel && [...hallSel.options].some(o => o.value === previousHall)) hallSel.value = previousHall;
  renderEditRows();
  const savedCount = getStoredExams().length;
  document.getElementById("editStatus").textContent = `تم حفظ التعديلات بنجاح في مصدر البيانات المشترك. عدد السجلات المحفوظة: ${toArabicDigits(savedCount)}. افتح صفحة العرض أو حدّثها لرؤية القاعات المطابقة للتاريخ والوقت.`;
  logAdminOperation("حفظ تعديلات بيانات الامتحانات", `${cards.length} سجل`);
}

function sanitizeCell(v){
  // إزالة محارف التحكم ومحارف تجاوز الاتجاه (bidi override) التي تُستعمل في خداع العرض.
  return clean(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "").slice(0, MAX_CELL_LENGTH);
}
function validateExcelFile(file){
  if (!file) return "لم يتم اختيار ملف.";
  const name = String(file.name || "").toLowerCase();
  if (!(name.endsWith(".xlsx") || name.endsWith(".xls"))) return "يرجى اختيار ملف Excel بصيغة xlsx أو xls فقط.";
  if (file.size === 0) return "الملف فارغ.";
  if (file.size > MAX_EXCEL_BYTES) return `حجم الملف كبير (${(file.size/1048576).toFixed(1)} م.ب)؛ الحد الأقصى ${MAX_EXCEL_BYTES/1048576} م.ب.`;
  return "";
}
// المحتوى لا الاسم: xlsx ملف مضغوط (PK)، وxls القديم (D0CF11E0)، أو جدول نصي/HTML كما تصدّره بعض الأنظمة الجامعية. غير ذلك (PDF، صورة، برنامج) يُرفض.
async function excelContentProblem(file){
  try {
    const b = new Uint8Array(await file.slice(0, 512).arrayBuffer()), is = (...x) => x.every((v, i) => b[i] === v);
    if (is(0x50, 0x4B, 0x03, 0x04) || is(0xD0, 0xCF, 0x11, 0xE0)) return "";
    const text = is(0xFF, 0xFE) || is(0xFE, 0xFF) || !b.some(c => c === 0 || (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12));
    if (text && !is(0x25, 0x50, 0x44, 0x46)) return "";
  } catch { return "تعذر قراءة الملف."; }
  return "محتوى الملف ليس ملف Excel.";
}
// خيارات قراءة آمنة: بلا صيغ ولا HTML ولا أنماط ولا ماكرو، وبسقف للصفوف.
const XLSX_SAFE_READ_OPTS = { type:"array", cellDates:false, cellFormula:false, cellHTML:false, cellStyles:false, cellNF:false, sheetStubs:false, bookVBA:false, WTF:false, sheetRows: MAX_EXCEL_ROWS + 60 };

async function parseExcelEventFile(file, callback){
  const problem = validateExcelFile(file) || await excelContentProblem(file);
  if (problem) { alert(problem); return; }
  const reader = new FileReader();
  reader.onerror = () => alert("تعذر قراءة الملف.");
  reader.onload = event => {
    try {
      const data = new Uint8Array(event.target.result);
      const wb = XLSX.read(data, XLSX_SAFE_READ_OPTS);
      if (!wb.SheetNames.length) return alert("الملف لا يحتوي على أوراق.");
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { header:1, defval:"", raw:false, blankrows:false });
      // نسخة بقيم خام: خلايا التاريخ في Excel أرقام تسلسلية، ونصّها المنسّق قد يكون «12/21/26» (شهر/يوم) أو «21-Dec-26» فيُساء فهمه.
      const rawValues = XLSX.utils.sheet_to_json(sheet, { header:1, defval:"", raw:true, blankrows:false });
      const headerRowIndex = raw.findIndex(row => Array.isArray(row) && row.map(clean).includes("رمز المقرر") && row.map(clean).includes("القاعة"));
      if (headerRowIndex < 0) return alert("لم يتم العثور على صف العناوين المطلوب (رمز المقرر، القاعة، ...).");
      const headers = raw[headerRowIndex].map(clean);
      const colIndex = {};
      EXAM_COLUMNS.forEach(c => { colIndex[c] = headers.indexOf(c); });
      let overLimit = 0;
      const rows = [];
      const dateCol = colIndex["التاريخ"];
      const sameShape = rawValues.length === raw.length;
      for (let ri = headerRowIndex + 1; ri < raw.length; ri++) {
        const r = raw[ri];
        if (!Array.isArray(r) || !r.some(cell => clean(cell))) continue;
        if (rows.length >= MAX_EXCEL_ROWS) { overLimit++; continue; }
        // نحتفظ بالأعمدة المعروفة فقط (لا نمرّر أي أعمدة أو أسماء حقول عشوائية إلى قاعدة البيانات).
        const obj = {};
        EXAM_COLUMNS.forEach(c => { obj[c] = colIndex[c] >= 0 ? sanitizeCell(r[colIndex[c]]) : ""; });
        if (sameShape && dateCol >= 0) {
          const nv = rawValues[ri] && rawValues[ri][dateCol];
          if (typeof nv === "number") { const iso = isoFromExcelSerial(nv); if (iso) obj["التاريخ"] = iso; }
        }
        rows.push(obj);
      }
      callback(rows, { overLimit, missingColumns: EXAM_COLUMNS.filter(c => colIndex[c] < 0) });
    } catch (e) {
      console.error(e);
      alert("تعذر قراءة ملف Excel. تأكد أنه ملف سليم وغير تالف.");
    }
  };
  reader.readAsArrayBuffer(file);
}
function handleExcelUpload(e){
  const file = e.target.files[0]; if(!file) return;
  pendingExcelRows = null;
  parseExcelEventFile(file, (rows, meta) => {
    pendingExcelRows = rows;
    pendingExcelFileName = String(file.name || "ملف Excel").slice(0, 120);
    const exams = rows.map(normalizeExam).filter(x => x.hall && x.date && x.period);
    const invalid = rows.length - exams.length;
    const summary = document.getElementById("pendingFileSummary");
    if (summary) {
      let text = `تم اختيار الملف: ${pendingExcelFileName} — يحتوي على ${toArabicDigits(rows.length)} صف، ${toArabicDigits(unique(exams.map(e=>e.hall)).length)} قاعة، ${toArabicDigits(uniqueExamGroups(exams).length)} مقرر. اضغط «استبدال البيانات الحالية» لاعتماده.`;
      if (invalid > 0) text += ` ⚠ ${toArabicDigits(invalid)} صفًا غير مكتمل (قاعة أو تاريخ أو فترة غير صالحة) ولن يظهر في الجدول.`;
      if (meta && meta.overLimit) text += ` ⚠ تم تجاهل ${toArabicDigits(meta.overLimit)} صفًا لتجاوز الحد الأقصى (${toArabicDigits(MAX_EXCEL_ROWS)}).`;
      if (meta && meta.missingColumns && meta.missingColumns.length) text += ` ⚠ أعمدة غير موجودة: ${meta.missingColumns.join("، ")}.`;
      summary.textContent = text;
    }
  });
}
async function replaceCurrentData(){
  if (!pendingExcelRows) return alert("يرجى اختيار ملف Excel جديد أولًا.");
  const ok = await showConfirmModal("سيتم استبدال جميع البيانات الحالية بالملف الجديد. هل تريد المتابعة؟", "استبدال بيانات الامتحانات");
  if (!ok) return;
  if (!requireCloudForSharedSave()) return;
  const savedToCloud = await saveExamsWithMeta(pendingExcelRows, pendingExcelFileName);
  logAdminOperation("استبدال ملف الامتحانات", pendingExcelFileName);
  if (!savedToCloud) return;
  pendingExcelRows = null;
  pendingExcelFileName = "";
  const input = document.getElementById("excelFile");
  if (input) input.value = "";
  const summary = document.getElementById("pendingFileSummary");
  if (summary) summary.textContent = "تم استبدال البيانات الحالية بنجاح.";
  refreshAllExams();
  populateHalls();
  populateEditDates();
  updateDataFileInfo();
  updateStats("تم استبدال بيانات الامتحانات بنجاح.");
}
function setStat(id, value){
  const el = document.getElementById(id);
  if (el) el.textContent = toArabicDigits(value);
}
function getExamTiming(exam){
  if (!exam || !exam.period || !exam.date) return null;
  const start = combineDateTime(exam.date, exam.period.startMinutes);
  const end = combineDateTime(exam.date, exam.period.endMinutes);
  return { start, end };
}
function sumStudents(exams){
  return exams.reduce((sum, e) => sum + (Number(e.students) || 0), 0);
}
function examGroupKey(e){
  return [e.date, e.periodRaw || `${e.period?.startMinutes}-${e.period?.endMinutes}`, e.hall, e.courseCode, e.courseName].join("|");
}
function uniqueExamGroups(exams){
  const map = new Map();
  exams.forEach(e => {
    const key = examGroupKey(e);
    if (!map.has(key)) map.set(key, e);
  });
  return [...map.values()];
}
function courseIdentity(e){
  const code = clean(e.courseCode || e["رمز المقرر"] || "");
  if (code) return code.toUpperCase();
  return clean(e.courseName || e["اسم المقرر"] || "").toUpperCase();
}
function uniqueCourseCount(exams){
  return new Set(exams.map(courseIdentity).filter(Boolean)).size;
}

function updateStats(message=""){
  updateDataFileInfo();
  if (noteFormReady && sessionCanReadNotes()) fillNoteDateOptions();
  if (window.UTASStatsUI) window.UTASStatsUI.onDataChanged(message);
}

// شاشة متابعة الاستدعاءات لا تنام طوال يوم الامتحان: من قبل أول فترة اليوم إلى ما بعد آخر فترة، شاملًا الفواصل بين الفترات.
// قفلها مستقل عن قفل مؤقت القاعة حتى لا يحرّره المؤقت.
const SUPPORT_WAKE_BEFORE_MS = 2 * 60 * 60 * 1000;
const SUPPORT_WAKE_AFTER_MS = 30 * 60 * 1000;
let supportWakeLock = null;
let supportWakePending = false;
function supportWakeWanted(){
  if (location.hash !== "#support" || !supportSessionActive()) return false;
  refreshAllExams();
  const now = new Date(), day = now.toDateString();
  let first = Infinity, last = -Infinity;
  allExams.forEach(e => {
    const t = getExamTiming(e);
    if (!t || t.start.toDateString() !== day) return;
    first = Math.min(first, t.start.getTime());
    last = Math.max(last, t.end.getTime());
  });
  return now.getTime() >= first - SUPPORT_WAKE_BEFORE_MS && now.getTime() <= last + SUPPORT_WAKE_AFTER_MS;
}
function releaseSupportWakeLock(){
  const lock = supportWakeLock;
  supportWakeLock = null;
  if (lock) lock.release().catch(() => {});
}
function paintSupportWakeWarning(show){ document.getElementById("supportWakeWarning")?.classList.toggle("hidden", !show); }
async function updateSupportWakeLock(){
  if (!supportWakeWanted()) { releaseSupportWakeLock(); paintSupportWakeWarning(false); return; }
  if (supportWakeLock || supportWakePending || document.visibilityState !== "visible") return;
  if (!("wakeLock" in navigator)) { paintSupportWakeWarning(true); return; }
  supportWakePending = true;
  try {
    const lock = await navigator.wakeLock.request("screen");
    supportWakeLock = lock;
    lock.addEventListener("release", () => { if (supportWakeLock === lock) supportWakeLock = null; });   // يُعاد طلبه عند العودة للصفحة أو في الفحص الدوري
    paintSupportWakeWarning(false);
    if (!supportWakeWanted()) releaseSupportWakeLock();      // غادر الصفحة أثناء الطلب
  } catch (err) {
    console.warn("Support wake lock unavailable", err);
    paintSupportWakeWarning(document.visibilityState === "visible");
  } finally { supportWakePending = false; }
}
function startSupportWakeMode(){
  updateSupportWakeLock();
  if (supportWakeInterval) clearInterval(supportWakeInterval);
  supportWakeInterval = setInterval(() => { updateSupportWakeLock(); repaintSupportHalls(); }, 10000);
}
function stopSupportWakeMode(){
  if (supportWakeInterval) clearInterval(supportWakeInterval);
  supportWakeInterval = null;
  releaseSupportWakeLock();
  paintSupportWakeWarning(false);
}
["visibilitychange", "fullscreenchange", "pointerdown"].forEach(ev => document.addEventListener(ev, () => { if (supportWakeInterval) updateSupportWakeLock(); }, { passive: true }));

function showAppPage(){
  const isAdmin = location.hash === "#admin";
  const isSupport = location.hash === "#support";
  document.body.classList.toggle("admin-mode", isAdmin || isSupport);
  document.body.classList.toggle("display-mode", !isAdmin && !isSupport);
  const display = document.getElementById("displayPage");
  const admin = document.getElementById("adminPage");
  const support = document.getElementById("supportPage");
  if (display) display.classList.toggle("hidden", isAdmin || isSupport);
  if (admin) admin.classList.toggle("hidden", !isAdmin);
  if (support) support.classList.toggle("hidden", !isSupport);
  updateTopDate();
  updateCopyright();
  if (!isAdmin && !isSupport) adminLogout();      // مغادرة الإعدادات = تسجيل خروج المسؤول
  if (!isSupport) { detachSupportRequestsListener(); detachAttendanceReportsListener(); detachHallMessagesListener(); stopSupportWakeMode(); }
  if (!isAdmin && !isSupport) {
    refreshAllExams();
    if (currentHall) renderHall(currentHall);
    else populateHalls();
  } else if (isSupport) {
    if (cloudAuthReady && !authInitialResolved) return;        // انتظر استعادة الجلسة ثم أعد الاستدعاء
    if (!supportSessionActive()) { setSupportLoginOpen(true); location.hash = "admin"; return; }   // انتهت جلسة الشاشة: يُفتح مدخلها مباشرة
    updateSupportStats();
    attachSupportRequestsListener();
    attachAttendanceReportsListener();
    attachHallMessagesListener();
    startSupportWakeMode();
  } else {
    applyAdminPanelVisibility();
    populateEditDates();
  }
}

// واجهة محدودة تُسلَّم لوحدة الإحصائيات والتقارير (بدلًا من الاعتماد على متغيرات عامة).
window.UTASApp = {
  getExams: () => getAllNormalizedExams(),
  getCourseDepts: () => getCourseDepts(),
  getAttendanceReports: async () => { const c = attendanceReportsCollection(); if (!c) return []; const snap = await c.get(); return snap.docs.map(d => ({ id:d.id, ...(d.data() || {}) })); },
  getSupportRequests: async () => { const c = supportRequestsCollection(); if (!c) return []; const snap = await c.get(); return snap.docs.map(d => ({ id:d.id, ...(d.data() || {}) })); },
  getTerm: () => getDisplayTerm(),
  getSetting: key => getReportSetting(key),
  getAttendanceMinutes: () => getAttendanceTimeMinutes(),
  getLastUpdateText: () => getLastUpdateText(),
  getLastUpdateMs: () => Number(localStorage.getItem("finalExamTimer.exams.updatedAt") || localStorage.getItem("examTimerData.updatedAt") || 0) || 0,
  getAdminEmail: () => adminUserEmail,
  getAdminName: () => adminName,
  getAdminRole: () => adminRole,
  getAdminRoleLabel: () => roleLabelOf(adminRole, adminTitle),
  isAdmin: () => sessionCanViewStats(),          // يحقّ له الاطلاع على الإحصائيات والتقارير (مدير/نائب/رئيس/عميد)
  canManage: () => adminSessionActive(),
  can: key => can(key),
  getCommitteeNotes: async () => {
    const c = committeeNotesCollection();
    if (!c || !staffSessionActive() || !can("notesRead")) return [];
    try {
      const snap = await c.get();
      const notes = snap.docs.map(d => ({ id: d.id, ...(d.data() || {}) }));
      await decryptNotes(notes);
      return notesForReports(notes);
    } catch (err) { console.error(err); return []; }
  },
  studentLock: () => studentLockState(),
  toggleStudentLock: () => toggleStudentLock(),
  noteTypeLabel: t => NOTE_TYPES[t] || String(t || ""),
  noteTypes: () => ({ ...NOTE_TYPES }),
  touch: () => resetAdminInactivity(),
  sectionKey: e => sectionExamKey(e),
  sectionTypeLabel: s => getSectionTypeLabel(s),
  periodKey: e => periodKeyForExam(e),
  escapeHtml,
  toWesternDigits: toArabicDigits,
  log: (a, d) => logAdminOperation(a, d),
  toast: (m, ms) => showAppToast(m, ms)
};

window.addEventListener("beforeunload", () => { try { if (currentHallLockId && navigator.sendBeacon) { /* best effort only */ } } catch {} releaseCurrentHallLock(); });

document.addEventListener("DOMContentLoaded", () => {
  initCloudSync();
  attachAdminActivityWatchers();
  initDisplay();
  initAdmin();
  initSupportPage();
  if (window.UTASStatsUI) window.UTASStatsUI.init(window.UTASApp);
  if (window.UTASI18N) window.UTASI18N.onChange(() => {
    try { updateTopDate(); } catch (e) { console.error(e); }
    try { updateDataFileInfo(); } catch (e) { /* ignore */ }
    try { updateTimer(); } catch (e) { /* ignore */ }
    try { if (typeof renderPermMatrix === "function" && document.getElementById("permMatrix")) renderPermMatrix(); } catch (e) { /* ignore */ }
  });
  showAppPage();
  window.addEventListener("hashchange", showAppPage);
});
