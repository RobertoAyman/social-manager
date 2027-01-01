# تقرير الاستجابة لإصدار V14.2.1 (`AUDIT_RESPONSE_V14.2.1.md`)

**الإصدار:** `V14.2.1` (إصدار تثبيت وإصلاح فقط مبني على `V14.2`)  
**منهج التوثيق:** لا يُوصف أي بند بأنه «مُغلق نهائياً» إذا كان يتطلب تحققاً حياً على بيئة الإنتاج؛ يُصنّف بدقة كـ **«مُصلح في الكود، بانتظار تحقق إنتاج»** أو **«جزئي / مؤجّل»**.

---

## 1. بنود P0 (مانعة للنشر)

| البند | الحالة | الملفات المعدّلة | تفاصيل الإصلاح وطريقة التحقق |
|---|---|---|---|
| **P0-1 Morning Digest عند انتهاء التوكن** | مُصلح في الكود، بانتظار تحقق إنتاج | `scripts/sync-and-notify.mjs`, `tests/audit-regression.test.mjs` | إزالة `continue` عند `res.tokenExpired` في الوضع الساعي حتى يستكمل تنفيذ Morning Digest مع تحذير انتهاء التوكن؛ توحيد نافذة الصباح (`isMorningWindowEligible`: الساعات 9–13 بتوقيت القاهرة) بين `MODE=morning` و`MODE=hourly` مع حماية التكرار لكل قناة بتاريخ الإرسال؛ وإعادة قراءة ودمج `last_emergency_alerts` من قاعدة البيانات داخل `saveAlertsStore()`. |
| **P0-2 منع Partial Sync من إفساد الملخصات والتنبيهات وSnapshot** | مُصلح في الكود، بانتظار تحقق إنتاج | `js/meta.js`, `scripts/sync-and-notify.mjs` | إدخال `partialError` و`truncated` في `sectionErrors`؛ الحفاظ على ملخصات الحساب (`fb_ad_spend_today`, `fb_active_campaigns`, `fb_daily_budget`) و`comparison` عند فشل أي قسم؛ منع توليد `silentStop` / `zeroResultsBurn` / `adFatigue` / `cprSpike` على بيانات جزئية/مقطوعة؛ وعدم استبدال `monthlySnapshots` كامل بنسخة ناقصة (`partial: true` فقط إن لم يوجد Snapshot مكتمل). |
| **P0-3 محاسبة الماتريال و`seenPostIds`** | مُصلح في الكود، بانتظار تحقق إنتاج | `js/meta.js`, `scripts/sync-and-notify.mjs`, `tests/audit-regression.test.mjs` | توحيد الفلترة عبر `collectVerifiedPostItems` واستخدام متغيرات Fallback الفعلية (`pubPostsJ`, `postsCleanJ`, `feedJ`, `reelsJ`, `photosJ`)؛ والمحاسبة بـ `seenPostIds` (حتى 250 ID) + `materialWatermarkMs` لخصم منشورات اليوم نفسه بدقة وحفظ IDs حتى عند ماتريال صفر دون تكرار عند إعادة Sync. |
| **P0-4 Share Allowlist والـ Grants وترحيل القيود** | مُصلح في SQL/الكود، بانتظار تحقق إنتاج | `database/supabase_full_schema.sql`, `js/ui.js`, `js/core.js` | Allowlist داخلية صريحة لـ `periods` (`smm_sanitize_period`) و`dailySeries` (`smm_sanitize_daily_series`) مع `smm_safe_numeric`/`smm_safe_int`؛ فصل فعلي لـ `scope` (`content`/`ads`/`dashboard`)؛ سحب `ALL` من `PUBLIC`/`anon`/`authenticated` على الجداول والدوال ومنح الحد الأدنى صراحة + `SET search_path = public, extensions`؛ ترحيل قيود الجداول القائمة بـ `ALTER TABLE ... NOT VALID` وتعطيل `user_settings.share_token`؛ وربط `LAST_GENERATED_SHARE_OBJ` بـ `user_id` ومسحه عند تغيير الجلسة. |
| **P0-5 Monthly Backup الناقص + Manifest & Checksum** | مُصلح في الكود، بانتظار تحقق إنتاج | `scripts/sync-and-notify.mjs`, `js/focus.js` | رفع سقف `sbFetchAllPaginated` (50,000 صف) بترتيب حتمي `(..., id.asc)` وإرجاع `{ rows, truncated }` ومنع تعليم الشهر كمكتمل عند أي اقتطاع أو خطأ؛ إضافة `manifest` كامل مع `counts` و`sha256Checksum`؛ وقصر الإرسال التلقائي على بريد `Auth` المتحقق منه فقط. *(قيد صريح: ملف JSON غير مشفّر بكلمة مرور)*. |

