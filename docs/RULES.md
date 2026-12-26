# قواعد العمل والهندسة الصارمة — Tantawi Factory ERP (`RULES.md`)

> يجب قراءة هذا الملف وملف `SCHEMA.md` والالتزام بهما حرفياً قبل كتابة أي سطر كود أو مراجعته.

---

## 1. العزل المعماري للمصنعين (Multi-DB Isolation)
1. النظام يعمل بقاعدتي بيانات منفصلتين تماماً: `factory_1` و `factory_2` (كود واحد، داتابيزين مستقلتين).
2. يعمل Middleware `ResolveFactoryDatabase` على كل مسارات الـ API **قبل** `auth:sanctum` لتحديد الـ Connection من هيدر `X-Factory`.
3. لا يُسمح مطلقاً بأي استعلام عابر بين القاعدتين أو مشاركة أرصدة أو فواتير أو توكنات أو مرفقات بين المصنعين.
4. المرفقات تُخزَّن في مجلد معزول لكل مصنع (`storage/app/private/{factory_key}/attachments/...`) وتُقدَّم عبر روابط موقّعة مرتبطة بالمصنع.
5. أي Migration أو Seeder يجب أن يُشغَّل عبر `php artisan factories:migrate` ليُطبَّق على قاعدتي البيانات بالتساوي.

---

## 2. القواعد المحاسبية وسلامة الأرقام بالملايين (Financial & Precision Rules)
1. **ممنوع `FLOAT` أو `DOUBLE`** في MySQL أو PHP أو الحسابات المالية والوزنية؛ كل المبالغ `DECIMAL(12,2)`، وتكلفة الوحدة (`unit_cost`) `DECIMAL(14,4)` (لضمان دقة المستلزمات الصغيرة مثل الكيس والتيكت)، وكل الأوزان والكميات `DECIMAL(12,3)` (مثل `405.400` ك أو `7.500` دستة).
2. **ممنوع إجراء عمليات حسابية بالـ PHP Float (`+`, `-`, `*`, `/` العادية)** على المبالغ أو الأوزان أو التحويلات داخل الخدمات المحاسبية؛ يجب تغليف كل الحسابات في Helper يعتمد على **`bcmath`** (`bcadd`, `bcsub`, `bcmul`, `bcdiv`, `bccomp`) أو حسابات عشرية دقيقة محكومة.
3. **التحويلات بين الوحدات (`دستة ↔ قطعة` و `قائم - غلاف = صافي`)**:
   - الصنف بالدستة (`dozen`) يملك `pieces_per_unit = 12`؛ استهلاك التغليف 1:1 يُحسب عبر `bcmul` (`produced_quantity * pieces_per_unit * qty_per_piece`) بدقة تامة.
   - في فواتير المشتريات: `net_quantity = gross_quantity - tare_weight`؛ ويُمنع قبول `tare_weight >= gross_quantity` أو قيم سالبة.
4. **قاعدة الأرصدة الموحدة في `parties.current_balance`**:
   - **التاجر (`trader`)**: الرصيد الموجب = لنا عنده.
   - **المورد (`supplier`)**: الرصيد الموجب = علينا ليه.
   - كل سطر في `party_ledger` يسجل `addition` أو `deduction` و `balance_after`؛ ويجب أن يطابق آخر `balance_after` رصيد `parties.current_balance` في كل لحظة.
5. **المعاملات والأقفال (`Transactions & Locks`)**:
   - كل حركة تمس المخزون أو الـ `stock_lots` أو رصيد الطرف تتم داخل `DB::transaction()` مع `lockForUpdate()`.
   - ترتيب الأقفال لمنع Deadlock: (1) `parties` -> (2) `items` مرتبة بـ `id` تصاعدياً -> (3) `stock_lots` مرتبة بـ `id` تصاعدياً.
6. **ممنوع `DELETE` أو التعديل المباشر بعد الترحيل**: التصحيح فقط عبر إلغاء بقيد عكسي (`cancel`)، ويُمنع إلغاء فاتورة شراء أو أمر تشغيل استُهلك جزء من الـ `stock_lot` الخاص به (`remaining_qty < initial_qty`).
7. **الشيكات الآجلة (`pending`)**: لا تغير `party_ledger` أو `current_balance` عند إنشائها؛ تُخصم فقط عندما يؤكد المالك تحصيلها يدوياً (`clear`).

---

