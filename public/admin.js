/* إدارة المستخدمين والنسخ الاحتياطي واستهلاك الذكاء الاصطناعي — بيظهر لمدير البرنامج بس */
(async () => {
  "use strict";
  while (!window.platform) await new Promise((r) => setTimeout(r, 100));
  const me = await window.platform.me();
  if (!me || me.role !== "admin") return;
  const A = window.platform.admin;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ROLES = { admin: "مدير البرنامج", approver: "رئيس قسم (اعتماد)", inspector: "مهندس فحص", viewer: "اطلاع فقط" };
  const roleOpts = (v) => Object.entries(ROLES).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join("");
  const num = (n) => Number(n || 0).toLocaleString("ar-EG");

  const btn = Object.assign(document.createElement("button"), { className: "ghost", textContent: "المستخدمين والنسخ الاحتياطي" });
  document.querySelector(".acts").append(btn);

  const d = document.createElement("dialog");
  d.setAttribute("aria-labelledby", "uT");
  d.innerHTML = `
  <div class="dh"><h2 id="uT">المستخدمين والنسخ الاحتياطي</h2><button class="x" data-x aria-label="إغلاق">×</button></div>
  <div class="db">
    <p class="mut" style="margin-top:0">أي حد هيدخل البرنامج لازم يكون متسجل هنا بإيميله. رئيس القسم بيعتمد ويعدّل القوائم، ومهندس الفحص بيسجّل ويبعت للاعتماد.</p>
    <form id="uAdd" class="row" style="gap:8px;flex-wrap:wrap;align-items:end">
      <label style="flex:2 1 220px">الإيميل<input id="uEm" type="email" required dir="ltr" placeholder="name@company.com"></label>
      <label style="flex:1 1 160px">الاسم<input id="uNm" placeholder="الاسم اللي هيظهر"></label>
      <label style="flex:1 1 160px">الصلاحية<select id="uRl">${roleOpts("inspector")}</select></label>
      <button class="btn" type="submit">إضافة / تحديث</button>
    </form>
    <p id="uMsg" class="mut" role="status"></p>
    <div style="overflow-x:auto"><table id="uTb" style="width:100%;border-collapse:collapse"></table></div>
    <h3>النسخة الاحتياطية</h3>
    <p class="mut">ملف فيه كل بيانات النماذج ونقاط عدم المطابقة والاعتمادات والقوائم والمستخدمين. الصور محفوظة في Firebase Storage ومش جوّه الملف. نزّله مرة في الشهر على الأقل وارفعه على OneDrive أو Google Drive.</p>
    <button class="btn" id="uExp" type="button">تنزيل نسخة احتياطية (JSON)</button>
    <h3>استهلاك الذكاء الاصطناعي</h3>
    <div id="uUse" class="mut">…</div>
  </div>`;
  document.body.append(d);
  const $ = (s) => d.querySelector(s);
  d.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => d.close()));

  async function save(u) {
    $("#uMsg").textContent = "جاري الحفظ…";
    try {
      await A.saveUser(u);
      $("#uMsg").textContent = "اتحفظ.";
    } catch (e) {
      $("#uMsg").textContent = "الحفظ فشل: " + (e.message || "");
    }
    await load();
  }

  async function load() {
    const users = await A.listUsers();
    $("#uTb").innerHTML =
      `<thead><tr><th style="text-align:start">الاسم</th><th style="text-align:start">الإيميل</th><th style="text-align:start">الصلاحية</th><th>مفعّل</th></tr></thead><tbody>` +
      users
        .map(
          (u) => `<tr data-e="${esc(u.email)}" style="border-top:1px solid var(--line)">
          <td><input data-f="name" value="${esc(u.name)}" style="width:100%"></td>
          <td dir="ltr" style="text-align:start">${esc(u.email)}</td>
          <td><select data-f="role">${roleOpts(u.role)}</select></td>
          <td style="text-align:center"><input type="checkbox" data-f="active"${u.active ? " checked" : ""}></td></tr>`,
        )
        .join("") +
      `</tbody>`;
    try {
      const rows = (await A.usage()).sort((a, b) => String(b.month).localeCompare(String(a.month)) || b.requests - a.requests).slice(0, 40);
      $("#uUse").innerHTML = rows.length
        ? `<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:start">الشهر</th><th style="text-align:start">المستخدم</th><th style="text-align:start">الموديل</th><th>طلبات</th><th>توكنز داخلة</th><th>توكنز طالعة</th></tr></thead><tbody>${rows
            .map((x) => `<tr style="border-top:1px solid var(--line)"><td>${esc(x.month)}</td><td dir="ltr" style="text-align:start">${esc(x.email)}</td><td dir="ltr" style="text-align:start">${esc(x.model)}</td><td style="text-align:center">${num(x.requests)}</td><td style="text-align:center">${num(x.input_tokens)}</td><td style="text-align:center">${num(x.output_tokens)}</td></tr>`)
            .join("")}</tbody></table>`
        : "<p>مفيش استخدام للذكاء الاصطناعي لسه.</p>";
    } catch (e) {
      $("#uUse").textContent = e.message;
    }
  }

  $("#uTb").addEventListener("change", (e) => {
    const tr = e.target.closest("tr[data-e]");
    if (!tr) return;
    save({
      email: tr.dataset.e,
      name: tr.querySelector('[data-f="name"]').value,
      role: tr.querySelector('[data-f="role"]').value,
      active: tr.querySelector('[data-f="active"]').checked,
    });
  });
  $("#uAdd").onsubmit = (e) => {
    e.preventDefault();
    save({ email: $("#uEm").value, name: $("#uNm").value, role: $("#uRl").value, active: true }).then(() => {
      $("#uEm").value = "";
      $("#uNm").value = "";
    });
  };
  $("#uExp").onclick = async () => {
    $("#uExp").disabled = true;
    try {
      const data = await A.exportAll();
      await window.platform.downloads.save({
        filename: "quality-archive-backup-" + new Date().toISOString().slice(0, 10) + ".json",
        data: new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }),
      });
    } catch (e) {
      alert("التنزيل فشل: " + (e.message || ""));
    } finally {
      $("#uExp").disabled = false;
    }
  };
  btn.onclick = () => {
    d.showModal();
    load();
  };
})();
