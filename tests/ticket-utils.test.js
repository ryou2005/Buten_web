import assert from "node:assert/strict";
import test from "node:test";
import { calcTotal, formatYen, isEventOver, newRequestId, salesState, selectionError } from "../ticket-utils.js";

const eventDate = { year: 2027, month: 4, day: 29 };
const config = {
  status: "open",
  maxPeoplePerApplication: 8,
  seatTypes: [{ id: "reserved" }, { id: "free" }],
};

test("公演当日いっぱいまでは受付中、日本時間の翌日0時で受付終了になる", () => {
  assert.equal(salesState(config, eventDate, new Date("2027-04-29T14:59:59Z")), "open");
  assert.equal(salesState(config, eventDate, new Date("2027-04-29T15:00:00Z")), "closed");
  assert.equal(isEventOver(eventDate, new Date("2027-04-29T15:00:00Z")), true);
});

test("受付状況は設定どおり。知らない値は受付前として扱う", () => {
  const now = new Date("2027-01-01T00:00:00+09:00");
  assert.equal(salesState({ ...config, status: "before" }, eventDate, now), "before");
  assert.equal(salesState({ ...config, status: "closed" }, eventDate, now), "closed");
  assert.equal(salesState({ ...config, status: "opne" }, eventDate, now), "before");
});

test("合計は 人数 × 1人の料金。料金が決まっていなければ null", () => {
  const prices = { reserved: 1500, free: 1000 };
  assert.equal(calcTotal("reserved", 3, prices), 4500);
  assert.equal(calcTotal("free", 2, prices), 2000);
  assert.equal(calcTotal("free", 2, { reserved: 1500, free: null }), null);
});

test("金額の表示", () => {
  assert.equal(formatYen(3000), "3,000円");
  assert.equal(formatYen(0), "無料");
  assert.equal(formatYen(null), "調整中");
});

test("席種・人数の選び方をチェックする（1〜8人）", () => {
  assert.match(selectionError("", 1, config), /席種/);
  assert.match(selectionError("free", 0, config), /1人以上/);
  assert.match(selectionError("free", 9, config), /8人まで/);
  assert.equal(selectionError("free", 8, config), "");
  assert.equal(selectionError("reserved", 1, config), "");
});

test("重複防止のキーは UUID の形で、毎回ちがう", () => {
  const a = newRequestId();
  const b = newRequestId();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});
