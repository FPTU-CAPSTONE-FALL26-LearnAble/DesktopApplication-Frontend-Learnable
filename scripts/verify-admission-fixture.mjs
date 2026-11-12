import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID, verify } from 'node:crypto';
import assert from 'node:assert/strict';
const fixture = spawn(process.execPath, ['fixtures/policy-service/server.mjs'], { env: { ...process.env, POLICY_FIXTURE_PORT: '0' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Fixture did not start')), 5000);
    fixture.once('error', reject);
    fixture.stdout.on('data', data => { const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+/); if (match) { clearTimeout(timeout); resolve(match[0]); } });
  });
  const scope = { examId: 'exam-acceptance', candidateId: 'candidate-acceptance' };
  const policyResponse = await fetch(`${endpoint}/policy?${new URLSearchParams(scope)}`);
  assert.equal(policyResponse.status, 200);
  const policy = JSON.parse((await policyResponse.json()).payload);
  const binding = { ...scope, lockdownId: randomUUID(), deviceChallenge: randomBytes(32).toString('hex'), policyChallenge: policy.challenge, policyId: policy.policyId, policyVersion: policy.version };
  const post = (path, value = binding) => fetch(`${endpoint}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal((await post('exam-admission-status')).status, 404);
  const envelope = await (await post('exam-admission')).json();
  const publicKey = readFileSync('fixtures/policy-service/public.pem');
  assert(verify(null, Buffer.from(`LearnAble/exam-admission/v1\n${envelope.keyId}\n${envelope.payload}`), publicKey, Buffer.from(envelope.signature, 'base64')));
  const first = JSON.parse(envelope.payload);
  const reconciled = JSON.parse((await (await post('exam-admission-status')).json()).payload);
  assert.equal((await post('exam-admission', { ...binding, lockdownId: randomUUID() })).status, 409);
  const freshPolicy = JSON.parse((await (await fetch(`${endpoint}/policy?${new URLSearchParams(scope)}`)).json()).payload);
  const recovered = JSON.parse((await (await post('exam-admission', { ...binding, policyChallenge: freshPolicy.challenge, lockdownId: randomUUID(), deviceChallenge: randomBytes(32).toString('hex') })).json()).payload);
  for (const response of [reconciled, recovered]) {
    assert.equal(response.attemptId, first.attemptId); assert.equal(response.sessionId, first.sessionId); assert.equal(response.deadline, first.deadline);
  }
  assert.equal((await post('exam-admission', { ...binding, candidateId: 'other' })).status, 409);
  // Signed session status echoes the caller's one-use challenge and reflects development outage and extension controls.
  const statusBinding = { ...binding, attemptId: first.attemptId, statusChallenge: randomBytes(32).toString('hex') };
  assert.equal((await post('exam-session-status', { ...statusBinding, statusChallenge: 'short' })).status, 400);
  const statusEnvelope = await (await post('exam-session-status', statusBinding)).json();
  assert(verify(null, Buffer.from(`LearnAble/exam-status/v1
${statusEnvelope.keyId}
${statusEnvelope.payload}`), publicKey, Buffer.from(statusEnvelope.signature, 'base64')));
  const status = JSON.parse(statusEnvelope.payload);
  assert.deepEqual(Object.keys(status).sort(), ['attemptId','attemptState','candidateId','challenge','deadline','deviceChallenge','examId','expiresAt','issuedAt','lockdownId','policyId','policyVersion','purpose','schemaVersion','serverTime']); assert.equal(status.challenge, statusBinding.statusChallenge); assert.equal(status.attemptState, 'Active'); assert.equal(status.deadline, first.deadline);
  assert.equal((await fetch(`${endpoint}/dev/outage?seconds=1`, { method: 'POST' })).status, 200);
  assert.equal((await post('exam-session-status', statusBinding)).status, 503);
  await fetch(`${endpoint}/dev/outage?seconds=0`, { method: 'POST' });
  assert.equal((await fetch(`${endpoint}/dev/extend-attempt?candidateId=${scope.candidateId}&minutes=5`, { method: 'POST' })).status, 200);
  const extended = JSON.parse((await (await post('exam-session-status', statusBinding)).json()).payload);
  assert.equal(extended.deadline, first.deadline + 300000);
  const receiptBinding = { ...binding, attemptId: first.attemptId };
  assert.equal((await post('exam-submission-status', receiptBinding)).status, 404);
  const submit = async () => (await fetch(`${endpoint}/exam-sessions/${first.sessionId}/submit`, {
    method: 'POST', headers: { 'Idempotency-Key': randomUUID() },
  })).json();
  const acknowledgement = await submit();
  assert.deepEqual(await submit(), acknowledgement);
  const receiptEnvelope = await (await post('exam-submission-status', receiptBinding)).json();
  assert(verify(null, Buffer.from(`LearnAble/exam-submission/v1\n${receiptEnvelope.keyId}\n${receiptEnvelope.payload}`), publicKey, Buffer.from(receiptEnvelope.signature, 'base64')));
  const receipt = JSON.parse(receiptEnvelope.payload);
  assert.equal(receipt.attemptId, first.attemptId);
  assert.equal(receipt.lockdownId, binding.lockdownId);
  assert.equal(receipt.reason, 'Student');
  assert.equal(new Date(receipt.submittedAt).toISOString(), acknowledgement.submittedAt);
  assert.equal((await post('exam-submission-status', { ...receiptBinding, attemptId: randomUUID() })).status, 404);
  const terminalPolicy = JSON.parse((await (await fetch(`${endpoint}/policy?${new URLSearchParams(scope)}`)).json()).payload);
  const terminalBinding = { ...binding, policyChallenge: terminalPolicy.challenge, lockdownId: randomUUID(), deviceChallenge: randomBytes(32).toString('hex') };
  const terminal = JSON.parse((await (await post('exam-admission-recover', terminalBinding)).json()).payload);
  assert.equal(terminal.status, 'Submitted');
  assert.equal(terminal.deadline, extended.deadline);
  const rebound = JSON.parse((await (await post('exam-submission-status', { ...terminalBinding, attemptId: first.attemptId })).json()).payload);
  assert.equal(rebound.receiptId, receipt.receiptId);
  assert.equal(rebound.lockdownId, terminalBinding.lockdownId);
  console.log('Development admission and submission smoke passed: one receipt, same attempt and deadline, fresh lockdown binding.');
} finally { fixture.kill(); }
