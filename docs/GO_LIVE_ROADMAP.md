# خارطة طريق التجهيز والتسليم الفعلي — مصنع الطنطاوي (بدون Laragon وبدون XAMPP)

> **هدف الدليل:** تجهيز نسخة تشغيل نهائية حقيقية **بدون Laragon وبدون XAMPP وبدون Docker**، وتجربتها على لابتوبك كأنه لابتوب المصنع بالظبط، ثم تجهيز **فلاشة التسليم** وتركيب كل شيء في المصنع من الألف إلى الياء بأمان تام.

---

## قائمة التحضير قبل ما تبدأ بكرة (حاجات تجيبها معاك)

- [ ] **حساب Gmail جديد مخصص للمصنع فقط** (مثلاً `tantawi.factory.backup@gmail.com`) — هنستخدمه لـ **Google Drive** (الباك أب) و**Tailscale** (الوصول من القاهرة).
- [ ] **باسورد قوي لحساب `root` في MariaDB** (احفظه في نوتة آمنة).
- [ ] **باسورد قوي لتشفير ملف الباك أب (`7-Zip AES-256`)** (يديك أنت وصاحب المصنع فقط).
- [ ] **أسماء وتليفونات وعناوين المصنعين الحقيقية** (`مصنع 1` و`مصنع 2`) + كلمات المرور الجديدة لحساب `admin` في كل مصنع.
- [ ] *(اختياري — للتطمين اليومي)* **Telegram Bot Token + Group Chat ID** (لو تحب رسالة يومية بملف الداتابيز المشفّر على تليجرام).
- [ ] **فلاشتين:**
  - **فلاشة 1 (فلاشة التركيب):** عليها ملفات البرنامج والأدوات (بمساحة 4GB+ تكفي).
  - **فلاشة 2 (فلاشة الباك أب الأسبوعي):** تفضل في المصنع (تتوصل يتنسخ عليها الباك أب **وتتفصل فوراً** وتتشال في الدرج).

---

## المرحلة 1 — تحميل الأدوات الرسمية المجانية (على لابتوبك)

> حمّل النسخ الرسمية دي كلها مرة واحدة وحطها في مجلد واحد `C:\tantawi-usb\installers\` عشان تكون جاهزة على الفلاشة:

1. **MariaDB LTS (64-bit Windows MSI)** — بديل MySQL الأخف وبدون ترخيص تجاري  
   - الرابط: `https://mariadb.org/download/`  
   - اختار **Windows x86_64 `.msi`** (إصدار LTS مثل `11.4` أو `10.11`).
2. **PHP 8.3 (x64 Non Thread Safe - Zip)**  
   - الرابط: `https://windows.php.net/download/`  
   - اختار **VS16 x64 Non Thread Safe (Zip)** (خفيف ومثالي مع `php-cgi` + Caddy/FastCGI).
3. **Caddy (Windows amd64 `.zip`)** — الويب سيرفر اللي هيقدّم React ويوجه `/api` لـ PHP على بورت **`80`**  
   - الرابط: `https://caddyserver.com/download` (ملف `caddy.exe` واحد فقط!).
4. **NSSM (Non-Sucking Service Manager)** — لتحويل PHP وCaddy لخدمات Windows تشتغل تلقائياً مع فتح الجهاز  
   - الرابط: `https://nssm.cc/download` (نحتاج فقط `win64\nssm.exe`).
5. **7-Zip (64-bit Windows)** — لضغط وتشفير الباك أب بباسورد  
   - الرابط: `https://www.7-zip.org/`
6. **rclone (Windows amd64 `.zip`)** — لمزامنة الصور الجديدة + رفع الداتابيز على Google Drive  
   - الرابط: `https://rclone.org/downloads/`
7. **Tailscale (Windows + Android/iOS)** — لفتح السيستم من القاهرة عبر 4G بأمان تام بدون دومين أو VPS  
   - الرابط: `https://tailscale.com/download`
8. **Visual C++ Redistributable 2015–2022 (x64)** *(ضروري جداً عشان PHP يشتغل على أي ويندوز نظيف!)*  
   - الرابط: `https://aka.ms/vs/17/release/vc_redist.x64.exe`

---

## المرحلة 2 — هيكل فلاشة التسليم (`C:\tantawi-usb\`)

ده الشكل النظيف اللي هيكون على الفلاشة وهننسخه في المصنع جوه `C:\tantawi`:

