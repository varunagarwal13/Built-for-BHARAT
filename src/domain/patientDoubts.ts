import type { CustomRegimen, Template } from "../domain/contracts"

export interface PatientDoubtItem {
  id: string
  questionHi: string
  questionEn: string
  answerHi: string
  answerEn: string
}

function unitWordHi(route: CustomRegimen["route"]): string {
  if (route === "DROPS") return "बूंद"
  if (route === "INHALER") return "पफ"
  return "गोली"
}

function unitWordEn(route: CustomRegimen["route"]): string {
  if (route === "DROPS") return "drop"
  if (route === "INHALER") return "puff"
  return "tablet"
}

function buildCustomRegimenDoubts(card: Template, regimen: CustomRegimen): PatientDoubtItem[] {
  const unitHi = unitWordHi(regimen.route)
  const unitEn = unitWordEn(regimen.route)
  const doseHi =
    regimen.doseUnits === 0.5 ? "आधी" : regimen.doseUnits === 2 ? "दो" : "एक"
  const doseEn = `${regimen.doseUnits} ${unitEn}`
  const doubts: PatientDoubtItem[] = []

  if (regimen.timing === "AFTER_FOOD") {
    doubts.push({
      id: "custom_timing_after_food",
      questionHi: "नाश्ता या खाना नहीं खाया हो तो क्या अभी खुराक लें?",
      questionEn: "Can I take this right now on an empty stomach?",
      answerHi: `यह दवा खाने के बाद लेने के लिए है (${doseHi} ${unitHi}, दिन में ${regimen.frequencyPerDay} बार)। अगर पेट खाली है तो अभी न लें, पहले भोजन करें या नर्स से पूछें।`,
      answerEn: `This sample order (${doseEn}, ${regimen.frequencyPerDay}× daily) is taken after food. If you have not eaten yet, wait to eat first or ask your ward nurse.`,
    })
  } else if (regimen.timing === "BEDTIME") {
    doubts.push({
      id: "custom_timing_bedtime",
      questionHi: "अगर रात की खुराक छूट जाए तो क्या सुबह डबल डोज लें?",
      questionEn: "If I miss the bedtime dose, should I take a double dose in the morning?",
      answerHi: `यह रात को सोने से पहले की दवा है (${doseHi} ${unitHi})। खुराक छूटने पर सुबह कभी दो ${unitHi} या डबल डोज एक साथ न लें; नर्स या डॉक्टर से सलाह लें।`,
      answerEn: `Never take two doses together in the morning to make up for a missed bedtime dose (${doseEn}). Ask your ward nurse or doctor.`,
    })
  } else {
    doubts.push({
      id: "custom_timing_before_food",
      questionHi: "अगर नाश्ता या चाय ले ली हो तो क्या अभी खुराक लें?",
      questionEn: "I already ate breakfast or chai — should I take this now?",
      answerHi: `यह दवा खाली पेट / खाने से पहले लेने के लिए है (${doseHi} ${unitHi}, दिन में ${regimen.frequencyPerDay} बार)। खाना खा लिया हो तो अभी न लें, रुककर नर्स से पूछें।`,
      answerEn: `This medicine (${doseEn}, ${regimen.frequencyPerDay}× daily) is before food. If you have already eaten, pause and ask your ward nurse.`,
    })
  }

  if (card.medicationChange === "STOP_OLD_MED") {
    const stopHi = card.stoppedMedicineNote?.hi ?? "पुरानी दवा या पट्टी बंद करनी है"
    const stopEn = card.stoppedMedicineNote?.en ?? "Stop the previous medicine strip"
    doubts.push({
      id: "custom_stop_old_med",
      questionHi: "क्या पुरानी दवा भी इसके साथ लेनी है?",
      questionEn: "Should I continue taking the old medicine alongside this card?",
      answerHi: `${stopHi}। नई और पुरानी दवा एक साथ न लें; कोई शंका हो तो नर्स या डॉक्टर से पूछकर पक्का करें।`,
      answerEn: `${stopEn}. Do not continue the old strip alongside the new order unless your nurse or doctor confirms it.`,
    })
  } else {
    doubts.push({
      id: "custom_no_double_dose",
      questionHi: "क्या जल्दी आराम के लिए ज्यादा खुराक या डबल डोज ले सकते हैं?",
      questionEn: "Can I take an extra or double dose if symptoms return?",
      answerHi: `नहीं। तय खुराक (${doseHi} ${unitHi}, दिन में ${regimen.frequencyPerDay} बार) से ज्यादा या डबल डोज न लें।`,
      answerEn: `No. Do not exceed the instructed dose (${doseEn}, ${regimen.frequencyPerDay}× daily) or double up doses.`,
    })
  }

  if (card.requiresShowMeCheck || regimen.route === "DROPS" || regimen.route === "INHALER") {
    doubts.push({
      id: "custom_show_me_technique",
      questionHi: "इस्तेमाल करने का तरीका सही है या नहीं, यह कैसे पक्का करें?",
      questionEn: "How can I make sure my drop or inhaler technique is right?",
      answerHi:
        regimen.route === "DROPS"
          ? "बूंद डालते समय नोक को आँख या उंगली से न छुएं और आँख पानी से न धोएं। नर्स के सामने अभ्यास करके तरीका पक्का करें।"
          : "पफ लेने का सही तरीका नर्स या केयरगिवर के सामने दिखाकर पक्का करें और खुराक न बढ़ाएं।",
      answerEn:
        regimen.route === "DROPS"
          ? "Avoid touching the dropper tip to the eye and do not rinse the eye with water. Confirm your technique with your ward nurse."
          : "Demonstrate your technique to the nurse or caregiver (Show-Me check) before going home.",
    })
  }

  const redFlagHi =
    card.redFlagWarning?.hi ?? "कोई भी परेशानी, चक्कर या नया लक्षण दिखे तो खुराक न बदलें"
  const redFlagEn =
    card.redFlagWarning?.en ?? "Do not adjust your own dose if symptoms worsen"
  doubts.push({
    id: "custom_escalate_nurse",
    questionHi: "समझ न आए या परेशानी बढ़े तो किससे पूछें?",
    questionEn: "When should I ask my nurse or doctor?",
    answerHi: `${redFlagHi}। तुरंत अपनी वार्ड नर्स या डॉक्टर से पूछें।`,
    answerEn: `${redFlagEn}. Ask your ward nurse or doctor whenever unsure.`,
  })

  return doubts.slice(0, 4)
}

