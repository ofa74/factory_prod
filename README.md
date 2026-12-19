# أرشيف نماذج الجودة – خطوط الإنتاج (نسخة Firebase)

البرنامج كله على **Firebase**، والكود هنا على **GitHub**. أي تعديل يتعمل على فرع `main` بيتنشر لوحده من خلال GitHub Actions.

## أوضاع التشغيل

الوضع بيتحدد من الملف `public/app-config.json`:

| الوضع | فيه إيه | الخطة |
|---|---|---|
| `demo` (**الحالي**) | البرنامج كامل للتجربة. البيانات على نفس الجهاز بس، ومفيش تسجيل دخول ولا صور ولا مساعد ذكي | مجاني، ومحتاج Hosting بس |
| `lite` | بيانات مشتركة بين كل الأجهزة، وتسجيل دخول وصلاحيات، من غير صور ولا مساعد ذكي ولا سجل تعديلات | مجاني (Spark) |
| `full` | كل حاجة | Blaze (ببلاش في حدود الاستخدام المجاني) |

**التحويل لـ `lite`** (من اللاب، حوالي 5 دقايق):
1. Firebase Console ← Project settings ← Your apps ← **Web (</>)**. سمّيه أي اسم، ومتعلّمش على Hosting.
2. **Firestore Database** ← Create database ← Production ← `nam5`.
3. **Authentication** ← Get started ← فعّل **Google**. ولو عايز كمان **Email link**، خد بالك إن الخطة المجانية بتبعت إيميلات دخول قليلة في اليوم.
4. **Firestore** ← Start collection باسم `users`. اعمل Document الـ ID بتاعه إيميلك بحروف صغيرة، وجواه الحقول دي:
   - `role` = `admin`
   - `active` = `true` (boolean)
   - `name` = اسمك
5. زوّد حساب `github-deploy` بدور **Firebase Admin**. ده محتاجه علشان يرفع قواعد Firestore.
6. غيّر `public/app-config.json` لـ `{ "mode": "lite" }` واعمل Commit، والنشر هيتم لوحده.

> بيانات وضع `demo` مش بتتنقل لوحدها. قبل ما تحوّل، نزّلها من «تصدير Excel (CSV)».

## البرنامج متكوّن من إيه

| الجزء | الخدمة | دوره |
|---|---|---|
| صفحات البرنامج | Firebase Hosting | `public/` (الواجهة الأصلية زي ما هي) |
| البيانات | Cloud Firestore | النماذج وعدم المطابقة والاعتمادات والإعدادات والمستخدمين |
| الصور وملفات PDF | Cloud Storage | `files/<id>` (أقصى حجم 20 ميجا) |
| تسجيل الدخول | Firebase Auth | لينك على الإيميل، أو حساب Google |
| الذكاء الاصطناعي والسجل | Cloud Functions | `ai` و`ensureUser`، وكمان سجل لكل تعديل في مجموعة `audit` |

**الصلاحيات** (مطبّقة على السيرفر في `firestore.rules` و`storage.rules`):

| الدور | يقدر يعمل إيه |
|---|---|
| `admin` (مدير البرنامج) | كل حاجة، ومعاها إدارة المستخدمين والنسخ الاحتياطي واستهلاك الذكاء الاصطناعي |
| `approver` (معتمد) | يدخل نماذج ويعتمدها ويعدّل الإعدادات |
| `inspector` (مراقب) | يدخل نماذج ويعدّلها طول ما هي مش معتمدة |
| `viewer` (مشاهد) | يقرا بس |

ممنوع على أي حد يمسح نموذج، وممنوع حد غير المعتمد يعدّل نموذج بعد ما اتعمد.

## التكلفة

- **الاستضافة والبيانات وتسجيل الدخول:** مجاني تقريباً. لازم خطة Blaze علشان التخزين والـ Functions، لكن الحدود المجانية بتغطي استخدام مصنع واحد.
- **التخزين:** أول 5 جيجا ببلاش. بعدها حوالي ‎$0.026 للجيجا في الشهر، يعني 30 جيجا تكلف أقل من ‎$1 في الشهر.
- **القراءات:** البرنامج بيحمّل الأرشيف كله مرة واحدة ويحفظه على الجهاز، علشان البحث والتحليل يشتغلوا على كل البيانات. بعد أول سنة متوقع تكلف القراءات ‎$1 لـ ‎$3 في الشهر.
- **الذكاء الاصطناعي:** بيتحسب على حساب Anthropic بتاعك حسب الموديل (الإعداد `AI_MODEL`):
  - `claude-opus-5-5` هو الأقوى، وهو الافتراضي.
  - `claude-sonnet-5-5` أرخص للنص.
  - `claude-haiku-5-5` هو الأرخص.

  لو مفيش مفتاح، البرنامج بيشتغل عادي من غير المساعد.

> اعمل **Budget alert** من Google Cloud Console (Billing → Budgets) بمبلغ صغير، مثلاً ‎$5، علشان يوصلك إيميل لو التكلفة زادت.

## التجهيز لأول مرة (مرة واحدة بس)