```text
tantawi-usb/
├── installers/
│   ├── mariadb-lts-winx64.msi
│   ├── vc_redist.x64.exe
│   ├── 7z-x64.exe
│   └── tailscale-setup.exe
└── tantawi/                         ← ده اللي هيتنسخ كما هو إلى C:\tantawi
    ├── backend/                     ← مشروع Laravel (جاهز بـ vendor/ وبدون بيانات تجريبية!)
    │   ├── .env.production.example
    │   └── public/                  ← ملفات index.php وملفات React المبنية
    ├── frontend-dist/               ← ناتج npm run build (يُقدّمه Caddy مباشرة على :80)
    ├── runtime/
    │   ├── php/                     ← PHP 8.3 المفكوك + php.ini مضبوط
    │   ├── caddy/caddy.exe
    │   ├── nssm/nssm.exe
    │   └── rclone/rclone.exe
    ├── deploy/
    │   ├── Caddyfile                ← يقدّم React ويوجه /api لـ PHP على نفس الـ Origin (:80)
    │   ├── setup-tantawi-server.ps1 ← يثبت الخدمتين + Firewall + أيقونة الديسكتوب
    │   └── remove-tantawi-server.ps1
    ├── scripts/
    │   ├── backup-tantawi.ps1       ← dump + 7-Zip مشفّر + rclone + (اختياري) Telegram
    │   ├── restore-tantawi.ps1      ← استرجاع كامل بأمر واحد في حالة الكوارث
    │   └── copy-to-usb-backup.ps1   ← نسخ سريع للفلاشة الأسبوعية
    └── دليل-الاستخدام-اليومي.txt    ← ورقة مختصرة لصاحب المصنع
```

### إضافات `php.ini` المطلوبة (هنظبطها مع بعض بكرة)
في `C:\tantawi\runtime\php\php.ini` نفعّل الإضافات دي فقط:
- `extension_dir = "ext"`
- `extension=bcmath` *(أساسي لحسابات الفلوس والأوزان!)*
- `extension=pdo_mysql`
- `extension=mysqli`
- `extension=mbstring`
- `extension=fileinfo`
- `extension=gd`
- `extension=openssl`
- `extension=curl`
- `extension=zip`
- `extension=intl`
- `upload_max_filesize = 20M` / `post_max_size = 25M` / `memory_limit = 256M`
- `date.timezone = Africa/Cairo`

---

## المرحلة 3 — السكريبتات اللي هنجهزها مع بعض بكرة

أول ما تديني الأوكي بكرة، هنعمل/نحدّث الـ 4 ملفات دول في الريبو:

1. **`deploy/Caddyfile`**:
   - يستمع على `:80` (لكل أجهزة الواي فاي وTailscale).
   - أي طلب يبدأ بـ `/api/*` يبعته إلى `php-cgi` (`127.0.0.1:9000`) داخل `C:\tantawi\backend\public`.
   - باقي الطلبات يقدّمها مباشرة من `C:\tantawi\frontend-dist` مع `try_files {path} /index.html` (صفر CORS، صفر `:5173`، صفر `:8000`!).
2. **`deploy/setup-tantawi-server.ps1`** *(يُشغَّل كـ Administrator)*:
   - يسجّل خدمة **`TantawiPHP`** عبر NSSM (تشغّل `php-cgi.exe -b 127.0.0.1:9000` تلقائياً مع Windows وتعيد تشغيل نفسها لو وقعت).
   - يسجّل خدمة **`TantawiWeb`** عبر NSSM (تشغّل `caddy.exe run --config C:\tantawi\deploy\Caddyfile`).
   - يفتح بورت **`80`** (Inbound TCP) في Windows Firewall لشبكة `Private` فقط.
   - ينشئ أيقونة **«مصنع الطنطاوي»** على سطح المكتب تفتح:
     ```text
     msedge.exe --app=http://localhost
     ```
     *(أو Chrome تلقائياً لو موجود).*
