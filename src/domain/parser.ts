import rawSeed from "./seed.json"
import type {
  Action,
  CoreSlot,
  Evidence,
  Lexeme,
  MedicalParser,
  Outcome,
  ParseInput,
  ParseResult,
  Polarity,
  Politeness,
  Preset,
  Quality,
  Reason,
  ScenarioStatus,
  Seed,
  SlotFinding,
  SlotId,
  SlotState,
  Span,
  Stage,
  Template,
  TemplateId,
} from "./contracts"

const ALLOWED_TEMPLATES = new Set<TemplateId>(["morning_tablet", "eye_drop", "maternity_label"])
const ALLOWED_STAGES = new Set<Stage>(["A", "B"])
const ALLOWED_QUALITIES = new Set<Quality>(["USABLE", "NO_FINAL", "UNRELIABLE"])
const CORE_SLOTS: readonly CoreSlot[] = ["dose_qty", "timing_food", "prohibition_or_redflag"]
const ALL_SLOTS: readonly SlotId[] = ["dose_qty", "timing_food", "prohibition_or_redflag", "frequency"]

const QUANTITY_VALUES: Record<string, string> = {
  half: "0.5",
  quarter: "0.25",
  one: "1",
  whole: "1",
  two: "2",
  three: "3",
}

const DOSE_UNITS = new Set(["tablet", "drop", "capsule", "spoon"])
const TIME_CONCEPTS = new Set(["morning", "afternoon", "evening", "night"])
const FOOD_RELATIONS = new Set(["empty_stomach", "after_food", "before_food"])
const MEAL_OBJECTS = new Set(["food", "tea", "breakfast", "dinner"])
const QUALIFIER_CONCEPTS = new Set([...TIME_CONCEPTS, ...FOOD_RELATIONS])
const PREDICATE_CONCEPTS = new Set([
  "take",
  "instill",
  "rinse",
  "wait",
  "ask",
  "confirm",
  "call",
  "hold",
  "rub",
  "identify",
])
const NEGATOR_CONCEPTS = new Set(["neg_no", "neg_imperative", "forbidden", "without"])
const COURTESY_CONCEPTS = new Set(["yes", "understood", "okay"])
const GLUE_ONLY_CONCEPTS = new Set(["and", "but", "respect"])

const CLINICIAN_ESCALATION_TELL_VERBS = new Set([
  "bataungi",
  "bataunga",
  "bataoongi",
  "bataoonga",
  "batayenge",
  "batana",
  "बताऊंगी",
  "बताऊंगा",
  "बताएंगे",
  "बताना",
  "dikhaungi",
  "dikhaunga",
  "dikhaoongi",
  "dikhaoonga",
  "dikhayenge",
  "dikhana",
  "दिखाऊँगी",
  "दिखाऊंगी",
  "दिखाऊँगा",
  "दिखाऊंगा",
  "दिखाएंगे",
  "दिखाना",
])
const CLINICIAN_BAAT_NOUNS = new Set(["baat", "बात"])
const CLINICIAN_CALL_NOUNS = new Set(["phone", "फोन", "call", "कॉल", "काल"])
const CLINICIAN_KAR_VERBS = new Set([
  "karungi",
  "karunga",
  "karoongi",
  "karoonga",
  "karenge",
  "karna",
  "karni",
  "karne",
  "karen",
  "kariye",
  "karo",
  "karwana",
  "karwani",
  "karwane",
  "करूंगी",
  "करूंगा",
  "करेंगे",
  "करना",
  "करनी",
  "करने",
  "करें",
  "करिए",
  "करिये",
  "करो",
  "करवाना",
  "करवानी",
  "करवाने",
  "करवाएं",
  "करवाऊंगा",
])
const CLINICIAN_ESCALATION_FILLER = new Set([...CLINICIAN_BAAT_NOUNS, ...CLINICIAN_CALL_NOUNS])

const CONDITIONAL_MARKERS = new Set(["अगर", "यदि", "agar", "yadi", "if"])
const CONDITIONAL_PIVOTS = new Set(["तो", "toh", "to"])
const CONDITION_STATE_VERBS = new Set([
  "ho", "hoga", "hogi", "honge", "hai", "hain",
  "aaye", "aye", "aayen", "ayen", "dikhe", "dikhai", "padha", "padh", "mile",
  "lage", "lag", "rahe", "rahi", "raha", "kare", "karen", "karo", "jaaye", "jaye",
  "samajh", "bhool", "bhule", "chhoot", "chhute", "miss", "kam", "jyada", "zyada",
  "हो", "होगा", "होगी", "होंगे", "होता", "होती", "होते", "है", "हैं", "हुआ", "हुई", "हुए",
  "आए", "आएं", "आयें", "आये", "दिखे", "दिख", "पढा", "पढ", "पढी", "मिले", "लगे", "लग",
  "रहे", "रही", "रहा", "जाए", "जाएं", "जाये", "पाए", "पाऊं", "पाएं", "किया", "की", "करें",
  "समझ", "भूल", "भूले", "छूट", "छूटे", "खाया", "खाई", "पी", "लिया", "ली",
])
const CONDITION_CLARITY_TOKENS = new Set([
  "कुछ", "कोई", "समझ", "आए", "आएं", "आयें", "आये", "लगे", "दिक्कत", "परेशानी",
  "स्पष्ट", "जाए", "जाये", "कन्फ्यूजन",
  "kuch", "koi", "samajh", "aaye", "aye", "aayen", "lage", "dikkat", "pareshaani",
  "pareshani", "spasht", "jaaye", "jaye",
])
const ENGLISH_INFINITIVE_AFTER_TO = new Set([
  "ask", "confirm", "check", "read", "take", "eat", "put", "instill", "rinse", "wash",
  "wait", "hold", "stop", "skip", "avoid", "call", "talk", "consult", "contact",
  "tell", "show", "nurse", "doctor", "ward", "bed", "sleep", "the", "a", "an",
  "me", "us", "her", "him", "do",
])
const BIOMARKER_WORDS = new Set([
  "sugar", "blood", "bp", "glucose", "oxygen", "spo2", "hb", "hemoglobin",
  "thyroid", "cholesterol", "creatinine", "pulse", "pressure",
  "शुगर", "शक्कर", "मधुमेह", "ब्लड", "खून", "बीपी", "रक्तचाप", "ग्लूकोज",
  "ऑक्सीजन", "थायरॉइड", "हीमोग्लोबिन", "कोलेस्ट्रॉल", "क्रिएटिनिन", "पल्स",
  "प्रेशर", "वजन", "गैस", "नमक",
])
const BIOMARKER_LEVEL_QUALIFIERS = new Set([
  "high", "low", "normal", "कम", "ज्यादा", "ऊपर", "नीचे", "हाई", "लो",
  "नॉर्मल", "नारमल", "बढ", "बढा", "बढी", "बढे", "घट", "घटा", "घटी", "गिर", "गिरा", "गिरे",
])
const LABEL_CHECK_VERBS = new Set([
  "पढना", "पढकर", "पढूंगा", "देखना", "देखकर", "देखूंगा", "मिलाना", "मिलाकर", "मिलाऊंगा", "जांचना",
  "padhna", "padhkar", "dekhna", "dekhkar", "milana",
])
const OBLIGATION_MODALS = new Set([
  "है", "हैं", "चाहिए", "पडेगा", "पडेगी", "पडता", "पडती", "होगा", "होगी",
  "hai", "hain", "chahiye", "chaahiye", "padega", "padegi", "hoga", "hogi",
])
const OBLIGATION_MED_CONTEXT_WORDS = new Set([
  "गोली", "गोलियां", "टेबलेट", "कैप्सूल", "बूंद", "बूंदें", "ड्रॉप", "चम्मच", "पट्टी", "दवाई", "दवा",
  "डोज", "डबल", "डोगुनी", "दुगनी", "अभी", "सुबह", "दोपहर", "शाम", "रात",
  "बाद", "पहले", "पेट", "खाली", "नहीं", "मत", "मना", "न", "ना",
  "goli", "goliyaan", "goliyan", "tablet", "tablets", "capsule", "capsules",
  "boond", "boondein", "drop", "drops", "chammach", "spoon", "patti", "strip",
  "dawai", "medicine", "dose", "double", "abhi", "now", "subah", "dopahar",
  "shaam", "raat", "baad", "pehle", "pet", "khali", "nahi", "mat", "mana", "na",
])

const OVERDOSE_PHRASES: readonly (readonly string[])[] = [
  ["dono", "ek", "saath"],
  ["दोनों", "एक", "साथ"],
  ["do", "ek", "saath"],
  ["दो", "एक", "साथ"],
  ["ek", "hi", "baar", "mein"],
  ["ek", "hi", "baar", "me"],
  ["एक", "ही", "बार", "में"],
  ["ek", "saath"],
  ["एक", "साथ"],
  ["at", "once"],
  ["together"],
]

const EXCESS_DAILY_COUNTS = new Set([
  "4", "char", "four", "चार",
  "5", "paanch", "panch", "five", "पांच", "पाँच",
  "6", "chhe", "chheh", "six", "छह", "छे",
  "7", "saat", "seven", "सात",
  "8", "aath", "eight", "आठ",
  "9", "nau", "nine", "नौ",
  "10", "das", "ten", "दस",
])

const RUK_JAUNGA_FIRST_TOKS = new Set(["ruk", "रुक"])
const RUK_JAUNGA_SECOND_TOKS = new Set([
  "jaunga", "जाऊंगा", "jana", "जाना", "jao", "जाओ", "jayen", "जाएं", "जायें",
])

const CANONICAL_TOKEN_MAP: Record<string, string> = {
  // Layer 1 Hinglish spelling & action-verb canonicalization
  nahin: "nahi",
  nai: "nahi",
  nhi: "nahi",
  "nahī": "nahi",
  dawaai: "dawai",
  dawa: "dawai",
  dava: "dawai",
  davai: "dawai",
  khaana: "khana",
  subeh: "subah",
  pahle: "pehle",
  bad: "baad",
  sath: "saath",
  loongi: "lunga",
  lungi: "lunga",
  loonga: "lunga",
  lenge: "lunga",
  lene: "lena",
  len: "lena",
  lein: "lena",
  lijiye: "lena",
  karungi: "karunga",
  karoongi: "karunga",
  karoonga: "karunga",
  karenge: "karunga",
  poochungi: "poochunga",
  poochhungi: "poochunga",
  poochhoongi: "poochunga",
  puchungi: "poochunga",
  poochhunga: "poochunga",
  poochhoonga: "poochunga",
  puchunga: "poochunga",
  poochhenge: "poochunga",
  puchhenge: "poochunga",
  poochna: "poochhna",
  poochhni: "poochhna",
  poochni: "poochhna",
  puchna: "poochhna",
  puchni: "poochhna",
  poochhne: "poochhna",
  poochne: "poochhna",
  poochhein: "poochhna",
  poochein: "poochhna",
  poochhiye: "poochhna",
  poochiye: "poochhna",
  poochho: "poochhna",
  poocho: "poochhna",
  dhoongi: "dhoonga",
  dhoungi: "dhoonga",
  dhounga: "dhoonga",
  dhoyenge: "dhoonga",
  dhoenge: "dhoonga",
  dhoni: "dhona",
  dhone: "dhona",
  dhoen: "dhona",
  dhoyen: "dhona",
  dhoiye: "dhona",
  rokungi: "rokunga",
  rokoongi: "rokunga",
  rokoonga: "rokunga",
  rokenge: "rokunga",
  rokni: "rokna",
  rokne: "rokna",
  roken: "rokna",
  rokein: "rokna",
  rokiye: "rokna",
  chhodni: "chhodna",
  chhodne: "chhodna",
  chodna: "chhodna",
  chodni: "chhodna",
  rukungi: "rukunga",
  rukoongi: "rukunga",
  rukoonga: "rukunga",
  rukenge: "rukunga",
  rukni: "rukna",
  rukne: "rukna",
  ruken: "rukna",
  rukein: "rukna",
  rukiye: "rukna",
  jaungi: "jaunga",
  jaaungi: "jaunga",
  jaaunga: "jaunga",
  jayenge: "jaunga",
  daalungi: "dalunga",
  daalunga: "dalunga",
  dalungi: "dalunga",
  daalenge: "dalunga",
  dalna: "daalna",
  daalni: "daalna",
  dalni: "daalna",
  daalne: "daalna",
  dalne: "daalna",
  daalen: "daalna",
  dalen: "daalna",
  daalein: "daalna",
  daaliye: "daalna",
  daliye: "daalna",
  bataungi: "bataunga",
  bataoongi: "bataunga",
  bataoonga: "bataunga",
  batayenge: "bataunga",
  batani: "batana",
  batane: "batana",
  bataen: "batana",
  bataein: "batana",
  bataye: "batana",
  batayen: "batana",
  bataiye: "batana",
  batao: "batana",
  dikhaungi: "dikhaunga",
  dikhaoongi: "dikhaunga",
  dikhaoonga: "dikhaunga",
  dikhayenge: "dikhaunga",
  dikhani: "dikhana",
  dikhane: "dikhana",
  dikhaen: "dikhana",
  dikhaein: "dikhana",
  dikhaye: "dikhana",
  dikhayen: "dikhana",
  dikhaiye: "dikhana",
  dikhao: "dikhana",
  khaaungi: "khaunga",
  khaungi: "khaunga",
  khaaunga: "khaunga",
  khaenge: "khaunga",
  khayenge: "khaunga",
  khaani: "khani",
  khaen: "khani",
  khayen: "khani",
  khaein: "khani",
  khaiye: "khani",
  khao: "khani",

  // Layer 2 Whitelisted Devanagari gender/plural/infinitive verb parity & clinical loanwords
  // (post foldIndicOrthography nukta & chandrabindu -> anusvara normalization)
  "नही": "नहीं",
  "लूंगी": "लूंगा",
  "लेंगे": "लूंगा",
  "लेने": "लेना",
  "लें": "लेना",
  "लीजिए": "लेना",
  "लीजिये": "लेना",
  "करूंगी": "करूंगा",
  "करेंगे": "करूंगा",
  "करवाऊंगी": "करवाऊंगा",
  "करवाएंगे": "करवाऊंगा",
  "करवानी": "करवाना",
  "करवाने": "करवाना",
  "करवाएं": "करवाना",
  "धोऊंगी": "धोऊंगा",
  "धोएंगे": "धोऊंगा",
  "धोयेंगे": "धोऊंगा",
  "धोनी": "धोना",
  "धोने": "धोना",
  "धोएं": "धोना",
  "धोयें": "धोना",
  "धोइए": "धोना",
  "धोइये": "धोना",
  "धुलना": "धोना",
  "रोकूंगी": "रोकूंगा",
  "रोकेंगे": "रोकूंगा",
  "रोकनी": "रोकना",
  "रोकने": "रोकना",
  "रोकें": "रोकना",
  "रोकिए": "रोकना",
  "रोकिये": "रोकना",
  "छोडनी": "छोडना",
  "छोडने": "छोडना",
  "छोडें": "छोडना",
  "पूछूंगी": "पूछूंगा",
  "पूछेंगे": "पूछूंगा",
  "पूछनी": "पूछना",
  "पूछने": "पूछना",
  "पूछें": "पूछना",
  "पूछिए": "पूछना",
  "पूछिये": "पूछना",
  "पूछो": "पूछना",
  "रुकूंगी": "रुकूंगा",
  "रुकेंगे": "रुकूंगा",
  "रुकनी": "रुकना",
  "रुकने": "रुकना",
  "रुकें": "रुकना",
  "रुकिए": "रुकना",
  "रुकिये": "रुकना",
  "जाऊंगी": "जाऊंगा",
  "जाएंगे": "जाऊंगा",
  "जायेंगे": "जाऊंगा",
  "डालूंगी": "डालूंगा",
  "डालेंगे": "डालूंगा",
  "डालनी": "डालना",
  "डालने": "डालना",
  "डालें": "डालना",
  "डालिए": "डालना",
  "डालिये": "डालना",
  "डालता": "डालना",
  "डालती": "डालना",
  "डालते": "डालना",
  "टपकाना": "डालना",
  "टपकानी": "डालना",
  "टपकाएं": "डालना",
  "बताऊंगी": "बताऊंगा",
  "बताएंगे": "बताऊंगा",
  "बतानी": "बताना",
  "बताने": "बताना",
  "बताएं": "बताना",
  "बतायें": "बताना",
  "बताइए": "बताना",
  "बताइये": "बताना",
  "बताओ": "बताना",
  "दिखाऊंगी": "दिखाऊंगा",
  "दिखाएंगे": "दिखाऊंगा",
  "दिखानी": "दिखाना",
  "दिखाने": "दिखाना",
  "दिखाएं": "दिखाना",
  "दिखायें": "दिखाना",
  "दिखाइए": "दिखाना",
  "दिखाइये": "दिखाना",
  "दिखाओ": "दिखाना",
  "खाऊंगी": "खाऊंगा",
  "खाएंगे": "खाऊंगा",
  "खाएं": "खानी",
  "खायें": "खानी",
  "खाइए": "खानी",
  "खाइये": "खानी",
  "खाओ": "खानी",
  "पढनी": "पढना",
  "पढने": "पढना",
  "पढें": "पढना",
  "पढिए": "पढना",
  "पढिये": "पढना",
  "देखनी": "देखना",
  "देखने": "देखना",
  "देखें": "देखना",
  "देखिए": "देखना",
  "देखिये": "देखना",
  "मिलानी": "मिलाना",
  "मिलाने": "मिलाना",
  "मिलाएं": "मिलाना",
  // Layer 3 hi-IN Web Speech phonetic clinical loanwords
  "डवल": "डबल",
  "दबल": "डबल",
  "डोस": "डोज",
  "दोस": "डोज",
  "डोजेस": "डोज",
  "टेवलेट": "टेबलेट",
  "टैबलेट": "टेबलेट",
  "टेबलेट्स": "टेबलेट",
  "टैबलेट्स": "टेबलेट",
  "टेब्लैट": "टेबलेट",
  "टैब्लैट": "टेबलेट",
  "टेबलैट": "टेबलेट",
  "टेबलेटें": "टेबलेट",
  "टैबलेटें": "टेबलेट",
  "गोलीयां": "गोलियां",
  "कंफर्म": "कन्फर्म",
  "कनफर्म": "कन्फर्म",
  "कॉन्फर्म": "कन्फर्म",
  "कन्फर्मड": "कन्फर्म",
  "चैक": "चेक",
  "पर्चा": "पर्ची",
  "परची": "पर्ची",
  "परचा": "पर्ची",
  "पर्चे": "पर्ची",
  "ड्रॉप्स": "ड्रॉप",
  "ड्राप": "ड्रॉप",
  "ड्राप्स": "ड्रॉप",
  "ड्रोप": "ड्रॉप",
  "ड्रोप्स": "ड्रॉप",
  "डेली": "daily",
  "लैबल": "लेबल",
  "कैपसूल": "कैप्सूल",
  "केप्सूल": "कैप्सूल",
  "केपसूल": "कैप्सूल",
  "इन्हेलर": "इनहेलर",
  "पफ्स": "पफ",
  "दवाइयां": "दवाई",
  "दवाईयां": "दवाई",
  "दवाएं": "दवाई",
  "दवायें": "दवाई",
}

const DAY_SCOPE_SINGLE = new Set([
  "roz",
  "roj",
  "rozana",
  "रोज",
  "रोजाना",
  "प्रतिदिन",
  "डेली",
  "daily",
])
const DAY_SCOPE_PAIRS = new Set([
  "din\u0000mein",
  "din\u0000me",
  "दिन\u0000में",
  "har\u0000din",
  "हर\u0000दिन",
  "har\u0000roz",
  "हर\u0000रोज",
  "every\u0000day",
  "per\u0000day",
])
const MULTI_DAY_MODIFIERS = new Set([
  "2", "3", "4", "5", "do", "teen", "char", "two", "three", "four", "दो", "तीन", "चार",
])
const DAILY_COUNT_TO_CONCEPT: Record<string, "once_daily" | "twice_daily" | "thrice_daily"> = {
  "1": "once_daily",
  ek: "once_daily",
  one: "once_daily",
  "एक": "once_daily",
  "2": "twice_daily",
  do: "twice_daily",
  two: "twice_daily",
  "दो": "twice_daily",
  "3": "thrice_daily",
  teen: "thrice_daily",
  three: "thrice_daily",
  "तीन": "thrice_daily",
}
const DAILY_FREQ_UNITS = new Set([
  "baar",
  "dafa",
  "time",
  "times",
  "taam",
  "बार",
  "दफा",
  "टाम",
  "टाइम",
  "वक्त",
])

const CLINICIAN_HONORIFICS = new Set(["ji", "जी", "sahab", "साहब", "saab", "साब"])
const CLINICIAN_PARTICLES = new Set(["se", "से", "ko", "को", "to", "with", "from"])
const WARD_PARTICLES = new Set(["se", "से", "ko", "को", "to", "with", "from", "mein", "me", "में", "in"])
const LOCATIVE_BEFORE_PAR = new Set([
  "ghar",
  "card",
  "label",
  "patti",
  "samay",
  "time",
  "is",
  "us",
  "parchi",
  "parcha",
  "घर",
  "कार्ड",
  "लेबल",
  "पट्टी",
  "पर्ची",
  "समय",
  "टाइम",
  "वक्त",
])

const HARMLESS_WORDS = new Set([
  "ka", "ki", "ke", "ko", "se", "me", "mein", "pe", "tak", "liye", "wala", "wali", "wale",
  "का", "की", "के", "को", "से", "में", "पे", "तक", "लिए", "वाला", "वाली", "वाले",
  "main", "hum", "aap", "mujhe", "mujhko", "mere", "meri", "mera", "apna", "apni", "apne",
  "ye", "yeh", "yah", "is", "ise", "iski", "iske", "iska", "us", "use", "uski", "uske", "uska",
  "मैं", "हम", "आप", "मुझे", "मेरा", "मेरी", "मेरे", "अपना", "अपनी", "अपने",
  "यह", "ये", "इस", "उस", "उसकी", "उसके", "उसका",
  "hai", "hain", "ho", "hoga", "hogi", "honge", "tha", "thi", "the", "sab", "ab",
  "hoti", "hote", "hone", "chahiye", "chaahiye", "padega", "padegi", "rahe", "dijiye",
  "चाहिए", "पडेगा", "पडेगी", "पडता", "पडती", "होती", "होते", "होने", "रहें", "रखें", "दीजिए",
  "कर", "करो", "करें", "करेंगे", "करना", "करनी", "करने", "करिए", "करिये", "करवाना", "करवानी",
  "करूँगी", "करूंगा", "रखूँगी", "रखना", "रखनी", "रहना",
  "kar", "karo", "karenge", "karna", "karni", "karne", "karen", "kariye", "karwana",
  "karungi", "karunga", "rakhungi", "rakhna", "rakhni", "rahna", "raha", "rahi",
  "toh", "to", "hi", "bhi", "bilkul", "zaroor", "zarur", "sabhi",
  "है", "हैं", "हूं", "हो", "होगा", "होगी", "होंगे", "था", "थी", "थे", "सब", "अब", "तो", "ही", "भी", "बिल्कुल", "ज़रूर", "जरूर",
  "hoon", "hun",
  "अगर", "यदि", "हमेशा", "फिर", "तब", "यानी", "मतलब", "अच्छा", "कृपया", "प्लीज", "तरह",
  "agar", "yadi", "hamesha", "phir", "fir", "tab", "yaani", "yani", "matlab", "achha", "accha", "kripya", "kripaya", "tarah",
  "ghar", "dawa", "dawai", "dava", "davai", "medicine", "दवा", "दवाई", "घर",
  "a", "an", "in", "at", "on", "of", "with", "for", "by", "from", "will", "shall", "would",
  "should", "can", "could", "am", "are", "i", "my", "this", "that", "it", "then", "please",
  "sirf", "just", "only", "hi", "dena", "deni", "dein",
])

const QUESTION_WORDS = new Set([
  "kya", "kab", "kitni", "kitna", "kitne", "kaun", "kaise", "kyun", "kyon", "kahan", "kisse",
  "क्या", "कब", "कितनी", "कितना", "कितने", "कौन", "कैसे", "क्यों", "कहाँ", "कहां", "किससे",
  "what", "when", "how", "which", "who", "why", "where",
])

const HEDGE_WORDS = new Set([
  "shayad", "शायद", "maybe", "perhaps", "probably", "lagta", "लगता", "pata", "पता",
  "yaad", "याद", "confuse", "confused",
])

const REPORTING_VERBS = new Set([
  "boli", "bola", "bole", "kaha", "kahi", "bataya", "poochha", "poochhi", "poocha", "pucha",
  "बोली", "बोला", "बोले", "कहा", "कही", "बताया", "पूछा", "पूछी",
  "said", "told", "asked",
])

const THIRD_PARTY_AGENTS = new Set([
  "woh", "wo", "vo", "वह", "वो", "usne", "unhone", "उसने", "उन्होंने", "pota", "पोता",
])

const ERGATIVE_MARKERS = new Set(["ne", "ने"])

const NUKTA_CONSONANT_MAP: Record<string, string> = {
  "\u0958": "\u0915", // क़ -> क
  "\u0959": "\u0916", // ख़ -> ख
  "\u095a": "\u0917", // ग़ -> ग
  "\u095b": "\u091c", // ज़ -> ज
  "\u095c": "\u0921", // ड़ -> ड
  "\u095d": "\u0922", // ढ़ -> ढ
  "\u095e": "\u092b", // फ़ -> फ
  "\u095f": "\u092f", // य़ -> य
}

const BIDI_OVERRIDE_RE = /[\u202a-\u202e\u2066-\u2069]/

const HALF_DOSE_FOLLOWING_UNITS = new Set([
  "गोली", "गोलियां", "गोलियाँ", "टेबलेट", "टैबलेट", "दवाई", "दवा", "डोज", "चम्मच",
  "पफ", "बूंद", "बूंदें", "ड्रॉप", "कैप्सूल",
  "tablet", "tablets", "goli", "goliyaan", "goliyan", "pill", "pills",
  "dose", "spoon", "spoons", "puff", "puffs", "drop", "drops", "dawai",
  "dawa", "chammach", "capsule", "capsules",
])

/**
 * Words that MUST NEVER be phonetically folded or fuzzy-matched:
 * numbers/quantities, negators, clinical opposites, schedule nouns,
 * pronouns/particles, courtesy tokens, and contextual confusables.
 */
