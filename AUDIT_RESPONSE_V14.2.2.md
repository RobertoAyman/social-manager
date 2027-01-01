# رد التدقيق — Social Manager V14.2.2

رد على إعادة تدقيق V14.2.1. هذا المستند يفرّق بصدق بين ما أُصلح فعلًا في
الكود وغطّته اختبارات، وما ما زال جزئيًا، وما لا يمكن إغلاقه إلا بتحقق حي.
**لا يوجد هنا ادعاء إغلاق نهائي لكل البنود، ولا اعتماد للنشر متعدد
المستخدمين قبل التحقق الحي المذكور أدناه.**

## أُصلح في V14.2.2 (ومغطى باختبارات Regression)

| البند | الإصلاح | الحارس |
|---|---|---|
| Regression حذف الدوال | استعادة `switchTab` و`normalizeTask` و`setTodaySubTab` و`setTasksHubTab` و`toggleAddTaskCard` و`toggleReview` و`confirmResetReviews` و`showAppError` و`clearAppError` و`copyAppError` في `js/core.js` | اختبار تعريف الدوال الحرجة + اختبار أن كل inline handler في `index.html` وHTML المولّد من JS معرّف |
| P0-3 Material عند نقص الرصيد | المنشورات غير المدفوعة لا تُحفظ كأنها مدفوعة؛ تُتتبَّع pending/unpaid أو تبقى خارج seen، فتُخصم بعد إعادة التعبئة دون تكرار عند إعادة المزامنة | اختبارات سلوكية: رصيد 1/3 منشورات، صفر ثم تعبئة، Idempotency، في الواجهة وسكربت المزامنة |
| P0-4 `dailySeries` بلا حد | أحدث 90 عنصرًا فقط في `smm_sanitize_daily_series` بترتيب زمني | اختبار عقد SQL (LIMIT + Ordinality + ترتيب) |
| P0-4 helpers قابلة للتنفيذ من PUBLIC | سحب EXECUTE من sanitize/trigger من `PUBLIC, anon, authenticated`، ومن `smm_safe_*` من `PUBLIC, anon` (تبقى لـ authenticated لحاجة import الـ SECURITY INVOKER، وهي تحويل نقي)؛ إعادة ضبط Grants الـ RPCs قبل منح المقصود | اختبار عقد SQL للسحب والمنح وبقاء `get_shared_dashboard` ‏SECURITY DEFINER |
| P0-4 قيود `NOT VALID` بلا Validate | محاولة VALIDATE لكل قيد على حدة داخل DO block: فشل الصفوف القديمة = `WARNING` واضح وبقاء القيد ملزمًا للجديد، دون إفشال الترحيل | اختبار عقد SQL (VALIDATE + التقاط الاستثناء + WARNING) |
| الشكل | `css/app.css` لم يتغير بايتًا واحدًا؛ التبويبات والتخطيط كما هي | اختبار SHA-256 ثابت |
| الإصدار | `14.2.2` موحّد في package/manifest/UI/cache/config/README | اختبار اتساق إصدار |

## ما زال جزئيًا أو غير مغلق (من إعادة التدقيق، لم يدّعِ هذا الإصدار إغلاقه)

- **P0-1 Morning:** مخاطر تكرار قناة عند فشل حفظ علامة الإرسال، تجاوز
  `FORCE_MORNING` للـ Dedupe، سباقات دمج Alerts، Pagination الـ Digest،
  والبريد غير المؤكد — تحتاج إصلاحًا و/أو تحققًا حيًا بحسب كل جزء.
- **P0-2 Partial Sync:** احتمال كتابة Campaigns/Alerts/Monthly من بيانات
  مقطوعة وبقاء `campOk` مع Truncation — لا تُعتبر مغلقة بمجرد اختبارات
  العقود الحالية.
- **P0-3 Material (بقية):** أول Migration بلا Watermark في اليوم نفسه،
  وPagination/Truncation لمصادر المنشورات (`limit=15`) — خارج ما غطّته
  اختبارات نقص الرصيد في هذا الإصدار.
- **P0-4 Share (بقية):** Scope ما زال يعرض بيانات تعريفية في كل الحالات،
  والواجهة تولّد Dashboard فقط، ورابط قديم ملغي قد يبقى ظاهرًا بعد فشل
  توليد غامض.
- **P0-5 Backup:** حدود 50k/20k وحالات Truncation الحدّية، التحقق من
  Manifest/Checksum عند الاستيراد، والنسخة JSON غير المشفرة.
- **P1/P2:** Funds (Regex وMinor Units وغموض `1.500`)، Offline/DLQ،
  Load/Archived Truncation، Import/CSV، Timezone/Voice، Push/Email/Logs
  (منها Full UID في Logs وبريد Morning/Backup المؤكد فعليًا).
- **Edge Proxy:** Rate Limit داخل Isolate فقط، لا Quota دائمة، و`inlineData`
  وبعض `generationConfig` مسموحان، والواجهة ما زالت تحتاج Gemini Key
  محليًا حتى مع Proxy. يبقى غير جاهز متعدد المستخدمين.
- **Supply Chain:** لا Lockfile، لا `npm ci --ignore-scripts`، Actions
  بـ `@v4`، Supabase JS `@2` بلا Pin/SRI، ولا CSP. لم يُعالج في هذا الإصدار.

## يحتاج تحققًا حيًا قبل الاعتماد (لا تكفي الاختبارات المحلية)

