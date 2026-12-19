# نظام إدارة مصنع الطنطاوي (`tantawi`)

نظام ERP محلي (Local Web App) مبني بـ **Laravel (API)** + **React.js (Vite + Tailwind RTL)** + **MySQL 8.4** لإدارة مصنعين معزولين تماماً عبر الشبكة المحلية (Wi-Fi) بدون إنترنت.

## هيكل المشروع
- `docs/RULES.md`: القواعد المحاسبية والهندسية الصارمة.
- `docs/SCHEMA.md`: تصميم جداول MySQL (21 جدولاً في كل قاعدة بيانات مصنع).
- `docs/API_CONTRACT.md`: عقد واجهات البرمجة والـ Headers وشكل الاستجابات.
- `backend/`: مشروع Laravel API + Multi-DB (`factory_1` و `factory_2`).
- `frontend/`: واجهة React RTL العربية + الطباعة A4 + ضغط الصور من الموبايل.

## مسار العمل بالبرانشات
- `main`: النسخة المستقرة الجاهزة للتشغيل في المصنع.
- `develop`: برانش التكامل والاختبار.
- `feat/01-foundation-auth` إلى `feat/07-uploads-print-deploy`: برانشات الفيتشرز المتتابعة.
