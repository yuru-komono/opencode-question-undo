// apply-decision.test.js — unit tests for the apply decision matrix (node:test, zero new deps).
// decideApply is the exact matrix moved out of undoApply in src/undo-server.js. On the tool path
// (question_undo_apply) this matrix is reached with no human in the loop, so the nine refusals
// are pinned here.

import test from "node:test";
import assert from "node:assert/strict";
import { MAX_INSTRUCTION_CHARS, MAX_QUESTIONS_PER_PART } from "../src/undo-kernel.js";
import { decideApply, hasPendingQuestion, stageWasCommitted } from "../src/apply-decision.js";

const msg = (id, type, created, extra = {}) => ({ id, type, time: { created }, content: [], ...extra });

// An assistant message holding an answered question (the shape findLatestQuestion picks up).
const questionMsg = (id, created, questions) =>
  msg(id, "assistant", created, {
    content: [
      {
        type: "tool",
        name: "question",
        state: {
          status: "completed",
          input: {
            questions: questions || [{ question: "Which approach?", header: "Approach", multiple: false, options: [{ label: "A", description: "a" }] }],
          },
        },
      },
    ],
  });

const record = (over = {}) => ({
  v: 1,
  sessionID: "ses_1",
  questionMessageID: "msg_q",
  boundaryMessageID: "msg_b",
  boundaryRule: "raw-successor",
  mode: "afterQuestionStep",
  files: false,
  instruction: "INSTR",
  createdAt: Date.now(),
  ...over,
});

// Minimal history: user → question → work message (boundary msg_b, raw-successor).
const history = () => [msg("msg_u", "user", 100), questionMsg("msg_q", 200), msg("msg_b", "assistant", 300)];

test("decideApply: record boundary matches the staged boundary → send (source record)", () => {
  const d = decideApply({ messages: history(), revert: { messageID: "msg_b" }, record: record(), boundaryMode: "afterQuestionStep" });
  assert.equal(d.kind, "send");
  assert.equal(d.source, "record");
  assert.equal(d.body, "INSTR");
});

test("decideApply: stage committed (boundary gone from the list, question remains) → send (committed branch)", () => {
  const messages = [msg("msg_u", "user", 100), questionMsg("msg_q", 200)];
  const d = decideApply({ messages, revert: null, record: record(), boundaryMode: "afterQuestionStep" });
  assert.equal(d.kind, "send");
  assert.equal(d.source, "record");
  assert.equal(d.body, "INSTR");
});

test("decideApply: stage cleared (boundary still in the list) → refuse clearedNotCommitted", () => {
  const d = decideApply({ messages: history(), revert: null, record: record(), boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "clearedNotCommitted" });
});

test("decideApply: committed but the question also vanished from the list → refuse recordGone", () => {
  const messages = [msg("msg_u", "user", 100), msg("msg_x", "assistant", 400)];
  const d = decideApply({ messages, revert: null, record: record(), boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "recordGone" });
});

test("decideApply: someone else's boundary is staged → refuse foreignStage", () => {
  const d = decideApply({ messages: history(), revert: { messageID: "msg_other" }, record: record(), boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "foreignStage" });
});

test("decideApply: no record + no stage → refuse noStagedApply", () => {
  const d = decideApply({ messages: history(), revert: null, record: null, boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "noStagedApply" });
});

test("decideApply: record missing + staged boundary exactly matches the history recompute → send (source history)", () => {
  const d = decideApply({ messages: history(), revert: { messageID: "msg_b" }, record: null, boundaryMode: "afterQuestionStep" });
  assert.equal(d.kind, "send");
  assert.equal(d.source, "history");
  // The instruction contains the kernel payload block (the version tag changes per release, so it is not checked).
  assert.ok(d.body.includes("q_undo-begin-payload"));
});

test("decideApply: record missing + staged boundary does not match the recompute → refuse foreignStage", () => {
  const d = decideApply({ messages: history(), revert: { messageID: "msg_q" }, record: null, boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "foreignStage" });
});

test("decideApply: record missing + staged + no completed question → refuse noQuestion", () => {
  const messages = [msg("msg_u", "user", 100), msg("msg_b", "assistant", 300)];
  const d = decideApply({ messages, revert: { messageID: "msg_b" }, record: null, boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "noQuestion" });
});

test("decideApply: questionStep mode with an empty previous user text → refuse emptyReprompt", () => {
  const messages = [questionMsg("msg_q", 200), msg("msg_b", "assistant", 300)];
  const d = decideApply({ messages, revert: { messageID: "msg_q" }, record: null, boundaryMode: "questionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "emptyReprompt" });
});

test("decideApply: payload over the cap → refuse payloadTooLarge (detail carries the kernel text)", () => {
  const questions = Array.from({ length: MAX_QUESTIONS_PER_PART + 1 }, (_, i) => ({
    question: `q${i}`,
    header: "h",
    multiple: false,
    options: [{ label: "A", description: "a" }],
  }));
  const messages = [msg("msg_u", "user", 100), questionMsg("msg_q", 200, questions), msg("msg_b", "assistant", 300)];
  const d = decideApply({ messages, revert: { messageID: "msg_b" }, record: null, boundaryMode: "afterQuestionStep" });
  assert.equal(d.kind, "refuse");
  assert.equal(d.reason, "payloadTooLarge");
  assert.ok(typeof d.detail === "string" && d.detail.length > 0);
});

test("decideApply: body over the cap (code points) → refuse recordGone", () => {
  const long = "あ".repeat(MAX_INSTRUCTION_CHARS + 1);
  const d = decideApply({ messages: history(), revert: { messageID: "msg_b" }, record: record({ instruction: long }), boundaryMode: "afterQuestionStep" });
  assert.deepEqual(d, { kind: "refuse", reason: "recordGone" });
});

test("decideApply: body exactly at the cap → send (off-by-one check at the code-point boundary)", () => {
  const exact = "あ".repeat(MAX_INSTRUCTION_CHARS);
  const d = decideApply({ messages: history(), revert: { messageID: "msg_b" }, record: record({ instruction: exact }), boundaryMode: "afterQuestionStep" });
  assert.equal(d.kind, "send");
  assert.equal(Array.from(d.body).length, MAX_INSTRUCTION_CHARS);
});

test("hasPendingQuestion: true for an unanswered part, false for completed ones", () => {
  const pending = [msg("msg_a", "assistant", 100, { content: [{ type: "tool", name: "question", state: { status: "in_progress" } }] })];
  assert.ok(hasPendingQuestion(pending));
  assert.ok(!hasPendingQuestion(history()));
  assert.ok(!hasPendingQuestion(null));
});

test("stageWasCommitted: true when the question remains and the boundary vanished (false when the question is outside the window)", () => {
  const messages = [questionMsg("msg_q", 200), msg("msg_b", "assistant", 300)];
  assert.ok(!stageWasCommitted(messages, record())); // boundary still present = clear
  assert.ok(stageWasCommitted([questionMsg("msg_q", 200)], record())); // boundary gone, question remains = commit
  assert.ok(!stageWasCommitted([msg("msg_x", "assistant", 400)], record())); // question outside the window = undecidable
});
