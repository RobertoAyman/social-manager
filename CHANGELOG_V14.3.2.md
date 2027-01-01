# Changelog — Social Manager V14.3.2

تحديث فوق `V14.3.1` لاستعادة **لغة تصميم Apple الأصلية** (الخاصة بـ `V14.2.2` / `V14.0`) مع الحفاظ على كامل إصلاحات الأمان وسلامة البيانات والاختبارات السلوكية:

- إزالة طبقة `css/design-system.css` و`js/design-system.js` التي غيّرت اللون الأساسي إلى التركواز وأزالت ظلال الكروت وخط `Inter`.
- استعادة لوحة ألوان **Apple Blue** الأصلية بالكامل عبر `css/app.css` (مطابق بايتاً ببايت لنسخة `V14.2.2`):
  - **OLED Dark Mode:** `--bg: #000000`، `--accent: #0A84FF`، `--ok: #30D158`، `--warn: #FF9F0A`، `--danger: #FF453A`، `--purple: #BF5AF2`.
  - **Apple Light Mode:** `--bg: #F2F2F7`، `--surface: #FFFFFF`، `--accent: #007AFF`، `--ok: #248A3D`، `--warn: #C96A00`، `--danger: #D70015`.
- استعادة تحميل خط `Inter` بجانب `Cairo` في `index.html`.
- تحديث رقم الإصدار والـ Service Worker Cache إلى `14.3.2` (`smm-pwa-v14-3-2`) لضمان تحديث الكاش بسلاسة فوق `V14.3.1`.
- تحديث اختبارات `tests/audit-regression.test.mjs` لتأكيد سلامة كافة الدوال ومنطق البيانات وثبات لغة تصميم Apple.
- لا يوجد أي تغيير في `database/supabase_full_schema.sql` أو منطق الـ Backend.
