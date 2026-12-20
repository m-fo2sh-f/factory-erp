# هيكل قاعدة البيانات الكامل — Tantawi Factory ERP (`SCHEMA.md`)

> يُنفَّذ هذا الـ Schema بالكامل داخل كل قاعدة بيانات مصنع مستقلة (`tantawi_factory_1` و `tantawi_factory_2`) باستخدام MySQL 8.4 (InnoDB / `utf8mb4_unicode_ci`).

---

## المجموعة 1: الإعدادات والمستخدمون

### 1. `users`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `name` | `VARCHAR(120)` | اسم المالك أو المسؤول |
| `username` | `VARCHAR(60) UNIQUE` | اسم الدخول (بدلاً من الإيميل) |
| `password` | `VARCHAR(255)` | bcrypt/argon2 hash |
| `is_active` | `BOOLEAN DEFAULT 1` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 2. `factory_settings`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | صف واحد لكل مصنع |
| `factory_name` | `VARCHAR(150)` | مثال: مصنع الطنطاوي للملابس الداخلية |
| `subtitle` | `VARCHAR(150) NULL` | مثال: المحلة الكبرى - المنطقة الصناعية |
| `phones` | `TEXT NULL` | أرقام المالك والشركاء للطباعة على الفاتورة |
| `address` | `VARCHAR(255) NULL` | |
| `invoice_footer_notes` | `TEXT NULL` | ملاحظات أسفل الفاتورة A4 |
| `created_at`, `updated_at` | `TIMESTAMP` | |

*(بالإضافة لجدول `personal_access_tokens` الخاص بـ Laravel Sanctum داخل نفس القاعدة لعزل التوكنات فيزيائياً).*

---

## المجموعة 2: الأصناف والمخزون والتتبع بالدفعات

### 3. `items`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `code` | `VARCHAR(50) UNIQUE` | كود الصنف |
| `name` | `VARCHAR(150)` | اسم الصنف (مثل: فاسيه مكس، بيجامة زرار) |
| `type` | `ENUM('fabric','supply','finished')` | قماش / مستلزمات / منتج تام |
| `unit` | `ENUM('kg','piece','dozen','pack','cone')` | الوحدة الأساسية للصنف |
| `pieces_per_unit` | `INT UNSIGNED DEFAULT 1` | `12` للدستة و`1` لغيرها (لتحويل التغليف 1:1) |
| `description` | `TEXT NULL` | وصف الشكل أو الاستخدام |
| `image_path` | `VARCHAR(255) NULL` | صورة اختيارية للصنف |
| `current_stock` | `DECIMAL(12,3) DEFAULT 0.000` | الرصيد السليم القابل للاستخدام/البيع |
| `damaged_stock` | `DECIMAL(12,3) DEFAULT 0.000` | رصيد التوالف / الفرز التاني |
| `min_stock` | `DECIMAL(12,3) DEFAULT 0.000` | حد التنبيه للنواقص |
| `default_cost_price` | `DECIMAL(12,2) DEFAULT 0.00` | السعر الافتراضي للشراء/التكلفة |
| `default_sale_price` | `DECIMAL(12,2) NULL` | السعر الافتراضي للبيع |
| `is_active` | `BOOLEAN DEFAULT 1` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 4. `item_packaging_defaults` (وصفة التغليف الافتراضية الاختيارية للمنتج التام)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `finished_item_id` | `FK -> items.id` | الموديل التام |
| `supply_item_id` | `FK -> items.id` | الكيس / البوستر / التيكت |
| `qty_per_piece` | `DECIMAL(12,3) DEFAULT 1.000` | الكمية المستهلكة للقطعة الواحدة |
| `UNIQUE(finished_item_id, supply_item_id)` | | |