## 3. المعمارية النظيفة ومبادئ SOLID و Single Responsibility (Clean Code & Modularity)
1. **مبدأ المسؤولية الواحدة (`Single Responsibility Principle - SRP`) إلزامي في كل ملف**:
   - **لا توجد God Controllers ولا God Services ولا God Components**.
   - في Laravel (`app/`): تُنظَّم الأعمال في **Modules** واضحة داخل `app/Modules/<ModuleName>/` (مثل `Factory`, `Auth`, `Settings`, `Catalog`, `Parties`, `Purchases`, `Production`, `Sales`, `Payments`, `Returns`, `Expenses`, `Analytics`, `Attachments`)، وتنقسم بداخلها بمسؤولية واحدة:
     - `Controllers/`: استقبال Request واستدعاء Action/Service وإرجاع Response/Resource فقط (لا يحتوي منطق أعمال أو Queries معقدة).
     - `Requests/`: قواعد التحقق والرسائل العربية فقط.
     - `Services/` أو `Actions/`: كلاس واحد لكل مهمة واضحة (مثل `CreatePurchaseInvoiceAction`, `CancelPurchaseInvoiceAction`, `AllocateStockLotsService`, `AppendPartyLedgerService`, `MoneyMath`).
     - `Resources/`: تشكيل JSON مطابق لـ `API_CONTRACT.md` فقط.
     - `Models/`: العلاقات والـ Casts فقط.
   - في React (`src/`): يُنظَّم الكود في `src/features/<feature>/` (`api/`, `components/`, `hooks/`, `pages/`, `types/`) + `src/shared/` (مكونات عامة، `MoneyMath` للعرض فقط، تنسيق أرقام وتواريخ، عميل API).
   - أي مكون React يتجاوز ~180–200 سطر أو يخلط بين جلب البيانات (`React Query`) ومنطق النموذج والعرض يجب تقسيمه إلى Hook + Sub-components صغيرة مركّزة.
2. **بقية مبادئ SOLID**:
   - **Open/Closed & Interface Segregation**: استخلاص خدمات مشتركة قابلة لإعادة الاستخدام (`StockLotAllocator`, `PartyLedgerService`, `NumberSequenceService`) بدلاً من تكرار منطق المخزون وكشف الحساب في المشتريات والمبيعات والمرتجعات.
   - **Dependency Inversion**: الـ Controllers تعتمد على Contracts/Services واضحة ومحقونة عبر Constructor Injection لسهولة الاختبار.

---

## 4. قواعد الواجهة وتجربة المستخدم (Calm Simple Arabic UI)
1. **الواجهة عربية 100% للمستخدم**: كل عنوان، زرار، جدول، رسالة خطأ، تنبيه، وإشعار باللغة العربية الواضحة البسيطة المناسبة لصاحب مصنع غير تقني (ممنوع ظهور كلمات إنجليزية تقنية مثل Dashboard, Analytics, Submit, Lots, FIFO في الواجهة؛ نكتب مثلاً: `الرئيسية والإحصائيات`، `دفعات الموردين`، `حفظ الفاتورة`).
2. **الأرقام والتواريخ**: تُعرض الأرقام بالإنجليزية الواضحة (`0-9`) لسهولة القراءة والطباعة، وبوضوح تام للكسور والجرامات.
3. **تصميم هادئ وبسيط بدون تكلف (`Anti-AI-Slop`)**:
   - ألوان هادئة مريحة للعين (خلفية بيضاء دافئة/رمادي فاتح جداً `#F8FAFC` / `#FAF9F6`، كروت بيضاء بحدود خفيفة `#E2E8F0`، لون أساسي أزرق كحلي هادئ أو زيتي غامق، ودرجات واضحة ومحدودة للنجاح/التحذير/الخطأ).
   - **ممنوع تماماً**: ألوان النيون الفاقعة، التدرجات اللونية المبالغ فيها، الظلال المضيئة (`glow`)، أو الحشو البصري والرسوم المشتتة.
4. **البساطة القصوى (صاحب مصنع بسيط)**:
   - أقل عدد ضغطات ممكن لإتمام الفاتورة أو الدفعة.
   - لا حقول معقدة إجبارية لا يحتاجها، ولا جداول مزدحمة بأعمدة زائدة على الموبايل أو الشاشة.
   - تمييز بصري واضح وهادئ بين **مصنع 1** و **مصنع 2** في الشريط العلوي حتى لا يختلطا أبداً.
5. **العمل بدون إنترنت**: الخط العربي (مثل `Cairo` أو `IBM Plex Sans Arabic`) يُحزَم محلياً داخل الـ Bundle (`@fontsource`) ولا يعتمد على Google Fonts CDN.

---

## 5. بوابة الجودة والمراجعة والاختبارات (Multi-Agent Audit & Testing Gate)
لا يُعتمد أي برانش أو موديول إلا بعد استيفاء الآتي:
1. **اختبارات شاملة (`Tests`)**:
   - Backend: اختبارات PHPUnit تغطي كل Endpoint، حالات النجاح، حالات الرفض (`422` / `401`)، عزل المصنعين، الدقة العشرية (`bcmath`)، القيود العكسية، ومنع الرصيد السالب.
   - Frontend: اختبارات Vitest/Testing Library للمكونات والمنطق الحسابي للعرض + نجاح `npm run build` و `tsc --noEmit` بدون أخطاء.
