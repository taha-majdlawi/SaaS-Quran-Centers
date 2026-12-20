# قائمة نقل الميزات من مشروعي اقرأ الحاليين

مصدرا الميزات:
- الموبايل: `E:\FLUTTER PROJECTS\eqraa_app`
- الويب: `C:\Users\hp\Desktop\wep-eqraa-center`

هذه القائمة تتبع حالة كل ميزة أثناء النقل إلى `apps/mobile` و `apps/web`.

> **الحالة (2026-12-20):** اكتمل نقل الميزات في التطبيق والموقع. المتبقي فقط: سكربت نقل البيانات القديمة (غير مطلوب حاليًا)، و Access Token Hook (تحسين أداء)، والدفع بالبطاقة.

## قاعدة البيانات
- [x] مخطط متعدد المستأجرين كامل (7 ملفات ترحيل، `supabase/migrations/`)
- [ ] تصدير بيانات حقيقية من مشروع Supabase الحالي وتحويلها لتناسب المخطط الجديد (سكربت ETL - غير مطلوب الآن)
- [ ] Custom Access Token Hook لوضع `organization_id` النشط داخل الـ JWT (تحسين أداء مستقبلي)

## تطبيق الموبايل (`apps/mobile`)
- [x] هيكل feature-first + طبقة tenant جديدة
- [x] `features/auth` — نقل شاشات الدخول (طالب/معلم/أدمن) + إضافة اختيار/دعوة مركز
- [x] `features/student_dashboard`, `features/teacher_dashboard`, `features/admin_dashboard`
- [x] `features/quran` (قارئ المصحف - لا تغيير جوهري، بيانات عالمية غير مرتبطة بمستأجر)
- [x] `features/guardian_dashboard` (جديد بالكامل)
- [x] `core/chat`, `core/calendar`, `core/notifications`, `core/offline`, `core/access`
- [x] العلامة التجارية الديناميكية: قراءة الشعار/الألوان من `organizations` بدل أصول بناء ثابتة

## تطبيق الويب (`apps/web`)
- [x] Middleware توجيه المستأجرين بالنطاق الفرعي
- [x] `dashboard`, `students` (أمثلة حقيقية تجلب بيانات فعلية)
- [x] باقي الموديولات الـ19 (راجع `src/components/tenant-sidebar.tsx` للقائمة الكاملة) - لم تعد أي صفحة تستخدم `ModulePlaceholder`
- [x] مصادقة فعلية (Supabase Auth + middleware يتحقق من الجلسة، وليس فقط شكل الرابط)
- [x] صفحة عامة لكل مركز مبنية على `site_settings` (تعادل الموقع التسويقي القديم، لكن لكل عميل)
- [x] صفحات الموافقات القانونية (`privacy`, `parent-consent`, `trip-consent`, `delete-account`, `support`) - يمكن أن تبقى صفحات ثابتة عامة على نطاق المنصة نفسه، أو تُخصَّص لكل مركز عبر `site_settings`

## الفوترة
- [x] جداول `plans` / `subscriptions` (سكيلتون)
- [x] فوترة يدوية: إبلاغ المركز عن الدفع + تأكيد المالك + قفل للقراءة فقط عند الانتهاء (0066)
- [ ] الدفع بالبطاقة (مزوّد يقبل بائعًا من فلسطين — Stripe غير متاح مباشرة)