### 5. `stock_lots` (تتبع كل توريدة أو دفعة إنتاج برصيدها المتبقي ومصدرها وسعرها)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `item_id` | `FK -> items.id` | |
| `party_id` | `FK -> parties.id NULL` | المورد (أو مصدر التوريدة) |
| `source_type` | `ENUM('purchase','opening','production','sales_return','adjustment')` | مصدر الدفعة |
| `source_id` | `BIGINT UNSIGNED NULL` | معرف السجل المنشئ للدفعة |
| `rolls_count` | `INT UNSIGNED NULL` | عدد الأتواب (للقماش) |
| `unit_cost` | `DECIMAL(14,4)` | تكلفة الوحدة الفعلية لهذه الدفعة (بدقة 4 أرقام للمستلزمات الصغيرة) |
| `initial_qty` | `DECIMAL(12,3)` | الكمية الأصلية الداخلة |
| `remaining_qty` | `DECIMAL(12,3)` | الرصيد المتبقي حالياً من هذه الدفعة |
| `received_date` | `DATE` | تاريخ الاستلام/الإنتاج (أساس الـ FIFO) |
| `notes` | `VARCHAR(255) NULL` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |
| **Index** | `(item_id, remaining_qty, received_date, id)` | لتسريع الـ FIFO واستعراض دفعات الموردين |

### 6. `stock_lot_allocations` (سجل تفصيل السحب من كل Lot لسهولة حساب COGS وعكس الإلغاء)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `allocatable_type` | `VARCHAR(80)` | `sales_invoice_item`, `production_material`, `shop_floor_issue_item`, `return_item`, `stock_adjustment` |
| `allocatable_id` | `BIGINT UNSIGNED` | |
| `stock_lot_id` | `FK -> stock_lots.id` | |
| `quantity` | `DECIMAL(12,3)` | الكمية المسحوبة من هذه الدفعة |
| `unit_cost` | `DECIMAL(14,4)` | تكلفة الوحدة في الدفعة وقت السحب |
| `created_at` | `TIMESTAMP` | |
| **Index** | `(allocatable_type, allocatable_id)` | |

### 7. `stock_movements` (كارت حركة الصنف)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `item_id` | `FK -> items.id` | |
| `stock_lot_id` | `FK -> stock_lots.id NULL` | |
| `stock_bucket` | `ENUM('normal','damaged') DEFAULT 'normal'` | المخزن السليم أم التوالف |
| `direction` | `ENUM('in','out')` | وارد / منصرف |
| `quantity` | `DECIMAL(12,3)` | |
| `unit_cost` | `DECIMAL(14,4)` | |
| `stock_after` | `DECIMAL(12,3)` | الرصيد في نفس الـ Bucket بعد الحركة |
| `reference_type` | `VARCHAR(80)` | |
| `reference_id` | `BIGINT UNSIGNED` | |
| `notes` | `VARCHAR(255) NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at` | `TIMESTAMP` | |
| **Index** | `(item_id, created_at)` | |

---

## المجموعة 3: الموردون والتجار والدفعات وكشف الحساب

