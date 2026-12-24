// Builds the exam data on the dev backend, the way gcp-dev/mixed-exam.ps1 does: the lecturer authors and seals the
// paper, the examiner schedules the shift, allocates the students and publishes it.
import { randomUUID } from "node:crypto";

export const IDS = {
  subject: "aaaaaaaa-0000-0000-0000-000000000007", // CSD201
  topic: "cccccccc-0000-0000-0000-000000000007",
  examType: "b5fe0000-0000-0000-0000-000000000001", // DEV_MIDTERM
  semester: "dddddddd-0000-0000-0000-000000000009", // FA26
  room: "bb624a2b-04dd-48f8-aaa0-db9294c5c700", // room 002
};
export const LANG = "c-gcc-9.2.0";

const STARTER = `#include <stdio.h>

int main(void) {
    int n;
    scanf("%d", &n);
    long long sum = 0;
    /* read n integers and add them to sum */
    printf("%lld\\n", sum);
    return 0;
}
`;

const SINGLE = [
  ["Which data structure removes items in the same order they were added?", ["Stack", "Queue", "Binary search tree", "Hash table"], 1],
  ["Which traversal of a binary search tree visits the keys in ascending order?", ["Pre-order", "In-order", "Post-order", "Level-order"], 1],
  ["What is the worst-case time to search a balanced binary search tree with n keys?", ["O(1)", "O(log n)", "O(n)", "O(n log n)"], 1],
  ["Which data structure is used for a breadth-first search?", ["Queue", "Stack", "Heap", "Trie"], 0],
  ["Which sorting algorithm is stable?", ["Quick sort", "Heap sort", "Merge sort", "Selection sort"], 2],
  ["A stack follows which order?", ["First in, first out", "Last in, first out", "Sorted order", "Random order"], 1],
  ["Which structure gives O(1) average lookup by key?", ["Linked list", "Hash table", "Binary heap", "Array kept sorted"], 1],
  ["How many children can a node of a binary tree have at most?", ["One", "Two", "Three", "Any number"], 1],
];

export function questionSet({ singles = 8, essay = true, coding = true } = {}) {
  const qs = SINGLE.slice(0, singles).map(([content, opts, correct]) => ({ type: "Single", content, options: opts.map((o, i) => [o, i === correct]) }));
  if (essay) qs.push({ type: "Essay", format: "Text", maxWords: 150,
    content: "Explain the difference between a stack and a queue, and give one real use for each. Answer in at most 150 words.",
    reference: "A stack is last in, first out (undo history). A queue is first in, first out (print jobs).",
    criteria: "1 point: LIFO/FIFO. 1 point: one use for each." });
  if (coding) qs.push({ type: "Coding",
    content: "Sum of a list. The first line has N. The second line has N integers separated by spaces. Print their sum.",
    in: "Line 1: N (1 <= N <= 1000). Line 2: N integers.", out: "One integer: the sum.",
    tests: [["3\n1 2 3", "6", true], ["1\n-5", "-5", true], ["5\n10 20 30 40 50", "150", false], ["4\n1000000 -1000000 7 -2", "5", false]] });
  return qs;
}

async function waitAudio(api, as, ids, log) {
  const until = Date.now() + 6 * 60_000;
  for (const id of ids) {
    for (;;) {
      const g = await api.call(as, "GET", `/question-audio-generation/questions/${id}`).catch(() => null);
      if (!g || !g.workerEnabled) { log("  question audio worker is off: questions keep no audio"); return; }
      if (g.totalSegments > 0 && g.ready === g.totalSegments) break;
      if (g.segments?.some(s => s.generationStatus === "Failed")) throw new Error(`Audio generation failed for question ${id}`);
      if (Date.now() > until) throw new Error("Question audio did not finish within 6 minutes");
      await new Promise(r => setTimeout(r, 5000));
    }
  }
}

/** Questions, exam, paper, seal and handover. Returns { examSubjectId, questionIds }. */
export async function createExam(api, { lecturer, name, durationMinutes, questions, log }) {
  const questionIds = [];
  for (const q of questions) {
    const body = { examTypeId: IDS.examType, topicId: IDS.topic, content: q.content, questionType: q.type, difficulty: "Easy", defaultScore: 1 };
    if (q.type === "Essay") Object.assign(body, { answerFormat: q.format, referenceAnswer: q.reference, gradingCriteria: q.criteria, maxWords: q.maxWords });
    const id = (await api.call(lecturer, "POST", "/questions", body)).questionId;
    let order = 1;
    for (const [content, isCorrect] of q.options ?? []) await api.call(lecturer, "POST", "/questionoptions", { questionId: id, content, isCorrect, displayOrder: order++ });
    if (q.type === "Coding") {
      await api.call(lecturer, "PUT", `/questions/${id}/coding`, {
        inputDescription: q.in, outputDescription: q.out, constraints: "", starterCode: STARTER, cpuSeconds: 2, wallSeconds: 5, memoryKb: 128000,
        testCases: q.tests.map(([input, expectedOutput, isPublic]) => ({ input, expectedOutput, weight: 1, isPublic })), starterCodes: { [LANG]: STARTER },
      });
      await api.call(lecturer, "POST", `/questions/${id}/coding/validate`);
    }
    questionIds.push(id);
  }
  log(`  ${questionIds.length} questions created; waiting for question audio`);
  await waitAudio(api, lecturer, questionIds, log);
  for (const id of questionIds) await api.call(lecturer, "PATCH", `/questions/${id}/activate`);
  const exam = await api.call(lecturer, "POST", "/examsubjects", {
    subjectId: IDS.subject, examTypeId: IDS.examType, semesterId: IDS.semester, name,
    instructions: "Automated end-to-end test exam.", durationMinutes, passScore: Math.min(5, questionIds.length), cameraRequired: false, purpose: "Official",
  });
  const stamp = Date.now().toString(36).toUpperCase();
  let paper = await api.call(lecturer, "POST", `/examsubjects/${exam.examSubjectId}/papers`, { paperCode: `E2E-${stamp}`, name: `${name} paper A` });
  paper = await api.call(lecturer, "PUT", `/exampapers/${paper.examPaperId}/questions`, { questions: questionIds.map(questionId => ({ questionId, maxScore: 1 })) }, { ifMatch: paper.eTag });
  let version = await api.call(lecturer, "POST", `/lecturer/exam-papers/${paper.examPaperId}/seal`, undefined, { ifMatch: paper.eTag });
  version = await api.call(lecturer, "POST", `/lecturer/exam-papers/${paper.examPaperId}/versions/${version.versionId}/handover`, undefined, { ifMatch: version.eTag });
  return { examSubjectId: exam.examSubjectId, questionIds };
}

