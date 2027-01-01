# Changelog — Social Manager V14.2.2

إصدار إصلاحي فوق V14.2.1 استجابةً لإعادة تدقيقها. **الشكل لم يتغير:**
`css/app.css` مطابق بايتًا ببايت، والتبويبات والتخطيط كما هي (يحرس ذلك اختبار
SHA-256 في مجموعة الاختبارات).

## ما يشمله هذا الإصدار

### Regression الواجهة (حرج)
- استعادة الدوال التي حُذفت في V14.2.1 وما زالت الواجهة تستدعيها:
  `switchTab`، `normalizeTask`، `setTodaySubTab`، `setTasksHubTab`،
  `toggleAddTaskCard`، `toggleReview`، `confirmResetReviews`،
  `showAppError`، `clearAppError`، `copyAppError`.
- اختبارات جديدة تتحقق من تعريف هذه الدوال في `js/core.js`، ومن أن كل
  inline handler في `index.html` وفي HTML المولّد من ملفات JS معرّف في مكان
  ما، حتى لا يتكرر حذف صامت من هذا النوع.

### Material (P0-3)
- عند عدم كفاية رصيد الماتريال لعدد المنشورات الجديدة لا يضيع الخصم المتبقي:
  المنشورات غير المدفوعة تُتتبَّع كـ pending/unpaid أو تبقى خارج قائمة
  الـ seen، فتُخصم بعد إعادة التعبئة، وإعادة المزامنة بعدها لا تكرر الخصم.
  اختبارات سلوكية تغطي: خصمًا جزئيًا (رصيد 1 و3 منشورات)، إعادة تعبئة،
  رصيد صفر ثم تعبئة، وIdempotency — في الواجهة وسكربت المزامنة معًا.

### Share / SQL (P0-4)
- حد أقصى لطول `dailySeries` في مخرجات المشاركة: أحدث 90 عنصرًا فقط
  بترتيبها الزمني، مهما كبرت البيانات المخزنة.
- سحب `EXECUTE` من الدوال المساعدة: `smm_sanitize_period` و
  `smm_sanitize_daily_series` و`smm_set_updated_at` من
  `PUBLIC, anon, authenticated` (تعمل داخل RPC الـ `SECURITY DEFINER`
  بصلاحيات مالكها)، و`smm_safe_numeric`/`smm_safe_int` من `PUBLIC, anon`
  مع بقائها لـ `authenticated` فقط لأن `import_workspace_replace`
  ‏(`SECURITY INVOKER`) تحتاجها وهي دوال تحويل نقية.
- إعادة ضبط صلاحيات الـ RPCs من الصفر قبل منح المقصود فقط، لسحب أي Grants
  مباشرة قديمة لا يزيلها سحب `PUBLIC` وحده.
- محاولة `VALIDATE CONSTRAINT` آمنة لكل قيد `NOT VALID` قديم على حدة:
  النجاح يُكمل التحقق، والفشل بسبب صفوف قديمة مخالفة يُسجَّل `WARNING`
  واضحًا ويبقى القيد ملزمًا للإدخالات والتحديثات الجديدة دون إفشال بقية
  الترحيل. أصلح الصفوف المخالفة ثم أعد تشغيل ملف الـ SQL.
- تثبيت `search_path = ''` في الدوال المساعدة النقية ودالة الـ trigger.

### الإصدار والاختبارات
- توحيد الإصدار `14.2.2` في `package.json` و`manifest.json` وواجهة
  `index.html` (نصوص الإصدار وCache-busting فقط) وكاش `sw.js`
  ‏(`smm-pwa-v14-2-2`) و`config.js` و`README.md`.
- توسيع `tests/audit-regression.test.mjs`: دوال حرجة، inline handlers،
  Material، عقود SQL (حد dailySeries، سحب helpers، VALIDATE الآمن)،
  ثبات CSS بالهاش، واتساق الإصدار.

## ما لم يُغلق في هذا الإصدار

هذا الإصدار لا يدّعي إغلاق كل بنود إعادة التدقيق. تبقى بنود جزئية أو تحتاج
تحققًا حيًا على Supabase وبيئة التشغيل الفعلية قبل أي اعتماد نهائي أو فتح
لمستخدمين آخرين — التفاصيل في `AUDIT_RESPONSE_V14.2.2.md`، ومنها: RLS
وGrants بحسابين وAnon، نطاقات Share، Morning وBackup والبريد المؤكد،
Edge Proxy، وسلسلة التوريد (Lockfile وتثبيت الإصدارات وCSP).

### إصلاحات إضافية منفذة في نفس الإصدار
- **Partial Sync:** الحملات المقطوعة (truncated) تُعامل كبيانات غير مكتملة ولا تستبدل ملخصات/قوائم سابقة سليمة؛ التنبيهات الجزئية تُدمج مع القديمة بدل مسحها؛ Monthly Partial لا يستبدل بيانات أكمل؛ Fatigue يشترط بيانات طازجة للطرفين. (واجهة + سكربت)
- **Material (بقية):** مصادر المنشورات Paginated، والـ watermark لا يتقدم فوق أقدم منشور غير مدفوع، وأول Migration يخصم منشورات اليوم فقط عند الثقة أنها جديدة وإلا يضع Baseline بلا خصم تاريخي خاطئ.
- **Morning/Email/Logs:** Claim قبل الإرسال لكل قناة يقلل التكرار عند فشل حفظ العلامة، ودمج Alerts يحفظ مفاتيح التواريخ والتحديثات المتزامنة، والـ Backup للبريد المؤكد فقط (Morning يفضّله)، وإزالة Full UID من الـ Logs.
- **Load/DLQ:** اقتطاع Archived يدخل منع الـ Snapshot، ومنع خلط أجيال البيانات عند فشل قسم، وDLQ بلا قص صامت (Overflow marker) ولا مسح قبل نجاح حفظ الطابور، وكبسولة وصول دائمة عند وجود DLQ.
- **Voice/Share:** إلغاء سباق إعادة فتح Voice Modal (Generation في كل Callback)، ومسح رابط Share القديم عند بدء/فشل توليد جديد.
- **Backup/Import:** التحقق من Manifest/Counts/SHA-256 عند الاستيراد إن وُجدت، وخطأ/اقتطاع Side Tasks في التصدير لا يُبتلع، وNon-array في Backup السكربت خطأ صريح، و50,000 بالضبط ليست Truncated زائفًا.