3. **`scripts/backup-tantawi.ps1`** *(مُطوّر)*:
   - يأخذ `mysqldump` من `tantawi_factory_1` و`tantawi_factory_2` (`--single-transaction --routines --triggers`).
   - يضغطهم بـ **7-Zip بباسورد AES-256** باسم `tantawi-db-YYYY-MM-DD_HHmm.7z`.
   - يحفظ نسخة محلية في `C:\TantawiBackups\db\` (ويحذف الأقدم من 30 يوم).
   - يرفع ملف الداتابيز المشفّر لـ **Google Drive** عبر `rclone copy`.
   - يعمل **مزامنة للصور الجديدة فقط** (`rclone copy` بدون حذف!) من `backend\storage\app\private\` إلى Google Drive.
   - *(اختياري)* يبعت ملف الداتابيز المشفّر إلى **Telegram Bot** رسالة يومية للتطمين.
   - يكتب سجل واضح في `C:\TantawiBackups\backup.log` بالنجاح أو سبب الفشل.
4. **`scripts/restore-tantawi.ps1`**:
   - يفك تشفير آخر ملف `tantawi-db-*.7z` بالباسورد.
   - يرجّع الداتابيزين (`tantawi_factory_1` و`tantawi_factory_2`).
   - يرجّع مجلد الصور `storage\app\private\` من Google Drive أو الفلاشة.

---

## المرحلة 4 — تجربة حقيقية كاملة على لابتوبك بكرة (كأنه لاب المصنع!)

1. **إيقاف بيئة التطوير تماماً:**
   - اقفل Laragon بالكامل (Stop All ثم Exit).
   - اقفل أي تيرمينال شغال فيه `npm run dev` أو `php artisan serve`.
2. **تشغيل `npm run build`** في `frontend/` ونسخ `dist/` إلى `C:\tantawi\frontend-dist`.
3. **تشغيل البيئة الحقيقية** (MariaDB + `setup-tantawi-server.ps1`).
4. **اختبار التشغيل التلقائي بعد Restart:**
   - اعمل **Restart كامل للابتوب**!
   - **متكتبش ولا أمر** — افتح أيقونة **«مصنع الطنطاوي»** من الديسكتوب مباشرة. لازم يفتح في ثانية!
5. **اختبار الموبايل على الواي فاي:**
   - افتح `http://<IP-اللاب>` (بدون أي بورت!) من موبايلك.
   - صوّر ورقة وارفعها على فاتورة وتأكد إنها بتفتح على اللاب.
6. **اختبار Tailscale من الموبايل على باقة 4G (اقفل الواي فاي!):**
   - سطّب Tailscale على اللاب والموبايل بنفس حساب Gmail المصنع.
   - اقفل الواي فاي في موبايلك وشغّل **4G** + شغّل زرار `Tailscale = ON`.
   - افتح `http://<Tailscale-IP-للابتوب>` → سجّل دفعة أو صوّر إيصال → شوفها فوراً على اللاب!
7. **اختبار الباك أب + اختبار الاسترجاع الفعلي (أهم اختبار!):**
   - شغّل `backup-tantawi.ps1` يدوي مرة ← اتأكد إن الملف المشفّر والصور وصلوا على Google Drive (+ Telegram لو مفعّل).
   - جرّب **تمسح فاتورة تجريبية** أو ترجع على **داتابيز اختبار** بـ `restore-tantawi.ps1` ← اتأكد إن الداتا والصور بيرجعوا 100%!