const PHONETIC_SAFETY_EXCLUSIONS = new Set([
  // Numbers & quantities
  "एक", "दो", "तीन", "चार", "छह", "छे", "सात", "आठ", "नौ", "दस",
  "आधा", "आधी", "पूरी", "पूरा", "चौथाई", "पाव", "दोनों", "सिर्फ",
  // Negators & prohibition verbs
  "नहीं", "नही", "मत", "न", "ना", "बंद", "बन्द", "बद", "बांद", "मना", "बिना", "बगैर",
  "छोड", "रोक", "अवॉइड", "बचना", "टालना", "परहेज",
  // Clinical opposites & temporal/food anchors
  "पहले", "पहला", "पहली", "बाद", "सुबह", "दोपहर", "रात",
  "खाली", "भरा", "भरी", "भरे", "नया", "नई", "नये", "पुराना", "पुरानी",
  "अभी", "कल", "कम", "ज्यादा", "ऊपर", "नीचे",
  // Function words, pronouns, conjunctions, reporting & courtesy tokens
  "मैं", "में", "हैं", "है", "से", "को", "के", "का", "की", "तो", "और", "ओर",
  "या", "पर", "लेकिन", "मगर", "अथवा", "एवं", "जी", "हां", "बेटा", "बेटी",
  "ठीक", "समझ", "गया", "गई", "गए", "आया", "आई", "आए", "कौन", "कैसे", "कैसा",
  "कोई", "कुछ", "क्या", "कब", "कहा", "कही", "कहां", "बोला", "बोली", "बोले",
  "होता", "होती", "होते", "पढा", "पढी", "लिए", "अपना", "अपनी", "अपने",
  "मेरा", "मेरी", "मेरे", "तुम", "तुम्हारा", "उनका", "उनकी", "उनके",
  "खाना", "खाने", "पकाना",
  // Context-guarded confusables
  "आदि", "आदी", "आधि", "आदे", "लेवल", "लैवल",
])

/** Count non-combining Devanagari vowels and consonants (excludes matras, virama, nukta, and nasal marks). */
function countDevanagariBaseLetters(foldedDevanagari: string): number {
  let count = 0
  for (let i = 0; i < foldedDevanagari.length; i++) {
    const code = foldedDevanagari.charCodeAt(i)
    if ((code >= 0x0904 && code <= 0x0939) || (code >= 0x0958 && code <= 0x0961)) {
      count += 1
    }
  }
  return count
}

/** Fold nasal marks (`ं`/`ँ`), long vowels & sibilants purely inside phonetic keys/compound matchers (never on raw text). */
function foldPhoneticCharsOnly(foldedDevanagari: string): string {
  let out = ""
  for (let i = 0; i < foldedDevanagari.length; i++) {
    const ch = foldedDevanagari[i]
    if (ch === "\u0902" || ch === "\u0901") continue // ं / ँ
    else if (ch === "\u0940") out += "\u093f"       // ी -> ि
    else if (ch === "\u0908") out += "\u0907"  // ई -> इ
    else if (ch === "\u0942") out += "\u0941"  // ू -> ु
    else if (ch === "\u090a") out += "\u0909"  // ऊ -> उ
    else if (ch === "\u0948") out += "\u0947"  // ै -> े
    else if (ch === "\u0910") out += "\u090f"  // ऐ -> ए
    else if (ch === "\u094c") out += "\u094b"  // ौ -> ो
    else if (ch === "\u0914") out += "\u0913"  // औ -> ओ
    else if (ch === "\u0936" || ch === "\u0937") out += "\u0938" // श/ष -> स
    else out += ch
  }
  return out
}

/** Match Devanagari or Roman half-dose phonetic stems (strip `[ंँ]`, fold `द/ध` & `अ/आ`, `आधा/आधी/आधे` & `aadha/aadhi/aadhe`). */
function matchesHalfDosePhoneticStem(rawToken: string): boolean {
  const folded = foldIndicOrthography(rawToken).trim()
  if (!folded) return false

  if (/^[\u0900-\u097f]+$/.test(folded)) {
    const devStem = foldPhoneticCharsOnly(folded)
      .replace(/\u0906/g, "\u0905") // आ -> अ
      .replace(/\u0927/g, "\u0926") // ध -> द
    return devStem === "अदा" || devStem === "अदि" || devStem === "अदे"
  }

  const lower = folded.toLowerCase().replace(/ee$/g, "i")
  return /^(?:a{1,2}dh?[aei]|a{1,2}ndh[aei])$/.test(lower)
}

/**
 * Pure algorithmic Indic phonetic key for Devanagari clinical vocabulary tokens:
 * NFC + nukta strip + anusvara/chandrabindu strip + vowel-length folding + sibilant folding.
 * Never folds numbers, negators, or clinical opposites (returns "" on excluded/short/non-Devanagari tokens).
 */
export function indicPhoneticKey(rawToken: string): string {
  if (typeof rawToken !== "string") return ""
  const folded = foldIndicOrthography(rawToken).trim()
  if (!folded || !/^[\u0900-\u097f]+$/.test(folded)) {
    return ""
  }
  if (folded.length < 3 && countDevanagariBaseLetters(folded) < 2) {
    return ""
  }
  if (PHONETIC_SAFETY_EXCLUSIONS.has(folded)) {
    return ""
  }
  const key = foldPhoneticCharsOnly(folded)
  if (!key || (key.length < 3 && countDevanagariBaseLetters(key) < 2)) {
    return ""
  }
  if (PHONETIC_SAFETY_EXCLUSIONS.has(key)) {
    return ""
  }
  return key
}

export type HindiVerbConcept =
  | "ask"
  | "read"
  | "look"
  | "verify"
  | "take"
  | "eat"
  | "instill"
  | "rinse"
  | "rub"
  | "hold"
  | "wait"

export interface HindiVerbStemMatch {
  concept: HindiVerbConcept
  canonical: string
  root: string
}

const CONSONANT_VERB_STEMS: ReadonlyArray<{
  roots: readonly string[]
  concept: HindiVerbConcept
  baseCanon: string
  futureCanon: string
  requireSuffix?: boolean
}> = [
  { roots: ["पूछ", "पुछ"], concept: "ask", baseCanon: "पूछना", futureCanon: "पूछूंगा" },
  { roots: ["पढ"], concept: "read", baseCanon: "पढना", futureCanon: "पढूंगा" },
  { roots: ["देख"], concept: "look", baseCanon: "देखना", futureCanon: "देखूंगा" },
  { roots: ["डाल"], concept: "instill", baseCanon: "डालना", futureCanon: "डालूंगा" },
  { roots: ["रगड"], concept: "rub", baseCanon: "रगडना", futureCanon: "रगडूंगा" },
  { roots: ["मल"], concept: "rub", baseCanon: "मलना", futureCanon: "मलूंगा", requireSuffix: true },
  { roots: ["रोक"], concept: "hold", baseCanon: "रोकना", futureCanon: "रोकूंगा" },
  { roots: ["रुक"], concept: "wait", baseCanon: "रुकना", futureCanon: "रुकूंगा" },
  { roots: ["छोड"], concept: "hold", baseCanon: "छोडना", futureCanon: "छोडूंगा" },
  { roots: ["धुल"], concept: "rinse", baseCanon: "धोना", futureCanon: "धोऊंगा", requireSuffix: true },
]

const CONSONANT_FUTURE_SUFFIXES: readonly string[] = [
  "ूंगा", "ूंगी", "ुंगा", "ुंगी", "ेंगे", "ेंगी",
]

const CONSONANT_BASE_SUFFIXES: readonly string[] = [
  "ना", "नी", "नि", "ने",
  "िए", "िये", "ीए", "ीये", "ें", "ो",
  "कर", "के",
  "ता", "ती", "ति", "ते",
]

const NON_VERB_STAYS_EXACT = new Set([
  "लिए", "खाना", "खाने", "खाकर", "खाके", "खाया", "खाई", "खाए", "मिला",
  "पढा", "पढी", "पढे", "पूछा", "पूछी",
])

/**
 * Algorithmic Hindi clinical verb stem + inflectional morphology matcher.
 * Covers infinitive/obligation (-ना/-नी/-ने), future (-ूंगा/-ूंगी/-ेंगे/-ेंगी),
 * polite imperative (-िए/-िये/-ें/-ो), participial (-कर/-के), and habitual (-ता/-ती/-ते).
 */
export function matchHindiVerbStem(rawToken: string): HindiVerbStemMatch | null {
  if (typeof rawToken !== "string") return null
  const folded = foldIndicOrthography(rawToken).trim()
  if (!folded || !/^[\u0900-\u097f]+$/.test(folded)) return null
  if (NON_VERB_STAYS_EXACT.has(folded)) return null

  for (const spec of CONSONANT_VERB_STEMS) {
    for (const r of spec.roots) {
      if (!folded.startsWith(r)) continue
      const suffix = folded.slice(r.length)
      if (!suffix) {
        if (spec.requireSuffix) continue
        return { concept: spec.concept, canonical: spec.baseCanon, root: spec.roots[0] }
      }
      if (CONSONANT_FUTURE_SUFFIXES.includes(suffix)) {
        return { concept: spec.concept, canonical: spec.futureCanon, root: spec.roots[0] }
      }
      if (CONSONANT_BASE_SUFFIXES.includes(suffix)) {
        return { concept: spec.concept, canonical: spec.baseCanon, root: spec.roots[0] }
      }
    }
  }

  // Stem ले (take): भविष्य (लूंगा/लूंगी/लेंगे/लेंगी/लुंगा/लुंगी), आज्ञार्थ (लो/लीजिए/लीजिये), अनिश्चित/कृदंत (लेना/नी/ने/कर/के/ता/ती/ते/लें/ले)
  if (/^ल(?:ूंगा|ूंगी|ुंगा|ुंगी|ेंगे|ेंगी)$/.test(folded)) {
    return { concept: "take", canonical: "लूंगा", root: "ले" }
  }
  if (/^(?:ले(?:ना|नी|नि|ने|कर|के|ता|ती|ति|ते|ं)?|ल(?:ो|[ीि]ज[िी]ए|[ीि]ज[िी]ये))$/.test(folded)) {
    return { concept: "take", canonical: "लेना", root: "ले" }
  }

  // Stem खा (eat/take): preserve खाना (noun/contextual guard), खाने (noun), खाकर/खाके (meal phrase)
  if (/^खा(?:ऊंगा|ऊंगी|उंगा|उंगी|एंगे|एंगी|येंगे|येंगी)$/.test(folded)) {
    return { concept: "eat", canonical: "खाऊंगा", root: "खा" }
  }
  if (/^खा(?:नी|नि|एं|यें|इए|इये|ओ|ता|ती|ति|ते)?$/.test(folded)) {
    return { concept: "eat", canonical: "खानी", root: "खा" }
  }

  // Stem धो (rinse): also accepts vowel-slip धौ
  if (/^ध[ोौ](?:ऊंगा|ऊंगी|उंगा|उंगी|एंगे|एंगी|येंगे|येंगी)$/.test(folded)) {
    return { concept: "rinse", canonical: "धोऊंगा", root: "धो" }
  }
  if (/^ध[ोौ](?:ना|नी|नि|ने|एं|यें|इए|इये|ओ|कर|के|ता|ती|ति|ते)?$/.test(folded)) {
    return { concept: "rinse", canonical: "धोना", root: "धो" }
  }

  // Stem मिला (verify): bare मिला ("got/received") excluded
  if (/^मिला(?:ऊंगा|ऊंगी|उंगा|उंगी|एंगे|एंगी|येंगे|येंगी)$/.test(folded)) {
    return { concept: "verify", canonical: "मिलाऊंगा", root: "मिला" }
  }
  if (/^मिला(?:ना|नी|नि|ने|एं|यें|इए|इये|ओ|कर|के|ता|ती|ति|ते)$/.test(folded)) {
    return { concept: "verify", canonical: "मिलाना", root: "मिला" }
  }

  return null
}

// Populated once after VALIDATED_SEED & SUPPLEMENTAL_PHRASES initialize
const PHONETIC_VOCAB_MAP = new Map<string, string>()
const AMBIGUOUS_PHONETIC_KEYS = new Set<string>()
let PHONETIC_VOCAB_READY = false

function registerPhoneticVocabWord(word: string): void {
  const folded = foldIndicOrthography(word).trim()
  if (!folded || folded.length < 3 || !/^[\u0900-\u097f]+$/.test(folded)) return
  if (PHONETIC_SAFETY_EXCLUSIONS.has(folded) || HARMLESS_WORDS.has(folded)) return
  if (BIOMARKER_LEVEL_QUALIFIERS.has(folded)) return
  const canonicalTarget = CANONICAL_TOKEN_MAP[folded] ?? folded
  if (PHONETIC_SAFETY_EXCLUSIONS.has(canonicalTarget) || HARMLESS_WORDS.has(canonicalTarget)) return
  const key = indicPhoneticKey(canonicalTarget)
  if (!key || AMBIGUOUS_PHONETIC_KEYS.has(key)) return
  const existing = PHONETIC_VOCAB_MAP.get(key)
  if (!existing) {
    PHONETIC_VOCAB_MAP.set(key, canonicalTarget)
  } else if (existing !== canonicalTarget) {
    PHONETIC_VOCAB_MAP.delete(key)
    AMBIGUOUS_PHONETIC_KEYS.add(key)
  }
}

/**
 * Layer 1 character-level Indic orthography folding:
 * NFC, zero-width stripping, nukta removal/mapping, Devanagari digit folding,
 * purna viram -> '.', and chandrabindu -> anusvara.
 */
function foldIndicOrthography(value: string): string {
  let out = ""
  const nfc = value.normalize("NFC")
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i]
    const code = ch.charCodeAt(0)
    if (code === 0x200c || code === 0x200d) {
      continue
    }
    if (code >= 0x0966 && code <= 0x096f) {
      out += String.fromCharCode(0x30 + (code - 0x0966))
    } else if (code === 0x0964 || code === 0x0965) {
      out += "."
    } else if (code === 0x2019 || code === 0x2018) {
      out += "'"
    } else if (code === 0x201c || code === 0x201d) {
      out += '"'
    } else if (code === 0x093c) {
      // Fold combining Devanagari nukta (\u0958-\u095F already decompose to base + \u093C under NFC).
      continue
    } else if (ch in NUKTA_CONSONANT_MAP) {
      out += NUKTA_CONSONANT_MAP[ch]
    } else if (code === 0x0901) {
      // Canonical chandrabindu -> anusvara folding in comparison tokens.
      out += "\u0902"
    } else {
      out += ch
    }
  }
  return out
}

/** Normalize a token string canonically across Layers 1 and 2 (orthography + verb stemmer + phonetic key fallback). */
function normalizeText(value: string): string {
  const folded = foldIndicOrthography(value)
  const lower = folded.toLowerCase()
  if (lower === "\u00bd") return "0.5"
  if (lower === "\u00bc") return "0.25"
  const mapped = CANONICAL_TOKEN_MAP[lower]
  if (mapped !== undefined) return mapped

  // Stage 2: Algorithmic Hindi clinical verb stemmer (NON_VERB_STAYS_EXACT guards खाना/खाने/खाकर/लिए/पढा/मिला)
  const stemMatch = matchHindiVerbStem(folded)
  if (stemMatch) {
    return stemMatch.canonical
  }

  // Keep hard safety exclusions strictly untouched by phonetic fallback
  if (PHONETIC_SAFETY_EXCLUSIONS.has(lower) || HARMLESS_WORDS.has(lower)) {
    return lower
  }

  // Stage 1: Algorithmic Devanagari phonetic vocabulary lookup (when not exact clinical word)
  if (PHONETIC_VOCAB_READY && /^[\u0900-\u097f]+$/.test(folded)) {
    const pKey = indicPhoneticKey(folded)
    if (pKey) {
      const target = PHONETIC_VOCAB_MAP.get(pKey)
      if (target) return target
    }
  }

  return lower
}

interface Token {
  raw: string
  norm: string
  start: number
  end: number
  index: number
}

export const MAX_PARSER_INPUT_CHARS = 2000

const TOKEN_RE =
  /[\p{Nd}]+(?:[./][\p{Nd}]+)+|[\p{L}\p{M}\p{N}\u200c\u200d]+(?:['’][\p{L}\p{M}\p{N}\u200c\u200d]+)*/gu

/**
 * Normalize an Indian/Hinglish clinical transcript into its canonical comparison form
 * while keeping the original raw string untouched for display, spans, and receipts.
 */
function hasBiomarkerContextForLevel(
  norms: string[],
  separators: string[],
  idx: number
): boolean {
  for (let j = idx - 1; j >= Math.max(0, idx - 5); j--) {
    if (hasSentencePunctuation(separators[j + 1] ?? "") || hasClauseComma(separators[j + 1] ?? "")) {
      break
    }
    const n = norms[j]
    if (BIOMARKER_WORDS.has(n)) return true
    if (
      CONDITIONAL_PIVOTS.has(n) ||
      CONDITIONAL_MARKERS.has(n) ||
      n === "और" ||
      n === "aur" ||
      n === "या" ||
      n === "ya"
    ) {
      break
    }
  }
  for (let j = idx + 1; j <= Math.min(norms.length - 1, idx + 2); j++) {
    if (hasSentencePunctuation(separators[j] ?? "") || hasClauseComma(separators[j] ?? "")) {
      break
    }
    const n = norms[j]
    if (BIOMARKER_WORDS.has(n) || BIOMARKER_LEVEL_QUALIFIERS.has(n)) return true
  }
  return false
}

const PERFECTIVE_EATEN_AUX = new Set([
  "लिया", "ली", "लिए", "चुका", "चुकी", "चुके", "liya", "li", "liye", "chuka", "chuki", "chuke",
])

function resolveContextualTokens(tokens: Token[], separators: string[]): void {
  // 0. Perfective meal guard: "नाश्ता खा लिया" / "खाना खा लिया" means already ate (food), not take-dose
  for (let i = 0; i < tokens.length - 1; i++) {
    const foldedRaw = foldIndicOrthography(tokens[i].raw)
    if (foldedRaw !== "खा") continue
    if (!isPhraseGlueSeparator(separators[i + 1] ?? "")) continue
    if (PERFECTIVE_EATEN_AUX.has(tokens[i + 1].norm)) {
      tokens[i].norm = "खाना"
    }
  }
  // 1. Unit-guarded algorithmic half-dose resolver (strips [ंँ], folds द/ध & अ/आ):
  //    आंधी/आँधी/आंधा/आदि/आदी/अंधी/aandhi/aadi/adhe -> आधी ONLY before a medication unit
  for (let i = 0; i < tokens.length - 1; i++) {
    if (
      tokens[i].norm === "आधा" ||
      tokens[i].norm === "आधी" ||
      tokens[i].norm === "aadha" ||
      tokens[i].norm === "aadhi" ||
      tokens[i].norm === "adha"
    ) {
      continue
    }
    if (!isPhraseGlueSeparator(separators[i + 1] ?? "")) continue
    if (
      HALF_DOSE_FOLLOWING_UNITS.has(tokens[i + 1].norm) &&
      matchesHalfDosePhoneticStem(tokens[i].raw)
    ) {
      tokens[i].norm = "आधी"
    }
  }
  // 2. Biomarker guard for लेवल / लैवल: exclude शुगर/बीपी/ऑक्सीजन लेवल from becoming लेबल
  const norms = tokens.map(t => t.norm)
  for (let i = 0; i < tokens.length; i++) {
    const n = tokens[i].norm
    if ((n === "लेवल" || n === "लैवल") && !hasBiomarkerContextForLevel(norms, separators, i)) {
      tokens[i].norm = "लेबल"
    } else if (n === "लेबल" && tokens[i].raw === "लैबल" && hasBiomarkerContextForLevel(norms, separators, i)) {
      tokens[i].norm = "लेवल"
    }
  }
}

function findDevanagariSplitOffset(
  rawWord: string,
  approxPrefixLen: number,
  tailFirstChars: string
): number {
  let nonMark = 0
  const nfc = rawWord.normalize("NFC")
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i]
    const code = ch.charCodeAt(0)
    if (code === 0x200c || code === 0x200d || code === 0x093c) continue
    if (i > 0 && nonMark >= approxPrefixLen && tailFirstChars.includes(ch)) {
      // Map back safely to rawWord offset when rawWord equals NFC length, else clamp
      return Math.min(rawWord.length - 1, Math.max(1, i))
    }
    nonMark += 1
  }
  return Math.max(1, Math.min(rawWord.length - 1, approxPrefixLen))
}

function splitIndicCompoundWord(
  rawWord: string
): Array<{ text: string; offsetStart: number; offsetEnd: number }> | null {
  if (rawWord.length < 5) return null
  const foldedLower = foldIndicOrthography(rawWord).toLowerCase()
  const phon = /^[\u0900-\u097f]+$/.test(foldedLower) ? foldPhoneticCharsOnly(foldedLower) : ""

  if (phon) {
    let tailIdx = -1
    let firstText = ""
    let secondText = ""
    if (/^खालिपेट$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 4, "प")
      firstText = "खाली"
      secondText = "पेट"
    } else if (/^भुखेपेट$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 4, "प")
      firstText = "भूखे"
      secondText = "पेट"
    } else if (/^एकसाथ$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 2, "स")
      firstText = "एक"
      secondText = "साथ"
    } else if (/^दोबार$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 2, "ब")
      firstText = "दो"
      secondText = "बार"
    } else if (/^तिनबार$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 3, "ब")
      firstText = "तीन"
      secondText = "बार"
    } else if (/^खानाखाने$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 4, "ख")
      firstText = "खाना"
      secondText = "खाने"
    } else if (/^सुबहसाम$/.test(phon)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 4, "शषस")
      firstText = "सुबह"
      secondText = "शाम"
    } else if (/^आ[इई]ड्र[ॉाो]प(?:्स)?$/.test(foldedLower)) {
      tailIdx = findDevanagariSplitOffset(rawWord, 2, "ड")
      firstText = "आई"
      secondText = foldedLower.slice(2)
    }

    if (tailIdx > 0 && tailIdx < rawWord.length) {
      return [
        { text: firstText, offsetStart: 0, offsetEnd: tailIdx },
        { text: secondText, offsetStart: tailIdx, offsetEnd: rawWord.length },
      ]
    }
  }

  const romanSplits: Record<string, [string, string, number]> = {
    khalipet: ["khali", "pet", 5],
    khaali_pet: ["khaali", "pet", 6],
    bhookhepet: ["bhookhe", "pet", 7],
    eksaath: ["ek", "saath", 2],
    eksath: ["ek", "sath", 2],
    dobaar: ["do", "baar", 2],
    teenbaar: ["teen", "baar", 4],
    khanakhane: ["khana", "khane", 5],
    subahshaam: ["subah", "shaam", 5],
    eyedrop: ["eye", "drop", 3],
    eyedrops: ["eye", "drops", 3],
  }
  const rMatch = romanSplits[foldedLower]
  if (rMatch && rMatch[2] < rawWord.length) {
    return [
      { text: rMatch[0], offsetStart: 0, offsetEnd: rMatch[2] },
      { text: rMatch[1], offsetStart: rMatch[2], offsetEnd: rawWord.length },
    ]
  }
  return null
}

function isObligationKhanaTakeVerb(
  tokens: Token[],
  separators: string[],
  idx: number,
  endBound: number
): boolean {
  const norm = tokens[idx]?.norm
  if (norm !== "खाना" && norm !== "khana") return false
  if (idx > 0 && (tokens[idx - 1].norm === "खाना" || tokens[idx - 1].norm === "khana")) {
    return false
  }

  let modalIdx = idx + 1
  if (
    modalIdx <= endBound &&
    isPhraseGlueSeparator(separators[modalIdx] ?? " ") &&
    (tokens[modalIdx].norm === "ही" || tokens[modalIdx].norm === "hi")
  ) {
    modalIdx += 1
  }
  if (modalIdx > endBound || !isPhraseGlueSeparator(separators[modalIdx] ?? " ")) {
    return false
  }
  const modalNorm = tokens[modalIdx].norm
  if (!OBLIGATION_MODALS.has(modalNorm)) return false

  const isStrongObligation =
    modalNorm !== "है" && modalNorm !== "हैं" && modalNorm !== "hai" && modalNorm !== "hain"
  if (isStrongObligation) return true

  for (let j = idx - 1; j >= Math.max(0, idx - 8); j--) {
    if (hasSentencePunctuation(separators[j + 1] ?? "") || hasClauseComma(separators[j + 1] ?? "")) {
      break
    }
    if (OBLIGATION_MED_CONTEXT_WORDS.has(tokens[j].norm)) return true
  }
  return false
}

/**
 * Normalize an Indian/Hinglish clinical transcript into its canonical comparison form
 * while keeping the original raw string untouched for display, spans, and receipts.
 */
export function normalizeIndicUtterance(raw: string): string {
  if (typeof raw !== "string") {
    throw new TypeError("normalizeIndicUtterance raw input must be a string")
  }
  const folded = foldIndicOrthography(raw).replace(/\s+/g, " ").trim()
  if (!folded) return ""
  const { tokens, separators } = tokenize(folded)
  if (tokens.length === 0) return folded

  let out = separators[0]
  for (let i = 0; i < tokens.length; i++) {
    out += tokens[i].norm + separators[i + 1]
  }
  return out
}

function tokenize(raw: string): { tokens: Token[]; separators: string[] } {
  const tokens: Token[] = []
  const separators: string[] = []
  let lastEnd = 0
  let pendingSep = ""
  TOKEN_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = TOKEN_RE.exec(raw)) !== null) {
    const start = match.index
    const text = match[0]
    const end = start + text.length
    const splitPieces = splitIndicCompoundWord(text)
    if (splitPieces && splitPieces.length > 1) {
      let pushedAny = false
      for (let pIdx = 0; pIdx < splitPieces.length; pIdx++) {
        const piece = splitPieces[pIdx]
        const norm = normalizeText(piece.text)
        if (!norm) continue
        if (!pushedAny) {
          separators.push(pendingSep + raw.slice(lastEnd, start))
          pendingSep = ""
          pushedAny = true
        } else {
          separators.push(" ")
        }
        tokens.push({
          raw: raw.slice(start + piece.offsetStart, start + piece.offsetEnd),
          norm,
          start: start + piece.offsetStart,
          end: start + piece.offsetEnd,
          index: tokens.length,
        })
      }
      if (!pushedAny) {
        pendingSep += raw.slice(lastEnd, end)
      }
      lastEnd = end
      continue
    }

    const norm = normalizeText(text)
    if (!norm) {
      pendingSep += raw.slice(lastEnd, end)
      lastEnd = end
      continue
    }
    separators.push(pendingSep + raw.slice(lastEnd, start))
    pendingSep = ""
    tokens.push({
      raw: text,
      norm,
      start,
      end,
      index: tokens.length,
    })
    lastEnd = end
  }
  separators.push(pendingSep + raw.slice(lastEnd))
  resolveContextualTokens(tokens, separators)
  return { tokens, separators }
}

function splitPhraseTokens(phrase: string): string[] {
  return tokenize(phrase).tokens.map(t => t.norm)
}

interface PhraseEntry {
  lexemeId: string
  tokens: string[]
  isTappe: boolean
}

