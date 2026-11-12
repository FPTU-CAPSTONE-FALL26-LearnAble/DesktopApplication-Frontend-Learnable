export interface PolicyWireCase { name: string; status: number; scheduleId: string; enrollmentId: string; candidateId: string | null; response: string }
declare const __POLICY_PROVIDER_CASES__: { keyId: string; publicKeyPem: string; cases: PolicyWireCase[] };
export const policyProvider = __POLICY_PROVIDER_CASES__;
export const policyWire = (name: string) => policyProvider.cases.find(c => c.name === name)!;
export const policyResponse = (wire: PolicyWireCase) => new Response(wire.response, { status: wire.status, headers: { "Content-Type": "application/json" } });
