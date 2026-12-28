// apply-decision.js — a pure module holding only the apply (question re-prompt) decision matrix.
//
// Its only dependency is src/undo-kernel.js (no SDK import, no I/O), so it can be unit-tested
// directly from `node:test` (src/undo-server.js could not be tested because it depends on the SDK
// and the bridge). Two paths share the same decision:
//   - command `/undo-answer-apply` → decideApply → send (prompt) + drop record + notice
//   - tool `question_undo_apply` (for the 2.6.x GUI series) → decideApply → return the body as output
// The decision takes only already-read values (history, session.revert, record) and performs no
// writes. Sending, record removal and notices remain the caller's job (src/undo-server.js).
//
// No mirror is made in tools/undo_core.py (following the v0.7.3 precedent: the record-branch
// policy stays server-side only).

import {
  MAX_INSTRUCTION_CHARS,
  PayloadTooLarge,
  buildInstruction,
  compareMessages,
  computeWorkBoundary,
  extractPayload,
} from "./undo-kernel.js";

// The two known boundary modes (the check that keeps typos from silently falling back to
// afterQuestionStep). src/undo-server.js checks its BOUNDARY_MODE setting against these values
// before passing it to this module.
export const KNOWN_BOUNDARY_MODES = ["afterQuestionStep", "questionStep"];

// Discriminate a cleared stage from a committed one via history (same rule as the committed/cleared
// branch in the apply path: a commit removes the boundary message from the list, a clear leaves it;
// measured on v2.3.2). The list is returned through the MSG_LIMIT window, so a boundary older than
// the window cannot be told apart from a vanished one. Trust the verdict only while the question
// message is inside the window (evidence that the window covers the past older than the boundary);
// with the question outside the window, fall back to false as "undecidable" (false-alarm guard).
export function stageWasCommitted(messages, record) {
  const ms = messages || [];
  const has = (id) => ms.some((m) => m && m.id === id);
  return has(record.questionMessageID) && !has(record.boundaryMessageID);
}

// Collect assistant messages holding a completed question tool part and return the latest one
// chronologically. Never trust the list order: id lexicographic order breaks in fork sessions,
// so compareMessages is used.
export function findLatestQuestion(messages) {
  let best = null;
  for (const m of messages || []) {
    if (!m || m.type !== "assistant") continue;
    const parts = (m.content || []).filter(
      (p) => p && p.type === "tool" && p.name === "question" && p.state && p.state.status === "completed",
    );
    if (parts.length === 0) continue;
    if (!best || compareMessages(m, best.message) > 0) {
      best = { message: m, parts };
    }
  }
  return best;
}

// Boundary per boundaryMode ({ ok, message, rule } | { ok:false, reason }).
export function computeBoundary(messages, questionMessage, boundaryMode) {
  if (!KNOWN_BOUNDARY_MODES.includes(boundaryMode)) {
    return { ok: false, reason: `unknown BOUNDARY_MODE (${boundaryMode})` };
  }
  if (boundaryMode === "questionStep") {
    return { ok: true, message: questionMessage, rule: "questionStep" };
  }
  return computeWorkBoundary(messages, questionMessage);
}

// Whether any pending (unanswered) question part exists. If it falls inside the staged range the
// question disappears entirely and a later new send makes that permanent (deletion), so refuse.
export function hasPendingQuestion(messages) {
  return (messages || []).some(
    (m) =>
      m && m.type === "assistant" &&
      (m.content || []).some((p) => p && p.type === "tool" && p.name === "question" && (!p.state || p.state.status !== "completed")),
  );
}

// The user message text right before the boundary (the text re-sent in questionStep mode).
export function lastUserTextBefore(messages, boundaryMessage) {
  let best = null;
  for (const m of messages || []) {
    if (!m || m.type !== "user") continue;
    if (!(compareMessages(m, boundaryMessage) < 0)) continue;
    if (!best || compareMessages(m, best) > 0) best = m;
  }
  if (!best) return "";
  if (typeof best.text === "string" && best.text.trim() !== "") return best.text.trim();
  return (best.content || [])
    .filter((p) => p && p.type === "text")
    .map((p) => p.text || "")
    .join("\n")
    .trim();
}

const refuse = (reason, detail) => (detail === undefined ? { kind: "refuse", reason } : { kind: "refuse", reason, detail });

// Decide the apply body selection whole (the branches formerly inside undoApply in
// src/undo-server.js, moved verbatim). Returns:
//   { kind:"send", source:"record"|"history", body }
//   { kind:"refuse", reason }  // reason is a TEXT key in src/undo-server.js:
//     "clearedNotCommitted" | "recordGone" | "foreignStage" | "noStagedApply"
//     | "noQuestion" | "adminOnly" | "noWork" | "emptyReprompt" | "payloadTooLarge"
// Only payloadTooLarge carries a detail (the kernel exception text).
// The pending check is not included (it must refuse before reading the record, so it stays on the
// caller's I/O side).
export function decideApply({ messages, revert, record, boundaryMode }) {
  let body;
  let source;
  if (record && record.instruction) {
    if (revert && revert.messageID === record.boundaryMessageID) {
      // Stage intact and matching the record: safe to send.
      body = record.instruction;
      source = "record";
    } else if (!revert) {
      // Distinguish "stage committed" from "stage cleared" via history: a commit removes the
      // boundary message and everything after from history, while a clear leaves the boundary
      // message (measured on v2.3.2: the list also returns hidden items while staged). Without
      // this discriminator, an apply after a CLI `--clear` would send an unintended re-prompt.
      const boundaryStill = (messages || []).some((m) => m && m.id === record.boundaryMessageID);
      if (boundaryStill) return refuse("clearedNotCommitted");
      const still = (messages || []).some((m) => m && m.id === record.questionMessageID);
      if (!still) return refuse("recordGone");
      body = record.instruction;
      source = "record";
    } else {
      return refuse("foreignStage");
    }
  } else {
    // Record missing (server restart, CLI-staged, etc.). With no stage, do nothing (prevents an
    // unintended re-prompt after cancel). Only with a stage, re-derive from history and proceed
    // on an exact match (keeping the refuse-when-uncertain posture).
    if (!revert) return refuse("noStagedApply");
    const found = findLatestQuestion(messages);
    if (!found) return refuse("noQuestion");
    // Follow boundaryMode (previously the work boundary was always recomputed, dead-ending
    // questionStep mode when the record was missing). Build the instruction with the same branch
    // as the stage side.
    const b = computeBoundary(messages, found.message, boundaryMode);
    if (!b.ok) return b.reason === "admin-only" ? refuse("adminOnly") : refuse("noWork");
    if (revert.messageID !== b.message.id) return refuse("foreignStage");
    if (boundaryMode === "questionStep") {
      body = lastUserTextBefore(messages, b.message);
      if (!body) return refuse("emptyReprompt");
    } else {
      try {
        body = buildInstruction(extractPayload(found.parts));
      } catch (e) {
        if (e instanceof PayloadTooLarge) return refuse("payloadTooLarge", e.message);
        throw e;
      }
    }
    source = "history";
  }

  // The cap is measured in code points (same unit as the kernel; String.length counts UTF-16 code
  // units and would mis-refuse instructions containing emoji even when correct).
  if (!body || Array.from(body).length > MAX_INSTRUCTION_CHARS) return refuse("recordGone");
  return { kind: "send", source, body };
}