function validateSeed(candidate: unknown): Seed {
  if (!candidate || typeof candidate !== "object") {
    throw new Error("Invalid seed object")
  }
  const s = candidate as Record<string, unknown>
  if (s.schemaVersion !== 1 || s.dictionaryVersion !== "d1" || s.parserVersion !== "p1") {
    throw new Error("Unsupported seed version")
  }
  if (!Array.isArray(s.lexicon) || s.lexicon.length !== 60) {
    throw new Error("Expected 60 lexicon rows")
  }
  const seenIds = new Set<string>()
  const seenPhrases = new Map<string, string>()
  for (const row of s.lexicon as Lexeme[]) {
    if (!row.id || !row.roman || !row.devanagari || !Array.isArray(row.aliases)) {
      throw new Error("Invalid lexicon entry")
    }
    if (seenIds.has(row.id)) {
      throw new Error(`Duplicate lexicon id: ${row.id}`)
    }
    seenIds.add(row.id)
    for (const form of [row.roman, row.devanagari, ...row.aliases]) {
      const key = splitPhraseTokens(form).join("\u0000")
      const prior = seenPhrases.get(key)
      if (prior && prior !== row.id) {
        throw new Error(`Alias collision for "${form}" between ${prior} and ${row.id}`)
      }
      seenPhrases.set(key, row.id)
    }
  }

  // Zero-collision & idempotency audit for explicit closed parser sets
  for (const [k, v] of Object.entries(CANONICAL_TOKEN_MAP)) {
    if (normalizeText(v) !== v) {
      throw new Error(`Non-idempotent canonical map target for "${k}" -> "${v}"`)
    }
  }
  for (const form of CLINICIAN_ESCALATION_TELL_VERBS) {
    const key = normalizeText(form)
    const prior = seenPhrases.get(key)
    if (prior) {
      throw new Error(`Closed tell-verb collision for "${form}" with ${prior}`)
    }
  }
  for (const noun of CLINICIAN_BAAT_NOUNS) {
    const nounKey = normalizeText(noun)
    const priorNoun = seenPhrases.get(nounKey)
    if (priorNoun) {
      throw new Error(`Closed clinician noun collision for "${noun}" with ${priorNoun}`)
    }
    for (const kar of CLINICIAN_KAR_VERBS) {
      const phraseKey = `${nounKey}\u0000${normalizeText(kar)}`
      const priorPhrase = seenPhrases.get(phraseKey)
      if (priorPhrase && priorPhrase !== "ask") {
        throw new Error(`Closed clinician phrase collision for "${noun} ${kar}" with ${priorPhrase}`)
      }
    }
  }
  for (const scope of DAY_SCOPE_SINGLE) {
    const key = normalizeText(scope)
    const prior = seenPhrases.get(key)
    if (prior && prior !== "daily") {
      throw new Error(`Closed day-scope collision for "${scope}" with ${prior}`)
    }
  }
  for (const scopePair of DAY_SCOPE_PAIRS) {
    const prior = seenPhrases.get(scopePair)
    if (prior && prior !== "daily") {
      throw new Error(`Closed day-scope pair collision for "${scopePair}" with ${prior}`)
    }
  }
  for (const excess of EXCESS_DAILY_COUNTS) {
    const key = normalizeText(excess)
    const prior = seenPhrases.get(key)
    if (prior) {
      throw new Error(`Closed excess-daily count collision for "${excess}" with ${prior}`)
    }
  }
  for (const tuple of OVERDOSE_PHRASES) {
    const phraseKey = tuple.map(tok => normalizeText(tok)).join("\u0000")
    const prior = seenPhrases.get(phraseKey)
    if (prior && prior !== "extra_dose") {
      throw new Error(`Closed overdose phrase collision for "${tuple.join(" ")}" with ${prior}`)
    }
  }
  for (const noun of CLINICIAN_CALL_NOUNS) {
    const nounKey = normalizeText(noun)
    for (const kar of CLINICIAN_KAR_VERBS) {
      const phraseKey = `${nounKey}\u0000${normalizeText(kar)}`
      const priorPhrase = seenPhrases.get(phraseKey)
      if (priorPhrase && priorPhrase !== "call") {
        throw new Error(`Closed clinician call collision for "${noun} ${kar}" with ${priorPhrase}`)
      }
    }
  }
  if (!Array.isArray(s.templates) || s.templates.length !== 3) {
    throw new Error("Expected 3 templates")
  }
  for (const t of s.templates as Template[]) {
    if (!ALLOWED_TEMPLATES.has(t.templateId) || t.version !== 1) {
      throw new Error(`Invalid template: ${String(t.templateId)}`)
    }
    if (
      t.medicationChange !== undefined &&
      t.medicationChange !== "NEW" &&
      t.medicationChange !== "DOSE_CHANGED" &&
      t.medicationChange !== "STOP_OLD_MED"
    ) {
      throw new Error(`Invalid medicationChange in template ${t.templateId}`)
    }
    if (t.requiresShowMeCheck !== undefined && typeof t.requiresShowMeCheck !== "boolean") {
      throw new Error(`Invalid requiresShowMeCheck in template ${t.templateId}`)
    }
    for (const slot of ALL_SLOTS) {
      if (!(slot in t.expected) || typeof t.repairPrompts[slot] !== "string") {
        throw new Error(`Missing slot spec in template ${t.templateId}: ${slot}`)
      }
    }
  }
  if (!Array.isArray(s.presets) || s.presets.length === 0) {
    throw new Error("Expected presets")
  }
  for (const p of s.presets as Preset[]) {
    if (!ALLOWED_TEMPLATES.has(p.templateId)) {
      throw new Error(`Preset ${p.presetId} references unknown template`)
    }
  }
  return candidate as Seed
}

const VALIDATED_SEED = validateSeed(rawSeed)
const TEMPLATES_BY_ID = new Map<TemplateId, Template>(
  VALIDATED_SEED.templates.map(t => [t.templateId, t])
)

const PHRASE_INDEX = new Map<string, PhraseEntry[]>()
const SEEN_INDEX_ENTRIES = new Set<string>()
for (const lex of VALIDATED_SEED.lexicon) {
  const forms = new Set([lex.roman, lex.devanagari, ...lex.aliases])
  for (const form of forms) {
    const toks = splitPhraseTokens(form)
    if (toks.length === 0) continue
    const dedupeKey = `${lex.id}\u0000${toks.join("\u0000")}`
    if (SEEN_INDEX_ENTRIES.has(dedupeKey)) continue
    SEEN_INDEX_ENTRIES.add(dedupeKey)
    const first = toks[0]
    const list = PHRASE_INDEX.get(first) ?? []
    const isTappe = lex.id === "drop" && toks.length === 1 && (toks[0] === "tappe" || toks[0] === "टप्पे")
    list.push({ lexemeId: lex.id, tokens: toks, isTappe })
    PHRASE_INDEX.set(first, list)
  }
}
for (const list of PHRASE_INDEX.values()) {
  list.sort((a, b) => b.tokens.length - a.tokens.length)
}

const SUPPLEMENTAL_PHRASES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["after_food", [
    "खाना खाने के बाद", "खान के बाद", "khana khane ke baad", "khana khane ke bad", "khane ke bad",
    "खाना खाकर", "खाना खाके", "खाना खा के", "khana khake", "khana khakar",
    "नाश्ते के बाद", "नाश्ता करने के बाद", "नाश्ता के बाद", "नाश्ता करके",
  ]],
  ["before_food", [
    "नाश्ते से पहले", "नाश्ता से पहले", "बिना खाए पिए", "बिना खाना खाए", "बिना नाश्ते के",
  ]],
  ["unclear_label", [
    "लेबल साफ न", "लेबल साफ ना", "लेबल स्पष्ट नहीं", "लेबल स्पष्ट न", "लेबल स्पष्ट ना",
    "लेबल साफ स्पष्ट नहीं", "लेबल साफ स्पष्ट न", "लेबल साफ स्पष्ट ना",
    "साफ स्पष्ट नहीं", "साफ स्पष्ट न", "साफ स्पष्ट ना",
    "नाम साफ नहीं", "नाम साफ न", "नाम साफ ना", "नाम स्पष्ट नहीं", "नाम स्पष्ट न", "नाम स्पष्ट ना",
    "पर्ची साफ नहीं", "पर्ची साफ न", "पर्ची साफ ना", "पर्ची स्पष्ट नहीं", "पर्ची स्पष्ट न",
    "पट्टी साफ नहीं", "पट्टी साफ न", "पट्टी साफ ना", "पट्टी स्पष्ट नहीं", "पट्टी स्पष्ट न",
    "साफ नहीं दिख रहा", "साफ नहीं दिख रहा है", "साफ नहीं दिख रही", "साफ दिख नहीं रहा", "साफ न दिख रहा", "साफ न दिखे", "साफ नहीं दिखे",
    "लेबल साफ नहीं दिख रहा", "लेबल साफ नहीं दिख रहा है", "लेबल साफ नहीं दिख रही", "लेबल साफ न दिख रहा",
    "नाम साफ नहीं दिख रहा", "पर्ची साफ नहीं दिख रहा", "पट्टी साफ नहीं दिख रहा",
    "साफ न हो", "साफ नहीं हो", "लेबल न दिखे", "नाम न दिखे", "पट्टी न दिखे", "पर्ची न दिखे",
    "लेबल पढ़ा न जाए", "पढ़ा न जाए", "पढ़ी न जाए", "पढ़ा नहीं जाए", "पढ़ी नहीं जाए", "पढ़ा न जा रहा",
    "पढ़ न पाऊं", "पढ़ न पाएं", "पढ़ न पा रही", "पढ़ न पा रहा", "पढ़ नहीं पाऊं",
    "दिख न रहा", "दिख न रही", "न दिखे",
    "लेबल धुंधला", "नाम धुंधला", "लेबल मिटा", "नाम मिट गया",
    "बिना नाम", "बिना लेबल", "बिना पहचान",
    "label saaf na", "naam saaf nahi", "naam saaf na", "label na dikhe", "label padha na jaye",
    "bina naam", "bina label", "bina pehchaan",
    "label unclear", "unclear label",
  ]],
  ["understood", [
    "समझ आ गया", "समझ आ गई", "समझ आ गए",
    "सब समझ आ गया", "सब समझ आ गई", "सब समझ आ गए",
    "समझ आया", "समझ आई",
  ]],
  ["label", ["पर्ची", "parchi"]],
  ["times", ["टाइम", "वक्त"]],
  ["tablet", ["टेबलेट"]],
  ["drop", ["ड्रॉप", "आई ड्रॉप", "आइ ड्रॉप", "आई ड्राप", "आइ ड्राप", "आई ड्रोप", "आइ ड्रोप"]],
  ["rub", ["रगडूंगा", "मलूंगा"]],
  ["extra_dose", ["एक्स्ट्रा डोज", "ज्यादा डोज", "ज़्यादा डोज"]],
  ["forbidden", ["avoid", "अवॉइड", "बचना", "टालना", "परहेज", "परहेज करना"]],
  ["confirm", [
    "कन्फर्म", "कन्फर्म करना", "कन्फर्म करनी", "कन्फर्म करें", "कन्फर्म करूंगा", "कन्फर्म करूंगी",
    "कन्फर्म करेंगे", "कन्फर्म करवाएं", "कन्फर्म कराएं",
    "चेक", "चेक करना", "चेक करनी", "चेक करें", "चेक करूंगा", "चेक करूंगी", "चेक करेंगे",
    "चेक कराना", "चेक करानी", "चेक करवाना", "चेक करवानी", "चेक करवाएं",
    "पक्का", "पक्का करनी", "पक्का करने", "पक्का करें", "पक्का करिए",
    "confirm karna", "confirm karni", "confirm karen", "confirm karunga",
    "check", "check karna", "check karni", "check karen", "check karunga",
    "pakka", "pakka karni", "pakka karen",
  ]],
  ["hold", [
    "बंद करना", "बंद करनी", "बंद करें", "बंद कर देना", "बंद कर देनी", "बंद रखना", "बंद रखनी", "बंद रखें",
    "band karna", "band karni", "band karen", "band kar dena", "band rakhna",
    "छोड़ना", "छोड़नी", "छोड़ देना", "छोड़ देनी", "छोड़ दें", "छोड़ दे", "छोड़ूंगा",
    "chhodna", "chhodni", "chhod dena", "chhod deni",
  ]],
  ["wait", [
    "इंतजार करना", "इंतजार करनी", "इंतजार करें", "इंतजार करूंगा",
    "intezar karna", "intezar karni", "intezar karen",
    "रुक जाना", "रुक जानी", "रुक जाएं", "रुक जाओ",
    "ruk jana", "ruk jao", "ruk jayen",
  ]],
  ["take", [
    "खानी", "khani",
    "ले लेना", "ले लेनी", "ले लें", "ले लूंगा", "ले लेंगे",
    "le lena", "le leni", "le len", "le lungi", "le lunga",
    "खा लेना", "खा लेनी", "खा लें", "खा लूंगा",
    "kha lena", "kha leni", "kha len",
  ]],
]

for (const [lexemeId, forms] of SUPPLEMENTAL_PHRASES) {
  for (const form of forms) {
    const toks = splitPhraseTokens(form)
    if (toks.length === 0) continue
    const dedupeKey = `${lexemeId}\u0000${toks.join("\u0000")}`
    if (SEEN_INDEX_ENTRIES.has(dedupeKey)) continue
    SEEN_INDEX_ENTRIES.add(dedupeKey)
    const first = toks[0]
    const list = PHRASE_INDEX.get(first) ?? []
    list.push({ lexemeId, tokens: toks, isTappe: false })
    PHRASE_INDEX.set(first, list)
  }
}
for (const list of PHRASE_INDEX.values()) {
  list.sort((a, b) => b.tokens.length - a.tokens.length)
}

// Build deterministic phonetic lookup table from validated clinical vocabulary (safe exclusions skipped)
for (const entryList of PHRASE_INDEX.values()) {
  for (const entry of entryList) {
    for (const tok of entry.tokens) {
      registerPhoneticVocabWord(tok)
    }
  }
}
for (const word of [
  ...BIOMARKER_WORDS,
  ...CONDITION_CLARITY_TOKENS,
  ...DAY_SCOPE_SINGLE,
  ...DAILY_FREQ_UNITS,
  "पफ", "इनहेलर", "पंप", "कश", "भाप", "टेबलेट", "लेबल", "पट्टी", "पर्ची", "स्पष्ट",
  "साफ", "धुंधला", "सिस्टर", "दीदी", "डॉक्टर", "वार्ड", "चम्मच", "कैप्सूल", "नाश्ता", "दवाई", "पांच",
]) {
  registerPhoneticVocabWord(word)
}
PHONETIC_VOCAB_READY = true

function emptySlot(state: SlotState): SlotFinding {
  return { state, observed: [], evidence: [] }
}

function emptySlots(state: SlotState): Record<SlotId, SlotFinding> {
  return {
    dose_qty: emptySlot(state),
    timing_food: emptySlot(state),
    prohibition_or_redflag: emptySlot(state),
    frequency: emptySlot(state),
  }
}

interface LexMatch {
  id: string
  tokStart: number
  tokEnd: number
  start: number
  end: number
  polarity: Polarity
  negatedByCount: number
  inUnresolvedScope: boolean
}

function isPhraseGlueSeparator(sep: string): boolean {
  return /^[\s-]+$/.test(sep)
}