8. **جهّز الفلاشة النظيفة:**
   - تأكد إن `C:\tantawi-usb\` عليه كل الملفات **ومفيش فيه `.env` بكلمات مرور تجريبية ولا داتا تجريبية من `factory_2`**.

---

## المرحلة 5 — يوم التركيب الفعلي في المصنع (خطوة بخطوة — 25–30 دقيقة)

### أولاً: تجهيز لابتوب المصنع (5 دقائق)
1. **إعدادات الطاقة (مهم جداً):**  
   `Settings → System → Power & battery → Screen and sleep`:
   - *When plugged in, put my device to sleep:* **`Never`**
   - *When I close the lid (Control Panel → Power Options):* **`Do nothing`** (لو صاحب المصنع بيقفل شاشة اللاب ويحطه في المكتب وهو على الشاحن).
2. **تفعيل الحماية المجانية ضد فيروسات الفدية:**  
   `Windows Security → Virus & threat protection → Ransomware protection → Controlled folder access = ON` وأضف `C:\TantawiBackups` كـ Protected folder.
3. **اتأكد إن شبكة الواي فاي `Private` وليست `Public`**.
4. ثبّت `vc_redist.x64.exe` و`7z-x64.exe` و`mariadb-lts-winx64.msi` (اختار باسورد `root` قوي وفعّل `Install as service`).

### ثانياً: نسخ وتشغيل السيستم (10 دقائق)
1. انسخ مجلد `tantawi` من الفلاشة إلى **`C:\tantawi`**.
2. أنشئ قاعدتي البيانات (بـ HeidiSQL أو `mariadb.exe`) واضبط حساب `root` على `mysql_native_password` (مهم جداً في MariaDB 12.3 عشان PHP `pdo_mysql` يقبل الاتصال بدلاً من `auth_gssapi_client`!):
   ```sql
   CREATE DATABASE IF NOT EXISTS tantawi_factory_1 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE DATABASE IF NOT EXISTS tantawi_factory_2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('YOUR_PASSWORD');
   ALTER USER 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('YOUR_PASSWORD');
   GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;
   ALTER USER IF EXISTS 'root'@'localhost' IDENTIFIED VIA mysql_native_password USING PASSWORD('YOUR_PASSWORD');
   FLUSH PRIVILEGES;
   ```
3. عدّل `C:\tantawi\backend\.env` بباسورد MariaDB الحقيقي و`APP_ENV=production` و`APP_DEBUG=false`.
4. نفّذ **مرة واحدة فقط** inside `C:\tantawi\backend`:
   ```powershell
   C:\tantawi\runtime\php\php.exe artisan key:generate
   C:\tantawi\runtime\php\php.exe artisan factories:migrate
   C:\tantawi\runtime\php\php.exe artisan factories:seed
   ```
5. شغّل `C:\tantawi\deploy\setup-tantawi-server.ps1` **كـ Administrator**.
6. افتح أيقونة **«مصنع الطنطاوي»** من الديسكتوب ← ادخل لكل مصنع بكلمة المرور القوية التي عيّنتها في `.env` (`FACTORY_1_ADMIN_PASSWORD` / `FACTORY_2_ADMIN_PASSWORD` — يرفض النظام كلمات المرور الضعيفة أو المفقودة في بيئة الإنتاج).
   - من **الإعدادات**: أدخل اسم وعنوان وتليفونات كل مصنع الحقيقية.

### ملحق أمني وتشغيلي إلزامي قبل التسليم النهائي (إصدار 1.1.0)
1. **مستخدمو MariaDB بصلاحيات مقيدة (بدل `root`):**
   - أنشئ مستخدم تطبيق لكل قاعدة بصلاحيات DML فقط:
     ```sql
     CREATE USER 'tantawi_f1'@'127.0.0.1' IDENTIFIED BY '<STRONG_F1_PASS>';
     GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_1.* TO 'tantawi_f1'@'127.0.0.1';
     CREATE USER 'tantawi_f2'@'127.0.0.1' IDENTIFIED BY '<STRONG_F2_PASS>';
     GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_2.* TO 'tantawi_f2'@'127.0.0.1';
     CREATE USER 'tantawi_backup'@'127.0.0.1' IDENTIFIED BY '<STRONG_BACKUP_PASS>';
     GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_1.* TO 'tantawi_backup'@'127.0.0.1';
     GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_2.* TO 'tantawi_backup'@'127.0.0.1';
     FLUSH PRIVILEGES;
     ```
   - *(يُحتفظ بمستخدم منفصل للـ Migrations فقط عند تشغيل `release-to-live.ps1`.)*
2. **تقييد حساب خدمات Windows (`NSSM`):**
   - أنشئ حساب Windows محلي قياسي (غير Admin) مثل `tantawi_svc` وامنحه صلاحية Modify فقط على `C:\tantawi\backend\storage` و`C:\tantawi\runtime\caddy` وRead على باقي `C:\tantawi`، واضبط `TantawiPHP` و`TantawiWeb` للعمل به.
3. **تدوير كلمة مرور تشفير الباك أب (`$ArchivePassword`):**
   - استخدم كلمة مرور قوية (**16 حرفاً فأكثر**) في `C:\tantawi\scripts\backup-config.ps1`.
   - احتفظ بنسخة مطبوعة/خارجية في خزنة المالك (فقدانها يعني استحالة فك الأرشيفات المشفّرة).
   - لا تُغيّرها قبل الاحتفاظ بالنسخة القديمة لفك الأرشيفات السابقة.
4. **HTTPS المحلي + Tailscale ACL + الجدار الناري:**
   - **ممنوع** فتح بورت `80` على الراوتر أو تفعيل `Tailscale Funnel`.
   - في لوحة Tailscale، اضبط ACL يقصر الوصول لبورت `80`/`443` على موبايل صاحب المصنع فقط.
   - لتأمين شبكة Wi-Fi الداخلية (LAN)، إما قصر Caddy على `127.0.0.1` + واجهة Tailscale فقط، أو تفعيل شهادة محلية موثوقة (`caddy tls internal` وتثبيت شهادة الجذر على الموبايلات).
   - **Tailscale وحده يشفّر الاتصال عن بُعد عبر 4G ولا يشفّر HTTP داخل Wi-Fi المصنع المحلي.**
5. **المراقبة الدورية والتحديثات الذرية (`Release-to-live` — Loop 4 / v1.3.0):**
   - فعّل `scripts\monitor-tantawi.ps1` في Task Scheduler كل ساعة (`register-monitor-task.ps1` كـ Admin). يفحص: `MAINTENANCE.flag`، الخدمات، HTTP، مطابقة `RELEASE.json == VERSION`، القرص `< 10 GB`، الباك أب المشفر (داتابيز + أرشيف صور مشفر `tantawi-photos-*.7z`)، التحقق البعيد Size/MD5 على Google Drive (بدون `--ignore-existing`)، وحداثة اختبار الاسترجاع الدوري (`restore-drill-status.json <= 14 يوم`). يدعم تنبيهاً نشطاً عبر Telegram أو `$AlertWebhookUrl`.
   - استخدم `scripts\release-to-live.ps1` لأي تحديث قادم: يأخذ باك أب مشفراً أولاً، يحفظ نقطة رجوع كاملة (شاملة `VERSION` و`RELEASE.json` وبيانات الأرشيف القبلي)، يجهّز `Staging` ويتحقق من بصمات `SHA-256` قبل إيقاف الخدمات، ثم يفتح `MAINTENANCE.flag` ويبدّل الملفات. عند أي فشل في المزامنة أو `health`/`reconcile` يتراجع تلقائياً للكود و`VERSION` و`RELEASE.json`. وإذا بدأت `migrations` ثم فشلت، يبقي الخدمات متوقفة و`MAINTENANCE.flag` نشطاً (أو يستعيد DB من الأرشيف القبلي فقط إذا مرّرت `-AutoRestoreDbOnMigrationFailure`).
   - للاسترجاع التجريبي الآمن (الذي يحدّث `restore-drill-status.json`): `restore-tantawi.ps1 -ArchivePath <db.7z> [-PhotosArchivePath <photos.7z>] -RestoreDbSuffix "_drill"`. الكتابة فوق الإنتاج تتطلب `-OverwriteProduction -ConfirmPhrase "RESTORE-PRODUCTION"` ولا تعيد تشغيل الخدمات مطلقاً إذا فشل أي مصنع أو أرشيف صور.
   - `harden-security-admin.ps1` يولّد قالب SQL فقط عند تمرير `-PlanOutputDir` ويرفض `-Apply` صراحةً (`exit 2`) منعاً لقفل النظام عن بُعد قبل تعبئة كلمات المرور من خزنة المالك.

### ثالثاً: تثبيت IP اللابتوب من الراوتر (DHCP Reservation) (5 دقائق)
> ده اللي بيمنع لينك الموبايل يتغير كل ما الكهربا تقطع والراوتر يشتغل تاني!

1. **هات بيانات اللاب:** افتح `cmd` على لاب المصنع واكتب:
   ```text
   ipconfig /all
   ```
   دوّر تحت **`Wireless LAN adapter Wi-Fi`** وسجّل رقمين:
   - **`Default Gateway`** (عنوان صفحة الراوتر — غالباً `192.168.1.1`)
   - **`Physical Address`** (الـ **MAC Address** بتاع اللاب — شكله مثل `A4-5E-60-12-34-56`)
2. **ادخل صفحة الراوتر:** افتح المتصفح على `http://192.168.1.1` وادخل باليوزر والباسورد المكتوبين على **ضهر الراوتر**.
3. **فعّل DHCP Reservation / Static IP Binding** حسب نوع الراوتر:
   - **راوتر WE (HG630 / ZTE H168N / ZTE H188A / Huawei DG8045):**  
     `Local Network → LAN → DHCP Server → DHCP Binding` (أو `Static IP Allocation`)  
     → **Add / Create New Item**:
     - حط الـ **MAC Address** بتاع اللاب (لو رفض `-` حط `:`).
     - حط الـ **IP Address** الثابت: **`192.168.1.50`** *(أو أي رقم فاضي آخر الرينج بعيد عن الأجهزة التانية مثل `.50` أو `.100`)*.
     - اضغط **Apply / Save**.
   - **راوتر TP-Link / Vodafone:**  
     `Advanced → Network → DHCP Server → Address Reservation → Add`  
     → نفس MAC Address + IP `192.168.1.50` → **Save**.
