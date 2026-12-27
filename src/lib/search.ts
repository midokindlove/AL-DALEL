const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * Normalizes Arabic and English text for fast, forgiving bilingual search:
 * - lowercases Latin text
 * - removes Arabic diacritics (tashkeel) and tatweel
 * - unifies hamza variants (أ/إ/آ/ٱ -> ا), taa marbuta (ة -> ه), alif maqsura (ى -> ي), ؤ -> و, ئ -> ي
 * - unifies separators (_, -) into spaces
 */
export function normalizeSearchText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripArabicDefiniteArticle(word: string): string {
  if (word.length >= 4 && word.startsWith('ال')) {
    return word.slice(2);
  }
  if (word.length >= 5 && (word.startsWith('وال') || word.startsWith('بال') || word.startsWith('لال'))) {
    return word.slice(3);
  }
  return word;
}

/**
 * Bilingual concept families (singular, plural, feminine ة/ه, colloquial & English equivalents).
 * Pre-normalized into an O(1) lookup map once at module load.
 */
const RAW_SYNONYM_GROUPS: string[][] = [
  ['باب', 'ابواب', 'بيبان', 'بوابة', 'بوابات', 'مدخل', 'مداخل', 'door', 'doors', 'gate', 'gates', 'entrance', 'portcullis'],
  ['سيارة', 'سيارات', 'مركبة', 'مركبات', 'موتر', 'مواتر', 'عربية', 'عربيات', 'car', 'cars', 'vehicle', 'vehicles', 'auto'],
  ['سكن', 'سكنات', 'شخصية', 'شخصيات', 'ملابس', 'زي', 'أزياء', 'skin', 'skins', 'ped', 'peds', 'character', 'characters'],
  ['أمر', 'أوامر', 'كوماند', 'كومند', 'command', 'commands', 'cmd', 'syntax'],
  ['مود', 'مودات', 'سكربت', 'سكربتات', 'ريسورس', 'إضافة', 'إضافات', 'mod', 'mods', 'script', 'scripts', 'resource', 'resources'],
  ['ماب', 'مابات', 'خريطة', 'خرائط', 'مابينج', 'map', 'maps', 'mapping'],
  ['أبجكت', 'أبجكتات', 'مجسم', 'مجسمات', 'موديل', 'موديلات', 'object', 'objects', 'model', 'models', 'prop', 'props'],
  ['إنترو', 'إنتروهات', 'انترو', 'انتروهات', 'داخلية', 'داخليات', 'داخلي', 'interior', 'interiors', 'intro'],
  ['بيت', 'بيوت', 'منزل', 'منازل', 'شقة', 'شقق', 'فيلا', 'فلل', 'دار', 'سكنية', 'house', 'houses', 'home', 'homes', 'apartment', 'villa'],
  ['كراج', 'كراجات', 'مرآب', 'ورشة', 'ورش', 'ميكانيكي', 'تصليح', 'تعديل', 'garage', 'garages', 'workshop', 'mechanic', 'repair', 'tune'],
  ['محل', 'محلات', 'متجر', 'متاجر', 'سوق', 'أسواق', 'دكان', 'shop', 'shops', 'store', 'stores', 'market'],
  ['مكتب', 'مكاتب', 'شركة', 'شركات', 'مقر', 'مقرات', 'قاعدة', 'قواعد', 'office', 'offices', 'company', 'hq', 'base', 'bases'],
  ['شرطة', 'شرطي', 'عسكري', 'ضابط', 'أمن', 'قوات خاصة', 'سوات', 'دورية', 'دوريات', 'police', 'cop', 'cops', 'pd', 'lapd', 'sfpd', 'lvpd', 'swat', 'fbi', 'sheriff'],
  ['إسعاف', 'مسعف', 'مسعفين', 'طبيب', 'أطباء', 'دكتور', 'مستشفى', 'طوارئ', 'صحة', 'ems', 'medic', 'medics', 'doctor', 'hospital', 'ambulance'],
  ['إطفاء', 'مطافئ', 'إطفائي', 'حريق', 'حرائق', 'fire', 'firefighter', 'lafd', 'sffd', 'lvfd', 'firetruk'],
  ['جيش', 'عسكرية', 'جنود', 'جندي', 'حربي', 'army', 'military', 'soldier', 'soldiers', 'navy'],
  ['عصابة', 'عصابات', 'مافيا', 'فاكشن', 'فاكشنات', 'منظمة', 'منظمات', 'gang', 'gangs', 'mafia', 'faction', 'factions', 'turf', 'ballas', 'grove', 'vagos', 'aztecas', 'triad'],
  ['وظيفة', 'وظائف', 'عمل', 'أعمال', 'مهمة', 'مهمات', 'مهام', 'شغل', 'job', 'jobs', 'work', 'mission', 'missions', 'rpg'],
  ['سرقة', 'سرقات', 'سطو', 'سارق', 'لص', 'rob', 'robbery', 'heist', 'steal', 'theft'],
  ['صراف', 'صرافات', 'بنك', 'بنوك', 'فلوس', 'أموال', 'مال', 'خزنة', 'خزائن', 'atm', 'bank', 'money', 'cash', 'vault', 'safe'],
  ['سلاح', 'أسلحة', 'مسدس', 'مسدسات', 'بندقية', 'بنادق', 'رشاش', 'سيف', 'سكين', 'ذخيرة', 'weapon', 'weapons', 'gun', 'guns', 'rifle', 'pistol', 'shotgun', 'smg', 'ammo'],
  ['حاجز', 'حواجز', 'مصد', 'مصدات', 'تفتيش', 'barrier', 'barriers', 'roadblock', 'bollard'],
  ['سياج', 'أسيجة', 'سور', 'أسوار', 'شبك', 'درابزين', 'fence', 'fences', 'railing'],
  ['جدار', 'جدران', 'حائط', 'حوائط', 'حيط', 'حيطان', 'بلوك', 'wall', 'walls', 'brick', 'concrete'],
  ['شجرة', 'شجر', 'أشجار', 'نخلة', 'نخل', 'نخيل', 'نبات', 'نباتات', 'زرع', 'عشب', 'أعشاب', 'شجيرة', 'شجيرات', 'tree', 'trees', 'palm', 'plant', 'bush', 'grass'],
  ['ورد', 'وردة', 'زهرة', 'أزهار', 'زهور', 'حديقة', 'حدائق', 'flower', 'flowers', 'rose', 'garden', 'park'],
  ['صخرة', 'صخور', 'حجر', 'أحجار', 'جبل', 'جبال', 'رمل', 'رمال', 'rock', 'rocks', 'stone', 'stones', 'boulder', 'sand', 'cliff'],
  ['طريق', 'طرق', 'شارع', 'شوارع', 'رصيف', 'أرصفة', 'نفق', 'أنفاق', 'road', 'roads', 'street', 'streets', 'highway', 'sidewalk', 'tunnel'],
  ['جسر', 'جسور', 'كوبري', 'كباري', 'منحدر', 'منحدرات', 'رامب', 'قفزة', 'قفزات', 'bridge', 'bridges', 'overpass', 'ramp', 'ramps', 'stunt'],
  ['سباق', 'سباقات', 'حلبة', 'حلبات', 'درفت', 'تفحيط', 'سرعة', 'رياضية', 'race', 'races', 'track', 'drift', 'speed', 'sports', 'supercar'],
  ['طائرة', 'طائرات', 'طياره', 'طيارات', 'طيران', 'مطار', 'مروحية', 'مروحيات', 'هليكوبتر', 'هيلي', 'plane', 'planes', 'aircraft', 'jet', 'heli', 'helicopter', 'chopper', 'airport', 'aviation'],
  ['دراجة', 'دراجات', 'موتوسيكل', 'سيكل', 'نارية', 'دباب', 'bike', 'bikes', 'motorcycle', 'motorcycles', 'scooter', 'bmx'],
  ['قارب', 'قوارب', 'سفينة', 'سفن', 'زورق', 'يخت', 'بحر', 'ميناء', 'boat', 'boats', 'ship', 'ships', 'yacht', 'pier', 'dock', 'port'],
  ['شاحنة', 'شاحنات', 'تريلا', 'نقل', 'شحن', 'حاوية', 'حاويات', 'truck', 'trucks', 'cargo', 'trailer', 'container', 'containers'],
  ['باص', 'باصات', 'حافلة', 'حافلات', 'أتوبيس', 'bus', 'buses', 'coach'],
  ['تاكسي', 'أجرة', 'توصيل', 'توصيلات', 'taxi', 'cab', 'delivery'],
  ['كرسي', 'كراسي', 'مقعد', 'مقاعد', 'كنبة', 'كنبات', 'أريكة', 'chair', 'chairs', 'seat', 'bench', 'sofa', 'couch'],
  ['طاولة', 'طاولات', 'منضدة', 'رف', 'رفوف', 'خزانة', 'خزائن', 'دولاب', 'table', 'tables', 'desk', 'shelf', 'cabinet', 'wardrobe'],
  ['سرير', 'أسرة', 'فراش', 'وسادة', 'bed', 'beds', 'mattress'],
  ['مصباح', 'مصابيح', 'إنارة', 'إضاءة', 'ضوء', 'أضواء', 'لمبة', 'لمبات', 'فانوس', 'lamp', 'lamps', 'light', 'lights', 'neon', 'spotlight'],
  ['لوحة', 'لوحات', 'إعلان', 'إعلانات', 'لافتة', 'لافتات', 'إشارة', 'إشارات', 'علم', 'أعلام', 'sign', 'signs', 'billboard', 'banner', 'flag'],
  ['صندوق', 'صناديق', 'كرتون', 'كراتين', 'حقيبة', 'حقائب', 'كيس', 'أكياس', 'box', 'boxes', 'crate', 'crates', 'bag', 'chest', 'pallet'],
  ['برميل', 'براميل', 'سلة', 'سلات', 'مهملات', 'قمامة', 'زبالة', 'barrel', 'barrels', 'drum', 'bin', 'trash', 'garbage', 'dumpster'],
  ['نافذة', 'نوافذ', 'شباك', 'شبابيك', 'زجاج', 'واجهة', 'window', 'windows', 'glass'],
  ['سقف', 'أسقف', 'مظلة', 'مظلات', 'خيمة', 'خيم', 'roof', 'awning', 'tent', 'canopy'],
  ['أرضية', 'أرضيات', 'بلاط', 'سجادة', 'سجاد', 'floor', 'tile', 'carpet', 'rug'],
  ['درج', 'أدراج', 'سلم', 'سلالم', 'stairs', 'stair', 'step', 'steps', 'ladder'],
  ['عمود', 'أعمدة', 'عامود', 'pillar', 'column', 'pole', 'post'],
  ['مطبخ', 'ثلاجة', 'فرن', 'طعام', 'أكل', 'مطعم', 'kitchen', 'fridge', 'oven', 'food', 'pizza', 'burger'],
  ['حمام', 'مغسلة', 'مرآة', 'دش', 'bath', 'toilet', 'shower', 'sink', 'mirror'],
  ['تلفزيون', 'شاشة', 'شاشات', 'كمبيوتر', 'حاسوب', 'هاتف', 'جوال', 'سماعة', 'tv', 'television', 'screen', 'monitor', 'computer', 'pc', 'phone', 'cellphone', 'speaker'],
  ['نار', 'لهب', 'دخان', 'مؤثرات', 'شرار', 'fire', 'flame', 'smoke', 'effect', 'effects', 'spark'],
  ['ماء', 'مياه', 'مسبح', 'نافورة', 'بحيرة', 'water', 'pool', 'pond', 'fountain'],
  ['جزيرة', 'جزر', 'شاطئ', 'شواطئ', 'ساحل', 'island', 'beach', 'coast'],
  ['مدينة', 'مدن', 'ساحة', 'ميدان', 'حي', 'city', 'town', 'plaza', 'street'],
  ['إدارة', 'أدمن', 'مسؤول', 'مسؤولين', 'مشرف', 'مشرفين', 'تحكم', 'admin', 'staff', 'moderator', 'mod'],
  ['عقاب', 'عقوبات', 'حظر', 'باند', 'سجن', 'طرد', 'كيك', 'تحذير', 'ban', 'jail', 'prison', 'kick', 'warn', 'punish'],
  ['شات', 'دردشة', 'محادثة', 'رسالة', 'رسائل', 'chat', 'message', 'msg'],
  ['راديو', 'موجة', 'موجات', 'صوت', 'تردد', 'radio', 'frequency', 'voice'],
  ['طقس', 'جو', 'سماء', 'مطر', 'وقت', 'ساعة', 'weather', 'time', 'rain', 'sky'],
  ['انتقال', 'تيليبورت', 'سحب', 'جلب', 'نقل', 'teleport', 'goto', 'warp', 'pull', 'bring'],
  ['مراقبة', 'مشاهدة', 'تخفي', 'اختفاء', 'spectate', 'watch', 'stealth', 'invisible'],
  ['بلاغ', 'بلاغات', 'تقرير', 'تقارير', 'دعم', 'مساعدة', 'تذكرة', 'report', 'reports', 'ticket', 'support', 'help'],
  ['حقيبة', 'أغراض', 'غرض', 'عنصر', 'عناصر', 'مخزون', 'inventory', 'item', 'items'],
  ['حساب', 'حسابات', 'تسجيل', 'دخول', 'معلومات', 'account', 'accounts', 'login', 'info'],
  ['ريسباون', 'إرجاع', 'بداية', 'respawn', 'spawn'],
  ['قانون', 'قوانين', 'أنظمة', 'نظام', 'rule', 'rules'],
  ['حارس', 'حراس', 'بودي قارد', 'حماية', 'guard', 'bodyguard', 'security'],
  ['عامل', 'عمال', 'بناء', 'صيانة', 'worker', 'builder', 'construction'],
  ['بدلة', 'بدلات', 'رسمي', 'رجل أعمال', 'suit', 'business', 'exec'],
  ['مزارع', 'مزرعة', 'ريف', 'farm', 'farmer', 'barn', 'country'],
  ['أثاث', 'ديكور', 'زينة', 'تجهيز', 'furniture', 'decor', 'prop', 'props'],
  ['صيد', 'سمك', 'كنز', 'كنوز', 'fish', 'fishing', 'treasure'],
  ['وقود', 'بنزين', 'كازية', 'fuel', 'gas', 'petrol'],
  ['كاميرا', 'كاميرات', 'camera', 'cctv'],
  ['مكيف', 'مكيفات', 'تكييف', 'aircon'],
  ['قمع', 'أقماع', 'cone', 'cones'],
  ['تمثال', 'تماثيل', 'statue'],
  ['رياضة', 'كرة', 'ملعب', 'جيم', 'sport', 'sports', 'ball', 'gym', 'stadium'],
  ['قطع', 'تعديل', 'إطار', 'إطارات', 'عجلة', 'عجلات', 'جنط', 'wheel', 'tire', 'tyre', 'spoiler', 'bumper', 'exhaust'],
  ['ماركر', 'نقطة', 'نقاط', 'سهم', 'أسهم', 'marker', 'checkpoint', 'arrow'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const rawGroup of RAW_SYNONYM_GROUPS) {
  const normSet = new Set<string>();
  for (const term of rawGroup) {
    const n = normalizeSearchText(term);
    if (!n) continue;
    normSet.add(n);
    const stripped = stripArabicDefiniteArticle(n);
    if (stripped && stripped.length >= 2) normSet.add(stripped);
  }
  const merged = [...normSet];
  for (const key of merged) {
    const existing = SYNONYM_LOOKUP.get(key);
    if (!existing) {
      SYNONYM_LOOKUP.set(key, merged);
    } else {
      const union = new Set([...existing, ...merged]);
      SYNONYM_LOOKUP.set(key, [...union]);
    }
  }
}

export function expandSearchToken(rawToken: string): string[] {
  const base = normalizeSearchText(rawToken).replace(/^\/+/, '');
  if (!base) return [];
  const stripped = stripArabicDefiniteArticle(base);

  const out = new Set<string>([base]);
  if (stripped && stripped.length >= 2) out.add(stripped);

  const hit = SYNONYM_LOOKUP.get(base) || SYNONYM_LOOKUP.get(stripped);
  if (hit) {
    for (let i = 0; i < hit.length; i++) out.add(hit[i]);
  }

  // Light Arabic feminine plural/singular fallback (ه <-> ات)
  if (stripped.length >= 3 && stripped.endsWith('ه')) {
    out.add(stripped.slice(0, -1) + 'ات');
    out.add(stripped.slice(0, -1) + 'ت');
  } else if (stripped.length >= 4 && stripped.endsWith('ات')) {
    out.add(stripped.slice(0, -2) + 'ه');
    out.add(stripped.slice(0, -2));
  }

  // Light English plural/singular fallback (trailing s)
  if (/^[a-z]{4,}s$/.test(base) && !base.endsWith('ss')) {
    out.add(base.slice(0, -1));
  } else if (/^[a-z]{3,}$/.test(base) && !base.endsWith('s')) {
    out.add(`${base}s`);
  }

  return [...out];
}

export function tokenizeSearchGroups(query: string): string[][] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  const rawTokens = norm
    .split(/[\s,،]+/)
    .map((t) => t.replace(/^\/+/, '').trim())
    .filter(Boolean)
    .slice(0, 6);
  const groups: string[][] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const expanded = expandSearchToken(rawTokens[i]);
    if (expanded.length > 0) groups.push(expanded);
  }
  return groups;
}

export function matchesTokenGroups(normalizedHaystack: string, groups: string[][]): boolean {
  if (groups.length === 0) return true;
  for (let i = 0; i < groups.length; i++) {
    const alts = groups[i];
    let matched = false;
    for (let j = 0; j < alts.length; j++) {
      if (normalizedHaystack.includes(alts[j])) {
        matched = true;
        break;
      }
    }
    if (!matched) return false;
  }
  return true;
}

// Backwards-compatible simple helpers
export function tokenizeSearchQuery(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  return norm
    .split(/[\s,،]+/)
    .map((t) => t.replace(/^\/+/, '').trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function matchesAllTokens(normalizedHaystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  for (let i = 0; i < tokens.length; i++) {
    if (!normalizedHaystack.includes(tokens[i])) return false;
  }
  return true;
}