### 8. `parties`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `name` | `VARCHAR(150)` | اسم التاجر أو المورد |
| `phone` | `VARCHAR(50) NULL` | |
| `address` | `VARCHAR(255) NULL` | |
| `type` | `ENUM('supplier','trader')` | مورد / تاجر |
| `supplier_category` | `ENUM('fabric','supplies','general') NULL` | تصنيف المورد |
| `opening_balance` | `DECIMAL(12,2) DEFAULT 0.00` | رصيد أول المدة |
| `current_balance` | `DECIMAL(12,2) DEFAULT 0.00` | الرصيد الحالي (موجب للتاجر = لنا عنده، وللمورد = علينا ليه) |
| `notes` | `TEXT NULL` | |
| `is_active` | `BOOLEAN DEFAULT 1` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 9. `payments` (الدفعات النقدية/التحويلات، الشيكات الآجلة، وخصومات التسوية)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `payment_number` | `VARCHAR(50) UNIQUE` | رقم السند |
| `party_id` | `FK -> parties.id` | |
| `direction` | `ENUM('in','out')` | `in`: تحصيل من تاجر / استرداد، `out`: دفع لمورد / رد كاش |
| `kind` | `ENUM('payment','discount') DEFAULT 'payment'` | دفعة أم خصم تسوية (مثل خصم شتوي) |
| `method` | `ENUM('cash','bank','instapay','cheque','discount')` | طريقة الدفع |
| `amount` | `DECIMAL(12,2)` | |
| `cheque_number` | `VARCHAR(80) NULL` | |
| `due_date` | `DATE NULL` | ميعاد استحقاق الشيك |
| `status` | `ENUM('cleared','pending','bounced','cancelled') DEFAULT 'cleared'` | الشيك الآجل يبدأ `pending` ولا يخصم الرصيد حتى يُؤكد يدوياً |
| `payment_date` | `DATE` | |
| `cleared_at` | `TIMESTAMP NULL` | وقت تأكيد تحصيل الشيك |
| `reference_type` | `VARCHAR(80) NULL` | ربط اختياري بفاتورة/مرتجع نشأت منه الدفعة |
| `reference_id` | `BIGINT UNSIGNED NULL` | معرف الفاتورة أو المرتجع |
| `notes` | `VARCHAR(255) NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |
| **Index** | `(status, due_date)` | لتنبيهات الشيكات القريبة |

### 10. `party_ledger` (كشف الحساب الزمني الموحد)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `party_id` | `FK -> parties.id` | |
| `transaction_date` | `DATE` | |
| `entry_type` | `ENUM('opening_balance','invoice','payment','return','discount','reversal')` | |
| `reference_type` | `VARCHAR(80) NULL` | |
| `reference_id` | `BIGINT UNSIGNED NULL` | |
| `addition` | `DECIMAL(12,2) DEFAULT 0.00` | زيادة على الرصيد |
| `deduction` | `DECIMAL(12,2) DEFAULT 0.00` | تنزيل من الرصيد |
| `balance_after` | `DECIMAL(12,2)` | الرصيد بعد السطر |
| `description` | `VARCHAR(255)` | البيان المطبوع في كشف الحساب |
| `created_by` | `FK -> users.id NULL` | |
| `created_at` | `TIMESTAMP` | |
| **Index** | `(party_id, transaction_date, id)` | لتسريع طباعة كشف الحساب بالترتيب |

---

## المجموعة 4: الفواتير (المشتريات والمبيعات)

### 11. `purchase_invoices`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `invoice_number` | `VARCHAR(50) UNIQUE` | رقم النظام الداخلي |
| `supplier_invoice_ref` | `VARCHAR(80) NULL` | رقم فاتورة المورد الورقية (اختياري) |
| `party_id` | `FK -> parties.id` | المورد |
| `invoice_date` | `DATE` | |
| `subtotal` | `DECIMAL(12,2)` | |
| `discount` | `DECIMAL(12,2) DEFAULT 0.00` | |
| `total_amount` | `DECIMAL(12,2)` | |
| `paid_amount` | `DECIMAL(12,2) DEFAULT 0.00` | المدفوع وقت الفاتورة |
| `previous_balance_snapshot` | `DECIMAL(12,2) DEFAULT 0.00` | الحساب السابق وقت الإصدار للطباعة |
| `status` | `ENUM('posted','cancelled') DEFAULT 'posted'` | |
| `notes` | `TEXT NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 12. `purchase_invoice_items`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `purchase_invoice_id` | `FK -> purchase_invoices.id` | |
| `item_id` | `FK -> items.id` | |
| `rolls_count` | `INT UNSIGNED NULL` | عدد الأتواب (اختياري) |
| `gross_quantity` | `DECIMAL(12,3)` | الوزن القائم |
| `tare_weight` | `DECIMAL(12,3) DEFAULT 0.000` | خصم الغلاف/المواسير |
| `quantity` | `DECIMAL(12,3)` | الوزن الصافي الداخل للمخزن (`gross - tare`) |
| `unit_price` | `DECIMAL(12,2)` | السعر/الفئة |
| `subtotal` | `DECIMAL(12,2)` | الإجمالي (قابل للتعديل البسيط عند تقريب المورد) |

