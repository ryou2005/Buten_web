// チケット申込フォームの計算（画面に依存しない部分。tests/ticket-utils.test.js で確かめる）

import { isValidDate, tokyoToday } from "./schedule-events.js";

const dateNumber = ({ year, month, day }) => year * 10000 + month * 100 + day;

// 公演日を過ぎたか（公演当日はまだ過ぎていない扱い）
export function isEventOver(eventDate, now = new Date()) {
  return isValidDate(eventDate) && tokyoToday(now) > dateNumber(eventDate);
}

// いまの受付状況。公演日を過ぎたら設定に関係なく受付終了
export function salesState(config, eventDate, now = new Date()) {
  if (isEventOver(eventDate, now)) return "closed";
  return ["before", "open", "closed"].includes(config.status) ? config.status : "before";
}

// 合計金額（人数 × 1人の料金）。料金が決まっていなければ null
export function calcTotal(seatType, count, prices) {
  const price = prices[seatType];
  if (!Number.isInteger(price) || !Number.isInteger(count)) return null;
  return price * count;
}

export function formatYen(value) {
  if (!Number.isInteger(value)) return "調整中";
  return value === 0 ? "無料" : `${value.toLocaleString("ja-JP")}円`;
}

// 席種と人数の選び方に問題があれば、お客さんに見せる文を返す（問題なければ空文字）
export function selectionError(seatType, count, config) {
  if (!config.seatTypes.some((seat) => seat.id === seatType)) return "席種を選んでください。";
  if (!Number.isInteger(count) || count < 1) return "人数を1人以上選んでください。";
  if (count > config.maxPeoplePerApplication) {
    return `1回のお申し込みは${config.maxPeoplePerApplication}人までです。それより多い場合はお問い合わせください。`;
  }
  return "";
}

// 重複防止のキー（フォームを開いたときに作り、送り直しても同じ値を送る）
export function newRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // 古いブラウザ向け：UUID（v4）の形を自分で作る
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