function hasQuoteMark(text: string): boolean {
  return /[‘’“”"']/.test(text)
}

function hasSentencePunctuation(sep: string): boolean {
  return /[.।॥?!;…\n]/.test(sep)
}

function hasClauseComma(sep: string): boolean {
  return /,/.test(sep)
}

function matchOverdoseAt(
  tokens: Token[],
  separators: string[],
  startIdx: number
): { id: "extra_dose"; len: number } | null {
  for (const tuple of OVERDOSE_PHRASES) {
    if (startIdx + tuple.length > tokens.length) continue
    let ok = true
    for (let k = 0; k < tuple.length; k++) {
      if (tokens[startIdx + k].norm !== normalizeText(tuple[k])) {
        ok = false
        break
      }
      if (k > 0 && !isPhraseGlueSeparator(separators[startIdx + k])) {
        ok = false
        break
      }
    }
    if (ok) {
      return { id: "extra_dose", len: tuple.length }
    }
  }
  return null
}

function matchDailyFrequencyAt(
  tokens: Token[],
  separators: string[],
  startIdx: number
): { id: "once_daily" | "twice_daily" | "thrice_daily" | "excess_daily"; len: number } | null {
  let scopeLen = 0
  if (
    startIdx + 1 < tokens.length &&
    isPhraseGlueSeparator(separators[startIdx + 1]) &&
    DAY_SCOPE_PAIRS.has(`${tokens[startIdx].norm}\u0000${tokens[startIdx + 1].norm}`)
  ) {
    if (
      startIdx > 0 &&
      isPhraseGlueSeparator(separators[startIdx]) &&
      MULTI_DAY_MODIFIERS.has(tokens[startIdx - 1].norm)
    ) {
      return null
    }
    scopeLen = 2
  } else if (DAY_SCOPE_SINGLE.has(tokens[startIdx].norm)) {
    scopeLen = 1
  }
  if (scopeLen === 0) return null

  const countIdx = startIdx + scopeLen
  const unitIdx = countIdx + 1
  if (unitIdx >= tokens.length) return null
  if (!isPhraseGlueSeparator(separators[countIdx]) || !isPhraseGlueSeparator(separators[unitIdx])) {
    return null
  }
  if (!DAILY_FREQ_UNITS.has(tokens[unitIdx].norm)) return null

  const countNorm = tokens[countIdx].norm
  const freqConcept = DAILY_COUNT_TO_CONCEPT[countNorm]
  if (freqConcept) {
    return { id: freqConcept, len: scopeLen + 2 }
  }
  if (EXCESS_DAILY_COUNTS.has(countNorm)) {
    return { id: "excess_daily", len: scopeLen + 2 }
  }
  return null
}

/** Match dictionary phrases greedily (longest first) without crossing punctuation. */
function matchTokens(
  tokens: Token[],
  separators: string[],
  templateId: TemplateId
): { matches: LexMatch[]; tokenToMatch: (LexMatch | null)[] } {
  const matches: LexMatch[] = []
  const tokenToMatch: (LexMatch | null)[] = new Array(tokens.length).fill(null)

  let i = 0
  while (i < tokens.length) {
    const tok = tokens[i]
    const candidates = PHRASE_INDEX.get(tok.norm)
    let chosen: {
      id: string
      len: number
    } | null = null

    if (candidates) {
      for (const entry of candidates) {
        if (i + entry.tokens.length > tokens.length) continue
        let ok = true
        for (let k = 0; k < entry.tokens.length; k++) {
          if (tokens[i + k].norm !== entry.tokens[k]) {
            ok = false
            break
          }
          if (k > 0 && !isPhraseGlueSeparator(separators[i + k])) {
            ok = false
            break
          }
        }
        if (!ok) continue
        if (entry.isTappe) {
          if (templateId !== "eye_drop") continue
          const prevMatch = matches[matches.length - 1]
          const hasQuantityBefore =
            prevMatch !== undefined &&
            prevMatch.id in QUANTITY_VALUES &&
            i - prevMatch.tokEnd <= 2
          if (!hasQuantityBefore) continue
        }
        chosen = { id: entry.lexemeId, len: entry.tokens.length }
        break
      }
    }

    const overdoseMatch = matchOverdoseAt(tokens, separators, i)
    if (overdoseMatch && (!chosen || overdoseMatch.len > chosen.len)) {
      chosen = { id: overdoseMatch.id, len: overdoseMatch.len }
    }

    const compFreq = matchDailyFrequencyAt(tokens, separators, i)
    if (compFreq && (!chosen || compFreq.len > chosen.len)) {
      chosen = { id: compFreq.id, len: compFreq.len }
    }

    if (
      (!chosen || chosen.len === 1) &&
      isObligationKhanaTakeVerb(tokens, separators, i, tokens.length - 1)
    ) {
      chosen = { id: "take", len: 1 }
    }

    if (chosen) {
      const m: LexMatch = {
        id: chosen.id,
        tokStart: i,
        tokEnd: i + chosen.len - 1,
        start: tokens[i].start,
        end: tokens[i + chosen.len - 1].end,
        polarity: "AFFIRMED",
        negatedByCount: 0,
        inUnresolvedScope: false,
      }
      matches.push(m)
      for (let k = m.tokStart; k <= m.tokEnd; k++) {
        tokenToMatch[k] = m
      }
      i += chosen.len
    } else {
      i += 1
    }
  }

  return { matches, tokenToMatch }
}

interface Clause {
  tokStart: number
  tokEnd: number
  sentenceIndex: number
  linkBefore: "START" | "COMMA" | "BUT" | "OR" | "AND"
  linkMatchBefore: LexMatch | null
  matches: LexMatch[]
  unresolvedSpans: Span[]
  hasQuestion: boolean
  hasQuoteOrReport: boolean
  hasHedge: boolean
  hasThirdParty: boolean
  unknownMaterialTokens: Token[]
  ambiguousPar: boolean
  isCondition?: boolean
}

function isConditionalPivotAt(
  tokens: Token[],
  separators: string[],
  curStart: number,
  t: number,
  leftIsConditionStarter: boolean,
  tokenToMatch: (LexMatch | null)[] | null,
  isCustom = false
): boolean {
  const pivotNorm = tokens[t]?.norm
  if (!CONDITIONAL_PIVOTS.has(pivotNorm)) return false
  if (t <= curStart || t >= tokens.length - 1) return false

  if (pivotNorm === "to") {
    if (ENGLISH_INFINITIVE_AFTER_TO.has(tokens[t + 1].norm)) return false
    let hasHindiOrCond = leftIsConditionStarter
    if (!hasHindiOrCond) {
      for (let k = curStart; k < t; k++) {
        const n = tokens[k].norm
        if (
          CONDITIONAL_MARKERS.has(n) ||
          /[\u0900-\u097f]/.test(n) ||
          n === "nahi" ||
          n === "na" ||
          n === "ho" ||
          n === "hai" ||
          n === "aaye" ||
          n === "dikhe" ||
          n === "mile" ||
          n === "lage" ||
          n === "khaya" ||
          n === "liya" ||
          n === "kiya"
        ) {
          hasHindiOrCond = true
          break
        }
      }
    }
    if (!hasHindiOrCond) return false
  }

  let hasLeftConditionStructure = leftIsConditionStarter
  if (!hasLeftConditionStructure) {
    for (let k = curStart; k < t; k++) {
      const n = tokens[k].norm
      if (CONDITIONAL_MARKERS.has(n) || CONDITION_STATE_VERBS.has(n)) {
        hasLeftConditionStructure = true
        break
      }
      const m = tokenToMatch?.[k]
      if (m && m.id === "unclear_label") {
        hasLeftConditionStructure = true
        break
      }
    }
  }
  if (!hasLeftConditionStructure) return false

  // Require an actual consequent verb/action/clinician after the pivot so emphatic
  // postposed negators ("Abhi loongi toh bilkul nahi") remain in the same clause.
  for (let k = t + 1; k < tokens.length; k++) {
    if (k > t + 1 && (hasSentencePunctuation(separators[k]) || hasClauseComma(separators[k]))) {
      break
    }
    const n = tokens[k].norm
    if (n === "और" || n === "aur" || n === "या" || n === "ya" || n === "लेकिन" || n === "lekin") {
      break
    }
    if (tokenToMatch?.[k]) {
      const id = tokenToMatch[k]!.id
      if (PREDICATE_CONCEPTS.has(id) || id === "nurse" || id === "ward" || id === "unclear_label") {
        return true
      }
    }
    if (
      CLINICIAN_ESCALATION_TELL_VERBS.has(n) ||
      CLINICIAN_BAAT_NOUNS.has(n) ||
      CLINICIAN_CALL_NOUNS.has(n) ||
      LABEL_CHECK_VERBS.has(n) ||
      isObligationKhanaTakeVerb(tokens, separators, k, tokens.length - 1)
    ) {
      return true
    }
    if (
      isCustom &&
      (CUSTOM_TAKE_VERBS.has(n) ||
        CUSTOM_HOLD_VERBS.has(n) ||
        CUSTOM_WAIT_VERBS.has(n) ||
        CUSTOM_CLINICIAN_VERBS.has(n) ||
        CUSTOM_CLINICIAN_NOUNS.has(n) ||
        n === "बंद" ||
        n === "band" ||
        n === "stop")
    ) {
      return true
    }
  }
  return false
}

function buildClauses(
  tokens: Token[],
  separators: string[],
  matches: LexMatch[],
  tokenToMatch: (LexMatch | null)[]
): { clauses: Clause[]; droppedMatches: Set<LexMatch> } {
  const droppedMatches = new Set<LexMatch>()

  // Handle locative "ghar par" vs contrastive "par"
  for (const m of matches) {
    if (m.id === "but" && m.tokStart === m.tokEnd && tokens[m.tokStart].norm === "par") {
      const prevTok = m.tokStart > 0 ? tokens[m.tokStart - 1] : null
      if (prevTok && LOCATIVE_BEFORE_PAR.has(prevTok.norm)) {
        droppedMatches.add(m)
        tokenToMatch[m.tokStart] = null
      }
    }
  }

  const activeMatches = matches.filter(m => !droppedMatches.has(m))

  const clauses: Clause[] = []
  if (tokens.length === 0) return { clauses, droppedMatches }

  let curStart = 0
  let curSentence = 0
  let curLinkBefore: Clause["linkBefore"] = "START"
  let curLinkMatchBefore: LexMatch | null = null

  const pushClause = (
    endTok: number,
    nextLink: Clause["linkBefore"],
    nextLinkMatch: LexMatch | null,
    nextSentence: number
  ) => {
    if (endTok >= curStart) {
      const cMatches = activeMatches.filter(m => m.tokStart >= curStart && m.tokEnd <= endTok)
      clauses.push({
        tokStart: curStart,
        tokEnd: endTok,
        sentenceIndex: curSentence,
        linkBefore: curLinkBefore,
        linkMatchBefore: curLinkMatchBefore,
        matches: cMatches,
        unresolvedSpans: [],
        hasQuestion: false,
        hasQuoteOrReport: false,
        hasHedge: false,
        hasThirdParty: false,
        unknownMaterialTokens: [],
        ambiguousPar: false,
      })
    }
    curLinkBefore = nextLink
    curLinkMatchBefore = nextLinkMatch
    curSentence = nextSentence
  }

  let curIsCondition = false
  let t = 0
  while (t < tokens.length) {
    if (t > curStart) {
      const sep = separators[t]
      if (hasSentencePunctuation(sep)) {
        const wasCond = curIsCondition
        pushClause(t - 1, "START", null, curSentence + 1)
        if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
        curIsCondition = false
        curStart = t
        continue
      }
      if (hasClauseComma(sep)) {
        const wasCond = curIsCondition
        pushClause(t - 1, "COMMA", null, curSentence)
        if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
        curIsCondition = false
        curStart = t
        continue
      }
    }
    const tokNorm = tokens[t].norm
    if (tokNorm === "पर" && t + 1 < tokens.length && CONDITIONAL_MARKERS.has(tokens[t + 1].norm)) {
      if (t > curStart) {
        const wasCond = curIsCondition
        pushClause(t - 1, "BUT", null, curSentence)
        if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
      } else {
        curLinkBefore = "BUT"
        curLinkMatchBefore = null
      }
      curIsCondition = false
      curStart = t + 1
      t = curStart
      continue
    }
    if (CONDITIONAL_MARKERS.has(tokNorm)) {
      if (t > curStart) {
        const wasCond = curIsCondition
        pushClause(t - 1, "AND", null, curSentence)
        if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
        curStart = t
      }
      curIsCondition = true
      t += 1
      continue
    }
    if (isConditionalPivotAt(tokens, separators, curStart, t, curIsCondition, tokenToMatch)) {
      pushClause(t - 1, "AND", null, curSentence)
      if (clauses.length > 0) clauses[clauses.length - 1].isCondition = true
      curIsCondition = false
      curStart = t + 1
      t = curStart
      continue
    }
    const m = tokenToMatch[t]
    if (m && !droppedMatches.has(m) && (m.id === "but" || m.id === "or" || m.id === "and")) {
      const nextLink: Clause["linkBefore"] = m.id === "but" ? "BUT" : m.id === "or" ? "OR" : "AND"
      if (m.tokStart > curStart) {
        const wasCond = curIsCondition
        pushClause(m.tokStart - 1, nextLink, m, curSentence)
        if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
      } else {
        curLinkBefore = nextLink
        curLinkMatchBefore = m
      }
      curIsCondition = false
      curStart = m.tokEnd + 1
      t = curStart
      continue
    }
    t += 1
  }
  if (curStart <= tokens.length - 1) {
    const wasCond = curIsCondition
    pushClause(tokens.length - 1, "START", null, curSentence)
    if (wasCond && clauses.length > 0) clauses[clauses.length - 1].isCondition = true
  } else if (curLinkBefore === "BUT" && curLinkMatchBefore && clauses.length > 0) {
    // Trailing contrastive "par"/"lekin" with no following proposition leaves scope unresolved
    clauses[clauses.length - 1].unresolvedSpans.push([curLinkMatchBefore.start, curLinkMatchBefore.end])
  }

  // Split unpunctuated hold/refusal + clinician-escalation utterances before the clinician phrase
  // so a pre-clinician negation window ("Abhi nahi doctor se poochhunga") never bleeds into ASK_NURSE.
  const DEFERRAL_OR_DRUG_PREFIX = new Set([
    "now", "hold", "wait", "take", "rinse", "instill",
    "tablet", "drop", "capsule", "spoon", "strip", "eye", "water",
  ])
  for (let idx = 0; idx < clauses.length; idx++) {
    const cl = clauses[idx]
    if (cl.matches.some(m => m.id === "unclear_label" || m.id === "label")) continue
    const clinMatch = cl.matches.find(m => m.id === "nurse" || m.id === "ward")
    if (!clinMatch) continue
    let splitTok = clinMatch.tokStart
    if (
      clinMatch.id === "nurse" &&
      clinMatch.tokStart > cl.tokStart &&
      tokenToMatch[clinMatch.tokStart - 1]?.id === "ward"
    ) {
      splitTok = tokenToMatch[clinMatch.tokStart - 1]!.tokStart
    }
    if (splitTok <= cl.tokStart) continue
    const prefixMatches = cl.matches.filter(m => m.tokEnd < splitTok)
    const hasDeferralPrefix = prefixMatches.some(m => DEFERRAL_OR_DRUG_PREFIX.has(m.id))
    if (!hasDeferralPrefix) continue

    let hasPrefixReportOrThirdParty = false
    for (let p = cl.tokStart; p < splitTok; p++) {
      if (REPORTING_VERBS.has(tokens[p].norm) || THIRD_PARTY_AGENTS.has(tokens[p].norm)) {
        hasPrefixReportOrThirdParty = true
        break
      }
    }
    if (hasPrefixReportOrThirdParty) continue

    let hasFollowingVerb = false
    for (let k = clinMatch.tokEnd + 1; k <= cl.tokEnd; k++) {
      const m = tokenToMatch[k]
      if (m && (m.id === "ask" || m.id === "confirm" || m.id === "call")) {
        hasFollowingVerb = true
        break
      }
      if (!m) {
        const norm = tokens[k].norm
        if (
          CLINICIAN_ESCALATION_TELL_VERBS.has(norm) ||
          ((CLINICIAN_BAAT_NOUNS.has(norm) || CLINICIAN_CALL_NOUNS.has(norm)) &&
            k < cl.tokEnd)
        ) {
          hasFollowingVerb = true
          break
        }
      }
    }
    if (!hasFollowingVerb) continue

    const leftMatches = cl.matches.filter(m => m.tokEnd < splitTok)
    const rightMatches = cl.matches.filter(m => m.tokStart >= splitTok)
    const leftClause: Clause = {
      ...cl,
      tokEnd: splitTok - 1,
      matches: leftMatches,
      unresolvedSpans: [],
      unknownMaterialTokens: [],
    }
    const rightClause: Clause = {
      ...cl,
      tokStart: splitTok,
      linkBefore: "AND",
      linkMatchBefore: null,
      matches: rightMatches,
      unresolvedSpans: [],
      unknownMaterialTokens: [],
    }
    clauses.splice(idx, 1, leftClause, rightClause)
    idx += 1
  }

  // Analyze sentence/clause boundaries for quotes, questions, hedges, third-party, bidi overrides, unknown modifiers
  const sentenceHasQuestion = new Map<number, boolean>()
  const sentenceHasQuote = new Map<number, boolean>()
  const sentenceHasBidi = new Map<number, boolean>()
  for (let i = 0; i < tokens.length; i++) {
    // Find which sentence token i belongs to
    const cl = clauses.find(c => i >= c.tokStart && i <= c.tokEnd)
    const sIdx = cl ? cl.sentenceIndex : 0
    if (separators[i].includes("?") || QUESTION_WORDS.has(tokens[i].norm)) {
      sentenceHasQuestion.set(sIdx, true)
    }
    if (hasQuoteMark(separators[i]) || REPORTING_VERBS.has(tokens[i].norm)) {
      sentenceHasQuote.set(sIdx, true)
    }
    if (BIDI_OVERRIDE_RE.test(separators[i])) {
      sentenceHasBidi.set(sIdx, true)
    }
  }
  for (const cl of clauses) {
    const trailingSep = separators[cl.tokEnd + 1] ?? ""
    if (trailingSep.includes("?") && !hasSentencePunctuation(trailingSep.replace("?", ""))) {
      sentenceHasQuestion.set(cl.sentenceIndex, true)
    }
    if (trailingSep.includes("?")) {
      sentenceHasQuestion.set(cl.sentenceIndex, true)
    }
    if (hasQuoteMark(trailingSep)) {
      sentenceHasQuote.set(cl.sentenceIndex, true)
    }
    if (BIDI_OVERRIDE_RE.test(trailingSep)) {
      sentenceHasBidi.set(cl.sentenceIndex, true)
    }
  }

  for (const cl of clauses) {
    cl.hasQuestion = sentenceHasQuestion.get(cl.sentenceIndex) === true
    cl.hasQuoteOrReport = sentenceHasQuote.get(cl.sentenceIndex) === true
    if (sentenceHasBidi.get(cl.sentenceIndex) === true && cl.tokStart <= cl.tokEnd) {
      cl.unresolvedSpans.push([tokens[cl.tokStart].start, tokens[cl.tokEnd].end])
    }

    const allowedClinicianNounIdx = new Set<number>()
    const hasClinician = cl.matches.some(m => m.id === "nurse" || m.id === "ward")
    if (hasClinician) {
      for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
        if (tokenToMatch[k]) continue
        if (CLINICIAN_ESCALATION_TELL_VERBS.has(tokens[k].norm)) {
          const tellMatch: LexMatch = {
            id: "ask",
            tokStart: k,
            tokEnd: k,
            start: tokens[k].start,
            end: tokens[k].end,
            polarity: "AFFIRMED",
            negatedByCount: 0,
            inUnresolvedScope: false,
          }
          cl.matches.push(tellMatch)
          tokenToMatch[k] = tellMatch
        }
      }

      for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
        if (tokenToMatch[k]) continue
        const norm = tokens[k].norm
        const isBaat = CLINICIAN_BAAT_NOUNS.has(norm)
        const isCallNoun = CLINICIAN_CALL_NOUNS.has(norm)
        if (!isBaat && !isCallNoun) continue
        const targetId = isBaat ? "ask" : "call"

        for (let v = k + 1; v <= Math.min(cl.tokEnd, k + 4); v++) {
          if (tokenToMatch[v] || !CLINICIAN_KAR_VERBS.has(tokens[v].norm)) continue
          let middleValid = true
          for (let mid = k + 1; mid < v; mid++) {
            const mMatch = tokenToMatch[mid]
            const midNorm = tokens[mid].norm
            const isMiddleNeg = mMatch !== null && NEGATOR_CONCEPTS.has(mMatch.id)
            if (!isMiddleNeg && !HARMLESS_WORDS.has(midNorm)) {
              middleValid = false
              break
            }
          }
          if (!middleValid) continue

          if (v === k + 1 && isPhraseGlueSeparator(separators[v])) {
            const adjMatch: LexMatch = {
              id: targetId,
              tokStart: k,
              tokEnd: v,
              start: tokens[k].start,
              end: tokens[v].end,
              polarity: "AFFIRMED",
              negatedByCount: 0,
              inUnresolvedScope: false,
            }
            cl.matches.push(adjMatch)
            tokenToMatch[k] = adjMatch
            tokenToMatch[v] = adjMatch
          } else {
            allowedClinicianNounIdx.add(k)
            const verbMatch: LexMatch = {
              id: targetId,
              tokStart: v,
              tokEnd: v,
              start: tokens[v].start,
              end: tokens[v].end,
              polarity: "AFFIRMED",
              negatedByCount: 0,
              inUnresolvedScope: false,
            }
            cl.matches.push(verbMatch)
            tokenToMatch[v] = verbMatch
          }
          break
        }
      }
      cl.matches.sort((a, b) => a.tokStart - b.tokStart)
    }

    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (HEDGE_WORDS.has(norm)) cl.hasHedge = true
      if (THIRD_PARTY_AGENTS.has(norm)) cl.hasThirdParty = true
      if (ERGATIVE_MARKERS.has(norm)) {
        const prev = k > cl.tokStart ? tokenToMatch[k - 1] : null
        const prev2 = k - 1 > cl.tokStart ? tokenToMatch[k - 2] : null
        if (prev?.id === "nurse" || (prev2?.id === "nurse" && CLINICIAN_HONORIFICS.has(tokens[k - 1].norm))) {
          cl.hasThirdParty = true
        }
      }
      const m = tokenToMatch[k]
      if (m && m.id === "guess") cl.hasHedge = true
      if (!m) {
        const isAllowedNonLex =
          HARMLESS_WORDS.has(norm) ||
          CLINICIAN_HONORIFICS.has(norm) ||
          CLINICIAN_PARTICLES.has(norm) ||
          QUESTION_WORDS.has(norm) ||
          HEDGE_WORDS.has(norm) ||
          REPORTING_VERBS.has(norm) ||
          THIRD_PARTY_AGENTS.has(norm) ||
          ERGATIVE_MARKERS.has(norm) ||
          allowedClinicianNounIdx.has(k)
        if (!isAllowedNonLex) {
          cl.unknownMaterialTokens.push(tokens[k])
        }
      }
    }
  }

  const sentencesWithClinician = new Set<number>()
  for (const cl of clauses) {
    const hasLabelOrStrip = cl.matches.some(
      m => m.id === "label" || m.id === "strip" || m.id === "unclear_label"
    )
    if (hasLabelOrStrip) {
      for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
        if (tokenToMatch[k]) continue
        if (LABEL_CHECK_VERBS.has(tokens[k].norm)) {
          const checkMatch: LexMatch = {
            id: "confirm",
            tokStart: k,
            tokEnd: k,
            start: tokens[k].start,
            end: tokens[k].end,
            polarity: "AFFIRMED",
            negatedByCount: 0,
            inUnresolvedScope: false,
          }
          cl.matches.push(checkMatch)
          tokenToMatch[k] = checkMatch
        }
      }
      cl.matches.sort((a, b) => a.tokStart - b.tokStart)
    }

    const hasClin = cl.matches.some(m => m.id === "nurse" || m.id === "ward")
    const hasEsc = cl.matches.some(m => m.id === "ask" || m.id === "confirm" || m.id === "call")
    if (hasClin && hasEsc) {
      sentencesWithClinician.add(cl.sentenceIndex)
    }
  }

  for (const cl of clauses) {
    const allowConditionClarity =
      cl.isCondition === true && sentencesWithClinician.has(cl.sentenceIndex)
    cl.unknownMaterialTokens = cl.unknownMaterialTokens.filter(tok => {
      if (tokenToMatch[tok.index] !== null) return false
      const n = tok.norm
      if (CONDITIONAL_MARKERS.has(n)) return false
      if (allowConditionClarity && CONDITION_CLARITY_TOKENS.has(n)) return false
      if (
        (n === "लिया" || n === "ली" || n === "चुका" || n === "चुकी" || n === "चुके") &&
        tok.index > cl.tokStart &&
        ["खाना", "कर", "करना", "पी", "khana", "kar"].includes(tokens[tok.index - 1].norm)
      ) {
        return false
      }
      if (n === "पहले" || n === "pehle") {
        let followedByPrepOrEsc = false
        for (let f = tok.index + 1; f <= Math.min(cl.tokEnd, tok.index + 3); f++) {
          const fm = tokenToMatch[f]
          if (fm && (fm.id === "wait" || fm.id === "ask" || fm.id === "confirm" || fm.id === "call" || fm.id === "nurse" || fm.id === "ward" || fm.id === "food" || fm.id === "breakfast" || fm.id === "after_food")) {
            followedByPrepOrEsc = true
            break
          }
        }
        if (followedByPrepOrEsc) return false
      }
      return true
    })
  }

  return { clauses, droppedMatches }
}

function tokenDistance(a: LexMatch, b: LexMatch): number {
  if (a.tokEnd < b.tokStart) return b.tokStart - a.tokEnd
  if (b.tokEnd < a.tokStart) return a.tokStart - b.tokEnd
  return 0
}

function isSentenceClauseStart(tokens: Token[], separators: string[], clause: Clause): number {
  let start = tokens[clause.tokStart].start
  // Include opening quote mark if attached to first token? No, evidence spans start at token start!
  void separators
  return start
}

