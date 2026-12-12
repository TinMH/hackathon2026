// Mỗi request một dòng: giờ, method, host, path, kết quả.
// Chỉ ghi những gì agent gửi (có thể chứa khóa giả); KHÔNG BAO GIỜ ghi request sau khi đã thay khóa thật.

export type LogEntry = {
  method: string;
  host: string;
  path: string;
  result: string; // "cho qua 200", "chặn 403", "giữ"...
  note?: string;
};

const MAX_PATH = 120;

export function logRequest(e: LogEntry): void {
  const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  const path = e.path.length > MAX_PATH ? `${e.path.slice(0, MAX_PATH)}…` : e.path;
  const note = e.note ? ` · ${e.note}` : '';
  console.log(`${time}  ${e.method.padEnd(7)} ${e.host}${path} → ${e.result}${note}`);
}

export function logInfo(msg: string): void {
  console.log(`[egress] ${msg}`);
}