1. **RLS وGrants:** تشغيل ملف SQL على مشروع Supabase فعلي (أو نسخة منه)،
   ثم بحسابين مسجلين وAnon: التأكد أن كل مستخدم يرى بياناته فقط، وأن
   helpers لا تُستدعى مباشرة عبر PostgREST، وأن RPCs المشاركة والاستيراد
   والدمج تعمل بعد سحب الصلاحيات.
2. **قيود VALIDATE:** قراءة مخرجات SQL Editor؛ أي `WARNING` يعني صفوفًا
   قديمة مخالفة (ومنها احتمال Endpoints Push صحيحة يرفضها قيد الـ
   Allowlist) تحتاج إصلاحًا ثم إعادة تشغيل الملف حتى تختفي التحذيرات.
3. **Share scopes:** توليد روابط dashboard/content/ads فعليًا وفحص ما
   يظهر في كل نطاق، وسلوك الرابط المنتهي/الملغي، وحد `dailySeries`
   (90) في رد RPC حي، ومكان تثبيت pgcrypto و`search_path` فعليًا.
4. **Morning/Backup:** إرسال فعلي وDedupe لكل قناة، والإرسال لبريد مؤكد
   (`email_confirmed_at`) فقط، واستعادة نسخة احتياطية كاملة والتحقق من
   Manifest/Checksum.
5. **Material حيًا:** مزامنة حقيقية برصيد غير كافٍ ثم إعادة تعبئة ومزامنة
   ثانية، للتأكد أن الخصم المتبقي حدث مرة واحدة فقط على بيانات Meta فعلية.
6. **Proxy وSupply Chain:** اختبار Edge Proxy بحدود استخدام حقيقية قبل
   أي تفعيل، وإغلاق بنود Lockfile/Pin/SRI/CSP قبل فتحه لمستخدمين آخرين.
7. **Boot/DOM حيًا:** فتح الواجهة فعليًا والتنقل بين التبويبات الخمسة،
   تحميل مهام مستخدم مسجل وRead-only، Daily Review، إضافة مهمة، وصندوق
   الخطأ — الاختبارات الحالية تحرس التعريفات والـ handlers، لا تجربة
   المتصفح الكاملة.

## الخلاصة

V14.2.2 يصلح Regression الواجهة وفقد خصم الماتريال عند نقص الرصيد وبنود
Share/SQL المذكورة أعلاه، مع الحفاظ على الشكل، ويضيف اختبارات تمنع تكرار
أهمها صامتًا. لكنه **مرشح إصلاحي يحتاج التحقق الحي أعلاه**، لا إغلاقًا
نهائيًا لكل بنود P0/P1/P2.

## تحديث دمج نهائي (ما نُفّذ فعلًا فوق الجدول أعلاه)

أثناء الدمج النهائي تبيّن أن بنودًا وُصفت أعلاه بأنها «جزئية» قد نُفّذت في الكود
في هذا الإصدار نفسه، وتُسجَّل هنا بدقة بدل ترك الوصف القديم:

- **Morning:** Claim قبل الإرسال لكل قناة (Conditional PATCH)؛ فشل الحفظ يمنع
  الإرسال، والفشل المؤكد يحرّر الـ Claim لإعادة محاولة، والغامض يُبقيه.
  المقايضة: Crash بين Claim والإرسال قد يضيّع قناة اليوم (`FORCE_MORNING`
  للاسترداد اليدوي ويتجاوز Dedupe قصدًا). دمج Alerts يحفظ كل مفاتيح التواريخ.
  Backup للبريد المؤكد فقط؛ Morning يفضّل المؤكد و`morning_email_to` Fallback
  موثّق فقط. Full UID أُزيل من Logs.
- **Partial Sync:** Truncated = غير مكتمل صراحة؛ لا كتابة ملخصات/حملات ناقصة
  فوق سليمة (استثناء أول Sync بلا سابق، مُعلَّم Partial)، Alerts تُدمج في
  الجزئي، Monthly Partial لا يستبدل أكمل، Fatigue بطرفين طازجين فقط.
- **Material بقية:** Pagination لمصادر المنشورات، Watermark لا يتقدم فوق غير
  المدفوع، First Migration بلا خصم تاريخي خاطئ (Baseline عند عدم الثقة؛
  منشورات نفس يوم الـ Baseline قبل تفعيله قد لا تُخصم — مقايضة موثقة).
- **Share بقية:** رابط قديم يُمسح عند بدء/فشل توليد. يبقى Scope يعرض بيانات
  تعريفية والواجهة تولّد Dashboard فقط.
- **Backup:** تحقق Manifest/Counts/Checksum عند الاستيراد، Side Tasks
  Error/Truncation ظاهرة، Non-array خطأ، 50k Exact ليست Truncated. النسخة
  JSON ما زالت غير مشفرة.
- **Load/DLQ/Voice:** Archived Truncation يمنع Snapshot، منع خلط الأجيال،
  DLQ Overflow Marker ولا مسح قبل نجاح Queue Save، Voice Generation في كل
  Callback وفتح الـ Modal يلغي جلسة سابقة.

ما يبقى جزئيًا فعلًا: Edge Proxy (لا Quota دائمة)، Supply Chain
(Lockfile/Pin/SRI/CSP)، Import/CSV Merge، Timezone أجزاء Meta، Funds
Regex/Minor Units، وكل التحقق الحي المذكور أعلاه.
