/* =========================================================
   صيدلية MUST — api/summarize.js
   سيرفرليس فانكشن (Vercel) بتستقبل الصوت، تبعته لـ Whisper
   عشان يتفرّغ لنص، وبعدين تبعت النص لـ GPT-4o-mini عشان
   يلخصه بالعامي المصري في شكل JSON منظم.
   ========================================================= */

// ⚠️ حط مفتاح الـ API بتاعك من OpenAI هنا بالظبط مكان النص ده:
const OPENAI_API_KEY = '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';

// ⚠️ تنبيه أمان مهم: حط المفتاح ده هنا بالظبط زي ما طلبت عشان تاخد
// الكود كوبي بيست على طول، بس اعرف إن أي حد يشوف الكود ده (لو رفعته
// على GitHub عام مثلاً) هيقدر ياخد المفتاح ويستخدمه على حسابك.
// لو الملف ده هيتحط في مكان عام، الأفضل إنك تنقل المفتاح بعدين
// لمتغيرات بيئة (Environment Variables) في إعدادات Vercel.

const OPENAI_TRANSCRIPTION_URL = "https://api.openai.com/v1/audio/transcriptions";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";

async function handler(req, res) {
  // مسموح بس بطلبات POST
  if (req.method !== "POST") {
    res.status(405).json({ error: "الطريقة دي مش مسموح بيها، استخدم POST." });
    return;
  }

  // تأكيد إن المفتاح اتحط فعلاً
  if (!OPENAI_API_KEY || OPENAI_API_KEY === "1") {
    res.status(500).json({
      error:
        "لسه محطتش مفتاح الـ OpenAI API في ملف api/summarize.js. افتح الملف وحط مفتاحك مكان OPENAI_API_KEY.",
    });
    return;
  }

  try {
    const { audioBase64, mimeType, fileName } = req.body || {};

    if (!audioBase64) {
      res.status(400).json({ error: "مفيش صوت مبعوت، ارفع ملف أو سجّل الأول." });
      return;
    }

    // 1) تحويل الـ base64 لـ Buffer عشان نبعته لـ Whisper
    const audioBuffer = Buffer.from(audioBase64, "base64");

    if (audioBuffer.length === 0) {
      res.status(400).json({ error: "ملف الصوت وصل فاضي، جرّب تاني." });
      return;
    }

    const safeMimeType = mimeType || "audio/webm";
    const safeFileName = fileName || "lecture-audio.webm";

    // 2) تفريغ الصوت لنص عن طريق Whisper
    const transcript = await transcribeAudio(audioBuffer, safeMimeType, safeFileName);

    if (!transcript || !transcript.trim()) {
      res.status(422).json({
        error: "معرفناش نسمع أي كلام واضح في التسجيل، جرّب تسجيل أوضح أو ملف تاني.",
      });
      return;
    }

    // 3) تلخيص النص بالعامي المصري باستخدام GPT-4o-mini
    const summary = await summarizeTranscript(transcript);

    res.status(200).json({
      transcript,
      summary,
    });
  } catch (err) {
    console.error("Summarize API error:", err);
    res.status(500).json({
      error:
        err && err.message
          ? `حصل خطأ أثناء التلخيص: ${err.message}`
          : "حصل خطأ غير متوقع أثناء التلخيص، جرّب تاني كمان شوية.",
    });
  }
}

module.exports = handler;

