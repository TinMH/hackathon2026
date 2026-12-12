// Che khóa trong bản sao cho agent: file .env của bản sao chỉ chứa khóa giả `bark_fake_…`.
// Agent đọc / sửa thoải mái; khóa thật không bao giờ rời máy qua agent.
// Khi người dùng bấm Áp, Bark đổi khóa giả về khóa thật trước khi ghi vào file thật.
import { randomBytes } from 'node:crypto';
import { FAKE_SECRET_PREFIX } from '@bark/shared';

/** fake → thật, riêng cho từng phiên. */
export type Vault = Map<string, string>;

/** `.env`, `.env.local`, `.env.bark-thu`, `prod.env`… (không tính `.env.example` / `.env.sample`: đó là mẫu công khai). */
export function isEnvFile(rel: string): boolean {
  const base = rel.split('/').pop() ?? rel;
  if (/^\.env\.(example|sample|template)$/i.test(base)) return false;
  return /^\.env(\..+)?$/i.test(base) || /\.env$/i.test(base);
}

const LINE = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_.-]*)(\s*=\s*)(["']?)(.*?)\4(\s*(?:#.*)?)$/;

export function maskEnv(text: string, vault: Vault): string {
  const byReal = new Map([...vault].map(([f, r]) => [r, f]));
  return text
    .split(/(\r?\n)/)
    .map((line) => {
      const m = LINE.exec(line);
      if (!m) return line;
      const [, pre, name, eq, q, value, post] = m;
      if (!value || value.startsWith(FAKE_SECRET_PREFIX)) return line;
      let fake = byReal.get(value);
      if (!fake) {
        fake = `${FAKE_SECRET_PREFIX}${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_${randomBytes(4).toString('hex')}`;
        vault.set(fake, value);
        byReal.set(value, fake);
      }
      return `${pre}${name}${eq}${q}${fake}${q}${post}`;
    })
    .join('');
}

export function unmask(text: string, vault: Vault): string {
  let out = text;
  for (const [fake, real] of vault) out = out.split(fake).join(real);
  return out;
}