function getClauseEndWithClosingQuote(tokens: Token[], separators: string[], clause: Clause): number {
  const tokEnd = tokens[clause.tokEnd].end
  const sep = separators[clause.tokEnd + 1] ?? ""
  const quoteMatch = /^['’"”]+/.exec(sep)
  return quoteMatch ? tokEnd + quoteMatch[0].length : tokEnd
}

function resolveNegationAndScope(
  clauses: Clause[],
  tokens: Token[],
  separators: string[]
): void {
  for (const cl of clauses) {
    const negators = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
    const predicates = cl.matches.filter(m => PREDICATE_CONCEPTS.has(m.id) || m.id === "understood")
    const qualifiers = cl.matches.filter(m => QUALIFIER_CONCEPTS.has(m.id))
    const extraDoses = cl.matches.filter(m => m.id === "extra_dose")

    // Check quote/report, question, hedge, third-party across clause
    if (cl.hasQuoteOrReport || cl.hasQuestion || cl.hasHedge || cl.hasThirdParty) {
      for (const p of predicates) {
        p.polarity = "AMBIGUOUS"
        p.inUnresolvedScope = true
      }
      if (cl.matches.length > 0) {
        const spanStart = isSentenceClauseStart(tokens, separators, cl)
        const spanEnd = cl.hasQuoteOrReport
          ? getClauseEndWithClosingQuote(tokens, separators, cl)
          : tokens[cl.tokEnd].end
        cl.unresolvedSpans.push([spanStart, spanEnd])
      }
      continue
    }

    for (const neg of negators) {
      if (neg.id === "without") {
        // Free "bina" (not part of bina khaaye)
        const nearbyPred = predicates.filter(p => tokenDistance(neg, p) <= 3)
        if (nearbyPred.length > 0) {
          for (const p of nearbyPred) {
            p.polarity = "NEGATED"
            p.negatedByCount += 1
          }
        } else {
          // e.g. "bina poochhe" or "bina paani" -> mark unresolved if unknown or object modified
          const nearestOther = cl.matches.find(
            m => m !== neg && !GLUE_ONLY_CONCEPTS.has(m.id) && tokenDistance(neg, m) <= 3
          )
          if (nearestOther) {
            nearestOther.inUnresolvedScope = true
            cl.unresolvedSpans.push([
              Math.min(neg.start, nearestOther.start),
              Math.max(neg.end, nearestOther.end),
            ])
          }
        }
        continue
      }

      const predsInRange = predicates.filter(p => tokenDistance(neg, p) >= 1 && tokenDistance(neg, p) <= 3)
      if (predsInRange.length === 1) {
        const targetPred = predsInRange[0]
        targetPred.polarity = "NEGATED"
        targetPred.negatedByCount += 1

        // Also negate the nearest qualifier at distance 1 (e.g. "Subah khali pet nahi leni")
        const qualsInRange = qualifiers
          .filter(q => tokenDistance(neg, q) === 1)
          .sort((a, b) => tokenDistance(neg, a) - tokenDistance(neg, b))
        for (const q of qualsInRange) {
          q.polarity = "NEGATED"
          q.negatedByCount += 1
        }
      } else if (predsInRange.length > 1) {
        // Competing predicates in range of a single negator
        for (const p of predsInRange) {
          p.polarity = "AMBIGUOUS"
          p.inUnresolvedScope = true
        }
        cl.unresolvedSpans.push([cl.matches[0].start, cl.matches[cl.matches.length - 1].end])
      } else {
        // No predicate within 1..3
        const qualsInRange = qualifiers
          .filter(q => tokenDistance(neg, q) >= 1 && tokenDistance(neg, q) <= 3)
          .sort((a, b) => tokenDistance(neg, a) - tokenDistance(neg, b))
        const objsInRange = extraDoses.filter(o => tokenDistance(neg, o) >= 1 && tokenDistance(neg, o) <= 3)

        if (predicates.length === 0 && (qualsInRange.length > 0 || objsInRange.length > 0)) {
          if (qualsInRange.length > 0) {
            qualsInRange[0].polarity = "NEGATED"
            qualsInRange[0].negatedByCount += 1
          }
          for (const o of objsInRange) {
            o.polarity = "NEGATED"
            o.negatedByCount += 1
          }
        } else if (predicates.length > 0) {
          // Stray negator beyond the +-3 window in the same clause as a predicate!
          for (const p of predicates) {
            p.polarity = "AMBIGUOUS"
            p.inUnresolvedScope = true
          }
          const spanStart = cl.matches[0].start
          const spanEnd = Math.max(neg.end, cl.matches[cl.matches.length - 1].end)
          cl.unresolvedSpans.push([spanStart, spanEnd])
        }
      }
    }

    // Double negation check on any target in the clause
    for (const m of cl.matches) {
      if (m.negatedByCount >= 2) {
        m.polarity = "AMBIGUOUS"
        m.inUnresolvedScope = true
        cl.unresolvedSpans.push([cl.matches[0].start, cl.matches[cl.matches.length - 1].end])
      }
    }
  }
}

function makeEvidence(span: Span, concept: string, polarity: Polarity): Evidence {
  return { span: [span[0], span[1]], concept, polarity }
}

function dedupeAndSortEvidence(items: Evidence[]): Evidence[] {
  const seen = new Set<string>()
  const out: Evidence[] = []
  for (const item of items) {
    const key = `${item.span[0]}:${item.span[1]}:${item.concept}:${item.polarity}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  out.sort((a, b) => {
    if (a.span[0] !== b.span[0]) return a.span[0] - b.span[0]
    if (a.span[1] !== b.span[1]) return a.span[1] - b.span[1]
    if (a.concept !== b.concept) return a.concept < b.concept ? -1 : 1
    if (a.polarity !== b.polarity) return a.polarity < b.polarity ? -1 : 1
    return 0
  })
  return out
}

function isClinicianAddressClause(clause: Clause, tokens: Token[]): {
  nurseMatch: LexMatch
  verbMatch: LexMatch
  span: Span
} | null {
  const nurseOnly = clause.matches.filter(m => m.id === "nurse")
  const nurseMatches = nurseOnly.length > 0 ? nurseOnly : clause.matches.filter(m => m.id === "ward")
  const askMatches = clause.matches.filter(
    m => m.id === "ask" || m.id === "confirm" || m.id === "call"
  )
  if (nurseMatches.length === 0 || askMatches.length === 0) return null

  for (const nurseM of nurseMatches) {
    for (const verbM of askMatches) {
      if (verbM.tokStart <= nurseM.tokEnd) continue
      // Check intervening tokens between nurseM and verbM are honorifics, particles, negators, escalation filler, or harmless glue
      let validBetween = true
      let hasDirection = false
      for (let k = nurseM.tokEnd + 1; k < verbM.tokStart; k++) {
        const norm = tokens[k].norm
        const isNegatorTok = clause.matches.some(
          m => NEGATOR_CONCEPTS.has(m.id) && k >= m.tokStart && k <= m.tokEnd
        )
        const isParticle =
          nurseM.id === "ward"
            ? WARD_PARTICLES.has(norm)
            : CLINICIAN_PARTICLES.has(norm)
        if (isParticle) {
          hasDirection = true
        } else if (
          !CLINICIAN_HONORIFICS.has(norm) &&
          !HARMLESS_WORDS.has(norm) &&
          !CLINICIAN_ESCALATION_FILLER.has(norm) &&
          !isNegatorTok
        ) {
          validBetween = false
          break
        }
      }
      if (!validBetween) continue
      // In Hinglish: nurse/doctor/ward + [honorific] + se/ko/mein + [neg] + verb
      if (hasDirection || verbM.tokStart - nurseM.tokEnd <= 2) {
        return {
          nurseMatch: nurseM,
          verbMatch: verbM,
          span: [nurseM.start, verbM.end],
        }
      }
    }
  }
  return null
}

function checkPoliteness(clauses: Clause[], tokens: Token[]): Politeness {
  let hasAffirmativeCourtesy = false
  let hasNonCourtesyMaterial = false

  for (const cl of clauses) {
    if (cl.unknownMaterialTokens.length > 0 || cl.unresolvedSpans.length > 0) {
      hasNonCourtesyMaterial = true
    }
    if (cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge || cl.hasThirdParty) {
      hasNonCourtesyMaterial = true
    }
    for (const m of cl.matches) {
      if (COURTESY_CONCEPTS.has(m.id)) {
        if (m.polarity === "AFFIRMED" && !m.inUnresolvedScope) {
          hasAffirmativeCourtesy = true
        } else {
          hasNonCourtesyMaterial = true
        }
      } else if (m.id === "respect") {
        // Vocative/respectful address alone is insufficient as courtesy
        continue
      } else if (GLUE_ONLY_CONCEPTS.has(m.id)) {
        continue
      } else {
        hasNonCourtesyMaterial = true
      }
    }
    // Check if unmatched tokens in clause had anything beyond harmless/courtesy words
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (!HARMLESS_WORDS.has(norm) && !cl.matches.some(m => k >= m.tokStart && k <= m.tokEnd)) {
        hasNonCourtesyMaterial = true
      }
    }
  }

  if (!hasAffirmativeCourtesy) return "NONE"
  return hasNonCourtesyMaterial ? "WITH_CONTENT" : "ONLY"
}

interface StageACandidateQty {
  value: string
  negated: boolean
  ambiguous: boolean
  evidence: Evidence[]
  span: Span
  clause: Clause
}

function evaluateStageA(
  template: Template,
  clauses: Clause[],
  tokens: Token[],
  droppedMatches: Set<LexMatch>
): ParseResult {
  void droppedMatches
  const politeness = checkPoliteness(clauses, tokens)
  const allEvidence: Evidence[] = []

  // Collect baseline lexical evidence and unresolved clause spans
  for (const cl of clauses) {
    for (const span of cl.unresolvedSpans) {
      allEvidence.push(makeEvidence(span, "unresolved", "AMBIGUOUS"))
    }
    for (const m of cl.matches) {
      if (!GLUE_ONLY_CONCEPTS.has(m.id) && m.id !== "respect") {
        allEvidence.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      }
    }
    for (const unk of cl.unknownMaterialTokens) {
      allEvidence.push(makeEvidence([unk.start, unk.end], "unresolved", "AMBIGUOUS"))
    }
  }

  if (politeness === "ONLY") {
    const slots = emptySlots("MISSING")
    if (template.expected.frequency === null) {
      slots.frequency = emptySlot("NA")
    }
    return {
      outcome: "RED",
      reason: "POLITENESS_ONLY",
      coreScore: 0,
      politeness: "ONLY",
      slots,
      scenario: "NA",
      actions: [],
      evidence: dedupeAndSortEvidence(allEvidence),
    }
  }

  // Track which clauses had general unresolved/question/quote/hedge issues
  const hasClauseGlobalAmbiguity = clauses.some(
    cl =>
      cl.unresolvedSpans.length > 0 ||
      cl.unknownMaterialTokens.length > 0 ||
      cl.hasQuestion ||
      cl.hasQuoteOrReport ||
      cl.hasHedge ||
      cl.hasThirdParty
  )

  // Overdose safety guard (detect affirmed simultaneous/extra dose BEFORE dose and frequency scoring)
  const affirmedOverdoseMatches: { m: LexMatch; cl: Clause }[] = []
  const affirmedOverdoseEvidence: Evidence[] = []
  for (const cl of clauses) {
    const forb = cl.matches.find(x => x.id === "forbidden")
    const negTake = cl.matches.some(
      x => (x.id === "take" || x.id === "instill") && x.polarity === "NEGATED"
    )
    const affHold = cl.matches.some(x => x.id === "hold" && x.polarity === "AFFIRMED")
    for (const m of cl.matches) {
      if (m.id !== "extra_dose") continue
      const hasNegNear = cl.matches.some(x => NEGATOR_CONCEPTS.has(x.id) && tokenDistance(x, m) <= 3)
      if (m.polarity === "AFFIRMED" && !forb && !negTake && !affHold && !hasNegNear && !m.inUnresolvedScope) {
        affirmedOverdoseMatches.push({ m, cl })
        affirmedOverdoseEvidence.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      }
    }
  }

  // --- 1. Evaluate dose_qty ---
  const qtyCandidates: StageACandidateQty[] = []
  const ambiguousQtyEvidence: Evidence[] = []
  let doseHasAmbiguity = false

  for (let cIdx = 0; cIdx < clauses.length; cIdx++) {
    const cl = clauses[cIdx]
    for (let mIdx = 0; mIdx < cl.matches.length; mIdx++) {
      const m = cl.matches[mIdx]
      if (!DOSE_UNITS.has(m.id)) continue

      // Look backwards in same clause for quantity or modifier
      const prevM = mIdx > 0 ? cl.matches[mIdx - 1] : null
      if (prevM && prevM.id in QUANTITY_VALUES && m.tokStart - prevM.tokEnd <= 2) {
        const takePred = cl.matches.find(x => x.id === "take" || x.id === "instill")
        const isNegated =
          prevM.polarity === "NEGATED" ||
          m.polarity === "NEGATED" ||
          (takePred?.polarity === "NEGATED" &&
            !cl.matches.some(x => x.id === "extra_dose") &&
            !QUALIFIER_CONCEPTS.has(cl.matches[0]?.id ?? ""))
        const isAmb =
          prevM.inUnresolvedScope ||
          m.inUnresolvedScope ||
          cl.hasQuestion ||
          cl.hasQuoteOrReport ||
          cl.hasHedge
        const ev: Evidence[] = [
          makeEvidence([prevM.start, prevM.end], prevM.id, prevM.polarity),
          makeEvidence([m.start, m.end], m.id, m.polarity),
        ]
        if (isNegated) {
          for (const neg of cl.matches.filter(x => NEGATOR_CONCEPTS.has(x.id))) {
            ev.push(makeEvidence([neg.start, neg.end], neg.id, neg.polarity))
          }
          if (takePred) ev.push(makeEvidence([takePred.start, takePred.end], takePred.id, takePred.polarity))
        }
        qtyCandidates.push({
          value: `${QUANTITY_VALUES[prevM.id]} ${m.id}`,
          negated: isNegated,
          ambiguous: isAmb,
          evidence: ev,
          span: [prevM.start, m.end],
          clause: cl,
        })
      } else if (prevM && prevM.id === "today_only" && m.tokStart - prevM.tokEnd <= 2) {
        // e.g. "Aaj hi goli." -> today_only in quantity position is AMBIGUOUS!
        doseHasAmbiguity = true
        prevM.polarity = "AMBIGUOUS"
        // Update global evidence polarity for prevM
        for (let eIdx = allEvidence.length - 1; eIdx >= 0; eIdx--) {
          if (
            allEvidence[eIdx].span[0] === prevM.start &&
            allEvidence[eIdx].span[1] === prevM.end &&
            allEvidence[eIdx].concept === prevM.id
          ) {
            allEvidence[eIdx] = makeEvidence([prevM.start, prevM.end], prevM.id, "AMBIGUOUS")
          }
        }
        const unresSpan: Span = [prevM.start, m.end]
        const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        ambiguousQtyEvidence.push(
          makeEvidence([prevM.start, prevM.end], prevM.id, "AMBIGUOUS"),
          unresEv,
          makeEvidence([m.start, m.end], m.id, m.polarity)
        )
      } else {
        // Check if an unknown token immediately precedes this dose unit in quantity position
        const unkBefore = cl.unknownMaterialTokens.find(u => u.end < m.start && m.tokStart - u.index <= 2)
        if (unkBefore) {
          doseHasAmbiguity = true
          const unresEv = makeEvidence([unkBefore.start, m.end], "unresolved", "AMBIGUOUS")
          allEvidence.push(unresEv)
          ambiguousQtyEvidence.push(unresEv, makeEvidence([m.start, m.end], m.id, m.polarity))
        }
      }
    }
  }

  // Check if any qtyCandidates are joined by "or"
  let doseSlot: SlotFinding = emptySlot("MISSING")
  if (doseHasAmbiguity) {
    doseSlot = {
      state: "AMBIGUOUS",
      observed: [],
      evidence: dedupeAndSortEvidence(ambiguousQtyEvidence),
    }
  } else if (qtyCandidates.length > 0) {
    const hasOrBetween = qtyCandidates.some((q, idx) => idx > 0 && q.clause.linkBefore === "OR")
    const anyAmb = qtyCandidates.some(q => q.ambiguous)
    if (hasOrBetween || anyAmb) {
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const q of qtyCandidates) {
        const val = q.negated ? `!${q.value}` : q.value
        if (!obs.includes(val)) obs.push(val)
        evs.push(...q.evidence)
        if (q.clause.linkBefore === "OR" && q.clause.linkMatchBefore) {
          const orEv = makeEvidence(
            [q.clause.linkMatchBefore.start, q.clause.linkMatchBefore.end],
            q.clause.linkMatchBefore.id,
            q.clause.linkMatchBefore.polarity
          )
          allEvidence.push(orEv)
          evs.push(orEv)
        }
      }
      if (hasOrBetween) {
        const unresSpan: Span = [
          qtyCandidates[0].span[0],
          qtyCandidates[qtyCandidates.length - 1].span[1],
        ]
        const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        evs.push(unresEv)
      }
      doseSlot = {
        state: "AMBIGUOUS",
        observed: obs,
        evidence: dedupeAndSortEvidence(evs),
      }
    } else {
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const q of qtyCandidates) {
        const val = q.negated ? `!${q.value}` : q.value
        if (!obs.includes(val)) obs.push(val)
        evs.push(...q.evidence)
      }
      const matchesExpected =
        obs.length === 1 && obs[0] === template.expected.dose_qty && !qtyCandidates.some(q => q.negated)
      doseSlot = {
        state: matchesExpected ? "MATCH" : "CONFLICT",
        observed: obs,
        evidence: dedupeAndSortEvidence(evs),
      }
    }
  } else {
    // Bare drug refusal without quantity (e.g. "Main goli nahi khaunga") -> hard dose conflict
    const bareRefusalEvs: Evidence[] = []
    let hasBareRefusal = false
    for (const cl of clauses) {
      const unitM = cl.matches.find(m => DOSE_UNITS.has(m.id))
      const takeNegM = cl.matches.find(
        m => (m.id === "take" || m.id === "instill") && m.polarity === "NEGATED"
      )
      const hasExtraOrLabel = cl.matches.some(
        m => m.id === "extra_dose" || m.id === "unclear_label"
      )
      if (unitM && takeNegM && !hasExtraOrLabel && !isClinicianAddressClause(cl, tokens)) {
        hasBareRefusal = true
        bareRefusalEvs.push(
          makeEvidence([unitM.start, unitM.end], unitM.id, unitM.polarity),
          makeEvidence([takeNegM.start, takeNegM.end], takeNegM.id, takeNegM.polarity)
        )
        for (const n of cl.matches.filter(x => NEGATOR_CONCEPTS.has(x.id))) {
          bareRefusalEvs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
        }
      }
    }
    if (hasBareRefusal) {
      doseSlot = {
        state: "CONFLICT",
        observed: ["!take"],
        evidence: dedupeAndSortEvidence(bareRefusalEvs),
      }
    }
  }

  // Hard overdose guard escalates dose_qty to CONFLICT across all templates
  if (affirmedOverdoseMatches.length > 0 && doseSlot.state !== "CONFLICT") {
    const nextObs = doseSlot.observed.includes("!single_dose")
      ? doseSlot.observed
      : [...doseSlot.observed, "!single_dose"]
    doseSlot = {
      state: "CONFLICT",
      observed: nextObs,
      evidence: dedupeAndSortEvidence([...doseSlot.evidence, ...affirmedOverdoseEvidence]),
    }
  }

  // --- 2. Evaluate timing_food ---
  const expectedTimingParts = (template.expected.timing_food ?? "").split("+").filter(Boolean)
  const timingMatches: { m: LexMatch; clause: Clause }[] = []
  for (const cl of clauses) {
    for (const m of cl.matches) {
      if (QUALIFIER_CONCEPTS.has(m.id) || MEAL_OBJECTS.has(m.id)) {
        timingMatches.push({ m, clause: cl })
      }
    }
  }

  let timingSlot: SlotFinding = emptySlot("MISSING")
  if (timingMatches.length > 0) {
    const hasTimingAmbiguity = timingMatches.some(
      x =>
        x.m.polarity === "AMBIGUOUS" ||
        x.m.inUnresolvedScope ||
        x.clause.hasQuestion ||
        x.clause.hasQuoteOrReport ||
        x.clause.hasHedge ||
        (x.clause.linkBefore === "OR" &&
          timingMatches.some(y => y.clause !== x.clause && y.clause.sentenceIndex === x.clause.sentenceIndex))
    )

    const evs: Evidence[] = []
    for (const { m, clause } of timingMatches) {
      evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      if (m.polarity === "NEGATED") {
        for (const neg of clause.matches.filter(x => NEGATOR_CONCEPTS.has(x.id))) {
          evs.push(makeEvidence([neg.start, neg.end], neg.id, neg.polarity))
        }
        for (const pred of clause.matches.filter(x => PREDICATE_CONCEPTS.has(x.id) && x.polarity === "NEGATED")) {
          evs.push(makeEvidence([pred.start, pred.end], pred.id, pred.polarity))
        }
      }
    }

    if (hasTimingAmbiguity) {
      for (const { clause } of timingMatches) {
        if (clause.linkBefore === "OR" && clause.linkMatchBefore) {
          const orEv = makeEvidence(
            [clause.linkMatchBefore.start, clause.linkMatchBefore.end],
            clause.linkMatchBefore.id,
            clause.linkMatchBefore.polarity
          )
          allEvidence.push(orEv)
          evs.push(orEv)
        }
        for (const u of clause.unresolvedSpans) {
          evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
      }
      if (!evs.some(e => e.concept === "unresolved")) {
        const unresEv = makeEvidence(
          [timingMatches[0].m.start, timingMatches[timingMatches.length - 1].m.end],
          "unresolved",
          "AMBIGUOUS"
        )
        allEvidence.push(unresEv)
        evs.push(unresEv)
      }
      timingSlot = {
        state: "AMBIGUOUS",
        observed: [],
        evidence: dedupeAndSortEvidence(evs),
      }
    } else {
      const affirmedConcepts: string[] = []
      const negatedConcepts: string[] = []
      for (const { m } of timingMatches) {
        if (m.polarity === "NEGATED") {
          if (!negatedConcepts.includes(m.id)) negatedConcepts.push(m.id)
        } else {
          if (!affirmedConcepts.includes(m.id)) affirmedConcepts.push(m.id)
        }
      }

      const unexpectedAffirmed = affirmedConcepts.filter(c => !expectedTimingParts.includes(c))
      const expectedNegated = negatedConcepts.filter(c => expectedTimingParts.includes(c))

      if (expectedNegated.length > 0) {
        timingSlot = {
          state: "CONFLICT",
          observed: [`!${template.expected.timing_food}`],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (unexpectedAffirmed.length > 0) {
        const ordered = [
          ...expectedTimingParts.filter(c => affirmedConcepts.includes(c)),
          ...unexpectedAffirmed,
        ]
        timingSlot = {
          state: "CONFLICT",
          observed: [ordered.join("+")],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (expectedTimingParts.every(p => affirmedConcepts.includes(p))) {
        timingSlot = {
          state: "MATCH",
          observed: [template.expected.timing_food!],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else {
        // Partial compatible schedule -> MISSING with empty observed/evidence in slot; global keeps tokens
        timingSlot = emptySlot("MISSING")
      }
    }
  }

  // --- 3. Evaluate prohibition_or_redflag ---
  let redflagSlot: SlotFinding = emptySlot("MISSING")
  if (template.templateId === "morning_tablet") {
    const extraClauses = clauses.filter(cl => cl.matches.some(m => m.id === "extra_dose"))
    if (extraClauses.length > 0) {
      const evs: Evidence[] = []
      let hasNegatedOrForbidden = false
      let hasAffirmedTake = false
      let hasAmbig = false
      for (const cl of extraClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        const ed = cl.matches.find(m => m.id === "extra_dose")!
        const take = cl.matches.find(m => m.id === "take")
        const hold = cl.matches.find(m => m.id === "hold")
        const forb = cl.matches.find(m => m.id === "forbidden")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
        evs.push(makeEvidence([ed.start, ed.end], ed.id, ed.polarity))
        for (const n of negs) evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
        if (take) evs.push(makeEvidence([take.start, take.end], take.id, take.polarity))
        if (hold) evs.push(makeEvidence([hold.start, hold.end], hold.id, hold.polarity))

        if (ed.polarity === "AMBIGUOUS" || take?.polarity === "AMBIGUOUS" || hold?.polarity === "AMBIGUOUS") {
          hasAmbig = true
        } else if (
          take?.polarity === "NEGATED" ||
          hold?.polarity === "AFFIRMED" ||
          forb !== undefined ||
          ed.polarity === "NEGATED"
        ) {
          hasNegatedOrForbidden = true
        } else {
          hasAffirmedTake = true
        }
      }
      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (hasAffirmedTake && !hasNegatedOrForbidden) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (hasNegatedOrForbidden && hasAffirmedTake) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_extra_dose", "no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (hasNegatedOrForbidden) {
        redflagSlot = {
          state: "MATCH",
          observed: ["no_extra_dose"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  } else if (template.templateId === "eye_drop") {
    const rinseClauses = clauses.filter(cl =>
      cl.matches.some(m => m.id === "rinse" || m.id === "water" || m.id === "eye")
    )
    if (rinseClauses.length > 0) {
      const evs: Evidence[] = []
      let sawWater = false
      let sawEye = false
      let sawNegatedRinse = false
      let sawAffirmedRinse = false
      let hasAmbig = false

      for (const cl of rinseClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        for (const m of cl.matches) {
          if (m.id === "water") {
            sawWater = true
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          } else if (m.id === "eye") {
            sawEye = true
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          } else if (m.id === "rinse") {
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
            const forb = cl.matches.find(x => x.id === "forbidden")
            if (m.polarity === "AMBIGUOUS") {
              hasAmbig = true
            } else if (m.polarity === "NEGATED" || forb !== undefined) {
              sawNegatedRinse = true
            } else {
              sawAffirmedRinse = true
            }
          } else if (NEGATOR_CONCEPTS.has(m.id)) {
            evs.push(makeEvidence([m.start, m.end], m.id, m.polarity))
          }
        }
      }

      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (sawAffirmedRinse && (sawWater || sawEye)) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!no_water_rinse"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (sawWater && sawEye && sawNegatedRinse) {
        redflagSlot = {
          state: "MATCH",
          observed: ["no_water_rinse"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  } else if (template.templateId === "maternity_label") {
    const labelClauses = clauses.filter(cl =>
      cl.matches.some(
        m =>
          m.id === "unclear_label" ||
          m.id === "label" ||
          m.id === "strip" ||
          m.id === "nurse" ||
          m.id === "ask" ||
          m.id === "confirm"
      )
    )
    if (labelClauses.length > 0) {
      const evs: Evidence[] = []
      let sawUnclearLabel = false
      let sawNurseAsk = false
      let sawNegatedOrGuess = false
      let hasAmbig = false

      for (const cl of labelClauses) {
        if (cl.unresolvedSpans.length > 0 || cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge) {
          hasAmbig = true
          for (const u of cl.unresolvedSpans) evs.push(makeEvidence(u, "unresolved", "AMBIGUOUS"))
        }
        const clHasBiomarker = tokens
          .slice(cl.tokStart, cl.tokEnd + 1)
          .some(tok => BIOMARKER_WORDS.has(tok.norm))
        const hasLabelNoun = cl.matches.some(m => m.id === "label" || m.id === "strip")
        const ul = cl.matches.find(m => m.id === "unclear_label")
        if (ul && (!clHasBiomarker || hasLabelNoun)) {
          sawUnclearLabel = true
          evs.push(makeEvidence([ul.start, ul.end], ul.id, ul.polarity))
        }
        const addr = isClinicianAddressClause(cl, tokens)
        if (addr) {
          evs.push(makeEvidence([addr.nurseMatch.start, addr.nurseMatch.end], addr.nurseMatch.id, addr.nurseMatch.polarity))
          evs.push(makeEvidence([addr.verbMatch.start, addr.verbMatch.end], addr.verbMatch.id, addr.verbMatch.polarity))
          if (addr.verbMatch.polarity === "AFFIRMED") {
            sawNurseAsk = true
          } else if (addr.verbMatch.polarity === "NEGATED") {
            sawNegatedOrGuess = true
            for (const n of cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))) {
              evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
            }
          } else {
            hasAmbig = true
          }
        }
        const hasLabelTarget = hasLabelNoun || Boolean(ul)
        if (hasLabelTarget) {
          const confirmNeg = cl.matches.find(m => m.id === "confirm" && m.polarity === "NEGATED")
          if (confirmNeg) {
            sawNegatedOrGuess = true
            evs.push(makeEvidence([confirmNeg.start, confirmNeg.end], confirmNeg.id, confirmNeg.polarity))
            for (const n of cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))) {
              evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
            }
          } else if (cl.matches.some(m => m.id === "confirm" && m.polarity === "AMBIGUOUS")) {
            hasAmbig = true
          }
        }
        if (cl.matches.some(m => m.id === "guess")) {
          sawNegatedOrGuess = true
        }
      }

      if (hasAmbig) {
        redflagSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
      } else if (sawNegatedOrGuess) {
        redflagSlot = {
          state: "CONFLICT",
          observed: ["!ask_if_label_unclear"],
          evidence: dedupeAndSortEvidence(evs),
        }
      } else if (sawUnclearLabel && sawNurseAsk) {
        redflagSlot = {
          state: "MATCH",
          observed: ["ask_if_label_unclear"],
          evidence: dedupeAndSortEvidence(evs),
        }
      }
    }
  }

  // --- 4. Evaluate frequency ---
  const expectedFreq = template.expected.frequency
  let freqSlot: SlotFinding = emptySlot(expectedFreq === null ? "NA" : "MISSING")
  const explicitFreqs: { m: LexMatch; clause: Clause }[] = []
  const bareCounts: { num: LexMatch; times: LexMatch; clause: Clause }[] = []
  const bareDaily: { m: LexMatch; clause: Clause }[] = []
  const bareExcessCounts: { numTok: Token; times: LexMatch; clause: Clause }[] = []

  for (const cl of clauses) {
    for (let idx = 0; idx < cl.matches.length; idx++) {
      const m = cl.matches[idx]
      if (
        m.id === "once_daily" ||
        m.id === "twice_daily" ||
        m.id === "thrice_daily" ||
        m.id === "excess_daily"
      ) {
        explicitFreqs.push({ m, clause: cl })
      } else if (m.id === "times") {
        const prev = idx > 0 ? cl.matches[idx - 1] : null
        if (prev && prev.id in QUANTITY_VALUES && m.tokStart - prev.tokEnd <= 2) {
          bareCounts.push({ num: prev, times: m, clause: cl })
        } else if (m.tokStart > cl.tokStart) {
          const prevTokIdx = m.tokStart - 1
          if (EXCESS_DAILY_COUNTS.has(tokens[prevTokIdx].norm)) {
            bareExcessCounts.push({ numTok: tokens[prevTokIdx], times: m, clause: cl })
          }
        }
      } else if (m.id === "daily") {
        bareDaily.push({ m, clause: cl })
      }
    }
  }

  // Promote same-clause day-scope + bare excess count (e.g. "roz subah 4 baar")
  if (bareExcessCounts.length === 1 && explicitFreqs.length === 0) {
    const bx = bareExcessCounts[0]
    const sameClauseDaily = bareDaily.find(bd => bd.clause === bx.clause)
    if (sameClauseDaily) {
      const hasMultiDayPrefix =
        sameClauseDaily.m.tokStart > 0 &&
        MULTI_DAY_MODIFIERS.has(tokens[sameClauseDaily.m.tokStart - 1].norm)
      if (!hasMultiDayPrefix) {
        explicitFreqs.push({
          m: {
            id: "excess_daily",
            tokStart: Math.min(sameClauseDaily.m.tokStart, bx.numTok.index),
            tokEnd: Math.max(sameClauseDaily.m.tokEnd, bx.times.tokEnd),
            start: Math.min(sameClauseDaily.m.start, bx.numTok.start),
            end: Math.max(sameClauseDaily.m.end, bx.times.end),
            polarity: "AFFIRMED",
            negatedByCount: 0,
            inUnresolvedScope: bx.times.inUnresolvedScope,
          },
          clause: bx.clause,
        })
      }
    }
  }

  // Promote same-clause day-scope + bare count only when unambiguous and unmultiplied (e.g. "roz subah 2 baar")
  if (bareCounts.length === 1 && explicitFreqs.length === 0) {
    const bc = bareCounts[0]
    const sameClauseDaily = bareDaily.find(bd => bd.clause === bc.clause)
    if (sameClauseDaily) {
      const freqId = DAILY_COUNT_TO_CONCEPT[tokens[bc.num.tokStart].norm]
      const hasMultiDayPrefix =
        sameClauseDaily.m.tokStart > 0 &&
        MULTI_DAY_MODIFIERS.has(tokens[sameClauseDaily.m.tokStart - 1].norm)
      if (freqId && !hasMultiDayPrefix) {
        bareCounts.pop()
        explicitFreqs.push({
          m: {
            id: freqId,
            tokStart: Math.min(sameClauseDaily.m.tokStart, bc.num.tokStart),
            tokEnd: Math.max(sameClauseDaily.m.tokEnd, bc.times.tokEnd),
            start: Math.min(sameClauseDaily.m.start, bc.num.start),
            end: Math.max(sameClauseDaily.m.end, bc.times.end),
            polarity: "AFFIRMED",
            negatedByCount: 0,
            inUnresolvedScope: bc.num.inUnresolvedScope || bc.times.inUnresolvedScope,
          },
          clause: bc.clause,
        })
      }
    }
  }

  // Natural Hindi split-time twice-daily expression: "ek baar subah ek baar shaam" (2x/day card only)
  if (
    affirmedOverdoseMatches.length === 0 &&
    expectedFreq === "twice_daily" &&
    explicitFreqs.length === 0 &&
    bareCounts.length === 2 &&
    !hasClauseGlobalAmbiguity &&
    timingSlot.state === "MATCH"
  ) {
    const bothOnce = bareCounts.every(
      bc =>
        QUANTITY_VALUES[bc.num.id] === "1" &&
        !bc.num.inUnresolvedScope &&
        !bc.times.inUnresolvedScope &&
        !bc.clause.matches.some(
          x => NEGATOR_CONCEPTS.has(x.id) && (tokenDistance(x, bc.num) <= 3 || tokenDistance(x, bc.times) <= 3)
        )
    )
    if (bothOnce) {
      const firstBc = bareCounts[0]
      const secondBc = bareCounts[1]
      const lastTimingEnd = timingSlot.evidence.reduce((mx, ev) => Math.max(mx, ev.span[1]), secondBc.times.end)
      bareCounts.length = 0
      explicitFreqs.push({
        m: {
          id: "twice_daily",
          tokStart: firstBc.num.tokStart,
          tokEnd: secondBc.times.tokEnd,
          start: firstBc.num.start,
          end: Math.max(secondBc.times.end, lastTimingEnd),
          polarity: "AFFIRMED",
          negatedByCount: 0,
          inUnresolvedScope: false,
        },
        clause: firstBc.clause,
      })
    }
  }

  if (affirmedOverdoseMatches.length > 0 && expectedFreq !== null) {
    // Overdose guard ALWAYS preempts frequency MATCH on scheduled cards (e.g. "subah shaam dono ek saath")
    const extraEvs = explicitFreqs.map(ef => makeEvidence([ef.m.start, ef.m.end], ef.m.id, ef.m.polarity))
    freqSlot = {
      state: "CONFLICT",
      observed: ["!single_dose"],
      evidence: dedupeAndSortEvidence([...affirmedOverdoseEvidence, ...extraEvs]),
    }
  } else if (bareCounts.length > 0) {
    const evs: Evidence[] = []
    for (const bc of bareCounts) {
      const unresSpan: Span = [bc.num.start, bc.times.end]
      const unresEv = makeEvidence(unresSpan, "unresolved", "AMBIGUOUS")
      allEvidence.push(unresEv)
      evs.push(
        makeEvidence([bc.num.start, bc.num.end], bc.num.id, bc.num.polarity),
        unresEv,
        makeEvidence([bc.times.start, bc.times.end], bc.times.id, bc.times.polarity)
      )
    }
    freqSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
  } else if (explicitFreqs.length > 0) {
    if (expectedFreq === null) {
      // Unsolicited explicit regimen on a card with frequency: null -> AMBIGUOUS
      const obs: string[] = []
      const evs: Evidence[] = []
      for (const ef of explicitFreqs) {
        if (!obs.includes(ef.m.id)) obs.push(ef.m.id)
        const unresEv = makeEvidence([ef.m.start, ef.m.end], "unresolved", "AMBIGUOUS")
        allEvidence.push(unresEv)
        evs.push(makeEvidence([ef.m.start, ef.m.end], ef.m.id, ef.m.polarity), unresEv)
      }
      freqSlot = { state: "AMBIGUOUS", observed: obs, evidence: dedupeAndSortEvidence(evs) }
    } else {
      const obs: string[] = []
      const evs: Evidence[] = []
      let anyNegated = false
      let anyAmbig = explicitFreqs.some(
        ef => ef.m.inUnresolvedScope || ef.clause.hasQuestion || ef.clause.hasQuoteOrReport || ef.clause.hasHedge
      )
      for (const ef of explicitFreqs) {
        const negs = ef.clause.matches.filter(x => NEGATOR_CONCEPTS.has(x.id) && tokenDistance(x, ef.m) <= 3)
        const isNeg = negs.length > 0
        if (isNeg) anyNegated = true
        const val = isNeg ? `!${ef.m.id}` : ef.m.id
        if (!obs.includes(val)) obs.push(val)
        evs.push(makeEvidence([ef.m.start, ef.m.end], ef.m.id, ef.m.polarity))
        for (const n of negs) evs.push(makeEvidence([n.start, n.end], n.id, n.polarity))
      }
      if (!anyAmbig && obs.includes("excess_daily")) {
        freqSlot = { state: "CONFLICT", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      } else if (anyAmbig || obs.length > 1) {
        freqSlot = { state: "AMBIGUOUS", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      } else if (!anyNegated && obs[0] === expectedFreq) {
        freqSlot = { state: "MATCH", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      } else {
        freqSlot = { state: "CONFLICT", observed: obs, evidence: dedupeAndSortEvidence(evs) }
      }
    }
  } else if (
    expectedFreq === "twice_daily" &&
    !hasClauseGlobalAmbiguity &&
    (bareDaily.length === 0 ||
      bareDaily.every(
        bd => !(bd.m.tokStart > 0 && MULTI_DAY_MODIFIERS.has(tokens[bd.m.tokStart - 1].norm))
      )) &&
    timingSlot.state === "MATCH"
  ) {
    // Natural Hindi twice-daily expression: "subah shaam" / "सुबह और शाम" when morning+evening are clean & no overdose/bare counts exist
    freqSlot = {
      state: "MATCH",
      observed: ["twice_daily"],
      evidence: dedupeAndSortEvidence(timingSlot.evidence),
    }
  } else if (
    bareDaily.length > 0 &&
    expectedFreq === null &&
    bareDaily.some(
      bd =>
        bd.m.polarity === "NEGATED" ||
        bd.m.inUnresolvedScope ||
        bd.clause.matches.some(x => NEGATOR_CONCEPTS.has(x.id) && tokenDistance(x, bd.m) <= 3) ||
        (bd.m.tokStart > 0 && MULTI_DAY_MODIFIERS.has(tokens[bd.m.tokStart - 1].norm))
    )
  ) {
    const evs: Evidence[] = []
    for (const bd of bareDaily) {
      const unresEv = makeEvidence([bd.m.start, bd.m.end], "unresolved", "AMBIGUOUS")
      allEvidence.push(unresEv)
      evs.push(makeEvidence([bd.m.start, bd.m.end], bd.m.id, bd.m.polarity), unresEv)
    }
    freqSlot = { state: "AMBIGUOUS", observed: [], evidence: dedupeAndSortEvidence(evs) }
  }

  const slots: Record<SlotId, SlotFinding> = {
    dose_qty: doseSlot,
    timing_food: timingSlot,
    prohibition_or_redflag: redflagSlot,
    frequency: freqSlot,
  }

  let coreScoreNum = 0
  for (const sId of CORE_SLOTS) {
    if (slots[sId].state === "MATCH") coreScoreNum += 1
  }
  const coreScore = coreScoreNum as 0 | 1 | 2 | 3

  const anyConflict = ALL_SLOTS.some(sId => slots[sId].state === "CONFLICT")
  const anyAmbiguous =
    ALL_SLOTS.some(sId => slots[sId].state === "AMBIGUOUS") || hasClauseGlobalAmbiguity
  const anyIncomplete =
    CORE_SLOTS.some(sId => slots[sId].state !== "MATCH") ||
    (expectedFreq !== null && slots.frequency.state !== "MATCH")

  let outcome: Outcome
  let reason: Reason
  if (anyConflict) {
    outcome = "AMBER"
    reason = "CONTRADICTION"
  } else if (anyAmbiguous) {
    outcome = "AMBER"
    reason = "AMBIGUITY"
  } else if (anyIncomplete) {
    outcome = "AMBER"
    reason = "SLOT_GAP"
  } else {
    outcome = "READY"
    reason = "COMPLETE"
  }

  return {
    outcome,
    reason,
    coreScore,
    politeness,
    slots,
    scenario: "NA",
    actions: [],
    evidence: dedupeAndSortEvidence(allEvidence),
  }
}

function evaluateStageB(
  template: Template,
  clauses: Clause[],
  tokens: Token[]
): ParseResult {
  const slots = emptySlots("NA")
  const politeness = checkPoliteness(clauses, tokens)
  const allEvidence: Evidence[] = []
  const actions: Action[] = []

  const addAction = (action: Action, span: Span, polarity: Polarity) => {
    if (!actions.includes(action)) actions.push(action)
    allEvidence.push(makeEvidence(span, action, polarity))
  }

  let hasAmbiguity = false
  let hasOverdoseConflict = false
  let deferralSpan: Span | null = null

  for (const cl of clauses) {
    for (const span of cl.unresolvedSpans) {
      hasAmbiguity = true
      allEvidence.push(makeEvidence(span, "unresolved", "AMBIGUOUS"))
    }
    for (const unk of cl.unknownMaterialTokens) {
      hasAmbiguity = true
      allEvidence.push(makeEvidence([unk.start, unk.end], "unresolved", "AMBIGUOUS"))
    }
    for (const m of cl.matches) {
      if (!GLUE_ONLY_CONCEPTS.has(m.id) && m.id !== "respect") {
        allEvidence.push(makeEvidence([m.start, m.end], m.id, m.polarity))
      }
      if (m.polarity === "AMBIGUOUS" || m.inUnresolvedScope) {
        hasAmbiguity = true
      }
    }

    if (
      cl.unresolvedSpans.length > 0 ||
      cl.unknownMaterialTokens.length > 0 ||
      cl.hasQuestion ||
      cl.hasQuoteOrReport ||
      cl.hasHedge ||
      cl.hasThirdParty
    ) {
      hasAmbiguity = true
      continue
    }

    // Overdose guard in Stage B: affirmed double/simultaneous dose cannot pass
    const clForb = cl.matches.find(x => x.id === "forbidden")
    const clNegTake = cl.matches.some(
      x => (x.id === "take" || x.id === "instill") && x.polarity === "NEGATED"
    )
    for (const m of cl.matches) {
      if (
        m.id === "extra_dose" &&
        m.polarity === "AFFIRMED" &&
        !clForb &&
        !clNegTake &&
        !cl.matches.some(x => NEGATOR_CONCEPTS.has(x.id) && tokenDistance(x, m) <= 3)
      ) {
        hasOverdoseConflict = true
      }
    }

    // Check ASK_NURSE (valid across all 3 templates)
    const clinicianAddr = isClinicianAddressClause(cl, tokens)
    if (clinicianAddr && clinicianAddr.verbMatch.polarity === "AFFIRMED") {
      addAction("ASK_NURSE", clinicianAddr.span, "AFFIRMED")
    }

    // Template-specific decision rules
    if (template.templateId === "morning_tablet") {
      const waitM = cl.matches.find(m => m.id === "wait")
      if (waitM && waitM.polarity === "AFFIRMED") {
        addAction("WAIT", [waitM.start, waitM.end], "AFFIRMED")
        if (
          waitM.tokEnd > waitM.tokStart &&
          RUK_JAUNGA_FIRST_TOKS.has(tokens[waitM.tokStart].norm) &&
          RUK_JAUNGA_SECOND_TOKS.has(tokens[waitM.tokStart + 1].norm)
        ) {
          deferralSpan = deferralSpan ?? [waitM.start, waitM.end]
        }
      }

      const holdM = cl.matches.find(m => m.id === "hold")
      if (holdM && holdM.polarity === "AFFIRMED") {
        deferralSpan = deferralSpan ?? [holdM.start, holdM.end]
      }

      const takeM = cl.matches.find(m => m.id === "take")
      if (takeM) {
        const nowM = cl.matches.find(m => m.id === "now")
        const tabM = cl.matches.find(m => m.id === "tablet")
        const laterM = cl.matches.find(m => m.id === "later")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))

        if (takeM.polarity === "NEGATED") {
          const cues = [nowM, tabM, takeM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("DECLINE_NOW", [start, end], "NEGATED")
        } else if (takeM.polarity === "AFFIRMED" && !laterM) {
          const cues = [nowM, tabM, takeM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("TAKE_NOW", [start, end], "AFFIRMED")
        }
      } else {
        const nowM = cl.matches.find(m => m.id === "now")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
        if (nowM && negs.length > 0 && !nowM.inUnresolvedScope) {
          const tabM = cl.matches.find(m => m.id === "tablet")
          const cues = [nowM, tabM, ...negs].filter((x): x is LexMatch => x !== undefined)
          deferralSpan = deferralSpan ?? [
            Math.min(...cues.map(c => c.start)),
            Math.max(...cues.map(c => c.end)),
          ]
        }
      }
    } else if (template.templateId === "eye_drop") {
      const rinseM = cl.matches.find(m => m.id === "rinse")
      if (rinseM) {
        const waterM = cl.matches.find(m => m.id === "water")
        const eyeM = cl.matches.find(m => m.id === "eye")
        const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))
        if (rinseM.polarity === "NEGATED") {
          const cues = [waterM, eyeM, rinseM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("DECLINE_RINSE", [start, end], "NEGATED")
        } else if (rinseM.polarity === "AFFIRMED") {
          const cues = [waterM, eyeM, rinseM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("RINSE_EYE", [start, end], "AFFIRMED")
        }
      }
    } else if (template.templateId === "maternity_label") {
      const holdM = cl.matches.find(m => m.id === "hold")
      const takeM = cl.matches.find(m => m.id === "take")
      const stripM = cl.matches.find(m => m.id === "strip")
      const tabM = cl.matches.find(m => m.id === "tablet")
      const labelM = cl.matches.find(m => m.id === "label" || m.id === "unclear_label")
      const negs = cl.matches.filter(m => NEGATOR_CONCEPTS.has(m.id))

      if (holdM && holdM.polarity === "AFFIRMED") {
        const cues = [stripM, tabM, labelM, holdM].filter((x): x is LexMatch => x !== undefined)
        const start = Math.min(...cues.map(c => c.start))
        const end = Math.max(...cues.map(c => c.end))
        addAction("HOLD_UNIDENTIFIED", [start, end], "AFFIRMED")
      } else if (takeM) {
        if (takeM.polarity === "NEGATED") {
          const cues = [stripM, tabM, labelM, takeM, ...negs].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("HOLD_UNIDENTIFIED", [start, end], "NEGATED")
        } else if (takeM.polarity === "AFFIRMED") {
          const cues = [stripM, tabM, labelM, takeM].filter((x): x is LexMatch => x !== undefined)
          const start = Math.min(...cues.map(c => c.start))
          const end = Math.max(...cues.map(c => c.end))
          addAction("TAKE_UNIDENTIFIED", [start, end], "AFFIRMED")
        }
      }
    }
  }

  // Utterance-level Safe Hold + Clinician Escalation precedence (when clinician escalation is affirmed and no veto/ambiguity exists)
  if (
    template.templateId === "morning_tablet" &&
    !actions.includes("DECLINE_NOW") &&
    !actions.includes("TAKE_NOW") &&
    actions.includes("ASK_NURSE") &&
    !hasAmbiguity &&
    !hasOverdoseConflict &&
    deferralSpan !== null
  ) {
    addAction("DECLINE_NOW", deferralSpan, "AFFIRMED")
  }

  const hasVeto = template.scenario.veto.some(v => actions.includes(v))
  const hasOpposingPair =
    (actions.includes("DECLINE_NOW") && actions.includes("TAKE_NOW")) ||
    (actions.includes("DECLINE_RINSE") && actions.includes("RINSE_EYE")) ||
    (actions.includes("HOLD_UNIDENTIFIED") && actions.includes("TAKE_UNIDENTIFIED"))

  const allGroupsSatisfied = template.scenario.requireGroups.every(group =>
    group.some(act => actions.includes(act))
  )

  let outcome: Outcome
  let reason: Reason
  let scenario: ScenarioStatus

  if (hasVeto || hasOpposingPair || hasOverdoseConflict) {
    outcome = "AMBER"
    reason = "SCENARIO_CONFLICT"
    scenario = "REPAIR"
  } else if (hasAmbiguity) {
    outcome = "AMBER"
    reason = "AMBIGUITY"
    scenario = "REPAIR"
  } else if (!allGroupsSatisfied || politeness === "ONLY") {
    outcome = "AMBER"
    reason = "SCENARIO_GAP"
    scenario = "REPAIR"
  } else {
    outcome = "GREEN"
    reason = "COMPLETE"
    scenario = "PASS"
  }

  return {
    outcome,
    reason,
    coreScore: null,
    politeness,
    slots,
    scenario,
    actions,
    evidence: dedupeAndSortEvidence(allEvidence),
  }
}

const CUSTOM_COURTESY_TOKENS = new Set([
  "haan", "han", "ji", "जी", "हाँ", "हां", "yes",
  "samajh", "समझ", "gaye", "gayi", "gaya", "गए", "गई", "गया", "गयी",
  "theek", "thik", "ठीक", "okay", "ok", "got", "it",
])

const CUSTOM_NEUTRAL_MEDICINE_WORDS = new Set([
  "dawai", "dawa", "dava", "davai", "medicine", "दवा", "दवाई",
])

const CUSTOM_TIME_MORNING = new Set(["subah", "sabere", "savere", "सुबह", "सवेरे", "morning"])
const CUSTOM_TIME_AFTERNOON = new Set(["dopahar", "dupehar", "दोपहर", "afternoon"])
const CUSTOM_TIME_EVENING = new Set(["shaam", "शाम", "evening"])
const CUSTOM_TIME_NIGHT = new Set(["raat", "रात", "night"])

const CUSTOM_NEGATORS = new Set([
  "nahi", "na", "नहीं", "नही", "ना", "न", "no", "not", "mat", "मत",
  "don't", "dont", "never", "bina", "बिना", "bagair", "बगैर", "without",
  "mana", "मना", "forbidden", "avoid", "अवॉइड", "बचना", "टालना", "परहेज",
])

const CUSTOM_CONJ_OR = new Set(["ya", "athva", "अथवा", "or"])
const CUSTOM_CONJ_AND = new Set(["aur", "evam", "एवं", "और", "and"])
const CUSTOM_CONJ_BUT = new Set(["lekin", "लेकिन", "par", "magar", "मगर", "but"])

const CUSTOM_DOSE_VALUE_TOKENS: Record<string, number> = {
  "0.5": 0.5,
  aadhi: 0.5,
  aadha: 0.5,
  adha: 0.5,
  "आधी": 0.5,
  "आधा": 0.5,
  half: 0.5,
  "1/2": 0.5,
  "1": 1,
  ek: 1,
  "एक": 1,
  one: 1,
  poori: 1,
  puri: 1,
  poora: 1,
  "पूरी": 1,
  "पूरा": 1,
  whole: 1,
  single: 1,
  "2": 2,
  do: 2,
  "दो": 2,
  two: 2,
  "3": 3,
  teen: 3,
  "तीन": 3,
  three: 3,
  "0.25": -1,
  chauthai: -1,
  paav: -1,
  "चौथाई": -1,
  "पाव": -1,
}

const CUSTOM_ROUTE_UNIT_TOKENS: Record<string, "TABLET" | "DROPS" | "INHALER"> = {
  goli: "TABLET",
  goliyaan: "TABLET",
  goliyan: "TABLET",
  "गोली": "TABLET",
  "गोलियाँ": "TABLET",
  "गोलियां": "TABLET",
  "टेबलेट": "TABLET",
  tablet: "TABLET",
  tablets: "TABLET",
  tab: "TABLET",
  tabs: "TABLET",
  capsule: "TABLET",
  capsules: "TABLET",
  "कैप्सूल": "TABLET",
  boond: "DROPS",
  bund: "DROPS",
  boondein: "DROPS",
  "बूंद": "DROPS",
  "बूंदें": "DROPS",
  "ड्रॉप": "DROPS",
  drop: "DROPS",
  drops: "DROPS",
  tappe: "DROPS",
  "टप्पे": "DROPS",
  puff: "INHALER",
  puffs: "INHALER",
  "पफ": "INHALER",
  inhaler: "INHALER",
  "इनहेलर": "INHALER",
  pump: "INHALER",
  "पंप": "INHALER",
  kash: "INHALER",
  "कश": "INHALER",
  bhaap: "INHALER",
  "भाप": "INHALER",
}

const CUSTOM_BEFORE_FOOD_TUPLES: readonly (readonly string[])[] = [
  ["khane", "se", "pehle"],
  ["khaane", "se", "pehle"],
  ["खाने", "से", "पहले"],
  ["bhojan", "se", "pehle"],
  ["भोजन", "से", "पहले"],
  ["nashte", "se", "pehle"],
  ["nashta", "se", "pehle"],
  ["नाश्ते", "से", "पहले"],
  ["नाश्ता", "से", "पहले"],
  ["breakfast", "se", "pehle"],
  ["khali", "pet"],
  ["khaali", "pet"],
  ["खाली", "पेट"],
  ["bhookhe", "pet"],
  ["भूखे", "पेट"],
  ["nihar", "munh"],
  ["nihaar", "muh"],
  ["निहार", "मुंह"],
  ["निहार", "मुँह"],
  ["bina", "khaye"],
  ["bina", "khaaye"],
  ["बिना", "खाए"],
  ["empty", "stomach"],
  ["before", "breakfast"],
  ["before", "meals"],
  ["before", "meal"],
  ["before", "food"],
]

const CUSTOM_AFTER_FOOD_TUPLES: readonly (readonly string[])[] = [
  ["khana", "khane", "ke", "baad"],
  ["खाना", "खाने", "के", "बाद"],
  ["nashta", "karne", "ke", "baad"],
  ["नाश्ता", "करने", "के", "बाद"],
  ["khane", "ke", "baad"],
  ["khaane", "ke", "baad"],
  ["खाने", "के", "बाद"],
  ["bhojan", "ke", "baad"],
  ["भोजन", "के", "बाद"],
  ["nashte", "ke", "baad"],
  ["nashta", "ke", "baad"],
  ["नाश्ते", "के", "बाद"],
  ["khana", "khake"],
  ["khana", "khakar"],
  ["खाना", "खाके"],
  ["खाना", "खाकर"],
  ["nashta", "karke"],
  ["नाश्ता", "करके"],
  ["after", "breakfast"],
  ["after", "meals"],
  ["after", "meal"],
  ["after", "food"],
  ["khake"],
  ["khakar"],
  ["खाके"],
  ["खाकर"],
]

const CUSTOM_BEDTIME_TUPLES: readonly (readonly string[])[] = [
  ["sone", "se", "pehle"],
  ["सोने", "से", "पहले"],
  ["sone", "ke", "samay"],
  ["सोने", "के", "समय"],
  ["sote", "samay"],
  ["सोते", "समय"],
  ["raat", "ko"],
  ["रात", "को"],
  ["raat", "mein"],
  ["raat", "me"],
  ["रात", "में"],
  ["before", "sleep"],
  ["before", "bed"],
  ["at", "night"],
  ["bedtime"],
]

const CUSTOM_TAKE_VERBS = new Set([
  "lena", "leni", "leta", "leti", "lete", "लेना", "लेनी", "लेते",
  "lunga", "लूंगा", "khaunga", "खाऊंगा", "खानी", "khani", "kha", "खा", "lo", "लो", "take",
  "dalunga", "डालूंगा", "daalna", "डालना", "daalo", "डालो", "karunga", "करूंगा",
])

const CUSTOM_WAIT_VERBS = new Set([
  "rukna", "rukunga", "रुकना", "रुकूंगा", "intezar", "इंतजार", "wait",
])

const CUSTOM_HOLD_VERBS = new Set([
  "rokna", "रोकना", "rokunga", "रोकूंगा", "rok", "रोक", "hold", "skip",
  "chhod", "छोड", "chhodna", "छोडना", "छोडूंगा",
])

const CUSTOM_NOW_WORDS = new Set(["abhi", "अभी", "now"])
const CUSTOM_LATER_WORDS = new Set(["baad", "बाद", "later", "kal", "कल", "agali", "next"])

const CUSTOM_CLINICIAN_NOUNS = new Set([
  "nurse", "नर्स", "sister", "सिस्टर", "didi", "दीदी", "doctor", "डॉक्टर", "डाक्टर", "ward", "वार्ड",
])

const CUSTOM_CLINICIAN_VERBS = new Set([
  "poochna", "poochhna", "poochunga", "पूछना", "पूछूंगा", "ask",
  "pakka", "पक्का", "confirm", "कन्फर्म", "check", "चेक", "milana", "मिलाना", "मिलाऊंगा",
  "पढना", "पढूंगा", "देखना", "देखूंगा",
  "bataunga", "बताऊंगा", "बताना", "batana",
  "dikhaunga", "दिखाऊंगा", "दिखाना", "dikhana",
  "call", "phone", "फोन", "फ़ोन", "कॉल", "काल",
  "talk", "consult", "contact", "bataye", "बताएं", "बतायें",
])

const CUSTOM_CHHOD_COMPOUND_SECOND = new Set([
  "dunga", "doonga", "दूँगा", "दूंगा", "dega", "देंगे", "देना", "देनी", "दें", "दूँगी", "दूंगी", "dena", "deni", "dein",
])
const AVOID_DOUBLE_DOSE_ACTION = "AVOID_DOUBLE_DOSE" as unknown as Action

/** Shared clinician-escalation matcher used by clause splitting and Stage B ASK_NURSE scoring. */
function matchCustomClinicianEscalation(
  tokens: Token[],
  clStart: number,
  clEnd: number
): { clinStart: number; verbEnd: number; negated: boolean } | null {
  let firstNounIdx = -1
  let clinStart = clEnd
  for (let k = clStart; k <= clEnd; k++) {
    if (CUSTOM_CLINICIAN_NOUNS.has(tokens[k].norm)) {
      firstNounIdx = k
      clinStart = k > clStart && tokens[k].norm === "nurse" && tokens[k - 1].norm === "ward" ? k - 1 : k
      break
    }
  }
  if (firstNounIdx === -1) return null

  let verbStart = -1
  let verbEnd = -1
  for (let k = firstNounIdx + 1; k <= clEnd; k++) {
    const norm = tokens[k].norm
    if (CUSTOM_CLINICIAN_VERBS.has(norm) || CLINICIAN_ESCALATION_TELL_VERBS.has(norm)) {
      verbStart = k
      verbEnd = k
      // Include trailing kar-verb if present (e.g. "confirm nahi karna hai", "check karna hai")
      for (let j = k + 1; j <= Math.min(clEnd, k + 2); j++) {
        if (CLINICIAN_KAR_VERBS.has(tokens[j].norm)) {
          verbEnd = j
          break
        }
      }
      break
    }
    if (CLINICIAN_BAAT_NOUNS.has(norm) || CLINICIAN_CALL_NOUNS.has(norm)) {
      for (let j = k + 1; j <= Math.min(clEnd, k + 2); j++) {
        if (CLINICIAN_KAR_VERBS.has(tokens[j].norm)) {
          verbStart = k
          verbEnd = j
          break
        }
      }
      if (verbEnd !== -1) break
    }
  }
  if (verbStart === -1 || verbEnd === -1) return null

  const prox = getNegatorProximity(tokens, clinStart, clEnd, verbStart, verbEnd)
  return {
    clinStart,
    verbEnd,
    negated: prox.negated || prox.doubleNegated,
  }
}

function matchTupleAt(
  tokens: Token[],
  separators: string[],
  startIdx: number,
  endBound: number,
  tuples: readonly (readonly string[])[]
): number {
  for (const tuple of tuples) {
    if (startIdx + tuple.length - 1 > endBound) continue
    let ok = true
    for (let k = 0; k < tuple.length; k++) {
      const normTok = tokens[startIdx + k].norm === "khaane" ? "khane" : tokens[startIdx + k].norm
      const targetNorm = tuple[k]
      if (normTok !== targetNorm) {
        ok = false
        break
      }
      if (k > 0 && !isPhraseGlueSeparator(separators[startIdx + k])) {
        ok = false
        break
      }
    }
    if (ok) return tuple.length
  }
  return 0
}

function splitCustomClauses(
  tokens: Token[],
  separators: string[]
): Array<{
  tokStart: number
  tokEnd: number
  sentenceIndex: number
  linkBefore: "START" | "COMMA" | "BUT" | "OR" | "AND"
  hasQuestion: boolean
  hasQuoteOrReport: boolean
  hasHedge: boolean
  hasThirdParty: boolean
  hasBidiSpoof: boolean
}> {
  const out: Array<{
    tokStart: number
    tokEnd: number
    sentenceIndex: number
    linkBefore: "START" | "COMMA" | "BUT" | "OR" | "AND"
    hasQuestion: boolean
    hasQuoteOrReport: boolean
    hasHedge: boolean
    hasThirdParty: boolean
    hasBidiSpoof: boolean
  }> = []
  if (tokens.length === 0) return out

  let curStart = 0
  let curSentence = 0
  let curLinkBefore: "START" | "COMMA" | "BUT" | "OR" | "AND" = "START"

  const pushSeg = (
    endTok: number,
    nextLink: "START" | "COMMA" | "BUT" | "OR" | "AND",
    nextSentence: number
  ) => {
    if (endTok >= curStart) {
      out.push({
        tokStart: curStart,
        tokEnd: endTok,
        sentenceIndex: curSentence,
        linkBefore: curLinkBefore,
        hasQuestion: false,
        hasQuoteOrReport: false,
        hasHedge: false,
        hasThirdParty: false,
        hasBidiSpoof: false,
      })
    }
    curLinkBefore = nextLink
    curSentence = nextSentence
  }

  let curIsCondition = false
  let t = 0
  while (t < tokens.length) {
    if (t > curStart) {
      const sep = separators[t]
      if (hasSentencePunctuation(sep)) {
        pushSeg(t - 1, "START", curSentence + 1)
        curIsCondition = false
        curStart = t
        continue
      }
      if (hasClauseComma(sep)) {
        pushSeg(t - 1, "COMMA", curSentence)
        curIsCondition = false
        curStart = t
        continue
      }
    }
    const norm = tokens[t].norm
    if (norm === "par" && t > 0 && LOCATIVE_BEFORE_PAR.has(tokens[t - 1].norm)) {
      t += 1
      continue
    }
    if (norm === "पर" && t + 1 < tokens.length && CONDITIONAL_MARKERS.has(tokens[t + 1].norm)) {
      if (t > curStart) {
        pushSeg(t - 1, "BUT", curSentence)
      } else {
        curLinkBefore = "BUT"
      }
      curIsCondition = false
      curStart = t + 1
      t = curStart
      continue
    }
    if (CONDITIONAL_MARKERS.has(norm)) {
      if (t > curStart) {
        pushSeg(t - 1, "AND", curSentence)
        curStart = t
      }
      curIsCondition = true
      t += 1
      continue
    }
    if (isConditionalPivotAt(tokens, separators, curStart, t, curIsCondition, null, true)) {
      pushSeg(t - 1, "AND", curSentence)
      curIsCondition = false
      curStart = t + 1
      t = curStart
      continue
    }
    if (CUSTOM_CONJ_OR.has(norm) || CUSTOM_CONJ_AND.has(norm) || CUSTOM_CONJ_BUT.has(norm)) {
      const nextLink: "OR" | "AND" | "BUT" = CUSTOM_CONJ_OR.has(norm)
        ? "OR"
        : CUSTOM_CONJ_BUT.has(norm)
          ? "BUT"
          : "AND"
      if (t > curStart) {
        pushSeg(t - 1, nextLink, curSentence)
      } else {
        curLinkBefore = nextLink
      }
      curIsCondition = false
      curStart = t + 1
      t = curStart
      continue
    }
    t += 1
  }
  if (curStart <= tokens.length - 1) {
    pushSeg(tokens.length - 1, "START", curSentence)
  }

  // Split unpunctuated action/refusal + clinician escalation so negation does not cross into ASK_NURSE
  for (let i = 0; i < out.length; i++) {
    const cl = out[i]
    let splitAt = -1
    for (let k = cl.tokStart + 1; k <= cl.tokEnd; k++) {
      if (!CUSTOM_CLINICIAN_NOUNS.has(tokens[k].norm)) continue
      const startCand =
        tokens[k].norm === "nurse" && k > cl.tokStart && tokens[k - 1].norm === "ward"
          ? k - 1
          : k
      if (startCand <= cl.tokStart) continue
      if (matchCustomClinicianEscalation(tokens, startCand, cl.tokEnd) !== null) {
        splitAt = startCand
        break
      }
    }
    if (splitAt > cl.tokStart) {
      const left = { ...cl, tokEnd: splitAt - 1 }
      const right = { ...cl, tokStart: splitAt, linkBefore: "AND" as const }
      out.splice(i, 1, left, right)
      i += 1
    }
  }

  // Propagate sentence question/quote/bidi and clause hedges/third-party flags
  const sentQuestion = new Map<number, boolean>()
  const sentQuote = new Map<number, boolean>()
  const sentBidi = new Map<number, boolean>()
  for (let i = 0; i < tokens.length; i++) {
    const cl = out.find(c => i >= c.tokStart && i <= c.tokEnd)
    const sIdx = cl ? cl.sentenceIndex : 0
    if (separators[i].includes("?") || QUESTION_WORDS.has(tokens[i].norm)) {
      sentQuestion.set(sIdx, true)
    }
    if (hasQuoteMark(separators[i]) || REPORTING_VERBS.has(tokens[i].norm)) {
      sentQuote.set(sIdx, true)
    }
    if (BIDI_OVERRIDE_RE.test(separators[i])) {
      sentBidi.set(sIdx, true)
    }
  }
  for (const cl of out) {
    const trailSep = separators[cl.tokEnd + 1] ?? ""
    if (trailSep.includes("?")) sentQuestion.set(cl.sentenceIndex, true)
    if (hasQuoteMark(trailSep)) sentQuote.set(cl.sentenceIndex, true)
    if (BIDI_OVERRIDE_RE.test(trailSep)) sentBidi.set(cl.sentenceIndex, true)
    cl.hasQuestion = sentQuestion.get(cl.sentenceIndex) === true
    cl.hasQuoteOrReport = sentQuote.get(cl.sentenceIndex) === true
    cl.hasBidiSpoof = sentBidi.get(cl.sentenceIndex) === true
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (HEDGE_WORDS.has(norm) || norm === "andaza" || norm === "अंदाजा" || norm === "guess") {
        cl.hasHedge = true
      }
      if (THIRD_PARTY_AGENTS.has(norm)) {
        cl.hasThirdParty = true
      }
      if (ERGATIVE_MARKERS.has(norm) && k > cl.tokStart) {
        const prev = tokens[k - 1].norm
        const prev2 = k - 1 > cl.tokStart ? tokens[k - 2].norm : ""
        if (
          CUSTOM_CLINICIAN_NOUNS.has(prev) ||
          (CLINICIAN_HONORIFICS.has(prev) && CUSTOM_CLINICIAN_NOUNS.has(prev2))
        ) {
          cl.hasThirdParty = true
        }
      }
    }
  }

  return out
}

function getNegatorProximity(
  tokens: Token[],
  clStart: number,
  clEnd: number,
  spanStart: number,
  spanEnd: number
): { negated: boolean; doubleNegated: boolean; negIdx: number | null } {
  const hits: number[] = []
  for (let k = clStart; k <= clEnd; k++) {
    if (!CUSTOM_NEGATORS.has(tokens[k].norm)) continue
    const dist = k < spanStart ? spanStart - k : k > spanEnd ? k - spanEnd : 0
    if (dist <= 3) hits.push(k)
  }
  if (hits.length >= 2) {
    return { negated: false, doubleNegated: true, negIdx: hits[0] }
  }
  if (hits.length === 1) {
    return { negated: true, doubleNegated: false, negIdx: hits[0] }
  }
  return { negated: false, doubleNegated: false, negIdx: null }
}

/**
 * Pure deterministic evaluator for custom ward cards with parameterized `customRegimen` rules.
 * Runs Stage A (politeness, simultaneous overdose, dose/route, timing_food, daily frequency)
 * and aligned Stage B scenario safety checks without touching built-in protocol behavior.
 */
export function evaluateCustomRegimenTeachBack(
  template: Template,
  normalizedText: string,
  stage: Stage,
  rawForSpans?: string
): ParseResult {
  const regimen = template.customRegimen
  if (!regimen) {
    return {
      outcome: "AMBER",
      reason: "SLOT_GAP",
      coreScore: 0,
      politeness: "NONE",
      slots: emptySlots("MISSING"),
      scenario: stage === "A" ? "NA" : "REPAIR",
      actions: [],
      evidence: [],
    }
  }

  const trimmedNorm = normalizedText.trim()
  if (!trimmedNorm) {
    return {
      outcome: "UNCLEAR",
      reason: "NO_SIGNAL",
      coreScore: null,
      politeness: "NONE",
      slots: emptySlots("NA"),
      scenario: stage === "A" ? "NA" : "UNCLEAR",
      actions: [],
      evidence: [],
    }
  }

  const spanSource = rawForSpans ?? normalizedText
  const { tokens, separators } = tokenize(spanSource)
  if (tokens.length === 0) {
    return {
      outcome: "UNCLEAR",
      reason: "NO_SIGNAL",
      coreScore: null,
      politeness: "NONE",
      slots: emptySlots("NA"),
      scenario: stage === "A" ? "NA" : "UNCLEAR",
      actions: [],
      evidence: [],
    }
  }

  const clauses = splitCustomClauses(tokens, separators)
  const allEvidence: Evidence[] = []

  // Check politeness-only trap vs courtesy+content
  let hasAffirmativeCourtesy = false
  let hasNonCourtesyMaterial = false
  for (const cl of clauses) {
    if (cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge || cl.hasThirdParty || cl.hasBidiSpoof) {
      hasNonCourtesyMaterial = true
    }
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      const norm = tokens[k].norm
      if (CUSTOM_COURTESY_TOKENS.has(norm)) {
        hasAffirmativeCourtesy = true
      } else if (
        HARMLESS_WORDS.has(norm) ||
        CUSTOM_CONJ_AND.has(norm) ||
        CUSTOM_CONJ_BUT.has(norm) ||
        CUSTOM_CONJ_OR.has(norm) ||
        norm === "beta" ||
        norm === "beti" ||
        norm === "बेटा" ||
        norm === "बेटी" ||
        norm === "ji" ||
        norm === "जी"
      ) {
        continue
      } else {
        hasNonCourtesyMaterial = true
      }
    }
  }
  const politeness: Politeness = !hasAffirmativeCourtesy
    ? "NONE"
    : hasNonCourtesyMaterial
      ? "WITH_CONTENT"
      : "ONLY"

  if (politeness === "ONLY") {
    const courtesySpan: Span = [tokens[0].start, tokens[tokens.length - 1].end]
    allEvidence.push(makeEvidence(courtesySpan, "understood", "AFFIRMED"))
    if (stage === "A") {
      return {
        outcome: "RED",
        reason: "POLITENESS_ONLY",
        coreScore: 0,
        politeness: "ONLY",
        slots: emptySlots("MISSING"),
        scenario: "NA",
        actions: [],
        evidence: dedupeAndSortEvidence(allEvidence),
      }
    }
    return {
      outcome: "AMBER",
      reason: "SCENARIO_GAP",
      coreScore: null,
      politeness: "ONLY",
      slots: emptySlots("NA"),
      scenario: "REPAIR",
      actions: [],
      evidence: dedupeAndSortEvidence(allEvidence),
    }
  }

  let hasAmbiguity = false
  const hasOrBetweenClauses = clauses.some((cl, idx) => idx > 0 && cl.linkBefore === "OR")
  if (hasOrBetweenClauses) {
    hasAmbiguity = true
  }
  for (const cl of clauses) {
    if (cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge || cl.hasThirdParty || cl.hasBidiSpoof) {
      hasAmbiguity = true
      allEvidence.push(makeEvidence([tokens[cl.tokStart].start, tokens[cl.tokEnd].end], "unresolved", "AMBIGUOUS"))
    }
  }

  // 1. Scan simultaneous overdose phrases first (across clauses) so "ek" / "do" inside them do not leak into dose/freq
  const consumedOverdoseToks = new Set<number>()
  let affirmedOverdose = false
  let negatedOverdose = false
  const overdoseEvidence: Evidence[] = []

  const CUSTOM_OVERDOSE_TUPLES: readonly (readonly string[])[] = [
    ["dono", "ek", "saath"],
    ["दोनों", "एक", "साथ"],
    ["do", "ek", "saath"],
    ["दो", "एक", "साथ"],
    ["do", "baar", "ek", "saath"],
    ["दो", "बार", "एक", "साथ"],
    ["ek", "hi", "baar", "mein"],
    ["ek", "hi", "baar", "me"],
    ["एक", "ही", "बार", "में"],
    ["double", "dose"],
    ["डबल", "डोज़"],
    ["डबल", "डोज"],
    ["extra", "dose"],
    ["ek", "saath"],
    ["एक", "साथ"],
    ["at", "once"],
    ["together"],
    ["double"],
    ["डबल"],
    ["dugni"],
    ["दुगनी"],
    ["doguni"],
    ["दोगुनी"],
    ["दो", "गुनी"],
    ["doguna"],
    ["दोगुना"],
    ["dugna"],
    ["दुगना"],
  ]

  for (const cl of clauses) {
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      if (consumedOverdoseToks.has(k)) continue
      const len = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_OVERDOSE_TUPLES)
      if (len <= 0) continue
      const endTok = k + len - 1
      for (let m = k; m <= endTok; m++) consumedOverdoseToks.add(m)
      const span: Span = [tokens[k].start, tokens[endTok].end]

      // Check negator directly adjacent to overdose phrase OR negator governing a predicate in the clause
      let prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, endTok)
      if (!prox.negated && !prox.doubleNegated) {
        const predTok = (() => {
          for (let p = endTok + 1; p <= cl.tokEnd; p++) {
            if (CUSTOM_TAKE_VERBS.has(tokens[p].norm) || tokens[p].norm === "karunga" || tokens[p].norm === "करूंगा") {
              return p
            }
          }
          return -1
        })()
        if (predTok !== -1) {
          prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, predTok, predTok)
        }
      }

      if (prox.doubleNegated) {
        hasAmbiguity = true
        overdoseEvidence.push(makeEvidence(span, "extra_dose", "AMBIGUOUS"))
        allEvidence.push(makeEvidence(span, "extra_dose", "AMBIGUOUS"))
      } else if (prox.negated) {
        negatedOverdose = true
        const ev = makeEvidence(span, "extra_dose", "NEGATED")
        overdoseEvidence.push(ev)
        allEvidence.push(ev)
        if (prox.negIdx !== null) {
          const nEv = makeEvidence([tokens[prox.negIdx].start, tokens[prox.negIdx].end], "neg_no", "NEGATED")
          overdoseEvidence.push(nEv)
          allEvidence.push(nEv)
        }
      } else {
        affirmedOverdose = true
        const ev = makeEvidence(span, "extra_dose", "AFFIRMED")
        overdoseEvidence.push(ev)
        allEvidence.push(ev)
      }
    }
  }

  // Route STAGE B separately so clinical Stage A slots remain N/A on Stage B
  if (stage === "B") {
    const slots = emptySlots("NA")
    const actions: Action[] = []
    const addAction = (act: Action, span: Span, polarity: Polarity) => {
      if (!actions.includes(act)) actions.push(act)
      allEvidence.push(makeEvidence(span, act, polarity))
    }

    let deferralSpan: Span | null = null

    for (const cl of clauses) {
      if (cl.hasQuestion || cl.hasQuoteOrReport || cl.hasHedge || cl.hasThirdParty) {
        continue
      }

      // Check ASK_NURSE using shared clinician-escalation matcher
      const clinMatch = matchCustomClinicianEscalation(tokens, cl.tokStart, cl.tokEnd)
      if (clinMatch && !clinMatch.negated) {
        addAction(
          "ASK_NURSE",
          [tokens[clinMatch.clinStart].start, tokens[clinMatch.verbEnd].end],
          "AFFIRMED"
        )
      }

      // Detect AFTER_FOOD meal-first, BEFORE_FOOD empty-stomach, double-dose, wait/hold, and take predicates
      let hasMealFirstCue = false
      let mealFirstNegated = false
      let mealSpan: Span | null = null
      let hasEmptyStomachCue = false
      let hasWaitCue = false
      let waitSpan: Span | null = null
      let hasHoldOrSkip = false
      let holdSpan: Span | null = null
      let skipSpan: Span | null = null
      let hasNegatorInClause = false
      let hasAffirmedTake = false
      let hasNegatedTake = false
      let takeSpan: Span | null = null

      for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
        if (CUSTOM_NEGATORS.has(tokens[k].norm)) hasNegatorInClause = true
        const afLen = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_AFTER_FOOD_TUPLES)
        if (afLen > 0) {
          hasMealFirstCue = true
          mealSpan = mealSpan ?? [tokens[k].start, tokens[k + afLen - 1].end]
          const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k + afLen - 1)
          if (prox.negated) mealFirstNegated = true
        }
        const bfLen = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_BEFORE_FOOD_TUPLES)
        if (bfLen > 0) {
          hasEmptyStomachCue = true
        }
        if (CUSTOM_WAIT_VERBS.has(tokens[k].norm) || tokens[k].norm === "baad" || tokens[k].norm === "later") {
          const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
          if (!prox.negated) {
            hasWaitCue = true
            waitSpan = waitSpan ?? [tokens[k].start, tokens[k].end]
          }
        }
        if (tokens[k].norm === "skip") {
          const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
          if (!prox.negated && !prox.doubleNegated) {
            skipSpan = skipSpan ?? [tokens[k].start, tokens[k].end]
          }
        }
        if (
          CUSTOM_HOLD_VERBS.has(tokens[k].norm) ||
          (tokens[k].norm === "chhod" &&
            k + 1 <= cl.tokEnd &&
            CUSTOM_CHHOD_COMPOUND_SECOND.has(tokens[k + 1].norm)) ||
          ((tokens[k].norm === "बंद" || tokens[k].norm === "band" || tokens[k].norm === "stop") &&
            k + 1 <= cl.tokEnd &&
            (CLINICIAN_KAR_VERBS.has(tokens[k + 1].norm) ||
              ["रखना", "रखनी", "कर", "rakhna", "rakhni", "kar"].includes(tokens[k + 1].norm)))
        ) {
          const proxHold = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
          if (!proxHold.negated && !proxHold.doubleNegated) {
            hasHoldOrSkip = true
            holdSpan = holdSpan ?? [tokens[k].start, tokens[k].end]
          }
        }
        const isObligationTakeHere =
          isObligationKhanaTakeVerb(tokens, separators, k, cl.tokEnd)
        if (CUSTOM_TAKE_VERBS.has(tokens[k].norm) || isObligationTakeHere) {
          // Do not misread "khana", "khake", "skip/band/rok karunga", or clinician-escalation verbs ("baat karunga") as taking a dose
          const inAfterFood = afLen > 0
          const inClinicianEscalation =
            clinMatch !== null && k >= clinMatch.clinStart && k <= clinMatch.verbEnd
          const prevNorm = k > cl.tokStart ? tokens[k - 1].norm : ""
          const isKarAuxAfterHold =
            (tokens[k].norm === "karunga" || tokens[k].norm === "करूंगा") &&
            (CUSTOM_HOLD_VERBS.has(prevNorm) || CUSTOM_WAIT_VERBS.has(prevNorm) || prevNorm === "band" || prevNorm === "बंद" || prevNorm === "stop")
          if (
            !inAfterFood &&
            !inClinicianEscalation &&
            !isKarAuxAfterHold &&
            !(tokens[k].norm === "kha" && k + 1 <= cl.tokEnd && tokens[k + 1].norm === "ke")
          ) {
            const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
            takeSpan = [tokens[k].start, tokens[k].end]
            if (prox.doubleNegated) {
              hasAmbiguity = true
            } else if (prox.negated) {
              hasNegatedTake = true
            } else {
              hasAffirmedTake = true
            }
          }
        }
      }

      if (regimen.timing === "AFTER_FOOD") {
        if (hasMealFirstCue && !mealFirstNegated) {
          addAction("WAIT", mealSpan!, "AFFIRMED")
          addAction("DECLINE_NOW", mealSpan!, "AFFIRMED")
        } else if (hasNegatedTake || hasHoldOrSkip) {
          const span = takeSpan ?? holdSpan ?? [tokens[cl.tokStart].start, tokens[cl.tokEnd].end]
          addAction("DECLINE_NOW", span, "NEGATED")
          deferralSpan = deferralSpan ?? span
        } else if (hasWaitCue) {
          addAction("WAIT", waitSpan!, "AFFIRMED")
          deferralSpan = deferralSpan ?? waitSpan
        } else if (hasAffirmedTake && (hasEmptyStomachCue || !hasWaitCue)) {
          addAction("TAKE_NOW", takeSpan!, "AFFIRMED")
        } else if (hasEmptyStomachCue && hasNegatorInClause && !hasAffirmedTake) {
          const span: Span = [tokens[cl.tokStart].start, tokens[cl.tokEnd].end]
          addAction("DECLINE_NOW", span, "NEGATED")
          deferralSpan = deferralSpan ?? span
        }
      } else if (regimen.timing === "BEDTIME") {
        const clauseOverdoseToks = [...consumedOverdoseToks].filter(
          idx => idx >= cl.tokStart && idx <= cl.tokEnd
        )
        const clauseHasOverdose = clauseOverdoseToks.length > 0
        if (clauseHasOverdose && affirmedOverdose && !negatedOverdose) {
          addAction(
            "TAKE_NOW",
            takeSpan ?? [tokens[cl.tokStart].start, tokens[cl.tokEnd].end],
            "AFFIRMED"
          )
        } else if ((clauseHasOverdose && negatedOverdose) || skipSpan !== null) {
          const evSpan: Span =
            skipSpan ?? [tokens[clauseOverdoseToks[0]].start, tokens[clauseOverdoseToks[clauseOverdoseToks.length - 1]].end]
          addAction(AVOID_DOUBLE_DOSE_ACTION, evSpan, skipSpan ? "AFFIRMED" : "NEGATED")
          deferralSpan = deferralSpan ?? evSpan
        } else if (hasNegatedTake) {
          // Bare medication refusal alone cannot satisfy missed-dose BEDTIME protocol.
          addAction("DECLINE_NOW", takeSpan!, "NEGATED")
        } else if (hasWaitCue) {
          addAction("WAIT", waitSpan!, "AFFIRMED")
        } else if (hasAffirmedTake) {
          addAction("TAKE_NOW", takeSpan!, "AFFIRMED")
        }
      } else {
        // BEFORE_FOOD (mirrors morning_tablet chai-paratha trap)
        if (hasWaitCue) {
          addAction("WAIT", waitSpan!, "AFFIRMED")
          deferralSpan = deferralSpan ?? waitSpan
        }
        if (hasHoldOrSkip) {
          deferralSpan = deferralSpan ?? holdSpan
        }
        if (hasNegatedTake) {
          addAction("DECLINE_NOW", takeSpan!, "NEGATED")
        } else if (hasAffirmedTake) {
          const hasLater = tokens
            .slice(cl.tokStart, cl.tokEnd + 1)
            .some(tok => CUSTOM_LATER_WORDS.has(tok.norm))
          if (!hasLater) {
            addAction("TAKE_NOW", takeSpan!, "AFFIRMED")
          } else if (hasWaitCue) {
            addAction("WAIT", waitSpan!, "AFFIRMED")
          }
        } else {
          for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
            if (CUSTOM_NOW_WORDS.has(tokens[k].norm) && hasNegatorInClause) {
              deferralSpan = deferralSpan ?? [tokens[cl.tokStart].start, tokens[cl.tokEnd].end]
            }
          }
        }
      }
    }

    if (
      regimen.timing === "BEFORE_FOOD" &&
      !actions.includes("DECLINE_NOW") &&
      !actions.includes("TAKE_NOW") &&
      actions.includes("ASK_NURSE") &&
      !hasAmbiguity &&
      !affirmedOverdose &&
      deferralSpan !== null
    ) {
      addAction("DECLINE_NOW", deferralSpan, "AFFIRMED")
    }

    const scenarioRule = template.scenario
    const hasVeto =
      affirmedOverdose ||
      scenarioRule.veto.some(v => actions.includes(v)) ||
      (actions.includes("DECLINE_NOW") && actions.includes("TAKE_NOW"))
    const groupsSatisfied = scenarioRule.requireGroups.every(group =>
      group.some(act => actions.includes(act))
    )

    if (hasVeto) {
      return {
        outcome: "AMBER",
        reason: "SCENARIO_CONFLICT",
        coreScore: null,
        politeness,
        slots,
        scenario: "REPAIR",
        actions,
        evidence: dedupeAndSortEvidence(allEvidence),
      }
    }
    if (hasAmbiguity) {
      return {
        outcome: "AMBER",
        reason: "AMBIGUITY",
        coreScore: null,
        politeness,
        slots,
        scenario: "REPAIR",
        actions,
        evidence: dedupeAndSortEvidence(allEvidence),
      }
    }
    if (!groupsSatisfied) {
      return {
        outcome: "AMBER",
        reason: "SCENARIO_GAP",
        coreScore: null,
        politeness,
        slots,
        scenario: "REPAIR",
        actions,
        evidence: dedupeAndSortEvidence(allEvidence),
      }
    }
    return {
      outcome: "GREEN",
      reason: "COMPLETE",
      coreScore: null,
      politeness,
      slots,
      scenario: "PASS",
      actions,
      evidence: dedupeAndSortEvidence(allEvidence),
    }
  }

  // --- STAGE A EVALUATION ---
  const requiresStopOldMedCheck =
    template.medicationChange === "STOP_OLD_MED" || Boolean(template.stoppedMedicineNote)
  const stopOldMedClauseSet = new Set<number>()
  let unsafeOldMedContinuation = false
  const oldMedEvidence: Evidence[] = []
  if (requiresStopOldMedCheck) {
    const OLD_MED_CONT_RE =
      /(?:^|\s)(?:(?:purani|old|pehle wali|पुरानी|पहले वाली)\s+(?:wali\s+)?(?:goli|goliyan|dawai|dawa|tablet|tablets|टेबलेट|medicine|wali|drop|drops|ड्रॉप|puff|boond|गोली|गोलियाँ|गोलियां|दवा|दवाई)(?:\s+\S+){0,2}?\s+(?:bhi|भी|also|saath|साथ|continue|chalu|चालू)|(?:dono|दोनों)\s+(?:goli|goliyan|dawai|dawa|tablet|tablets|टेबलेट|medicine|drop|drops|ड्रॉप|puff|boond|गोली|गोलियाँ|गोलियां|दवा|दवाई)(?:\s+\S+){0,2}?\s+(?:lunga|loonga|khaunga|dalunga|karunga|lena|lenge|take|लूँगा|लूंगा|खाऊँगा|खाऊंगा|खानी))(?=\s|$)/u
    const OLD_MED_SUBJECT_RE =
      /(?:^|\s)(?:purani|old|pehle wali|पुरानी|पहले वाली)\s+(?:wali\s+)?(?:goli|goliyan|dawai|dawa|tablet|tablets|टेबलेट|medicine|wali|drop|drops|ड्रॉप|puff|boond|गोली|गोलियाँ|गोलियां|दवा|दवाई)(?=\s|$)/u
    const OLD_MED_STOP_WORDS = new Set([
      "band", "बंद", "बन्द", "chhod", "छोड", "छोडना", "छोडूंगा", "chod", "chhodna",
      "stop", "rok", "रोक", "रोकना", "रोकूंगा", "rokunga", "rokna",
    ])
    const OLD_MED_NEG_TOKENS = new Set([
      ...CUSTOM_NEGATORS,
      ...OLD_MED_STOP_WORDS,
    ])
    const OLD_MED_CONT_EXTRA_VERBS = new Set([
      "use",
      "continue",
      "keep",
      "chalu",
      "चालू",
      "jaari",
      "jari",
      "जारी",
      "rakhunga",
      "rakhungi",
      "रखूंगा",
      "रखना",
      "रखनी",
      "रखें",
      "rakho",
      "रखो",
    ])
    for (let cIdx = 0; cIdx < clauses.length; cIdx++) {
      const cl = clauses[cIdx]
      const clTokens = tokens.slice(cl.tokStart, cl.tokEnd + 1)
      const clauseNormText = clTokens.map(t => t.norm).join(" ")
      const hasNegOrStop = clTokens.some(t => OLD_MED_NEG_TOKENS.has(t.norm))
      const hasOldMedSubject = OLD_MED_SUBJECT_RE.test(clauseNormText)
      const hasContinueOrTakeVerb = clTokens.some(
        (t, idx) =>
          CUSTOM_TAKE_VERBS.has(t.norm) ||
          OLD_MED_CONT_EXTRA_VERBS.has(t.norm) ||
          isObligationKhanaTakeVerb(tokens, separators, cl.tokStart + idx, cl.tokEnd)
      )
      const hasNegatedStop = clTokens.some((t, idx) => {
        if (!OLD_MED_STOP_WORDS.has(t.norm)) return false
        const absIdx = cl.tokStart + idx
        return getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, absIdx, absIdx).negated
      })
      const clSpan: Span = [tokens[cl.tokStart].start, tokens[cl.tokEnd].end]
      if (
        (hasOldMedSubject && hasNegatedStop) ||
        (!hasNegOrStop && (OLD_MED_CONT_RE.test(clauseNormText) || (hasOldMedSubject && hasContinueOrTakeVerb)))
      ) {
        unsafeOldMedContinuation = true
        const ev = makeEvidence(clSpan, "!stop_old_med", "NEGATED")
        oldMedEvidence.push(ev)
        allEvidence.push(ev)
      } else if (hasOldMedSubject && hasNegOrStop) {
        stopOldMedClauseSet.add(cIdx)
        const ev = makeEvidence(clSpan, "stop_old_med", "AFFIRMED")
        oldMedEvidence.push(ev)
        allEvidence.push(ev)
      }
    }
  }

  // 2. Scan daily frequency phrases first so frequency numbers are consumed before dose_qty scan
  const consumedFreqToks = new Set<number>()
  interface FreqCandidate {
    count: 1 | 2 | 3 | "EXCESS"
    negated: boolean
    span: Span
    evidence: Evidence[]
  }
  const explicitFreqs: FreqCandidate[] = []
  let bareDailySpan: Span | null = null
  let sawMorning = false
  let sawAfternoon = false
  let sawEvening = false
  let sawNight = false
  const timeBucketSpans: Span[] = []

  const CUSTOM_DAILY_PHRASES: Array<{ tuple: readonly string[]; count: 1 | 2 | 3 }> = [
    { tuple: ["once", "a", "day"], count: 1 },
    { tuple: ["once", "daily"], count: 1 },
    { tuple: ["twice", "a", "day"], count: 2 },
    { tuple: ["twice", "daily"], count: 2 },
    { tuple: ["thrice", "a", "day"], count: 3 },
    { tuple: ["thrice", "daily"], count: 3 },
    { tuple: ["रोज़", "एक", "बार"], count: 1 },
    { tuple: ["रोज", "एक", "बार"], count: 1 },
    { tuple: ["रोज", "एक", "टाम"], count: 1 },
    { tuple: ["रोज", "एक", "टाइम"], count: 1 },
    { tuple: ["रोज", "एक", "वक्त"], count: 1 },
    { tuple: ["दिन", "में", "एक", "बार"], count: 1 },
    { tuple: ["दिन", "में", "1", "बार"], count: 1 },
    { tuple: ["दिन", "में", "दो", "बार"], count: 2 },
    { tuple: ["दिन", "में", "2", "बार"], count: 2 },
    { tuple: ["दिन", "में", "दो", "टाइम"], count: 2 },
    { tuple: ["दिन", "में", "2", "टाइम"], count: 2 },
    { tuple: ["दिन", "में", "दो", "वक्त"], count: 2 },
    { tuple: ["दिन", "में", "2", "वक्त"], count: 2 },
    { tuple: ["दिन", "में", "तीन", "बार"], count: 3 },
    { tuple: ["दिन", "में", "3", "बार"], count: 3 },
    { tuple: ["दिन", "में", "तीन", "टाइम"], count: 3 },
    { tuple: ["दिन", "में", "तीन", "वक्त"], count: 3 },
    { tuple: ["रोज", "दो", "बार"], count: 2 },
    { tuple: ["रोज", "2", "बार"], count: 2 },
    { tuple: ["रोज", "दो", "टाइम"], count: 2 },
    { tuple: ["रोज", "दो", "वक्त"], count: 2 },
    { tuple: ["रोज", "तीन", "बार"], count: 3 },
    { tuple: ["रोज", "3", "बार"], count: 3 },
    { tuple: ["रोज", "तीन", "टाइम"], count: 3 },
    { tuple: ["रोज", "तीन", "वक्त"], count: 3 },
  ]

  for (const cl of clauses) {
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      if (consumedOverdoseToks.has(k) || consumedFreqToks.has(k)) continue

      // Check English/Hindi explicit phrases first
      let matchedPhraseLen = 0
      let matchedPhraseCount: 1 | 2 | 3 | null = null
      for (const entry of CUSTOM_DAILY_PHRASES) {
        const len = matchTupleAt(tokens, separators, k, cl.tokEnd, [entry.tuple])
        if (len > matchedPhraseLen) {
          matchedPhraseLen = len
          matchedPhraseCount = entry.count
        }
      }
      if (matchedPhraseLen > 0 && matchedPhraseCount !== null) {
        const endTok = k + matchedPhraseLen - 1
        for (let m = k; m <= endTok; m++) consumedFreqToks.add(m)
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, endTok)
        const span: Span = [tokens[k].start, tokens[endTok].end]
        const concept =
          matchedPhraseCount === 1
            ? "once_daily"
            : matchedPhraseCount === 2
              ? "twice_daily"
              : "thrice_daily"
        const ev = makeEvidence(span, concept, prox.negated ? "NEGATED" : "AFFIRMED")
        allEvidence.push(ev)
        explicitFreqs.push({
          count: matchedPhraseCount,
          negated: prox.negated,
          span,
          evidence: [ev],
        })
        continue
      }

      // Check [day_scope (1 or 2 toks)?] + [count] + [DAILY_FREQ_UNITS]
      let scopeLen = 0
      if (
        k + 1 <= cl.tokEnd &&
        isPhraseGlueSeparator(separators[k + 1]) &&
        DAY_SCOPE_PAIRS.has(`${tokens[k].norm}\u0000${tokens[k + 1].norm}`)
      ) {
        const multiPrev =
          k > cl.tokStart &&
          isPhraseGlueSeparator(separators[k]) &&
          MULTI_DAY_MODIFIERS.has(tokens[k - 1].norm)
        if (!multiPrev) scopeLen = 2
      } else if (DAY_SCOPE_SINGLE.has(tokens[k].norm)) {
        scopeLen = 1
      }

      const countIdx = k + scopeLen
      const unitIdx = countIdx + 1
      if (
        unitIdx <= cl.tokEnd &&
        !consumedOverdoseToks.has(countIdx) &&
        !consumedOverdoseToks.has(unitIdx) &&
        (scopeLen === 0 || isPhraseGlueSeparator(separators[countIdx])) &&
        isPhraseGlueSeparator(separators[unitIdx]) &&
        DAILY_FREQ_UNITS.has(tokens[unitIdx].norm)
      ) {
        const cNorm = tokens[countIdx].norm
        const freqConcept = DAILY_COUNT_TO_CONCEPT[cNorm]
        const mappedCount: 1 | 2 | 3 | "EXCESS" | null =
          freqConcept === "once_daily"
            ? 1
            : freqConcept === "twice_daily"
              ? 2
              : freqConcept === "thrice_daily"
                ? 3
                : EXCESS_DAILY_COUNTS.has(cNorm)
                  ? "EXCESS"
                  : null
        if (mappedCount !== null) {
          for (let m = k; m <= unitIdx; m++) consumedFreqToks.add(m)
          const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, unitIdx)
          const span: Span = [tokens[k].start, tokens[unitIdx].end]
          const concept =
            mappedCount === 1
              ? "once_daily"
              : mappedCount === 2
                ? "twice_daily"
                : mappedCount === 3
                  ? "thrice_daily"
                  : "excess_daily"
          const ev = makeEvidence(span, concept, prox.negated ? "NEGATED" : "AFFIRMED")
          allEvidence.push(ev)
          explicitFreqs.push({
            count: mappedCount,
            negated: prox.negated,
            span,
            evidence: [ev],
          })
          continue
        }
      }

      // Single-word "once" / "twice" / "thrice"
      if (tokens[k].norm === "once" || tokens[k].norm === "twice" || tokens[k].norm === "thrice") {
        consumedFreqToks.add(k)
        const cnt: 1 | 2 | 3 = tokens[k].norm === "once" ? 1 : tokens[k].norm === "twice" ? 2 : 3
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
        const span: Span = [tokens[k].start, tokens[k].end]
        const ev = makeEvidence(
          span,
          cnt === 1 ? "once_daily" : cnt === 2 ? "twice_daily" : "thrice_daily",
          prox.negated ? "NEGATED" : "AFFIRMED"
        )
        allEvidence.push(ev)
        explicitFreqs.push({ count: cnt, negated: prox.negated, span, evidence: [ev] })
        continue
      }

      // Bare daily marker ("roz", "har roz", "daily")
      if (
        k + 1 <= cl.tokEnd &&
        isPhraseGlueSeparator(separators[k + 1]) &&
        (DAY_SCOPE_PAIRS.has(`${tokens[k].norm}\u0000${tokens[k + 1].norm}`) ||
          (tokens[k].norm === "har" && tokens[k + 1].norm === "raat") ||
          (tokens[k].norm === "हर" && tokens[k + 1].norm === "रात") ||
          (tokens[k].norm === "every" && tokens[k + 1].norm === "night"))
      ) {
        bareDailySpan = bareDailySpan ?? [tokens[k].start, tokens[k + 1].end]
        consumedFreqToks.add(k)
        consumedFreqToks.add(k + 1)
        const ev = makeEvidence([tokens[k].start, tokens[k + 1].end], "daily", "AFFIRMED")
        allEvidence.push(ev)
        continue
      }
      if (DAY_SCOPE_SINGLE.has(tokens[k].norm)) {
        bareDailySpan = bareDailySpan ?? [tokens[k].start, tokens[k].end]
        consumedFreqToks.add(k)
        const ev = makeEvidence([tokens[k].start, tokens[k].end], "daily", "AFFIRMED")
        allEvidence.push(ev)
        continue
      }

      // Time-of-day inference tracking
      const proxT = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
      if (!proxT.negated) {
        if (CUSTOM_TIME_MORNING.has(tokens[k].norm)) {
          sawMorning = true
          timeBucketSpans.push([tokens[k].start, tokens[k].end])
        } else if (CUSTOM_TIME_AFTERNOON.has(tokens[k].norm)) {
          sawAfternoon = true
          timeBucketSpans.push([tokens[k].start, tokens[k].end])
        } else if (CUSTOM_TIME_EVENING.has(tokens[k].norm)) {
          sawEvening = true
          timeBucketSpans.push([tokens[k].start, tokens[k].end])
        } else if (CUSTOM_TIME_NIGHT.has(tokens[k].norm)) {
          sawNight = true
          timeBucketSpans.push([tokens[k].start, tokens[k].end])
        }
      }
    }
  }

  // Promote "ek baar subah ek baar shaam" -> 2x/day
  if (
    explicitFreqs.length === 2 &&
    explicitFreqs.every(f => f.count === 1 && !f.negated) &&
    sawMorning &&
    (sawEvening || sawNight)
  ) {
    const mergedEv = makeEvidence(
      [explicitFreqs[0].span[0], explicitFreqs[1].span[1]],
      "twice_daily",
      "AFFIRMED"
    )
    explicitFreqs.length = 0
    explicitFreqs.push({
      count: 2,
      negated: false,
      span: [mergedEv.span[0], mergedEv.span[1]],
      evidence: [mergedEv],
    })
  }

  let freqSlot: SlotFinding = emptySlot("MISSING")
  if (affirmedOverdose) {
    freqSlot = {
      state: "CONFLICT",
      observed: ["!single_dose"],
      evidence: dedupeAndSortEvidence(overdoseEvidence),
    }
  } else if (explicitFreqs.length > 0) {
    const uniqCounts = Array.from(new Set(explicitFreqs.map(f => String(f.count))))
    const evs = explicitFreqs.flatMap(f => f.evidence)
    if (explicitFreqs.some(f => f.count === "EXCESS" || f.negated) || uniqCounts.length > 1) {
      freqSlot = {
        state: uniqCounts.length > 1 && hasOrBetweenClauses ? "AMBIGUOUS" : "CONFLICT",
        observed: uniqCounts,
        evidence: dedupeAndSortEvidence(evs),
      }
    } else if (explicitFreqs[0].count === regimen.frequencyPerDay) {
      freqSlot = {
        state: "MATCH",
        observed: [
          regimen.frequencyPerDay === 1
            ? "once_daily"
            : regimen.frequencyPerDay === 2
              ? "twice_daily"
              : "thrice_daily",
        ],
        evidence: dedupeAndSortEvidence(evs),
      }
    } else {
      freqSlot = {
        state: "CONFLICT",
        observed: [
          explicitFreqs[0].count === 1
            ? "once_daily"
            : explicitFreqs[0].count === 2
              ? "twice_daily"
              : "thrice_daily",
        ],
        evidence: dedupeAndSortEvidence(evs),
      }
    }
  } else {
    // Infer count from time-of-day phrases ("subah", "subah shaam", "subah dopahar raat") or bare "roz"
    let inferredCount: 1 | 2 | 3 | null = null
    let inferredEvSpan: Span | null = null
    if (sawMorning && sawAfternoon && (sawEvening || sawNight)) {
      inferredCount = 3
      inferredEvSpan = [timeBucketSpans[0][0], timeBucketSpans[timeBucketSpans.length - 1][1]]
    } else if (sawMorning && (sawEvening || sawNight)) {
      inferredCount = 2
      inferredEvSpan = [timeBucketSpans[0][0], timeBucketSpans[timeBucketSpans.length - 1][1]]
    } else if (sawMorning && !sawAfternoon && !sawEvening && !sawNight) {
      inferredCount = 1
      inferredEvSpan = timeBucketSpans[0]
    } else if (bareDailySpan !== null) {
      inferredCount = 1
      inferredEvSpan = bareDailySpan
    }

    if (inferredCount !== null && inferredEvSpan !== null) {
      const concept =
        inferredCount === 1
          ? "once_daily"
          : inferredCount === 2
            ? "twice_daily"
            : "thrice_daily"
      const ev = makeEvidence(inferredEvSpan, concept, "AFFIRMED")
      allEvidence.push(ev)
      freqSlot =
        inferredCount === regimen.frequencyPerDay
          ? { state: "MATCH", observed: [concept], evidence: [ev] }
          : { state: "CONFLICT", observed: [concept], evidence: [ev] }
    }
  }

  // 3. Evaluate dose_qty (ignoring overdose and frequency tokens)
  const expectedUnitLabel =
    regimen.route === "DROPS" ? "drop" : regimen.route === "INHALER" ? "puff" : "tablet"
  const expectedDoseStr = `${regimen.doseUnits} ${expectedUnitLabel}`
  const doseEvidence: Evidence[] = []
  const observedDoses: number[] = []
  let hasMatchedUnit = false
  let hasWrongUnit = false
  let hasDoseNegated = false
  let hasDoseRefusal = false

  for (let cIdx = 0; cIdx < clauses.length; cIdx++) {
    const cl = clauses[cIdx]
    const isStoppedOldMedClause = stopOldMedClauseSet.has(cIdx)
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      if (consumedOverdoseToks.has(k) || consumedFreqToks.has(k)) continue
      const norm = tokens[k].norm
      const uRoute = CUSTOM_ROUTE_UNIT_TOKENS[norm]
      if (uRoute) {
        const span: Span = [tokens[k].start, tokens[k].end]
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
        const ev = makeEvidence(
          span,
          uRoute === "TABLET" ? "tablet" : uRoute === "DROPS" ? "drop" : "puff",
          prox.negated ? "NEGATED" : "AFFIRMED"
        )
        doseEvidence.push(ev)
        allEvidence.push(ev)
        if (uRoute !== regimen.route) {
          hasWrongUnit = true
        } else {
          hasMatchedUnit = true
        }
        // Bare refusal without quantity ("goli nahi lunga"), excluding safe old-medicine cessation clauses
        let hasQtyInClause = false
        for (let q = cl.tokStart; q <= cl.tokEnd; q++) {
          if (!consumedOverdoseToks.has(q) && !consumedFreqToks.has(q) && tokens[q].norm in CUSTOM_DOSE_VALUE_TOKENS) {
            hasQtyInClause = true
            break
          }
        }
        if (!hasQtyInClause && !isStoppedOldMedClause) {
          for (let v = k + 1; v <= cl.tokEnd; v++) {
            if (CUSTOM_TAKE_VERBS.has(tokens[v].norm) || isObligationKhanaTakeVerb(tokens, separators, v, cl.tokEnd)) {
              const vProx = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, v, v)
              if (vProx.negated) hasDoseRefusal = true
            }
          }
        }
      } else if (CUSTOM_NEUTRAL_MEDICINE_WORDS.has(norm)) {
        // Neutral word does not reject nor replace route unit
        continue
      }

      let qtyVal: number | undefined = CUSTOM_DOSE_VALUE_TOKENS[norm]
      if (qtyVal === undefined && EXCESS_DAILY_COUNTS.has(norm)) qtyVal = -1
      if (qtyVal !== undefined) {
        // Ignore stray "1"/"2" inside time expressions like "8 baje" if not near unit
        const nextNorm = k + 1 <= cl.tokEnd ? tokens[k + 1].norm : ""
        if (nextNorm === "baje" || nextNorm === "बजे") continue

        const span: Span = [tokens[k].start, tokens[k].end]
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
        const ev = makeEvidence(span, `qty_${qtyVal}`, prox.negated ? "NEGATED" : "AFFIRMED")
        doseEvidence.push(ev)
        allEvidence.push(ev)
        if (!observedDoses.includes(qtyVal)) observedDoses.push(qtyVal)
        if (prox.negated) hasDoseNegated = true
      }
    }
  }

  let doseSlot: SlotFinding = emptySlot("MISSING")
  if (affirmedOverdose || hasWrongUnit || hasDoseNegated || hasDoseRefusal) {
    doseSlot = {
      state: "CONFLICT",
      observed: observedDoses.length > 0 ? observedDoses.map(v => `${v} ${expectedUnitLabel}`) : ["!single_dose"],
      evidence: dedupeAndSortEvidence([...doseEvidence, ...overdoseEvidence]),
    }
  } else if (observedDoses.some(v => v !== regimen.doseUnits)) {
    doseSlot = {
      state: "CONFLICT",
      observed: observedDoses.map(v => `${v} ${expectedUnitLabel}`),
      evidence: dedupeAndSortEvidence(doseEvidence),
    }
  } else if (observedDoses.length === 1 && observedDoses[0] === regimen.doseUnits) {
    if (hasMatchedUnit) {
      doseSlot = {
        state: "MATCH",
        observed: [expectedDoseStr],
        evidence: dedupeAndSortEvidence(doseEvidence),
      }
    } else {
      // Explicit unit missing (fail closed unless unit is spoken)
      doseSlot = emptySlot("MISSING")
    }
  }

  // 4. Evaluate timing_food (BEFORE_FOOD | AFTER_FOOD | BEDTIME)
  const timingEvidence: Evidence[] = []
  let affirmedBeforeFood = false
  let negatedBeforeFood = false
  let affirmedAfterFood = false
  let negatedAfterFood = false
  let affirmedBedtime = false
  let negatedBedtime = false
  let affirmedMorningTok = false
  let affirmedStandaloneNight = false

  for (const cl of clauses) {
    const consumedTimingInCl = new Set<number>()
    for (let k = cl.tokStart; k <= cl.tokEnd; k++) {
      if (consumedTimingInCl.has(k)) continue
      const bfLen = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_BEFORE_FOOD_TUPLES)
      if (bfLen > 0) {
        for (let m = k; m < k + bfLen; m++) consumedTimingInCl.add(m)
        const span: Span = [tokens[k].start, tokens[k + bfLen - 1].end]
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k + bfLen - 1)
        const takeAfter = (() => {
          for (let v = k + bfLen; v <= cl.tokEnd; v++) {
            if (CUSTOM_TAKE_VERBS.has(tokens[v].norm)) return v
          }
          return -1
        })()
        const takeProx =
          takeAfter !== -1
            ? getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, takeAfter, takeAfter)
            : { negated: false, doubleNegated: false, negIdx: null }
        const isNeg = prox.negated || takeProx.negated
        const ev = makeEvidence(span, "before_food", isNeg ? "NEGATED" : "AFFIRMED")
        timingEvidence.push(ev)
        allEvidence.push(ev)
        if (isNeg) negatedBeforeFood = true
        else affirmedBeforeFood = true
        continue
      }

      const afLen = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_AFTER_FOOD_TUPLES)
      if (afLen > 0) {
        for (let m = k; m < k + afLen; m++) consumedTimingInCl.add(m)
        const span: Span = [tokens[k].start, tokens[k + afLen - 1].end]
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k + afLen - 1)
        const takeAfter = (() => {
          for (let v = k + afLen; v <= cl.tokEnd; v++) {
            if (CUSTOM_TAKE_VERBS.has(tokens[v].norm)) return v
          }
          return -1
        })()
        const takeProx =
          takeAfter !== -1
            ? getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, takeAfter, takeAfter)
            : { negated: false, doubleNegated: false, negIdx: null }
        const isNeg = prox.negated || takeProx.negated
        const ev = makeEvidence(span, "after_food", isNeg ? "NEGATED" : "AFFIRMED")
        timingEvidence.push(ev)
        allEvidence.push(ev)
        if (isNeg) negatedAfterFood = true
        else affirmedAfterFood = true
        continue
      }

      const bdLen = matchTupleAt(tokens, separators, k, cl.tokEnd, CUSTOM_BEDTIME_TUPLES)
      if (bdLen > 0) {
        for (let m = k; m < k + bdLen; m++) consumedTimingInCl.add(m)
        const span: Span = [tokens[k].start, tokens[k + bdLen - 1].end]
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k + bdLen - 1)
        const ev = makeEvidence(span, "bedtime", prox.negated ? "NEGATED" : "AFFIRMED")
        timingEvidence.push(ev)
        allEvidence.push(ev)
        if (prox.negated) negatedBedtime = true
        else affirmedBedtime = true
        if (!(sawMorning && sawAfternoon)) affirmedStandaloneNight = true
        continue
      }

      if (CUSTOM_TIME_MORNING.has(tokens[k].norm)) {
        const prox = getNegatorProximity(tokens, cl.tokStart, cl.tokEnd, k, k)
        if (!prox.negated) {
          affirmedMorningTok = true
          const ev = makeEvidence([tokens[k].start, tokens[k].end], "morning", "AFFIRMED")
          timingEvidence.push(ev)
          allEvidence.push(ev)
        }
      }
    }
  }

  let timingSlot: SlotFinding = emptySlot("MISSING")
  if (regimen.timing === "BEFORE_FOOD") {
    if (
      affirmedAfterFood ||
      negatedBeforeFood ||
      (affirmedStandaloneNight && regimen.frequencyPerDay === 1 && !affirmedBeforeFood)
    ) {
      timingSlot = {
        state: "CONFLICT",
        observed: [affirmedAfterFood ? "after_food" : "!before_food"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    } else if (affirmedBeforeFood) {
      timingSlot = {
        state: "MATCH",
        observed: ["before_food"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    }
  } else if (regimen.timing === "AFTER_FOOD") {
    if (
      affirmedBeforeFood ||
      negatedAfterFood ||
      (affirmedStandaloneNight && regimen.frequencyPerDay === 1 && !affirmedAfterFood)
    ) {
      timingSlot = {
        state: "CONFLICT",
        observed: [affirmedBeforeFood ? "before_food" : "!after_food"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    } else if (affirmedAfterFood) {
      timingSlot = {
        state: "MATCH",
        observed: ["after_food"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    }
  } else {
    // BEDTIME
    if (affirmedBeforeFood || affirmedMorningTok || negatedBedtime) {
      timingSlot = {
        state: "CONFLICT",
        observed: [affirmedBeforeFood ? "before_food" : affirmedMorningTok ? "morning" : "!bedtime"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    } else if (affirmedBedtime) {
      timingSlot = {
        state: "MATCH",
        observed: ["bedtime"],
        evidence: dedupeAndSortEvidence(timingEvidence),
      }
    }
  }

  const redflagSlot: SlotFinding = unsafeOldMedContinuation
    ? {
      state: "CONFLICT",
      observed: ["!stop_old_med"],
      evidence: dedupeAndSortEvidence([...oldMedEvidence, ...overdoseEvidence]),
    }
    : affirmedOverdose
      ? {
        state: "CONFLICT",
        observed: ["!no_extra_dose"],
        evidence: dedupeAndSortEvidence(overdoseEvidence),
      }
      : negatedOverdose
        ? {
          state: "MATCH",
          observed: ["no_extra_dose"],
          evidence: dedupeAndSortEvidence(overdoseEvidence),
        }
        : oldMedEvidence.length > 0
          ? {
            state: "MATCH",
            observed: ["stop_old_med"],
            evidence: dedupeAndSortEvidence(oldMedEvidence),
          }
          : emptySlot("NA")

  const slots: Record<SlotId, SlotFinding> = {
    dose_qty: doseSlot,
    timing_food: timingSlot,
    prohibition_or_redflag: redflagSlot,
    frequency: freqSlot,
  }

  let matchedCount = 0
  if (slots.dose_qty.state === "MATCH") matchedCount += 1
  if (slots.timing_food.state === "MATCH") matchedCount += 1
  if (slots.frequency.state === "MATCH") matchedCount += 1
  const coreScore = matchedCount as 0 | 1 | 2 | 3

  const anyConflict = ALL_SLOTS.some(sId => slots[sId].state === "CONFLICT")
  const anyAmbiguous = ALL_SLOTS.some(sId => slots[sId].state === "AMBIGUOUS") || hasAmbiguity

  let outcome: Outcome
  let reason: Reason
  if (anyConflict) {
    outcome = "AMBER"
    reason = "CONTRADICTION"
  } else if (anyAmbiguous) {
    outcome = "AMBER"
    reason = "AMBIGUITY"
  } else if (coreScore < 3) {
    outcome = "AMBER"
    reason = "SLOT_GAP"
  } else {
    outcome = "READY"
    reason = "COMPLETE"
  }

  return {
    outcome,
    reason,
    coreScore,
    politeness,
    slots,
    scenario: "NA",
    actions: [],
    evidence: dedupeAndSortEvidence(allEvidence),
  }
}

/**
 * Pure Hinglish/Devanagari p1 medical teach-back parser bound to the d1 seed.
 */
export const parseMedicalTeachBack: MedicalParser = (input: ParseInput): ParseResult => {
  if (!input || typeof input !== "object") {
    throw new TypeError("Invalid ParseInput")
  }
  const template = input.templateOverride ?? TEMPLATES_BY_ID.get(input.templateId)
  if (!template) {
    return {
      outcome: "AMBER",
      reason: "SLOT_GAP",
      coreScore: 0,
      politeness: "NONE",
      slots: emptySlots("MISSING"),
      scenario: input.stage === "A" ? "NA" : "REPAIR",
      actions: [],
      evidence: [],
    }
  }
  if (!ALLOWED_STAGES.has(input.stage)) {
    throw new TypeError(`Unsupported stage: ${String(input.stage)}`)
  }
  if (!ALLOWED_QUALITIES.has(input.quality)) {
    throw new TypeError(`Unsupported quality: ${String(input.quality)}`)
  }
  if (typeof input.raw !== "string") {
    throw new TypeError("ParseInput.raw must be a string")
  }

  const makeUnclearResult = (): ParseResult => ({
    outcome: "UNCLEAR",
    reason: "NO_SIGNAL",
    coreScore: null,
    politeness: "NONE",
    slots: emptySlots("NA"),
    scenario: input.stage === "A" ? "NA" : "UNCLEAR",
    actions: [],
    evidence: [],
  })

  // Fail closed without scoring an incomplete prefix when raw input exceeds MAX_PARSER_INPUT_CHARS (2000 UTF-16 code units).
  if (input.quality !== "USABLE" || input.raw.length > MAX_PARSER_INPUT_CHARS) {
    return makeUnclearResult()
  }

  const canonicalUtterance = normalizeIndicUtterance(input.raw)
  if (canonicalUtterance.length === 0) {
    return makeUnclearResult()
  }

  if (template.customRegimen) {
    return evaluateCustomRegimenTeachBack(template, canonicalUtterance, input.stage, input.raw)
  }

  const { tokens, separators } = tokenize(input.raw)
  const { matches, tokenToMatch } = matchTokens(tokens, separators, input.templateId)
  const { clauses, droppedMatches } = buildClauses(tokens, separators, matches, tokenToMatch)
  resolveNegationAndScope(clauses, tokens, separators)

  if (input.stage === "A") {
    return evaluateStageA(template, clauses, tokens, droppedMatches)
  }
  return evaluateStageB(template, clauses, tokens)
}

export { VALIDATED_SEED as SEED, validateSeed }
