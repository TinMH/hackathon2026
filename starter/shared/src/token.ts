// Token Egress riêng cho từng phiên (A2): `<runId>.<HMAC-SHA256(token gốc, runId)>`.
// Container Egress chỉ cầm token của phiên mình nên không đọc/ghi được phiên khác; token gốc chỉ nằm trên máy chủ.
import { createHmac } from 'node:crypto';

export function runEgressToken(masterToken: string, runId: string): string {
  return `${runId}.${createHmac('sha256', masterToken).update(runId).digest('hex')}`;
}