### 1) مشروع Firebase
1. من <https://console.firebase.google.com> اعمل مشروع جديد، واحفظ الـ **Project ID**.
2. حوّل المشروع لخطة **Blaze** من Upgrade، وحط حد ميزانية زي ما فوق.
3. **Firestore Database** → Create database → Production mode → المنطقة `us-central1` أو `nam5`.
4. **Storage** → Get started → المنطقة `us-central1`. لازم تبقى `us-central1` أو `us-east1` أو `us-west1` علشان الـ 5 جيجا المجانية.
5. **Authentication** → Get started → Sign-in method:
   - فعّل **Email/Password** واختار **Email link (passwordless sign-in)**.
   - فعّل **Google**.
6. **Hosting** → Get started. اضغط Next لحد الآخر، مش محتاج تنفّذ أي أوامر.

### 2) حساب الخدمة للنشر من GitHub
1. افتح <https://console.cloud.google.com/iam-admin/serviceaccounts> واختار نفس المشروع.
2. اضغط **Create service account**، والاسم مثلاً `github-deploy`.
3. اديله الأدوار دي:
   - Firebase Admin
   - Cloud Functions Admin
   - Service Account User
   - Secret Manager Admin
   - Service Usage Admin
   - Artifact Registry Administrator
   - Project IAM Admin (محتاجها في أول نشر بس علشان يظبط صلاحيات Firebase الداخلية، وممكن تشيلها بعده)
4. ادخل على الحساب → **Keys** → Add key → JSON. هينزل ملف على جهازك.
   > الملف ده زي كلمة السر بالظبط. متبعتهوش لحد ومترفعوش على GitHub كملف.

### 3) إعدادات GitHub
افتح الريبو على GitHub ← **Settings → Secrets and variables → Actions**.

**Secrets:**
- `FIREBASE_SERVICE_ACCOUNT`: انسخ محتوى ملف الـ JSON كله والصقه هنا.
- `ANTHROPIC_API_KEY` (اختياري): مفتاح Claude من <https://console.anthropic.com>. بيتحفظ مرة واحدة في Secret Manager.

**Variables** (التبويب اللي جنب Secrets):
- `FIREBASE_PROJECT_ID`: الـ Project ID.
- `ADMIN_EMAILS`: إيميل أول مدير للبرنامج. لو أكتر من إيميل، افصل بينهم بفاصلة.
- `AI_MODEL` (اختياري): لو عايز تغيّر الموديل من غير ما تعدّل الكود.

بعدها افتح **Actions** → Deploy to Firebase → **Run workflow**. لما يخلص هتلاقي البرنامج على:
`https://<PROJECT_ID>.web.app`

> لو أول تشغيل وقف بسبب رسالة صلاحيات (Permission denied)، استنّى دقيقتين واعمل Run workflow تاني. أول مرة Google بتحتاج وقت تفعّل فيه الخدمات.

### 4) آخر خطوة في Firebase
- **Authentication → Settings → Authorized domains:** اتأكد إن `<PROJECT_ID>.web.app` موجود. ولو هتستخدم دومين خاص بيك، ضيفه هنا.

## الاستخدام اليومي

- **إضافة مستخدم:** المدير يضغط **«المستخدمين والنسخ الاحتياطي»** ويكتب الإيميل والدور. الشخص بعدها يفتح البرنامج ويدخل بإيميله.
- **وقف مستخدم:** شيل علامة «نشط» قدام اسمه، والصلاحية بتتشال على طول.
- **النسخ الاحتياطي:**
  - من نفس الشاشة اضغط «تنزيل نسخة احتياطية». ده بينزّل ملف JSON فيه كل البيانات.
  - الصور محفوظة في Storage. لو عايز نسخة كاملة تلقائية:
    - فعّل **Firestore → Backups** (جدول يومي أو أسبوعي).
    - فعّل **Point-in-time recovery**. ده بيسمح بالرجوع لحد 7 أيام.
- **السجل:** كل تعديل بيتسجل في مجموعة `audit` (مين عمله وإمتى)، والمدير بس هو اللي يقدر يقراه.

## للمطوّر

```bash
npm ci && npm --prefix functions ci
npm run build          # يبني public/platform.js
npm run emulators      # تشغيل محلي كامل على http://localhost:5000
```

- التشغيل المحلي محتاج Java 25 أو أحدث.
- للتجربة المحلية اعمل الملفين دول، وهما مش بيترفعوا على GitHub:
  - `functions/.env.local` وفيه `ADMIN_EMAILS=admin@example.com`
  - `functions/.secret.local` وفيه `ANTHROPIC_API_KEY=`

**الملفات المهمة:**

| الملف | فيه إيه |
|---|---|
| `public/index.html` | واجهة البرنامج |
| `web/platform.ts` | الربط بـ Firebase (نفس واجهة `claude.use()` اللي كان البرنامج بيستخدمها) |
| `public/sw.js` | عرض الصور بأمان |
| `public/admin.js` | شاشة المدير |
| `functions/src/index.ts` | السيرفر |
| `firestore.rules` و `storage.rules` | الصلاحيات |
| `.github/workflows/deploy.yml` | النشر التلقائي |