4. **اتأكد من إعدادين في الراوتر:**
   - **مستخدمتش شبكة Guest Wi-Fi** للابتوب والموبايلات (لازم الشبكة الأساسية).
   - خاصية **`AP Isolation` / `Client Isolation`** لازم تكون **`Disabled` / مقفولة** عشان الموبايلات تقدر تكلم اللاب.
5. **افصل واي فاي اللاب وشغّله تاني** (أو اعمل Restart للاب) → اكتب `ipconfig` واتأكد إنه خد **`192.168.1.50`** فعلاً!

### رابعاً: ربط الموبايلات + Tailscale + الطابعة + الباك أب (10 دقائق)
1. **على كل موبايل في المصنع:**
   - افتح **`http://192.168.1.50`** → اختار **«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)**.
2. **لو مفعّلين الوصول من القاهرة (Tailscale):**
   - سطّب `Tailscale` على اللاب ودخّل حساب Gmail المصنع (وفعّل *Run unattended* من الإعدادات عشان يشتغل قبل تسجيل دخول Windows حتى!).
   - سطّب `Tailscale` على موبايل صاحب المصنع ← شغّل **4G** وافتح **`http://<Tailscale-IP>`** → اعمل **Add to Home Screen** تانية باسم *«مصنع الطنطاوي (عن بُعد)»*.
