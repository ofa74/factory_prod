/* شاشات المدير: «المستخدمين» و«سجل التعديلات» — تظهر لمدير البرنامج فقط */
(async () => {
  "use strict";
  while (!window.platform) await new Promise((r) => setTimeout(r, 60));
  const me = await window.platform.me();
  if (!me || me.role !== "admin" || !window.platform.admin) return;
  const A = window.platform.admin;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (n) => Number(n || 0).toLocaleString("ar-EG");
  const when = (t) => new Date(t).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
  const q = (s, r = document) => r.querySelector(s);
  const ROLES = { admin: "مدير البرنامج", approver: "رئيس قسم (اعتماد)", inspector: "مهندس فحص", viewer: "اطلاع فقط" };
  const roleOpts = (v) => Object.entries(ROLES).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join("");
  const svg = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>'),
    audit: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  };

  /* ---------- روابط التنقل ---------- */
  const side = q("#adminNav");
  side.hidden = false;
  side.insertAdjacentHTML(
    "beforeend",
    `<a href="#users" data-v="users">${IC.users}<span class="lb">المستخدمين</span></a>
     <a href="#audit" data-v="audit">${IC.audit}<span class="lb">سجل التعديلات</span></a>`,
  );
  /* ---------- الشاشات ---------- */
  q(".main").insertAdjacentHTML(
    "beforeend",
    `<section class="view band" id="v_users">
  <div class="sec-h"><p>كل من يستخدم البرنامج يجب تسجيله هنا ببريده الإلكتروني مع الصلاحية المناسبة.</p></div>
  <div class="cardp">
    <h3>إضافة مستخدم</h3>
    <form id="uAdd" class="addu">
      <label>البريد الإلكتروني<input class="inp" id="uEm" type="email" required dir="ltr" placeholder="name@company.com"></label>
      <label>الاسم<input class="inp" id="uNm" placeholder="الاسم الذي سيظهر في النماذج"></label>
      <label>الصلاحية<select class="inp" id="uRl">${roleOpts("inspector")}</select></label>
      ${A.needsPassword ? `<label>${A.passwordOptional ? "كلمة المرور (اتركها فارغة إن كان سيدخل بحساب Google)" : "كلمة المرور"}<input class="inp" id="uPw" type="text" minlength="6"${A.passwordOptional ? "" : " required"} autocomplete="off" dir="ltr"></label>` : ""}
      <button class="btn" type="submit">إضافة</button>
    </form>
    <p id="uMsg" class="mut" role="status" style="margin:8px 0 0;min-height:1.4em"></p>
    <p class="mut" style="margin:0;font-size:13.5px">يعتمد رئيس القسم النماذج ويعدّل القوائم. يسجّل مهندس الفحص النماذج ويرسلها للاعتماد. صلاحية «اطلاع فقط» للعرض دون تعديل.</p>
  </div>
  <div class="scroll" style="margin-bottom:16px"><table class="tb stack" id="uTb"></table></div>
  <div class="cardp">
    <h3>النسخة الاحتياطية</h3>
    <p class="mut" style="margin:0 0 12px">ملف واحد يضم جميع النماذج وحالات عدم المطابقة والاعتمادات والقوائم والمستخدمين. نزّله مرة شهريًا على الأقل واحفظه على OneDrive أو Google Drive.</p>
    <button class="btn sec" id="uExp" type="button">تنزيل نسخة احتياطية</button>
  </div>
  <div class="cardp" id="uUseBox">
    <h3>استهلاك المساعد الذكي</h3>
    <div id="uUse" class="mut">…</div>
  </div>
</section>
<section class="view band" id="v_audit">
  <div class="sec-h">
    <div><p>كل إضافة أو تعديل أو حذف في البرنامج، ومن أجراه ومتى. لا يمكن لأحد تعديل هذا السجل أو حذفه.</p></div>
    <div class="row"><button class="sb" id="aRef" type="button">تحديث</button><button class="sb" id="aCsv" type="button">تصدير Excel (CSV)</button></div>
  </div>
  <div class="tools" style="padding:0 0 12px;border:0">
    <div class="srch"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 13l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input id="aQ" type="search" placeholder="ابحث بالكود أو اسم المستخدم أو البريد الإلكتروني…" aria-label="بحث في السجل"></div>
    <div class="fl">
      <select id="aCol" aria-label="القسم"><option value="">كل الأقسام</option><option value="records">النماذج</option><option value="ncs">عدم المطابقة</option><option value="approvals">الاعتمادات</option><option value="settings">القوائم</option><option value="users">المستخدمين</option></select>
      <select id="aAct" aria-label="العملية"><option value="">كل العمليات</option><option value="create">إضافة</option><option value="update">تعديل</option><option value="delete">حذف</option></select>
      <label>من <input type="date" id="aF"></label>
      <label>إلى <input type="date" id="aT"></label>
    </div>
    <p class="cnt mut" id="aCnt"></p>
  </div>
  <div class="scroll"><table class="tb stack" id="aTb"></table></div>
  <div class="state" id="aSt"></div>
  <div style="display:flex;justify-content:center"><button class="btn sec" id="aMore" type="button" hidden style="margin-top:18px">عرض أقدم</button></div>
</section>`,
  );
  document.body.insertAdjacentHTML(
    "beforeend",
    `<dialog id="dAud" aria-labelledby="audT"><div class="dh"><h2 id="audT">تفاصيل التعديل</h2><button class="x" data-close aria-label="إغلاق">×</button></div><div class="db audit-d" id="audB"></div></dialog>`,
  );
  q("#dAud [data-close]").onclick = () => q("#dAud").close();

  /* ---------- المستخدمين ---------- */
  const $u = (s) => q(s, q("#v_users"));
  async function saveUser(u) {
    $u("#uMsg").textContent = "جاري الحفظ…";
    try {
      await A.saveUser(u);
      $u("#uMsg").textContent = `تم الحفظ: ${u.email}`;
    } catch (e) {
      $u("#uMsg").textContent = "فشل الحفظ: " + (e.message || "");
    }
    await loadUsers();
  }
  async function loadUsers() {
    const users = (await A.listUsers()).sort(
      (a, b) => Number(b.active) - Number(a.active) || String(a.name).localeCompare(String(b.name), "ar"),
    );
    $u("#uTb").innerHTML =
      `<thead><tr><th>الاسم</th><th>البريد الإلكتروني</th><th>الصلاحية</th><th>نشط</th>${A.needsPassword ? "<th></th>" : ""}</tr></thead><tbody>` +
      users
        .map(
          (u) => `<tr data-e="${esc(u.email)}"${u.active ? "" : ' class="off"'} style="cursor:default">
          <td data-l="الاسم"><input class="inp" data-f="name" value="${esc(u.name)}" aria-label="الاسم"></td>
          <td data-l="البريد الإلكتروني"><span class="mono">${esc(u.email)}</span></td>
          <td data-l="الصلاحية"><select class="inp" data-f="role" aria-label="الصلاحية">${roleOpts(u.role)}</select></td>
          <td data-l="نشط"><input type="checkbox" data-f="active"${u.active ? " checked" : ""} aria-label="نشط" style="width:20px;height:20px"></td>${A.needsPassword ? '<td data-l=""><button class="sb" type="button" data-pw>تغيير كلمة المرور</button></td>' : ""}</tr>`,
        )
        .join("") +
      `</tbody>`;
    if (!A.usage) return ($u("#uUseBox").hidden = true);
    try {
      const rows = (await A.usage())
        .sort((a, b) => String(b.month).localeCompare(String(a.month)) || b.requests - a.requests)
        .slice(0, 40);
      $u("#uUse").innerHTML = rows.length
        ? `<div class="scroll"><table class="tb"><thead><tr><th>الشهر</th><th>المستخدم</th><th>الموديل</th><th class="n">طلبات</th><th class="n">رموز مُدخلة</th><th class="n">رموز مُخرجة</th></tr></thead><tbody>${rows
            .map(
              (x) =>
                `<tr style="cursor:default"><td>${esc(x.month)}</td><td class="mono">${esc(x.email)}</td><td class="mono">${esc(x.model)}</td><td class="n">${num(x.requests)}</td><td class="n">${num(x.input_tokens)}</td><td class="n">${num(x.output_tokens)}</td></tr>`,
            )
            .join("")}</tbody></table></div>`
        : "<p style='margin:0'>لا يوجد استخدام للمساعد الذكي حتى الآن.</p>";
    } catch (e) {
      $u("#uUse").textContent = e.message;
    }
  }
  $u("#uTb").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pw]");
    if (!b) return;
    const tr = b.closest("tr[data-e]");
    const pw = prompt(`كلمة المرور الجديدة لـ ${tr.dataset.e} (6 أحرف على الأقل):`);
    if (!pw) return;
    saveUser({
      email: tr.dataset.e,
      name: q('[data-f="name"]', tr).value,
      role: q('[data-f="role"]', tr).value,
      active: q('[data-f="active"]', tr).checked,
      password: pw,
    });
  });
  $u("#uTb").addEventListener("change", (e) => {
    const tr = e.target.closest("tr[data-e]");
    if (!tr) return;
    saveUser({
      email: tr.dataset.e,
      name: q('[data-f="name"]', tr).value,
      role: q('[data-f="role"]', tr).value,
      active: q('[data-f="active"]', tr).checked,
    });
  });
  $u("#uAdd").onsubmit = (e) => {
    e.preventDefault();
    saveUser({ email: $u("#uEm").value, name: $u("#uNm").value, role: $u("#uRl").value, active: true, password: $u("#uPw")?.value }).then(() => {
      $u("#uEm").value = "";
      $u("#uNm").value = "";
      if ($u("#uPw")) $u("#uPw").value = "";
    });
  };
  $u("#uExp").onclick = async () => {
    $u("#uExp").disabled = true;
    try {
      const data = await A.exportAll();
      await window.platform.downloads.save({
        filename: "quality-archive-backup-" + new Date().toISOString().slice(0, 10) + ".json",
        data: new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }),
      });
    } catch (e) {
      $u("#uMsg").textContent = "فشل التنزيل: " + (e.message || "");
    } finally {
      $u("#uExp").disabled = false;
    }
  };

  /* ---------- سجل التعديلات ---------- */
  const COL = { records: "النماذج", ncs: "عدم المطابقة", approvals: "الاعتمادات", settings: "القوائم", users: "المستخدمين" };
  const ACT = { create: "إضافة", update: "تعديل", delete: "حذف" };
  const F = {
    formType: "نوع النموذج", line: "الخط", shift: "الوردية", date: "التاريخ", product: "المنتج", batch: "التشغيلة",
    inspector: "مهندس الفحص", status: "الحالة", notes: "الملاحظات", text: "نص النموذج", files: "الصور", code: "الكود",
    submittedAt: "إرسال للاعتماد", submittedBy: "أرسله", deleted: "محذوف", point: "البند", category: "التصنيف",
    severity: "الخطورة", value: "القراءة الفعلية", limit: "الحد", qty: "الكمية", correction: "الإجراء الفوري",
    capa: "الإجراء التصحيحي", owner: "المسؤول", due: "موعد الإغلاق", closedAt: "تاريخ الإغلاق", verification: "التحقق",
    comment: "ملاحظة الاعتماد", by: "بواسطة", role: "الصلاحية", active: "نشط", name: "الاسم", recordId: "النموذج",
    forSubmit: "نسخة الإرسال", formTypes: "أنواع النماذج", lines: "الخطوط", products: "المنتجات",
    inspectors: "المهندسين", ncCats: "تصنيفات عدم المطابقة",
  };
  const fmt = (v) => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "number" && v > 1e12) return when(v);
    if (typeof v === "boolean") return v ? "نعم" : "لا";
    if (Array.isArray(v)) return v.length && typeof v[0] !== "object" ? v.join("، ") : `${num(v.length)} عنصر`;
    if (typeof v === "object") return JSON.stringify(v);
    return String(v);
  };
  const nameOf = (r) => (r.col === "settings" ? "القوائم والاختيارات" : r.label || r.id);
  const actOf = (r) => r.action || (r.deleted ? "delete" : "update");
  const $a = (s) => q(s, q("#v_audit"));
  let rows = [];
  let more = false;
  let loaded = false;
  const shown = () => {
    const t = $a("#aQ").value.trim().toLowerCase();
    const c = $a("#aCol").value;
    const k = $a("#aAct").value;
    const f = $a("#aF").value ? new Date($a("#aF").value).getTime() : 0;
    const to = $a("#aT").value ? new Date($a("#aT").value).getTime() + 864e5 : Infinity;
    return rows.filter(
      (r) =>
        (!c || r.col === c) &&
        (!k || actOf(r) === k) &&
        r.at >= f &&
        r.at < to &&
        (!t || [r.label, r.by, r.id, r.act].some((x) => String(x || "").toLowerCase().includes(t))),
    );
  };
  function render() {
    const list = shown();
    $a("#aCnt").innerHTML = rows.length
      ? `<span class="chip">${num(list.length)} تعديل</span>${rows.length !== list.length ? `<span>من ${num(rows.length)}</span>` : ""}`
      : "";
    $a("#aTb").innerHTML = list.length
      ? `<thead><tr><th>الوقت</th><th>المستخدم</th><th>القسم</th><th>العنصر</th><th>العملية</th><th>ما تغيّر</th></tr></thead><tbody>${list
          .map((r) => {
            const a = actOf(r);
            const ch = (r.changed || []).map((k) => F[k] || k);
            return `<tr data-i="${rows.indexOf(r)}"><td data-l="الوقت" class="nw">${esc(when(r.at))}</td><td data-l="المستخدم"><span class="mono">${esc(r.by)}</span></td><td data-l="القسم">${esc(COL[r.col] || r.col)}</td><td data-l="العنصر"><span class="mono">${esc(nameOf(r))}</span></td><td data-l="العملية"><span class="act ${a}">${esc(ACT[a])}</span>${r.act ? `<div class="chg">${esc(r.act)}</div>` : ""}</td><td data-l="ما تغيّر" class="chg">${esc(ch.slice(0, 6).join("، "))}${ch.length > 6 ? "…" : ""}</td></tr>`;
          })
          .join("")}</tbody>`
      : "";
    $a("#aSt").innerHTML = list.length
      ? ""
      : rows.length
        ? "<b>لا توجد تعديلات مطابقة للمرشحات</b>غيّر المرشحات أو اضغط «عرض أقدم»."
        : window.platform.mode === "lite"
          ? "<b>السجل غير متاح في النسخة المجانية</b>يُكتب سجل التعديلات على الخادم، وهذا يتطلب خطة Blaze."
          : "<b>السجل فارغ حتى الآن</b>ستظهر هنا أول إضافة أو تعديل يُجرى في البرنامج.";
    $a("#aMore").hidden = !more;
  }
  async function loadAudit(reset) {
    $a("#aSt").innerHTML = "<b>جاري التحميل…</b>";
    try {
      const before = reset || !rows.length ? undefined : rows[rows.length - 1].at;
      const got = await A.audit(before, 100);
      rows = reset ? got : rows.concat(got);
      more = got.length === 100;
      loaded = true;
      render();
    } catch (e) {
      $a("#aSt").innerHTML = "<b>تعذّر تحميل السجل</b>" + esc(e.message || "");
    }
  }
  ["#aQ", "#aCol", "#aAct", "#aF", "#aT"].forEach((s) => $a(s).addEventListener("input", render));
  $a("#aRef").onclick = () => loadAudit(true);
  $a("#aMore").onclick = () => loadAudit(false);
  $a("#aTb").onclick = (e) => {
    const r = rows[e.target.closest("tr[data-i]")?.dataset.i];
    if (!r) return;
    const a = actOf(r);
    const ch = r.changed || [];
    q("#audT").textContent = `${ACT[a]}: ${r.col === "settings" ? "" : (COL[r.col] || r.col) + " "}${nameOf(r)}`;
    q("#audB").innerHTML = `<dl class="kv"><div><dt>الوقت</dt><dd>${esc(when(r.at))}</dd></div><div><dt>المستخدم</dt><dd class="mono">${esc(r.by)}</dd></div>${r.act ? `<div><dt>الإجراء</dt><dd>${esc(r.act)}</dd></div>` : ""}</dl>
      ${
        ch.length
          ? `<div class="scroll" style="margin-bottom:14px"><table class="tb"><thead><tr><th>الحقل</th><th>قبل</th><th>بعد</th></tr></thead><tbody>${ch
              .map((k) => `<tr style="cursor:default"><td>${esc(F[k] || k)}</td><td>${esc(fmt(r.before?.[k]))}</td><td>${esc(fmt(r.data?.[k]))}</td></tr>`)
              .join("")}</tbody></table></div>`
          : ""
      }
      ${r.data ? `<details><summary>البيانات كاملة بعد التعديل</summary><pre>${esc(JSON.stringify(r.data, null, 2))}</pre></details>` : ""}`;
    q("#dAud").showModal();
  };
  $a("#aCsv").onclick = () => {
    const c = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["الوقت", "المستخدم", "القسم", "العنصر", "العملية", "الإجراء", "ما تغيّر"].map(c).join(",")].concat(
      shown().map((r) =>
        [when(r.at), r.by, COL[r.col] || r.col, nameOf(r), ACT[actOf(r)], r.act, (r.changed || []).map((k) => F[k] || k).join("، ")]
          .map(c)
          .join(","),
      ),
    );
    window.platform.downloads.save({ filename: "audit-log-" + new Date().toISOString().slice(0, 10) + ".csv", data: "\ufeff" + lines.join("\r\n") });
  };

  addEventListener("qa:view", (e) => {
    if (e.detail === "users") loadUsers();
    if (e.detail === "audit" && !loaded) loadAudit(true);
  });
  // لو الصفحة اتفتحت على #users أو #audit، أو علشان الروابط الجديدة تاخد شكل التاب الحالي
  dispatchEvent(new HashChangeEvent("hashchange"));
})();