/** Shift starting `leadMinutes` from now (on the minute), students and the lecturer allocated, published. */
export async function createShift(api, { examiner, lecturerId, examSubjectId, name, studentIds, leadMinutes = 3, entryMinutes = 60, durationMinutes, roomId = IDS.room, log }) {
  const start = new Date(Date.now() + leadMinutes * 60_000);
  start.setUTCSeconds(0, 0); start.setUTCMinutes(start.getUTCMinutes() + 1);
  const closes = new Date(start.getTime() + entryMinutes * 60_000);
  const ends = new Date(closes.getTime() + (durationMinutes + 5) * 60_000);
  const shift = await api.call(examiner, "POST", "/exam-shifts", {
    examSubjectId, name, roomIds: [roomId],
    startsAt: start.toISOString(), endsAt: ends.toISOString(), entryOpensAt: start.toISOString(), entryClosesAt: closes.toISOString(),
  });
  await api.call(examiner, "POST", `/exam-shifts/${shift.shiftId}/paper-selection`, { operationId: randomUUID() }, { ifMatch: shift.eTag });
  const alloc = { requestId: randomUUID(), students: studentIds.map(studentId => ({ studentId, extraTimeMinutes: 0 })), lecturerIds: [lecturerId], invigilatorsPerRoom: 1 };
  const plan = await api.call(examiner, "POST", `/exam-shifts/${shift.shiftId}/allocation/preview`, alloc);
  if (!plan.isValid) throw new Error(`Allocation preview has issues: ${JSON.stringify(plan.issues)}`);
  await api.call(examiner, "POST", `/exam-shifts/${shift.shiftId}/allocation`, { ...alloc, expectedPlanHash: plan.planHash }, { ifMatch: plan.eTag });
  let s = await api.call(examiner, "GET", `/exam-shifts/${shift.shiftId}`);
  s = await api.call(examiner, "POST", `/exam-shifts/${shift.shiftId}/publish`, undefined, { ifMatch: s.eTag });
  log(`  shift ${name} starts ${start.toLocaleTimeString()} (schedule ${s.scheduleIds[0]})`);
  return { shiftId: shift.shiftId, scheduleId: s.scheduleIds[0], startsAt: start, endsAt: ends };
}

export async function openShift(api, examiner, shiftId) {
  const s = await api.call(examiner, "GET", `/exam-shifts/${shiftId}`);
  return api.call(examiner, "POST", `/exam-shifts/${shiftId}/open`, undefined, { ifMatch: s.eTag });
}

/** Ends or cancels earlier shifts of this suite (and of gcp-dev scripts) so no student is booked twice. */
export async function stopShifts(api, examiner, shiftIds, log) {
  for (const id of shiftIds) {
    const old = await api.call(examiner, "GET", `/exam-shifts/${id}`, undefined, { ok: [200, 404] }).catch(() => null);
    if (!old || new Date(old.endsAt) <= new Date()) continue;
    const path = old.openedAt ? "end-early" : "cancel";
    log(`  ${path} earlier test shift ${old.name} (${old.status})`);
    await api.raw(examiner, "POST", `/exam-shifts/${id}/${path}`, undefined, { ifMatch: old.eTag, ok: [200, 400, 409] }).catch(e => log(`  could not end it: ${e.message}`));
  }
}

export const enrollmentOf = async (api, lecturer, scheduleId, studentId) =>
  (await api.call(lecturer, "GET", `/lecturer/exam-schedules/${scheduleId}/students?pageSize=100`)).items.find(r => r.studentId === studentId);

/** createShift on the first active room that is free at that time (a closed shift keeps its room until its planned end). */
export async function createShiftOnFreeRoom(api, opts) {
  const page = await api.call(opts.examiner, "GET", "/examrooms?pageSize=100");
  const exclude = opts.excludeRoomIds ?? [];
  const all = (Array.isArray(page) ? page : page?.items ?? []).filter(r => r.isActive && !exclude.includes(r.examRoomId));
  // Room 002 first (the usual test room), then the others.
  const rooms = [...all.filter(r => r.examRoomId === IDS.room), ...all.filter(r => r.examRoomId !== IDS.room)];
  for (const r of rooms) {
    try { return { ...(await createShift(api, { ...opts, roomId: r.examRoomId })), roomId: r.examRoomId, roomCode: r.roomCode }; }
    catch (e) { if (!/overlapping|seat|capacity|Allocation/i.test(e.message)) throw e; opts.log?.(`  room ${r.roomCode} not usable: ${e.message.slice(0, 80)}`); }
  }
  throw new Error("No free exam room for the extra shift.");
}
