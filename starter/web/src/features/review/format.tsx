import { Fragment } from 'react';
import type { RunProfile } from '@bark/shared';
import i18n from '@/i18n';

/** Đại từ xưng hô theo hồ sơ (tiếng Việt: chị/bạn); gọi lúc render để theo ngôn ngữ hiện tại. */
export function pronounForProfile(profile?: RunProfile): { lower: string; cap: string } {
  const key = profile === 'dev' ? 'dev' : 'office';
  return {
    lower: i18n.t(`review:pronoun.${key}.lower`),
    cap: i18n.t(`review:pronoun.${key}.cap`),
  };
}

export type TextSegment = { text: string; code: boolean };

/** Split `` `...` `` backtick spans into plain text and inline code segments. */
export function splitInlineCode(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const re = /`([^`]+)`/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    if (match.index > last) {
      segments.push({ text: input.slice(last, match.index), code: false });
    }
    segments.push({ text: match[1], code: true });
    last = re.lastIndex;
  }
  if (last < input.length) {
    segments.push({ text: input.slice(last), code: false });
  }
  return segments.length > 0 ? segments : [{ text: input, code: false }];
}

export function InlineCodeText({ text }: { text: string }) {
  const segments = splitInlineCode(text);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.code ? (
          <code
            key={idx}
            className="mx-0.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em] font-semibold text-foreground"
          >
            {seg.text}
          </code>
        ) : (
          <Fragment key={idx}>{seg.text}</Fragment>
        ),
      )}
    </>
  );
}