### 13. `sales_invoices`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `invoice_number` | `VARCHAR(50) UNIQUE` | رقم الفاتورة المسلسل |
| `party_id` | `FK -> parties.id` | التاجر |
| `invoice_date` | `DATE` | |
| `packages_count` | `INT UNSIGNED NULL` | عدد الطرود |
| `subtotal` | `DECIMAL(12,2)` | |
| `discount` | `DECIMAL(12,2) DEFAULT 0.00` | |
| `total_amount` | `DECIMAL(12,2)` | |
| `paid_amount` | `DECIMAL(12,2) DEFAULT 0.00` | المدفوع وقت الاستلام |
| `previous_balance_snapshot` | `DECIMAL(12,2) DEFAULT 0.00` | الرصيد السابق وقت الإصدار |
| `total_cogs` | `DECIMAL(12,2) DEFAULT 0.00` | تكلفة البضاعة المباعة من الـ Lots |
| `status` | `ENUM('posted','cancelled') DEFAULT 'posted'` | |
| `notes` | `TEXT NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 14. `sales_invoice_items`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `sales_invoice_id` | `FK -> sales_invoices.id` | |
| `item_id` | `FK -> items.id` | |
| `stock_bucket` | `ENUM('normal','damaged') DEFAULT 'normal'` | بيع سليم أم فرز تاني |
| `quantity` | `DECIMAL(12,3)` | الكمية (دستة بكسور أو قطعة) |
| `unit_price` | `DECIMAL(12,2)` | |
| `subtotal` | `DECIMAL(12,2)` | |
| `cogs_amount` | `DECIMAL(12,2) DEFAULT 0.00` | تكلفة الكمية المباعة من هذا السطر |

---

## المجموعة 5: التشغيل والتقفيل وصرف الصالة والتسويات

### 15. `production_batches` (تسجيل تقفيل الشيفت)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `batch_code` | `VARCHAR(50) UNIQUE` | |
| `finished_item_id` | `FK -> items.id` | المنتج التام |
| `produced_quantity` | `DECIMAL(12,3)` | الكمية المنتجة بوحدة الصنف (دستة أو قطعة) |
| `waste_kg` | `DECIMAL(12,3) DEFAULT 0.000` | هالك القصاقيص |
| `total_material_cost` | `DECIMAL(12,2) DEFAULT 0.00` | مجموع تكلفة الخامات المسحوبة |
| `unit_cost` | `DECIMAL(14,4) DEFAULT 0.0000` | تكلفة الوحدة التامة من الخام |
| `batch_date` | `DATE` | |
| `status` | `ENUM('posted','cancelled') DEFAULT 'posted'` | |
| `notes` | `TEXT NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 16. `production_materials`
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `production_batch_id` | `FK -> production_batches.id` | |
| `item_id` | `FK -> items.id` | قماش / كيس / بوستر / خيط |
| `quantity_used` | `DECIMAL(12,3)` | |
| `total_cost` | `DECIMAL(12,2)` | التكلفة الفعلية من الـ Lots المسحوب منها |
| `preferred_lot_id` | `FK -> stock_lots.id NULL` | لو حدد المالك دفعة بعينها |

### 17. `shop_floor_issues` & `shop_floor_issue_items` (إذن صرف مجمّع للصالة — الخيوط والمستهلكات)
- `shop_floor_issues`: `id, issue_number (UNIQUE), issue_date, status ('posted','cancelled'), notes, created_by, timestamps`
- `shop_floor_issue_items`: `id, shop_floor_issue_id, item_id, quantity DECIMAL(12,3), total_cost DECIMAL(12,2), preferred_lot_id NULL`

