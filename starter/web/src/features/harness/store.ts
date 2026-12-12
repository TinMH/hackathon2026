// Lưu cấu hình harness trong localStorage của trình duyệt này.
import { useCallback, useEffect, useState } from "react";
import { HARNESSES } from "./catalog";
import { DEFAULT_HARNESS } from "./defaults";
import type { Harness } from "./types";

const KEY = "bark.harness.v2";
const OLD_KEY = "bark.harness.v1";

/** Harness không còn tồn tại (ví dụ "bark" cũ): chọn harness có chứa provider đang dùng. */
function fixHarnessId(h: Harness): Harness {
  if (HARNESSES.some((x) => x.id === h.model.harnessId)) return h;
  const owner =
    HARNESSES.find((x) => x.providers.includes(h.model.providerId)) ??
    HARNESSES[0];
  return { ...h, model: { ...h.model, harnessId: owner.id } };
}

function load(): Harness {
  try {
    const saved = JSON.parse(
      localStorage.getItem(KEY) ?? "null",
    ) as Partial<Harness> | null;
    if (saved)
      return fixHarnessId({
        ...DEFAULT_HARNESS,
        ...saved,
        model: { ...DEFAULT_HARNESS.model, ...saved.model },
        api: { ...DEFAULT_HARNESS.api, ...saved.api },
      });
    // Bản cũ chỉ có 3 kiểu provider: giữ soul.md, skill, MCP; model và khóa đặt lại.
    const old = JSON.parse(
      localStorage.getItem(OLD_KEY) ?? "null",
    ) as Partial<Harness> | null;
    if (old)
      return {
        ...DEFAULT_HARNESS,
        soul: old.soul ?? DEFAULT_HARNESS.soul,
        skills: old.skills ?? DEFAULT_HARNESS.skills,
        mcp: old.mcp ?? DEFAULT_HARNESS.mcp,
      };
  } catch {
    // dữ liệu hỏng: dùng cấu hình mẫu
  }
  return DEFAULT_HARNESS;
}

export function useHarness() {
  const [harness, setHarness] = useState<Harness>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(harness));
      localStorage.removeItem(OLD_KEY);
    } catch {
      // chế độ riêng tư hoặc hết dung lượng: cấu hình vẫn dùng được trong phiên này
    }
  }, [harness]);

  // Đồng bộ giữa các tab: tab khác đổi cấu hình thì tab này nạp lại, tránh ghi đè lẫn nhau.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) setHarness(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const patch = useCallback(
    <K extends keyof Harness>(
      key: K,
      value: Harness[K] | ((prev: Harness[K]) => Harness[K]),
    ) => {
      setHarness((h) => ({
        ...h,
        [key]:
          typeof value === "function"
            ? (value as (p: Harness[K]) => Harness[K])(h[key])
            : value,
      }));
    },
    [],
  );

  // Khôi phục mẫu: giữ khóa, Base URL, provider tự thêm và model đã tải.
  const reset = useCallback(
    () =>
      setHarness((h) => ({
        ...DEFAULT_HARNESS,
        api: h.api,
        customProviders: h.customProviders,
        extraModels: h.extraModels,
      })),
    [],
  );

  return { harness, patch, reset };
}
