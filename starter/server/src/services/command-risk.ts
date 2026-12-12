// Bark chỉ hỏi khi đáng hỏi: agent đang làm trên BẢN SAO, nên lệnh chỉ đụng tới bản sao thì tự cho chạy
// (giống chế độ "full access" của Claude Code / Codex). Chỉ giữ lại lệnh có thể:
//   - thoát khỏi bản sao (đường dẫn tuyệt đối khác, ~, .., biến môi trường thư mục người dùng),
//   - gửi dữ liệu / mã ra ngoài (git push, publish, upload, curl POST, ssh/scp...),
//   - đổi máy (cài toàn cục, sudo, registry, dịch vụ, tắt máy...).

export type Risk = { ask: false } | { ask: true; reasons: string[] };

const RULES: { re: RegExp; why: string }[] = [
  { re: /\bgit\s+push\b|\bgit\s+remote\s+(add|set-url)\b/i, why: 'Đẩy mã lên kho từ xa: rời khỏi máy, không thu hồi được.' },
  { re: /\b(npm|pnpm|yarn|bun)\s+publish\b|\btwine\s+upload\b|\bcargo\s+publish\b|\bgh\s+(release|pr|issue|repo)\s+(create|delete|edit|merge)\b/i, why: 'Xuất bản / thay đổi trên dịch vụ ngoài.' },
  { re: /\b(curl|wget|http|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b[^|;&]*(\s-d\b|--data|--upload|-T\s|-F\s|-X\s*(POST|PUT|PATCH|DELETE)|-Method\s+(Post|Put|Patch|Delete)|-Body\b|-InFile\b)/i, why: 'Gửi dữ liệu lên mạng: có thể làm lộ mã nguồn hoặc khóa.' },
  { re: /\b(ssh|scp|sftp|rsync\s+[^|;&]*:|ftp|nc|ncat|netcat|telnet)\b/i, why: 'Kết nối hoặc chép dữ liệu sang máy khác.' },
  { re: /\b(sudo|runas|su\s)|\bchmod\s+[0-7]*777\b|\bchown\b/i, why: 'Xin quyền quản trị / đổi quyền hệ thống.' },
  { re: /\b(npm|pnpm|yarn)\s+(i|install|add)\s+(-g|--global)\b|\bpip\s+install\b(?![^|;&]*(-t|--target|--user\b|venv))|\b(choco|winget|scoop|apt|apt-get|brew|dnf|yum)\s+install\b/i, why: 'Cài phần mềm toàn máy (ngoài bản sao).' },
  { re: /\b(reg|regedit)\s+(add|delete)\b|\bSet-ItemProperty\s+HK|\bschtasks\b|\bcrontab\b|\bsc\s+(create|delete|config)\b|\bsystemctl\b|\bSet-ExecutionPolicy\b/i, why: 'Đổi cấu hình hệ thống (registry, lịch chạy, dịch vụ).' },
  { re: /\b(shutdown|reboot|format|diskpart|mkfs|Stop-Computer|Restart-Computer)\b/i, why: 'Tắt máy / định dạng ổ đĩa.' },
  // .env trong bản sao đã bị Bark che khóa nên đọc thoải mái; chỉ giữ lệnh in biến môi trường của máy và file khóa ngoài dự án.
  { re: /(?:^|[;&|(]\s*)(?:env|printenv|set)\s*(?:$|[;&|>])|Get-ChildItem\s+env:|\$env:|\.ssh\b|\.aws\b|auth\.json|id_rsa|\.npmrc|\.git-credentials/i, why: 'Đọc biến môi trường của máy / file khóa bí mật.' },
];

/** Lệnh nhắm tới chỗ ngoài thư mục bản sao. */
function escapes(cmd: string, copy: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const home = norm(copy);
  if (/(^|[\s'"=(])~(?=[/\\\s'"]|$)|\$HOME\b|%USERPROFILE%|\$env:(USERPROFILE|HOMEPATH|APPDATA|LOCALAPPDATA)|%APPDATA%/i.test(cmd)) return true;
  if (/(^|[\s'"=(/\\])\.\.(?=[/\\\s'";|&)>]|$)/.test(cmd)) return true;
  // Đường dẫn tuyệt đối: C:\..., /c/..., /home/..., /etc/...
  const abs = cmd.match(/(?:[a-zA-Z]:[\\/][^\s'"|;&]*)|(?:(?<=^|[\s'"=(])\/(?:[a-zA-Z]\/|home|etc|usr|var|root|Users|opt|tmp|mnt)[^\s'"|;&]*)/g) ?? [];
  return abs.some((p) => {
    let n = norm(p);
    const m = /^\/([a-z])\/(.*)$/.exec(n);
    if (m) n = `${m[1]}:/${m[2]}`;
    return !(n === home || n.startsWith(home + '/')) && !/^\/dev\/null$/.test(n) && !n.startsWith('/tmp');
  });
}

export function commandRisk(raw: string | undefined, copy: string): Risk {
  if (!raw?.trim()) return { ask: true, reasons: ['Không rõ lệnh định chạy.'] };
  // Đường dẫn của chính bản sao thì coi như "." ; địa chỉ web không phải đường dẫn file.
  // Kilo hay viết đường dẫn trong chuỗi code với \\ (C:\\Users\\...): coi như một dấu.
  raw = raw.replace(/\\\\/g, '\\');
  const esc = copy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\\/g, '[\\\\/]');
  const command = raw.replace(new RegExp(esc, 'gi'), '.').replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"|;&]*/gi, 'URL');
  const reasons = RULES.filter((r) => r.re.test(command)).map((r) => r.why);
  if (escapes(command, copy)) reasons.unshift('Lệnh nhắm tới thư mục ngoài bản sao: có thể đụng tới file thật trên máy.');
  return reasons.length ? { ask: true, reasons } : { ask: false };
}