---

## 2. بنود P1 & P2

| البند | الحالة | التفاصيل |
|---|---|---|
| **P1-1 توسيع Funds Parser** | مُصلح في الكود ومختبر (20 حالة) | معالجة `threshold`/`card limit` مع رصيد أساسي، رفض `available_balance: true`، تقييد `.balance` الاحتياطي بـ `isPrepay === true`، رفض العملة المختلفة عن عملة الحساب، دعم Unicode minus والأقواس المحاسبية، وتوثيق قاعدة `1.500` العشرية في الواجهة والسكريبت معاً. |
| **P1-2 Offline Idempotency وDLQ وSnapshot** | مُصلح في الكود، بانتظار تحقق إنتاج | توليد `client_op_id` قبل Insert الأونلاين (`tasks` و`side_tasks`)، إلغاء Fallback الصامت بلا Idempotency، قصر قبول `23505` على تعارض `client_op_id`، تشديد فحص `ownerId`/`schemaVersion=1421`/`savedAt` في Snapshot، ومراجعة/إعادة محاولة/مسح للـ DLQ من كبسولة الأوفلاين. |
| **P1-3 Load Pagination & Generation Guard** | مُصلح في الكود | `fetchPaginatedCore` + `LOAD_GEN_ID` في `js/core.js`، فحص أخطاء جميع الاستعلامات، وعدم حفظ Snapshot عند أي فشل أو اقتطاع. |
| **P1-4 Import / CSV** | تحسّن جزئي | حدود 2MB و500 صف لـ CSV في `js/focus.js`؛ ما زال `Merge Import` الذري الكامل خارج `import_workspace_replace` مؤجلاً لإصدار لاحق. |
| **P1-5 Timezone (`Africa/Cairo`), Midnight & Voice Cancel** | مُصلح في الكود | توحيد `getLocalToday()` على `Africa/Cairo`، Midnight Rollover آمن في Read-only ولا يقاطع Modals مفتوحة، وVoice `VOICE_GEN_ID` + `VOICE_FETCH_CTRL` (`AbortController`) لإلغاء طلب Gemini النشط حتى في Text Fallback. |
| **P1-6 Edge Proxy** | قالب محصّن ومعطّل افتراضياً | إضافة Validation دلالي للـ Payload (حظر `tools`/`fileData`/`systemInstruction` وحد `maxOutputTokens<=2048` و128KB وTimeout 25s) وفحص `EDGE_PROXY_URL` في `js/ai.js`. **غير جاهز للنشر متعدد المستخدمين** قبل نقل Rate Limit/Quota لقاعدة بيانات دائمة وإضافة Meta Proxy. |
| **P1-7 Supply Chain & SW Allowlist** | جزئي | تضييق SW CDN Allowlist لمسارات الخطوط و`@supabase/supabase-js@2` فقط. **يتطلب خطوة على جهاز به Node:** توليد `package-lock.json`، التحويل لـ `npm ci --ignore-scripts`، تثبيت Actions بـ Commit SHA، وتثبيت SRI لـ Supabase JS. |
| **P1-8 Push Allowlist & PII Logs** | مُصلح في الكود/SQL | قيد `chk_push_endpoint_allowlist_v1421` + `isAllowedPushEndpoint()`، قصر Backup على بريد Auth المتحقق منه، وإخفاء جزء الإيميل والـ UID في Logs. |
| **P2 Maskable Icons, AI Cache Cap & Behavioral Tests** | مُصلح في الكود | أيقونات Maskable حقيقية بهامش أمان (`icon-maskable-192.png`, `icon-maskable-512.png`)، حد أقصى 30 عنصر لكاش AI، واختبارات سلوكية في `tests/audit-regression.test.mjs`. |

---

## 3. خطوات الترحيل والتحقق الحي المطلوبة قبل اعتماد الإنتاج
1. أخذ نسخة احتياطية كاملة لقاعدة Supabase قبل الترحيل.
2. تشغيل `database/supabase_full_schema.sql` في Supabase SQL Editor ثم جرد السياسات:
   ```sql
   SELECT tablename, policyname, roles, cmd FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;
   ```
3. تشغيل `npm test` محلياً والتأكد من نجاح كافة الاختبارات.
4. اختبار العزل الحي بحسابين مختلفين + `anon` على الجداول و`share_links` وفحص JSON الخام لـ `get_shared_dashboard` لكل Scope (`dashboard`, `content`, `ads`).
5. اختبار `Import Replace` بملف فاسد للتأكد من Rollback، واختبار `Morning Digest` مع توكن منتهي.