3. **الطابعة A4:**
   - وصّل الطابعة واطبع فاتورة تجريبية + كشف حساب A4 تجريبي (اضبط الحجم `100%` / `Default` والهوامش `Default` من نافذة الطباعة).
4. **الباك أب اليومي التلقائي (`Task Scheduler`):**
   - افتح `Task Scheduler → Create Task`:
     - **General:** `Tantawi Daily Backup` + فعّل **Run whether user is logged on or not** + **Run with highest privileges**.
     - **Triggers:** يومياً الساعة **`14:00`** (2 الظهر) و**`22:00`** (10 بالليل).
     - **Actions:** Start a program → `powershell.exe`  
       Arguments: `-ExecutionPolicy Bypass -File "C:\tantawi\scripts\backup-tantawi.ps1"`
     - **Settings:** فعّل ✅ **`Run task as soon as possible after a scheduled start is missed`** *(عشان لو اللاب كان مقفول الساعة 10 بالليل، يعمل الباك أب لوحده أول ما يفتح الصبح!)*.
   - **اربط `rclone config`** على حساب Google Drive الخاص بالمصنع مرة واحدة.
   - اضغط كليك يمين على المهمة → **`Run`** واتأكد إن الملف وصل فعلاً على Google Drive (+ Telegram إن وجد).

---

## المرحلة 6 — Checklist النهائي قبل ما تمشي من المصنع ✅

- [ ] اعمل **Restart كامل للابتوب** وتأكد إن أيقونة «مصنع الطنطاوي» بتفتح فوراً بدون ما تلمس أي برنامج أو تيرمينال.
- [ ] اتأكد إن `مصنع 1` و`مصنع 2` معزولين تماماً وكلمات السر الافتراضية اتغيرت.
- [ ] اتأكد إن اللاب بياخد IP ثابت (`192.168.1.50`) من الراوتر.
- [ ] افتح السيستم من **موبايل واحد على الأقل** على الواي فاي + صوّر ورقة وارفعها.
- [ ] *(لو مفعّل Tailscale)* جرّبه على **4G** (والواي فاي مقفول!).
- [ ] اطبع **فاتورة A4** + **كشف حساب A4** وجرّب زر **إرسال واتساب (صورة)**.
- [ ] شغّل الباك أب وتأكد من وصوله على **Google Drive** (ومساحة الباك أب المحلي `C:\TantawiBackups`).
- [ ] انسخ أول باك أب على **فلاشة الباك أب الأسبوعية**، افصلها، وسلّمها لصاحب المصنع تتحط في الدرج.
- [ ] سلّم صاحب المصنع بيانات الدخول (في مكان آمن بعيد عن العمال): باسورد المصنعين، إيميل Gmail الباك أب، باسورد فك تشفير 7-Zip.
