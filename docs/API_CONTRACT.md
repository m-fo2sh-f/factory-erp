# عقد واجهات البرمجة (`API_CONTRACT.md`) — Tantawi Factory ERP

## 1. الترويسات الأساسية (Headers)
كل طلبات `/api/v1/*` (عدا مسار الاكتشاف العام `GET /api/v1/factories`) تعتمد على:
- `Accept: application/json`
- `X-Factory: factory_1 | factory_2` *(إلزامي على مسارات المصنع، بما فيها `/auth/login`)*
- `Authorization: Bearer <token>` *(لكل المسارات المحمية)*
- `Idempotency-Key: <unique-key-8-to-128-chars>` *(إلزامي في `POST` لجميع العمليات المالية والإنتاجية والإلغاءات ورفع المرفقات — يرجع `422` عند الغياب و`409` عند إعادة الاستخدام بحمولة مختلفة أو طلب قيد التنفيذ)*

## 2. شكل الاستجابة الموحد (Standard Envelope)

### نجاح طلب عادي:
```json
{
  "success": true,
  "message": "تم الحفظ بنجاح",
  "data": { ... }
}
```

### نجاح طلب بقائمة مرقمة (Pagination):
```json
{
  "success": true,
  "data": [ ... ],
  "meta": {
    "current_page": 1,
    "last_page": 5,
    "per_page": 25,
    "total": 120
  }
}
```

### أخطاء التحقق والمنطق (`422` / `401` / `404` / `409`):
```json
{
  "success": false,
  "message": "الكمية المطلوبة غير متوفرة في المخزن",
  "errors": {
    "items.0.quantity": ["الرصيد المتاح حالياً 12.500 فقط"]
  }
}
```

## 3. خريطة المسارات (Endpoints Map)

### المصادقة والإعدادات (Branch 1)
- `GET /api/v1/factories` — إرجاع قائمة المصانع المتاحة (المفاتيح والأسماء المعروضة من قاعدة كل مصنع) لشاشة الدخول.
- `POST /api/v1/auth/login` — `{ username, password }` + هيدر `X-Factory`.
- `POST /api/v1/auth/logout` — إلغاء التوكن الحالي.
- `GET /api/v1/auth/me` — بيانات المستخدم وإعدادات المصنع الحالي.
- `GET /api/v1/settings` — قراءة إعدادات المصنع الحالي.
- `PUT /api/v1/settings` — تحديث بيانات المصنع المطبوعة (الاسم، الوصف، العنوان، التليفونات، تذييل الفاتورة).
- `PUT /api/v1/settings/password` — تغيير كلمة المرور.
- `GET/POST/PUT /api/v1/auth/users` — إدارة المستخدمين والأدوار (`owner` فقط، كلمة مرور `>= 10` أحرف، يمنع إيقاف آخر مالك نشط).
- `GET /api/v1/audit-logs` — سجل التدقيق (`owner` فقط).

### البيانات الأساسية (Branch 2)
- `GET/POST/PUT /api/v1/items` & `GET /api/v1/items/{id}` (تتضمن `stock_lots` النشطة + تاريخ آخر أسعار التوريد والبيع).
- `PUT /api/v1/items/{id}/packaging` — ضبط وصفة التغليف الافتراضية (أكياس/بوسترات) للمنتج التام.
- `GET/POST/PUT /api/v1/parties` & `GET /api/v1/parties/{id}` (موردين وتجار، مع دعم `type` و `supplier_category`).
- `GET /api/v1/parties/{id}/last-price?item_id=...` — إرجاع آخر سعر تعامل لهذا الصنف مع هذا التاجر/المورد (مهم للفواتير والمرتجعات).

### فواتير المشتريات (Branch 3)
- `GET/POST /api/v1/purchase-invoices` & `GET /api/v1/purchase-invoices/{id}`
- `POST /api/v1/purchase-invoices/{id}/cancel` — إلغاء بقيد عكسي كامل.

### التشغيل والمخزن (Branch 4)
- `GET/POST /api/v1/production-batches` & `POST /api/v1/production-batches/{id}/cancel`
- `GET/POST /api/v1/shop-floor-issues` & `POST /api/v1/shop-floor-issues/{id}/cancel`
- `GET/POST /api/v1/stock-adjustments` (تسوية جرد، رصيد افتتاحي، إصلاح توالف، إعدام توالف).
- `GET /api/v1/items/{id}/movements` — كارت حركة الصنف.

### فواتير المبيعات (Branch 5)
- `GET/POST /api/v1/sales-invoices` & `GET /api/v1/sales-invoices/{id}`
- `POST /api/v1/sales-invoices/{id}/cancel` — إلغاء بقيد عكسي كامل.

### الدفعات، المرتجعات، المصروفات، والـ Analytics (Branch 6)
- `GET/POST /api/v1/payments` (دفعات + شيكات آجلة + خصومات تسوية).
- `POST /api/v1/payments/{id}/clear` — تأكيد تحصيل شيك آجل يدوياً (يرحّل للـ `party_ledger`).
- `POST /api/v1/payments/{id}/bounce` — تسجيل ارتداد شيك آجل.
- `POST /api/v1/payments/{id}/cancel` — إلغاء دفعة أو خصم مسجل بقيد عكسي.
- `GET /api/v1/parties/{id}/ledger` — كشف الحساب الزمني بالفلتر التاريخي (`from`, `to`) مع الرصيد الافتتاحي والختامي.
- `GET/POST /api/v1/returns` & `POST /api/v1/returns/{id}/cancel`
- `GET /api/v1/returns/returnable-invoices?search=...` — الفواتير القابلة للإرجاع مع `meta.has_more`.
- `GET /api/v1/returns/supplier-lots?party_id=...&item_id=...` — دفعات المورد لإثبات مرتجع الشراء التاريخي (`original_lot_id`).
- `GET/POST /api/v1/expenses` & `POST /api/v1/expenses/{id}/cancel`
- `GET /api/v1/analytics/summary?from=...&to=...` — إحصائيات المدة + النواقص + الشيكات القريبة + أرصدة التجار والموردين.

### المرفقات والصور (Branch 7)
- `POST /api/v1/attachments` — رفع صورة مضغوطة (`multipart/form-data`: `attachable_type`, `attachable_id`, `file`, `caption`).
- `GET /api/v1/attachments/{attachment}/file` — عرض الصورة بشكل آمن ومؤقت عبر Signed URL أو مصادقة المصنع.
- `DELETE /api/v1/attachments/{attachment}` — حذف مرفق صورة فقط (لا يحذف أي قيد مالي).