### 18. `stock_adjustments` (تسوية جرد / رصيد افتتاحي / إصلاح أو إعدام توالف)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `adjustment_number` | `VARCHAR(50) UNIQUE` | |
| `item_id` | `FK -> items.id` | |
| `stock_bucket` | `ENUM('normal','damaged') DEFAULT 'normal'` | |
| `adjustment_type` | `ENUM('count_correction','opening_stock','repair_to_normal','damaged_writeoff')` | نوع الحركة |
| `system_qty_before` | `DECIMAL(12,3)` | الرصيد قبل التسوية |
| `actual_qty_after` | `DECIMAL(12,3)` | الرصيد الفعلي بعد التسوية |
| `diff_qty` | `DECIMAL(12,3)` | الفرق (`+` أو `-`) |
| `unit_cost` | `DECIMAL(14,4) DEFAULT 0.0000` | |
| `total_cost` | `DECIMAL(12,2) DEFAULT 0.00` | |
| `party_id` | `FK -> parties.id NULL` | مورد اختياري في الرصيد الافتتاحي |
| `adjustment_date` | `DATE` | |
| `status` | `ENUM('posted','cancelled') DEFAULT 'posted'` | |
| `notes` | `VARCHAR(255) NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 19. `number_sequences` (تسلسل أرقام الفواتير والسندات بدون تضارب)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `key` | `VARCHAR(60) PK` | مثل `sales_invoice`, `purchase_invoice`, `payment`, `return`, `batch` |
| `prefix` | `VARCHAR(20)` | |
| `last_number` | `BIGINT UNSIGNED DEFAULT 0` | يُقفل بـ `lockForUpdate()` عند التوليد |
| `updated_at` | `TIMESTAMP` | |

---

## المجموعة 6: المرتجعات والمصروفات والمرفقات

### 20. `returns` & `return_items`
- `returns`: `id, return_number (UNIQUE), type ENUM('sales_return','purchase_return'), party_id, original_invoice_id NULL, return_date, total_amount DECIMAL(12,2), refunded_amount DECIMAL(12,2) DEFAULT 0, status ENUM('posted','cancelled'), notes, created_by, timestamps`
- `return_items`: `id, return_id, item_id, quantity DECIMAL(12,3), unit_price DECIMAL(12,2), subtotal DECIMAL(12,2), condition ENUM('good','damaged') DEFAULT 'good', stock_lot_id NULL`

### 21. `expenses` (المصروفات اليومية والرواتب)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `expense_number` | `VARCHAR(50) UNIQUE` | |
| `expense_date` | `DATE` | |
| `category` | `ENUM('salaries','electricity','rent','transport','maintenance','other')` | تصنيف المصروف |
| `description` | `VARCHAR(255)` | |
| `amount` | `DECIMAL(12,2)` | |
| `status` | `ENUM('posted','cancelled') DEFAULT 'posted'` | |
| `notes` | `TEXT NULL` | |
| `created_by` | `FK -> users.id` | |
| `created_at`, `updated_at` | `TIMESTAMP` | |

### 22. `attachments` (صور الفواتير والشيكات والإيصالات من الموبايل)
| العمود | النوع | الملاحظات |
| :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED PK` | |
| `attachable_type` | `VARCHAR(80)` | `purchase_invoice`, `sales_invoice`, `payment`, `return`, `expense` |
| `attachable_id` | `BIGINT UNSIGNED` | |
| `file_path` | `VARCHAR(255)` | المسار النسبي داخل مجلد المصنع |
| `original_name` | `VARCHAR(255) NULL` | |
| `mime_type` | `VARCHAR(80)` | |
| `size_bytes` | `INT UNSIGNED` | |
| `caption` | `VARCHAR(255) NULL` | |
| `uploaded_by` | `FK -> users.id` | |
| `created_at` | `TIMESTAMP` | |
| **Index** | `(attachable_type, attachable_id)` | |