// بنكبّر حد حجم الـ body عشان نقدر نستقبل تسجيلات صوت متوسطة الطول
module.exports.config = {
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

/* =========================================================
   تفريغ الصوت لنص باستخدام Whisper (OpenAI)
   ========================================================= */
async function transcribeAudio(audioBuffer, mimeType, fileName) {
  const audioBlob = new Blob([audioBuffer], { type: mimeType });

  const formData = new FormData();
  formData.append("file", audioBlob, fileName);
  formData.append("model", "whisper-1");
  // بنسيب اللغة تلقائي عشان يتعرف على العربي أو خليط عربي/إنجليزي
  // زي المصطلحات الطبية، لكن ممكن تثبتها لو حابب:
  // formData.append("language", "ar");

  const response = await fetch(OPENAI_TRANSCRIPTION_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorBody = await safeReadJson(response);
    const message =
      (errorBody && errorBody.error && errorBody.error.message) ||
      `فشل تفريغ الصوت (حالة ${response.status}).`;
    throw new Error(message);
  }

  const data = await response.json();
  return data.text || "";
}

/* =========================================================
   تلخيص النص المفرّغ بالعامي المصري عن طريق GPT-4o-mini
   ========================================================= */
async function summarizeTranscript(transcript) {
  const systemPrompt = `
إنت مساعد صيدلية MUST، متخصص في تلخيص المحاضرات الطبية لطلبة كلية الصيدلة.
مهمتك إنك تاخد نص محاضرة طبية (ممكن يكون فيه خليط عربي وإنجليزي ومصطلحات طبية)
وتلخصه بالعامي المصري الواضح والمفهوم، من غير ما تفقد أي معلومة طبية مهمة.

لازم ترجع الرد في صورة JSON بس، من غير أي نص تاني قبله أو بعده، وبالشكل ده بالظبط:

{
  "topic": "جملة أو اتنين بيشرحوا موضوع المحاضرة عمومًا، بالعامي",
  "mainPoints": ["نقطة مهمة 1", "نقطة مهمة 2", "..."],
  "terms": ["مصطلح طبي: شرح بسيط بالعامي", "..."],
  "medications": ["اسم الدواء: الجرعة أو المعلومة اللي اتقالت عنه", "..."],
  "examTips": ["نصيحة أو حاجة الدكتور أكد عليها إنها هتيجي في الامتحان", "..."]
}

قواعد مهمة:
- لو مفيش أدوية اتذكرت في المحاضرة، رجّع "medications" كـ array فاضي [].
- لو مفيش نصايح واضحة للامتحان، رجّع "examTips" كـ array فاضي [].
- خلي كل نقطة قصيرة وواضحة (سطر أو سطرين بالكتير).
- اتكلم بعامية مصرية طبيعية زي ما الطلبة بيتكلموا مع بعض، من غير فصحى زيادة.
- حافظ على أي أرقام أو جرعات أو وحدات قياس زي ما اتقالت بالظبط.
`.trim();

  const response = await fetch(OPENAI_CHAT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `ده نص المحاضرة المفرّغ، لخصهولي زي ما اتفق عليه بالـ JSON:\n\n${transcript}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorBody = await safeReadJson(response);
    const message =
      (errorBody && errorBody.error && errorBody.error.message) ||
      `فشل التلخيص (حالة ${response.status}).`;
    throw new Error(message);
  }

  const data = await response.json();
  const rawContent = data.choices && data.choices[0] && data.choices[0].message.content;

  if (!rawContent) {
    throw new Error("مفيش رد واضح من نموذج التلخيص.");
  }

  try {
    const parsed = JSON.parse(rawContent);
    return {
      topic: parsed.topic || "",
      mainPoints: Array.isArray(parsed.mainPoints) ? parsed.mainPoints : [],
      terms: Array.isArray(parsed.terms) ? parsed.terms : [],
      medications: Array.isArray(parsed.medications) ? parsed.medications : [],
      examTips: Array.isArray(parsed.examTips) ? parsed.examTips : [],
    };
  } catch (parseErr) {
    // في حالة نادرة إن الرد مش JSON سليم، رجّع النص خام عشان المستخدم يشوفه
    return {
      topic: "",
      mainPoints: [],
      terms: [],
      medications: [],
      examTips: [],
      raw: rawContent,
    };
  }
}

/* =========================================================
   أداة مساعدة: قراءة JSON من الرد بأمان من غير ما تكسر الكود
   ========================================================= */
async function safeReadJson(response) {
  try {
    return await response.json();
  } catch (err) {
    return null;
  }
}