2. **دورة المراجعة الرباعية (4-Agent Review Loop)**:
   - مراجعة **المدير المحاسبي** (الثغرات المالية والملايين والتحويلات).
   - مراجعة **صاحب المصنع البسيط** (سهولة الواجهة وعربيتها وهدوء الألوان).
   - مراجعة **مهندس المعمارية والـ SOLID/SRP** (تقسيم الموديولات ونظافة الكود).
   - مراجعة **كود ريفيو والـ QA والأمان** (الثغرات الأمنية والاختبارات).
   - تستمر حلقة الإصلاح وإعادة المراجعة حتى تصبح الملاحظات الحرجة والمتوسطة **صفراً**.

---

## 6. ثوابت سلامة الإنتاج (Production Integrity Invariants — v1.1.0 / v1.2.0)
1. **المرتجعات مربوطة بالأصل وتتبع التكلفة بالدفعة**: كل مرتجع بيع أو شراء يجب أن يرتبط بالفاتورة والسطر الأصلي (`sales_invoice_item_id` / `purchase_invoice_item_id`)، مع قفل الفاتورة الأصلية قبل الطرف والأصناف، وسقف تراكمي عبر كل أسطر الطلب (`$batchQtyByLotId`)، واشتراط `return_date >= original_invoice.invoice_date`. مرتجع البيع يعكس تكلفة المبيعات (`return_cost_allocations`) بالدفعة الفعلية بدقة `DECIMAL(14,4)`، ومرتجع الشراء (سواء مربوط أو تاريخي) يخصم من دفعة المورد الأصلية (`issueFromExactLot` / `original_lot_id`) فقط دون FIFO عام.
2. **التوالف والفرز الثاني (`damaged_stock_lots` + `damaged_stock_allocations`)**: تُتتبَّع دفعات التوالف بالكمية والتكلفة المرجعية FIFO مع رفض السحب غير المرتبط بدفعة، وحفظ التخصيصات الفعلية (`damaged_stock_allocations`) لعكس الإلغاء بنفس التكلفة الأصلية دون تكلفة صفرية صامتة.
3. **عدم التكرار الإلزامي (`Idempotency-Key`) وإقفال الفترة**: كل عمليات الإنشاء والإلغاء المالية والإنتاجية والمرفقات تشترط `Idempotency-Key` (8–128 حرفاً) مرتبطاً ذرياً بـ `(factory_key, user_id, key, method, path)` مع حجز `in_progress` ومنع إعادة الاستخدام بحمولة مختلفة (`409`) وتنظيف دوري (`factories:cleanup-idempotency`). الإلغاء لا يعيد كتابة ربح فترة مقفلة: المستند الملغي يبقى في تاريخه الأصلي إذا كان `cancelled_at` مسجلاً، ويُرحَّل عكسه في تاريخ الإلغاء، مع اشتراط `reopen_reason` مدقق لإرجاع `period_closed_through`.
4. **عزل المصنعين و`DB_URL`**: يمنع `config/database.php` تمرير `DB_URL` مشترك لاتصالات المصانع، ويتحقق `ConfigFactoryRegistry::assertDistinctDatabases()` من اختلاف `url` الفعلي (إن وُجد) أو `driver|host|port|database`. وفي الواجهة يُعاد تركيب `FactoryLayout` بمفتاح `key={factoryKey}` لتصفير كل النماذج المفتوحة عند التبديل.
5. **نموذج الصلاحيات (RBAC Fail-Closed)**: يعمل النظام افتراضياً بنموذج المالك الواحد (`owner`). أي غياب أو قيمة غير معروفة للدور يُرفض فوراً (`403` / `'none'` بدون fallback إلى `owner`). صلاحيات `owner` وحدها تشمل: الإلغاء، التسويات والجرد، تعديل الأرصدة الافتتاحية والخصومات، المرتجعات التاريخية، تخطي وصفة التغليف، اختيار دفعة يدوية (`preferred_lot_id`)، حذف المرفقات، الإعدادات، سجل التدقيق (`/audit-logs`)، وإدارة المستخدمين (`/auth/users`).
6. **المطابقة الدورية (`factories:reconcile`) والتدقيق (`audit_logs`) والفحص الأمني (`factories:check-security`)**: يجب أن يطابق `items.current_stock` مجموع `stock_lots.remaining_qty`، ويطابق `parties.current_balance` مجموع قيود `party_ledger_entries`. تُسجَّل التعديلات الحساسة في `audit_logs` وتُحظر كلمات المرور الضعيفة في `factories:check-security` دون طباعة أسرار.