/**
 * Deterministic, zero-AI patient Q&A list tailored strictly to the real built-in cards
 * and customRegimen rules without modifying card instructions or generating doses.
 */
export function getPatientDoubtsForCard(card: Template): PatientDoubtItem[] {
  if (card.customRegimen) {
    return buildCustomRegimenDoubts(card, card.customRegimen)
  }

  if (card.templateId === "eye_drop") {
    return [
      {
        id: "eye_no_water_rinse",
        questionHi: "ड्रॉप डालने के बाद क्या पानी से आँख धो सकते हैं?",
        questionEn: "Can I wash or rinse my eye with water after putting drops?",
        answerHi:
          "पानी से आँख बिल्कुल न धोएं और आँख न मलें। जलन या उलझन हो तो अपनी वार्ड नर्स या डॉक्टर से पूछें।",
        answerEn:
          "Do not rinse or rub your eye with water. If you notice discomfort or are unsure, ask your ward nurse or doctor.",
      },
      {
        id: "eye_show_me_dropper",
        questionHi: "बूंद डालते समय क्या सावधानी रखें?",
        questionEn: "How should I confirm safe eye-drop technique?",
        answerHi:
          "एक बार में केवल एक बूंद डालें, शीशी की नोक आँख से न छुएं, और सही तरीका नर्स को दिखाकर पक्का करें।",
        answerEn:
          "Instill one drop only without touching the tip to your eye, and confirm your Show-Me technique with the nurse.",
      },
      {
        id: "eye_twice_daily",
        questionHi: "सुबह और शाम में एक बार भूल जाएं तो क्या करें?",
        questionEn: "Should I put two drops at once if I miss morning or evening?",
        answerHi:
          "सुबह और शाम दिन में दो बार एक-एक बूंद डालनी है। छूटने पर एक साथ डबल बूंदें न डालें, नर्स से पूछें।",
        answerEn:
          "Use one drop morning and evening (twice daily). Never double the drops at once if missed — check with your nurse.",
      },
      {
        id: "eye_red_flag",
        questionHi: "आँख में तेज दर्द, लालिमा या धुंधलापन बढ़े तो क्या करें?",
        questionEn: "When should I seek urgent eye review?",
        answerHi:
          "तेज दर्द, बढ़ती लालिमा या नज़र धुंधली लगे तो तुरंत वार्ड नर्स या डॉक्टर को दिखाएं।",
        answerEn:
          "Return promptly to your doctor or ward nurse if severe eye pain, redness, or blurred vision worsens.",
      },
    ]
  }

  if (card.templateId === "maternity_label") {
    return [
      {
        id: "maternity_unclear_label",
        questionHi: "पट्टी का नाम या लेबल साफ नहीं दिखे तो क्या करें?",
        questionEn: "What if two strips look similar or the label is faded?",
        answerHi:
          "अंदाज़े से गोली बिल्कुल न खाएं। बिना साफ नाम पढ़े पट्टी रोक दें और नर्स या डॉक्टर से पूछकर पक्का करें।",
        answerEn:
          "Never guess an unclear strip. Hold the tablet and ask your nurse or doctor to verify the label first.",
      },
      {
        id: "maternity_timing_after_food",
        questionHi: "रात की गोली खाली पेट लें या खाना खाने के बाद?",
        questionEn: "Should this night tablet be taken before or after food?",
        answerHi:
          "एक गोली रात में खाना खाने के बाद लेनी है। अगर कुछ समझ न आए तो पहले नर्स से पूछें।",
        answerEn:
          "Take one tablet at night after food. If anything on the card feels unclear, ask your nurse before taking it.",
      },
      {
        id: "maternity_no_double_dose",
        questionHi: "खुराक छूटने पर क्या दो गोली एक साथ ले सकते हैं?",
        questionEn: "Can I double the dose if I miss a night tablet?",
        answerHi:
          "कभी भी दो गोली या डबल डोज एक साथ न लें। आगे की सलाह के लिए नर्स या डॉक्टर से बात करें।",
        answerEn:
          "Never take two tablets or double the dose at once. Ask your ward nurse or doctor for advice.",
      },
      {
        id: "maternity_red_flag",
        questionHi: "तेज बुखार, ज्यादा रक्तस्राव या धुंधली नज़र हो तो क्या करें?",
        questionEn: "Which warning signs mean I should contact the ward right away?",
        answerHi:
          "तेज बुखार, अधिक रक्तस्राव या धुंधली नज़र दिखे तो देर न करें, तुरंत वार्ड में नर्स या डॉक्टर को दिखाएं।",
        answerEn:
          "Contact your doctor or postnatal ward immediately for high fever, heavy bleeding, or blurred vision.",
      },
    ]
  }

  // morning_tablet (plus any stop-old-med context)
  const stopOldMedItem: PatientDoubtItem | null =
    card.medicationChange === "STOP_OLD_MED" || card.stoppedMedicineNote
      ? {
          id: "morning_stop_old_med",
          questionHi: "क्या पुरानी पूरी गोली भी इसके साथ खानी है?",
          questionEn: "Do I continue my old full-tablet strip along with this half tablet?",
          answerHi: `${card.stoppedMedicineNote?.hi ?? "पुरानी पूरी गोली बंद करें · केवल आधी गोली लें"}। खुद से दोनों दवा साथ न लें; शंका हो तो नर्स से पूछें।`,
          answerEn: `${card.stoppedMedicineNote?.en ?? "Stop old full tablet strip and take half dose only"}. Ask your ward nurse if anything is unclear.`,
        }
      : null

  const items: PatientDoubtItem[] = [
    {
      id: "morning_chai_paratha",
      questionHi: "सुबह चाय-पराठा या नाश्ता कर लिया हो तो क्या अभी गोली खा लें?",
      questionEn: "I already ate chai-paratha — can I take the morning tablet now?",
      answerHi:
        "यह सैंपल गोली सुबह खाली पेट लेनी है। अगर नाश्ता कर लिया है तो अभी न लें, रुकें और अपनी नर्स या डॉक्टर से पूछें।",
      answerEn:
        "This sample order is for an empty stomach. If you have already eaten breakfast or chai, pause and ask your ward nurse or doctor.",
    },
    ...(stopOldMedItem ? [stopOldMedItem] : []),
    {
      id: "morning_no_double_dose",
      questionHi: "अगर एक दिन छूट जाए तो क्या डबल डोज ले लें?",
      questionEn: "Should I take a double dose if I miss a dose?",
      answerHi:
        "डबल डोज या पूरी दो खुराक कभी एक साथ न लें। अगली खुराक के लिए नर्स या डॉक्टर से पूछें।",
      answerEn:
        "Never take a double dose. Ask your nurse or doctor before making any change.",
    },
    {
      id: "morning_red_flag",
      questionHi: "चक्कर, घबराहट या कमजोरी लगे तो क्या करें?",
      questionEn: "When should I reach out to the ward nurse or doctor?",
      answerHi:
        "चक्कर, घबराहट या बेहोशी जैसा लगे तो खुद से खुराक न बदलें, तुरंत अपनी वार्ड नर्स या डॉक्टर को बताएं।",
      answerEn:
        "If you feel dizzy, faint, or have racing pulse, do not adjust the dose yourself — alert your ward nurse or doctor right away.",
    },
  ]

  return items.slice(0, 4)
}
