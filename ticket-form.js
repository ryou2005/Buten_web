// 20周年記念公演 チケット申込フォーム（ticket.html）
// 入力 → 確認 → 完了 の3画面。席種・料金・配慮・注意事項は ticket-config.js から組み立てる
// 送り先は座席割り当てツールの Web申込（backend/web-application/README.md）。1件の申し込み = 1組（1〜8人）
// 入力チェック・受付番号・メールの送信はツールが行う。ここでのチェックは、入力の手間を減らすための目安

import { EVENT, TICKET_CONFIG } from "./ticket-config.js";
import { calcTotal, formatYen, newRequestId, salesState, selectionError } from "./ticket-utils.js";

const STATUS_LABELS = { few: "残りわずか", soldout: "満席" };

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function seatPriceText(seatId) {
  const price = TICKET_CONFIG.prices[seatId];
  return Number.isInteger(price) ? `1人 ${formatYen(price)}` : "料金 調整中";
}

// 電話番号の全角の数字・ハイフン（長音の「ー」なども）を半角にそろえる。ツールにはこの形で送る
function normalizeTel(tel) {
  return tel.normalize("NFKC").replace(/[‐－―ー−]/g, "-").trim();
}

// 電話番号の目安のチェック（そろえた後の形で見る）
function telDigitsOk(tel) {
  const half = normalizeTel(tel);
  const digits = half.replace(/\D/g, "").length;
  return /^[0-9+\-()\s]+$/.test(half) && digits >= 10 && digits <= 13;
}

