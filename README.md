# AL DALEL - الدليل

واجهة الموقع المرجعي الشامل **AL DALEL - الدليل** للعبة **GTA San Andreas & MTA** (عربي RTL / إنجليزي LTR)، مبنية بـ **React 19 + TypeScript + Vite** ومهيأة للنشر الثابت على **GitHub Pages** باستخدام مسارات نسبية (`./`) وبدون أي أسرار داخل كود الواجهة.

## المعمار الحالي

- **الواجهة الأمامية (GitHub Pages):** تطبيق React ثابت يُبنى إلى مجلد `dist/` ويقرأ البيانات العامة في **وضع قراءة فقط (Read-Only)** من `./data/*.json` (المصدر: `public/data/*.json`).
- **المصادقة والـ API (Cloudflare Worker):** تعتمد الواجهة على الخادم الخلفي المنشور على **Cloudflare Workers**:
  - الرابط الأساسي: `https://raspy-band-1d39.midokindlove.workers.dev`
  - تسجيل الدخول عبر Discord: `GET /api/auth/discord/login`
  - التحقق من الجلسة الحالية: `GET /api/auth/me` (مع `credentials: 'include'`)
  - تسجيل الخروج: `POST /api/auth/logout` (مع `credentials: 'include'`)
  - إحصائيات سيرفر Discord (اختياري): `GET /api/portal/admin/server-status` (مع `credentials: 'include'`)
- **خادم Express (`server.ts` ومجلد `server/`):** محفوظ داخل المستودع **كمرجع قديم فقط** ولا تستدعيه الواجهة الحالية؛ لا يلزم تشغيله أو نشره عند استضافة الواجهة على GitHub Pages.

## وضع القراءة فقط (Read-Only Mode)

- يتم جلب الأقسام والعناصر والمدونة وفهرس الأبجكتات من ملفات JSON ثابتة داخل `./data/`:
  - `./data/al-dalel-db.json`
  - `./data/al-dalel-blog.json`
  - `./data/objects-catalog.json`
- البحث، التصفية، الترقيم، المدونة، وتبديل اللغة (`RTL` / `LTR`) تعمل بالكامل داخل المتصفح.
- أي عمليات حفظ أو تعديل أو حذف أو إضافة تتطلب لاحقاً توصيل مسارات كتابة وقاعدة بيانات (مثل D1 أو KV) داخل Cloudflare Worker؛ في الوضع الحالي تعيد دوال الكتابة رسالة أن النسخة للقراءة فقط.

## إعداد Discord OAuth2 و Cloudflare Secrets

لا تضع أي أسرار أو رموز (Secrets) داخل المستودع أو داخل ملفات الواجهة أو `.env` المرفوع إلى Git. جميع الأسرار تُحفظ داخل **Cloudflare Workers Secrets** فقط (راجع `.env.example` لمعرفة أسماء المتغيرات).

1. أنشئ تطبيقاً في [Discord Developer Portal](https://discord.com/developers/applications) وفعّل OAuth2.
2. أضف رابط التحويل (Redirect URI) التالي **بالضبط** داخل إعدادات OAuth2 → Redirects:
   ```text
   https://raspy-band-1d39.midokindlove.workers.dev/api/auth/discord/callback
   ```
3. أضف متغيرات البيئة والأسرار المطلوبة داخل إعدادات Cloudflare Worker (قسم **Variables and Secrets** أو عبر `wrangler secret put`):
   - `ALLOWED_ORIGIN` (نطاق GitHub Pages بدون `/` في النهاية)
   - `FRONTEND_URL` (الرابط الكامل للواجهة على GitHub Pages)
   - `SESSION_SECRET` (سلسلة عشوائية طويلة لتوقيع الجلسة)
   - `DISCORD_CLIENT_ID`
   - `DISCORD_CLIENT_SECRET`
   - `DISCORD_BOT_TOKEN`
   - `DISCORD_GUILD_ID`
   - `DISCORD_ADMIN_USER_IDS`
   - `DISCORD_ADMIN_ROLE_ID`
   - `DISCORD_MOD_ROLE_ID`
   - `DISCORD_EDITOR_ROLE_ID`
4. تأكد من أن الـ Worker يعيد ترويسات CORS الصحيحة لنطاق الواجهة فقط (`Access-Control-Allow-Origin` مع `Access-Control-Allow-Credentials: true`) ويضبط كوكي الجلسة بخصائص `HttpOnly; Secure; SameSite=None`.

> **ملاحظة صلاحيات الواجهة:** لا تُعرض لوحة التحكم/الإدارة إلا إذا أعاد الـ Worker القيمة `isAdmin: true` أو `isMod: true` من `/api/auth/me`.

## التشغيل المحلي

المتطلبات: **Node.js 22.6+** (أو **Bun** المتوافق مع `bun.lock`).

```bash
# تثبيت الحزم (اختر أحدهما)
npm install
# أو
bun install

# تشغيل بيئة التطوير المحلية (يشغّل server.ts مع وسيط Vite على المنفذ 3000)
npm run dev
```

> حتى عند التشغيل عبر `npm run dev`، تستمر الواجهة الحالية في قراءة `./data/*.json` محلياً والتواصل مع Cloudflare Worker للمصادقة، ويبقى Express كمرجع/خادم تطوير لواجهة Vite فقط.

## الفحص والبناء

```bash
npm run lint    # فحص أنواع TypeScript (tsc --noEmit)
npm run build   # إنتاج النسخة الثابتة في dist/ بمسارات نسبية (./)
npm run preview # معاينة مجلد dist/ محلياً
```

## النشر على GitHub Pages

يتضمن المستودع سير عمل تلقائي في `.github/workflows/deploy-pages.yml`:
- يعمل عند الدفع إلى فرع `main` أو يدوياً عبر `workflow_dispatch`.
- يستخدم `bun install --frozen-lockfile` ثم `bun run lint` ثم `bun run build` ويرفع `./dist` إلى GitHub Pages دون الحاجة لإضافة أي Secrets داخل GitHub Actions.
- **مهم قبل الدفع إلى GitHub:** المستودع يستخدم `bun.lock` (ولا يحتوي `package-lock.json`). بعد أي تعديل على `package.json` شغّل `bun install` محلياً لتحديث `bun.lock` قبل الرفع حتى لا يفشل أمر `bun install --frozen-lockfile` في GitHub Actions.
- من إعدادات المستودع في GitHub فعّل: **Settings ← Pages ← Source: GitHub Actions**.

## الترخيص

جميع الحقوق محفوظة لسيرفر الدليل (`UNLICENSED` — راجع ملف `LICENSE`).
