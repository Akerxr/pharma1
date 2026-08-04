/* =========================================================
   صيدلية MUST — script.js
   بيتعامل مع: رفع الملف / التسجيل الصوتي / إرسال البيانات
   للباك إند / استقبال الملخص وعرضه بالكروت
   ========================================================= */

(() => {
  "use strict";

  /* ---------------------- عناصر الصفحة ---------------------- */
  const recordBtn         = document.getElementById("recordBtn");
  const recordLabel       = document.getElementById("recordLabel");
  const fileInput         = document.getElementById("fileInput");
  const capsuleActions    = document.getElementById("capsuleActions");

  const recordingPanel    = document.getElementById("recordingPanel");
  const recordTimerEl     = document.getElementById("recordTimer");
  const stopRecordBtn     = document.getElementById("stopRecordBtn");
  const cancelRecordBtn   = document.getElementById("cancelRecordBtn");

  const fileChip          = document.getElementById("fileChip");
  const fileChipName      = document.getElementById("fileChipName");
  const removeFileBtn     = document.getElementById("removeFileBtn");

  const summarizeBtn      = document.getElementById("summarizeBtn");
  const summarizeBtnText  = document.getElementById("summarizeBtnText");

  const loadingSection    = document.getElementById("loadingSection");
  const loadingTitle      = document.getElementById("loadingTitle");
  const loadingSteps      = document.getElementById("loadingSteps");

  const errorBanner       = document.getElementById("errorBanner");
  const errorText         = document.getElementById("errorText");
  const errorCloseBtn     = document.getElementById("errorCloseBtn");

  const summarySection    = document.getElementById("summarySection");
  const summaryGrid       = document.getElementById("summaryGrid");
  const transcriptText    = document.getElementById("transcriptText");
  const copyBtn           = document.getElementById("copyBtn");
  const newLectureBtn     = document.getElementById("newLectureBtn");

  const statusPillText    = document.getElementById("statusPillText");
  const uploadSection     = document.getElementById("uploadSection");

  /* ---------------------- الحالة العامة ---------------------- */
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordStream = null;
  let recordTimerInterval = null;
  let recordSeconds = 0;

  /** الملف النهائي (سواء من الرفع أو من التسجيل) الجاهز للإرسال */
  let pendingAudioBlob = null;
  let pendingFileName = "";
  let lastSummaryData = null; // آخر نتيجة تلخيص (لاستخدامها في زر النسخ)

  /* =========================================================
     أدوات مساعدة عامة
     ========================================================= */

  function showError(message) {
    errorText.textContent = message;
    errorBanner.hidden = false;
    errorBanner.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function hideError() {
    errorBanner.hidden = true;
  }

  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
    const s = Math.floor(totalSeconds % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function setStatusPill(text) {
    statusPillText.textContent = text;
  }

  function resetToUploadState() {
    pendingAudioBlob = null;
    pendingFileName = "";
    fileInput.value = "";
    fileChip.hidden = true;
    summarizeBtn.hidden = true;
    recordingPanel.hidden = true;
    capsuleActions.hidden = false;
    summarySection.hidden = true;
    loadingSection.hidden = true;
    hideError();
    setStatusPill("جاهزين نلخّصلك");
    uploadSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* =========================================================
     التعامل مع رفع ملف من الجهاز
     ========================================================= */

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    hideError();
    pendingAudioBlob = file;
    pendingFileName = file.name || "لكتشر.mp3";

    fileChipName.textContent = pendingFileName;
    fileChip.hidden = false;
    summarizeBtn.hidden = false;
    recordingPanel.hidden = true;
  });

  removeFileBtn.addEventListener("click", () => {
    pendingAudioBlob = null;
    pendingFileName = "";
    fileInput.value = "";
    fileChip.hidden = true;
    summarizeBtn.hidden = true;
  });

  /* =========================================================
     التعامل مع تسجيل الصوت مباشرة من المتصفح
     ========================================================= */

  async function startRecording() {
    hideError();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError("للأسف المتصفح ده مش بيدعم تسجيل الصوت، جرّب ترفع الملف بدل كده.");
      return;
    }

    try {
      recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      showError("محتاجين إذن الميكروفون عشان نسجل المحاضرة. اسمح بالإذن وجرّب تاني.");
      return;
    }

    recordedChunks = [];

    const mimeCandidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ];
    const supportedMime = mimeCandidates.find(
      (type) => window.MediaRecorder && MediaRecorder.isTypeSupported(type)
    );

    try {
      mediaRecorder = supportedMime
        ? new MediaRecorder(recordStream, { mimeType: supportedMime })
        : new MediaRecorder(recordStream);
    } catch (err) {
      showError("مش قادرين نبدأ التسجيل على المتصفح ده، جرّب ترفع ملف صوتي بدل كده.");
      stopStreamTracks();
      return;
    }

    mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    });

    mediaRecorder.addEventListener("stop", onRecordingStopped);

    mediaRecorder.start();

    recordBtn.setAttribute("aria-pressed", "true");
    recordLabel.textContent = "بيسجّل الآن…";
    fileChip.hidden = true;
    summarizeBtn.hidden = true;
    recordingPanel.hidden = false;

    recordSeconds = 0;
    recordTimerEl.textContent = formatTime(recordSeconds);
    recordTimerInterval = setInterval(() => {
      recordSeconds += 1;
      recordTimerEl.textContent = formatTime(recordSeconds);
    }, 1000);
  }

  function stopStreamTracks() {
    if (recordStream) {
      recordStream.getTracks().forEach((track) => track.stop());
      recordStream = null;
    }
  }

  function resetRecordUI() {
    recordBtn.setAttribute("aria-pressed", "false");
    recordLabel.textContent = "سجّل المحاضرة";
    clearInterval(recordTimerInterval);
    recordTimerInterval = null;
  }

  function onRecordingStopped() {
    resetRecordUI();
    stopStreamTracks();

    if (recordedChunks.length === 0) {
      recordingPanel.hidden = true;
      return;
    }

    const mimeType = mediaRecorder.mimeType || "audio/webm";
    const blob = new Blob(recordedChunks, { type: mimeType });

    pendingAudioBlob = blob;
    const extension = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    pendingFileName = `تسجيل-المحاضرة.${extension}`;

    recordingPanel.hidden = true;
    fileChipName.textContent = pendingFileName;
    fileChip.hidden = false;
    summarizeBtn.hidden = false;
  }

  recordBtn.addEventListener("click", () => {
    const isRecording = recordBtn.getAttribute("aria-pressed") === "true";
    if (isRecording) {
      if (mediaRecorder && mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
      }
    } else {
      startRecording();
    }
  });

  stopRecordBtn.addEventListener("click", () => {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  });

  cancelRecordBtn.addEventListener("click", () => {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      recordedChunks = [];
      mediaRecorder.removeEventListener("stop", onRecordingStopped);
      mediaRecorder.addEventListener("stop", () => {
        resetRecordUI();
        stopStreamTracks();
        recordingPanel.hidden = true;
      });
      mediaRecorder.stop();
    }
  });

  /* =========================================================
     تحويل الصوت لـ base64 وإرساله للباك إند
     ========================================================= */

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result; // data:audio/xxx;base64,AAAA...
        const base64 = String(result).split(",")[1] || "";
        resolve(base64);
      };
      reader.onerror = () => reject(new Error("مش قادرين نقرا ملف الصوت."));
      reader.readAsDataURL(blob);
    });
  }

  function setLoadingStep(stepName) {
    const steps = loadingSteps.querySelectorAll(".step");
    let reached = false;
    steps.forEach((stepEl) => {
      const name = stepEl.dataset.step;
      if (name === stepName) {
        stepEl.classList.add("active");
        stepEl.classList.remove("done");
        reached = true;
      } else if (!reached) {
        stepEl.classList.remove("active");
        stepEl.classList.add("done");
      } else {
        stepEl.classList.remove("active", "done");
      }
    });
  }

  async function sendForSummary() {
    if (!pendingAudioBlob) {
      showError("محتاجين نسمع الصوت الأول قبل ما نلخصلك.");
      return;
    }

    hideError();
    summarizeBtn.disabled = true;
    capsuleActions.hidden = true;
    fileChip.hidden = true;
    summarizeBtn.hidden = true;
    loadingSection.hidden = false;
    loadingTitle.textContent = "بنجهز الصوت للإرسال…";
    setLoadingStep("upload");
    setStatusPill("بنلخصلك دلوقتي…");

    try {
      const base64Audio = await blobToBase64(pendingAudioBlob);
      const mimeType = pendingAudioBlob.type || "audio/webm";

      setLoadingStep("transcribe");
      loadingTitle.textContent = "بنسمع المحاضرة كلمة كلمة…";

      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType,
          fileName: pendingFileName,
        }),
      });

      setLoadingStep("summarize");
      loadingTitle.textContent = "بنصيغلك الملخص بالعامي…";

      let data;
      try {
        data = await response.json();
      } catch (parseErr) {
        throw new Error("الرد اللي جالنا من السيرفر مش مفهوم، جرّب تاني كمان شوية.");
      }

      if (!response.ok) {
        throw new Error(data && data.error ? data.error : "حصل خطأ في السيرفر أثناء التلخيص.");
      }

      renderSummary(data);
      setStatusPill("الملخص جاهز ✅");
    } catch (err) {
      console.error(err);
      showError(err.message || "حصل خطأ غير متوقع، تأكد من اتصالك بالنت وجرّب تاني.");
      loadingSection.hidden = true;
      capsuleActions.hidden = false;
      fileChip.hidden = pendingAudioBlob ? false : true;
      summarizeBtn.hidden = pendingAudioBlob ? false : true;
      setStatusPill("جاهزين نلخّصلك");
    } finally {
      summarizeBtn.disabled = false;
    }
  }

  summarizeBtn.addEventListener("click", sendForSummary);

  /* =========================================================
     عرض نتيجة التلخيص في الكروت
     ========================================================= */

  function createListCard({ className, icon, title, items }) {
    if (!items || items.length === 0) return null;

    const card = document.createElement("article");
    card.className = `summary-card ${className}`;

    const titleEl = document.createElement("div");
    titleEl.className = "card-title";
    titleEl.innerHTML = `<span class="icon">${icon}</span><span>${title}</span>`;
    card.appendChild(titleEl);

    const list = document.createElement("ul");
    list.className = "card-list";
    items.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      list.appendChild(li);
    });
    card.appendChild(list);

    return card;
  }

  function createTextCard({ className, icon, title, text, full }) {
    if (!text) return null;
    const card = document.createElement("article");
    card.className = `summary-card ${className}${full ? " card-full" : ""}`;

    const titleEl = document.createElement("div");
    titleEl.className = "card-title";
    titleEl.innerHTML = `<span class="icon">${icon}</span><span>${title}</span>`;
    card.appendChild(titleEl);

    const p = document.createElement("p");
    p.className = "card-body-text";
    p.textContent = text;
    card.appendChild(p);

    return card;
  }

  function renderSummary(data) {
    lastSummaryData = data;
    summaryGrid.innerHTML = "";

    const summary = data.summary || {};

    const topicCard = createTextCard({
      className: "card-topic",
      icon: "🎯",
      title: "خلاصة الموضوع",
      text: summary.topic,
      full: true,
    });
    if (topicCard) summaryGrid.appendChild(topicCard);

    const pointsCard = createListCard({
      className: "card-points",
      icon: "📌",
      title: "النقط المهمة",
      items: summary.mainPoints,
    });
    if (pointsCard) summaryGrid.appendChild(pointsCard);

    const termsCard = createListCard({
      className: "card-terms",
      icon: "📚",
      title: "مصطلحات لازم تعرفها",
      items: summary.terms,
    });
    if (termsCard) summaryGrid.appendChild(termsCard);

    const medsCard = createListCard({
      className: "card-meds",
      icon: "💊",
      title: "الأدوية والجرعات اللي اتقالت",
      items: summary.medications,
    });
    if (medsCard) summaryGrid.appendChild(medsCard);

    const tipsCard = createListCard({
      className: "card-tips",
      icon: "✅",
      title: "نصايح ليك قبل الامتحان",
      items: summary.examTips,
    });
    if (tipsCard) summaryGrid.appendChild(tipsCard);

    if (summaryGrid.children.length === 0) {
      const fallback = createTextCard({
        className: "card-topic",
        icon: "📋",
        title: "الملخص",
        text: summary.raw || "معرفناش نطلع ملخص منظم، بس اتفرغ النص تحت وقدر تراجعه.",
        full: true,
      });
      if (fallback) summaryGrid.appendChild(fallback);
    }

    transcriptText.textContent = data.transcript || "مفيش نص متفرغ متاح.";

    loadingSection.hidden = true;
    summarySection.hidden = false;
    summarySection.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* =========================================================
     أزرار قسم الملخص
     ========================================================= */

  copyBtn.addEventListener("click", async () => {
    if (!lastSummaryData) return;
    const s = lastSummaryData.summary || {};
    const parts = [];

    if (s.topic) parts.push(`🎯 خلاصة الموضوع:\n${s.topic}`);
    if (s.mainPoints && s.mainPoints.length) parts.push(`📌 النقط المهمة:\n- ${s.mainPoints.join("\n- ")}`);
    if (s.terms && s.terms.length) parts.push(`📚 مصطلحات:\n- ${s.terms.join("\n- ")}`);
    if (s.medications && s.medications.length) parts.push(`💊 أدوية وجرعات:\n- ${s.medications.join("\n- ")}`);
    if (s.examTips && s.examTips.length) parts.push(`✅ نصايح للامتحان:\n- ${s.examTips.join("\n- ")}`);

    const fullText = parts.join("\n\n");

    try {
      await navigator.clipboard.writeText(fullText);
      const original = copyBtn.textContent;
      copyBtn.textContent = "✅ اتنسخ!";
      setTimeout(() => { copyBtn.textContent = original; }, 1800);
    } catch (err) {
      showError("مش قادرين ننسخ تلقائي، انسخ الملخص يدوي من الصفحة.");
    }
  });

  newLectureBtn.addEventListener("click", resetToUploadState);

  errorCloseBtn.addEventListener("click", hideError);

})();
