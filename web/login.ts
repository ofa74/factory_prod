/* صفحة الدخول — مشتركة بين النسخة الحقيقية ووضع التجربة */
const tick =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>';

export function loginPage(form: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "login";
  el.id = "authGate";
  el.innerHTML = `
  <section class="lp">
    <div>
      <span class="plate"><img src="logo-ifs.png" alt="إسماعيلية فروزن فودز"></span>
    </div>
    <div>
      <h1>أرشيف نماذج الجودة</h1>
      <p>خطوط الإنتاج في إسماعيلية فروزن فودز: النماذج، والاعتماد، ومتابعة عدم المطابقة في مكان واحد.</p>
    </div>
    <ul>
      <li>${tick}<span>تسجيل النموذج من خط الإنتاج عبر الهاتف</span></li>
      <li>${tick}<span>اعتماد رئيس القسم للنموذج أو إعادته مع ملاحظاته</span></li>
      <li>${tick}<span>لكل حالة عدم مطابقة مسؤول وموعد إغلاق</span></li>
      <li>${tick}<span>سجل كامل لكل تعديل: من أجراه ومتى</span></li>
    </ul>
  </section>
  <section class="lf">
    <div class="box" role="dialog" aria-labelledby="agT">${form}</div>
  </section>`;
  return el;
}