export function initTicketForm(form) {
  const main = form.closest(".ticket-main");
  const notice = main.querySelector("[data-ticket-notice]");
  const views = {
    input: form,
    confirm: main.querySelector('[data-step="confirm"]'),
    done: main.querySelector('[data-step="done"]'),
  };
  const seatBox = form.querySelector("[data-seat-options]");
  const kindBox = form.querySelector("[data-kind-options]");
  const totalBox = form.querySelector("[data-order-total]");
  const formError = form.querySelector("[data-form-error]");
  const confirmError = views.confirm.querySelector("[data-confirm-error]");
  const reserveBtn = views.confirm.querySelector("[data-reserve]");
  const endpoint = TICKET_CONFIG.apiEndpoint.replace(/\/+$/, "");
  const testMode = !endpoint;

  const showNotice = (title, body, className = "") => {
    notice.replaceChildren(el("strong", "", title), body);
    notice.className = `ticket-notice ${className}`.trim();
    notice.hidden = false;
  };

  const state = salesState(TICKET_CONFIG, EVENT.date);
  if (state === "before") {
    const opens = TICKET_CONFIG.opensText ? `${TICKET_CONFIG.opensText}から受付を開始します。` : "受付開始日は決まり次第お知らせします。";
    showNotice("チケットのお申し込みは準備中です", `${opens}もうしばらくお待ちください。`);
    return;
  }
  if (state === "closed") {
    showNotice("チケットのお申し込み受付は終了しました", "たくさんのお申し込みありがとうございました。");
    return;
  }
  if (testMode) {
    showNotice("テストモード", "座席割り当てツールにつながっていないため、送信しても申し込みはされません（画面の流れだけ確認できます）。", "is-test");
  }

  // ---------- 席種 ----------
  const seatInputs = TICKET_CONFIG.seatTypes.map((seat, index) => {
    const label = el("label", "seat-option");
    const input = el("input");
    input.type = "radio";
    input.name = "seatType";
    input.value = seat.id;
    input.required = index === 0;
    const status = el("span", "seat-option-status");
    status.hidden = true;
    label.append(input, el("span", "seat-option-name", seat.label), el("span", "seat-option-price", seatPriceText(seat.id)), status);
    seatBox.append(label);
    return { seat, input, status };
  });
  const seatNote = el("p", "seat-note");
  seatBox.after(seatNote);

  const selectedSeat = () => seatInputs.find(({ input }) => input.checked)?.seat.id || "";

  const requestedSeat = new URLSearchParams(location.search).get("seat");
  const initial = seatInputs.find(({ seat }) => seat.id === requestedSeat);
  if (initial) initial.input.checked = true;

  // ---------- 人数（− 人数 ＋） ----------
  // 1件の申し込み = 1組。年齢の区分はないので、人数だけを選ぶ
  let count = 1;
  const kindRow = el("div", "kind-row");
  const labelBox = el("div");
  const peopleLabel = el("span", "kind-row-label", "人数");
  peopleLabel.id = "people-label";
  labelBox.append(peopleLabel, el("span", "kind-row-price", "お膝の上でご覧になる未就学のお子さまは数えません"));
  const stepper = el("div", "stepper");
  const minus = el("button", "", "−");
  minus.type = "button";
  minus.setAttribute("aria-label", "1人減らす");
  const countOut = el("output", "", "1");
  countOut.setAttribute("aria-labelledby", peopleLabel.id);
  const plus = el("button", "", "＋");
  plus.type = "button";
  plus.setAttribute("aria-label", "1人増やす");
  minus.addEventListener("click", () => changeCount(-1));
  plus.addEventListener("click", () => changeCount(1));
  stepper.append(minus, countOut, plus);
  kindRow.append(labelBox, stepper);
  kindBox.append(kindRow);

  const update = () => {
    const seatId = selectedSeat();
    const max = TICKET_CONFIG.maxPeoplePerApplication;
    countOut.textContent = String(count);
    minus.disabled = count <= 1;
    plus.disabled = count >= max;
    seatNote.textContent = TICKET_CONFIG.seatTypes.find((seat) => seat.id === seatId)?.note || "";

    totalBox.replaceChildren();
    const amount = seatId ? calcTotal(seatId, count, TICKET_CONFIG.prices) : null;
    const countText = el("span");
    countText.append("合計 ", el("b", "", String(count)), " 人");
    const amountText = el("span");
    amountText.append(
      "当日お支払い ",
      !seatId ? "席種を選ぶと表示します" : amount === null ? "料金が決まり次第お知らせします" : el("b", "", formatYen(amount)),
    );
    totalBox.append(countText, amountText);
    if (count >= max) totalBox.append(el("span", "field-hint", `1回のお申し込みは${max}人までです`));
  };

  function changeCount(diff) {
    const next = count + diff;
    if (next < 1 || next > TICKET_CONFIG.maxPeoplePerApplication) return;
    count = next;
    formError.hidden = true;
    update();
  }

  seatBox.addEventListener("change", () => {
    formError.hidden = true;
    update();
  });
  update();

  // ---------- お席の配慮 ----------
  const careBox = form.querySelector("[data-care-options]");
  const careInputs = TICKET_CONFIG.careOptions.map((option) => {
    const label = el("label", "checkbox-label care-option");
    const input = el("input");
    input.type = "checkbox";
    input.value = option.id;
    label.append(input, el("span", "", option.label));
    careBox.append(label);
    return { option, input };
  });
  const selectedCare = () => careInputs.filter(({ input }) => input.checked).map(({ option }) => option.id);
  // ---------- 申し込みの前の注意事項 ----------
  const noticeList = form.querySelector("[data-notice-list]");
  noticeList.replaceChildren(...TICKET_CONFIG.notices.map((text) => el("li", "", text)));

  const careLabels = (ids) =>
    TICKET_CONFIG.careOptions.filter((option) => ids.includes(option.id)).map((option) => option.label).join("\n") || "なし";

  // ---------- 空き状況 ----------
  const applyAvailability = (availability = {}) => {
    seatInputs.forEach(({ seat, input, status }) => {
      const value = availability[seat.id];
      status.hidden = !STATUS_LABELS[value];
      status.textContent = STATUS_LABELS[value] || "";
      status.className = `seat-option-status ${value || ""}`;
      input.disabled = value === "soldout";
      if (input.disabled) input.checked = false;
    });
    update();
  };

  if (!testMode) {
    fetch(`${endpoint}/availability`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`${response.status}`))))
      .then((result) => applyAvailability(result.availability))
      .catch((error) => console.error("Availability could not be loaded:", error));
  }

  // ---------- 入力 → 確認 ----------
  const fields = {
    name: form.querySelector("#name"),
    kana: form.querySelector("#kana"),
    email: form.querySelector("#email"),
    emailConfirm: form.querySelector("#email-confirm"),
    tel: form.querySelector("#tel"),
    message: form.querySelector("#message"),
    website: form.querySelector("#website"),
    notice: form.querySelector("#notice-consent"),
    privacy: form.querySelector("#privacy-consent"),
  };

  // 重複防止のキー。送り直しても同じ値を送るので、通信が途切れて送り直しても申し込みは1件だけになる。
  // 受け付けられたら、次の申し込みのために新しく作る
  let requestId = newRequestId();

  const setValidity = (input, message) => {
    input.setCustomValidity(message);
    input.setAttribute("aria-invalid", message ? "true" : "false");
  };
  fields.emailConfirm.addEventListener("input", () => setValidity(fields.emailConfirm, ""));
  fields.tel.addEventListener("input", () => setValidity(fields.tel, ""));

  const showStep = (step) => {
    Object.entries(views).forEach(([name, view]) => {
      view.hidden = name !== step;
    });
    document.querySelectorAll("[data-step-label]").forEach((item) => {
      if (item.dataset.stepLabel === step) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    document.querySelector(".ticket-head")?.scrollIntoView({ behavior: "smooth", block: "start" });
    views[step].querySelector(".ticket-step-h")?.focus({ preventScroll: true });
  };

  let order = null;

  const summaryRows = (data) => {
    const seat = TICKET_CONFIG.seatTypes.find((s) => s.id === data.seatType);
    const amount = calcTotal(data.seatType, data.count, TICKET_CONFIG.prices);
    return [
      ["公演", `${EVENT.title}\n${EVENT.dateText}　${EVENT.venue}`],
      ["席種", seat?.label || data.seatType],
      ["人数", `${data.count}人`],
      ["当日お支払い", amount === null ? "料金が決まり次第お知らせします" : formatYen(amount), "total"],
      ["お席の配慮", careLabels(data.care)],
      ["お名前", `${data.name}（${data.kana}）`],
      ["メールアドレス", data.email],
      ["電話番号", data.tel],
      ["ご連絡事項", data.message || "なし"],
    ];
  };

  const renderList = (list, rows) => {
    list.replaceChildren(...rows.map(([term, value, className]) => {
      const row = el("div", className);
      row.append(el("dt", "", term), el("dd", "", value));
      return row;
    }));
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    formError.hidden = true;

    const problem = selectionError(selectedSeat(), count, TICKET_CONFIG);
    if (problem) {
      formError.textContent = problem;
      formError.hidden = false;
      seatBox.closest("fieldset").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setValidity(fields.emailConfirm, fields.email.value.trim() === fields.emailConfirm.value.trim() ? "" : "確認用のメールアドレスが一致しません");
    setValidity(fields.tel, !fields.tel.value.trim() || telDigitsOk(fields.tel.value.trim()) ? "" : "電話番号は数字とハイフンで、市外局番から入力してください");
    if (!form.reportValidity()) return;

    order = {
      requestId,
      seatType: selectedSeat(),
      count,
      care: selectedCare(),
      name: fields.name.value.trim(),
      kana: fields.kana.value.trim(),
      email: fields.email.value.trim(),
      tel: normalizeTel(fields.tel.value),
      message: fields.message.value.trim(),
      noticeConsent: fields.notice.checked,
      privacyConsent: fields.privacy.checked,
      website: fields.website.value,
    };
    renderList(views.confirm.querySelector("[data-confirm-list]"), summaryRows(order));
    confirmError.hidden = true;
    showStep("confirm");
  });

  views.confirm.querySelector("[data-back]").addEventListener("click", () => showStep("input"));

  // ---------- 確認 → 申し込み ----------
  const send = async (data) => {
    if (testMode) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      return { ok: true, result: { success: true, receiptNo: 0, emailSent: false, test: true } };
    }
    const response = await fetch(`${endpoint}/applications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return { ok: response.ok, status: response.status, result: await response.json().catch(() => ({})) };
  };

  reserveBtn.addEventListener("click", async () => {
    if (!order) return;
    const originalText = reserveBtn.textContent;
    reserveBtn.disabled = true;
    reserveBtn.textContent = "送信しています…";
    confirmError.hidden = true;

    try {
      const { ok, status, result } = await send(order);
      if (ok && result.success) {
        views.done.querySelector("[data-receipt-no]").textContent = result.test ? "（テスト）" : String(result.receiptNo);
        views.done.querySelector("[data-done-mail]").textContent = result.test
          ? "（テストモードのため、メールは送られていません）"
          : result.emailSent
            ? `${order.email} に受付メールをお送りしました。`
            : "受付メールをお送りできませんでした。お申し込みは受け付けていますので、この受付番号を控えておいてください。";
        views.done.querySelector("[data-done-next]").textContent =
          order.seatType === "free"
            ? "自由席のお申し込みは、これで確定しました。当日、開場後にお好きな席にお座りください。"
            : "まだお席は決まっていません。公演の2週間前（4月15日ごろ）に、座席番号をメールでお知らせします。";
        renderList(views.done.querySelector("[data-done-list]"), summaryRows(order));
        form.reset();
        count = 1;
        update();
        order = null;
        requestId = newRequestId();
        showStep("done");
        return;
      }

      if (status === 409 && result.availability) applyAvailability(result.availability);
      const details = Array.isArray(result.details) ? `\n${result.details.join("\n")}` : "";
      confirmError.textContent = `${result.error || "お申し込みできませんでした。もう一度お試しください。"}${details}`;
      confirmError.hidden = false;
    } catch (error) {
      console.error("Application failed:", error);
      confirmError.textContent =
        "通信エラーが発生しました。インターネットの接続を確かめて、もう一度お試しください。\n何度も失敗する場合は、お手数ですがお問い合わせフォームからご連絡ください。";
      confirmError.hidden = false;
    } finally {
      reserveBtn.disabled = false;
      reserveBtn.textContent = originalText;
    }
  });

  form.hidden = false;
}
