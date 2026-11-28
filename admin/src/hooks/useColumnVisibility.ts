import { useCallback, useEffect, useMemo, useState } from "react";

export type ColumnOption<T extends string> = {
  key: T;
  label: string;
};

type StoredState<T extends string> = {
  visible: T[];
  order: T[];
  defaultsVersion?: number;
};

const isStoredState = <T extends string>(value: unknown): value is StoredState<T> =>
  !!value &&
  typeof value === "object" &&
  Array.isArray((value as StoredState<T>).visible) &&
  Array.isArray((value as StoredState<T>).order);

// localStorage-এ সংরক্ষিত কলাম-দৃশ্যমানতা ও কলামের ক্রম — প্রতিটি ব্যবহারকারীর
// ব্রাউজারে আলাদাভাবে মনে রাখে কোন কোন কলাম সে দেখতে চায় এবং কোন ক্রমে।
// defaultVisibleKeys না দিলে allKeys-ই ডিফল্ট (সব কলাম দৃশ্যমান) হিসেবে কাজ করে —
// যেসব পেজে কলাম সংখ্যা বেশি সেখানে অল্প কিছু কলাম ডিফল্টে দেখিয়ে বাকিগুলো
// ব্যবহারকারীর ইচ্ছামতো চালু করার সুযোগ দেওয়া যায়।
// storageKey বদলালে (যেমন একই পেজে ভিন্ন রিপোর্ট বেছে নিলে) সেই key-র সংরক্ষিত
// অবস্থা নতুন করে পড়া হয়; null দিলে কিছুই পড়া/লেখা হয় না (শুধু মেমোরিতে থাকে)।
export const useColumnVisibility = <T extends string>(
  storageKey: string | null,
  allKeys: readonly T[],
  defaultVisibleKeys: readonly T[] = allKeys,
  defaultsMigration?: { version: number; hiddenKeys: readonly T[]; shownKeys?: readonly T[] },
) => {
  const readInitial = (): StoredState<T> => {
    try {
      const raw = storageKey ? localStorage.getItem(storageKey) : null;
      if (raw) {
        let parsed = JSON.parse(raw);
        // Apply changed defaults once, retaining the user's other columns and order.
        if (defaultsMigration && parsed?.defaultsVersion !== defaultsMigration.version) {
          if (Array.isArray(parsed)) parsed = { visible: parsed, order: [...allKeys] };
          if (isStoredState<T>(parsed)) {
            parsed.visible = parsed.visible.filter((key: T) => !defaultsMigration.hiddenKeys.includes(key));
            parsed.visible = Array.from(new Set([...parsed.visible, ...(defaultsMigration.shownKeys || [])]));
          }
        }

        if (isStoredState<T>(parsed)) {
          const validVisible = parsed.visible.filter((key) => allKeys.includes(key));
          const validOrder = parsed.order.filter((key) => allKeys.includes(key));
          const missingFromOrder = allKeys.filter((key) => !validOrder.includes(key));

          return {
            visible: validVisible.length > 0 ? validVisible : [...defaultVisibleKeys],
            order: [...validOrder, ...missingFromOrder],
          };
        }

        // পুরনো ফরম্যাট — শুধু দৃশ্যমান key-এর একটা অ্যারে (ক্রম ছাড়া)
        if (Array.isArray(parsed)) {
          const validSaved = (parsed as T[]).filter((key) => allKeys.includes(key));
          return {
            visible: validSaved.length > 0 ? validSaved : [...defaultVisibleKeys],
            order: [...allKeys],
          };
        }
      }
    } catch {
      // corrupted storage — ডিফল্ট ব্যবহার হবে
    }

    return { visible: [...defaultVisibleKeys], order: [...allKeys] };
  };

  const [state, setState] = useState<StoredState<T>>(readInitial);

  const [loadedKey, setLoadedKey] = useState(storageKey);
  if (loadedKey !== storageKey) {
    setLoadedKey(storageKey);
    setState(readInitial());
  }

  useEffect(() => {
    if (storageKey) localStorage.setItem(storageKey, JSON.stringify({ ...state, defaultsVersion: defaultsMigration?.version }));
  }, [storageKey, state, defaultsMigration?.version]);

  const visible = useMemo(() => new Set(state.visible), [state.visible]);

  const toggle = useCallback((key: T) => {
    setState((prev) => ({
      ...prev,
      visible: prev.visible.includes(key)
        ? prev.visible.filter((k) => k !== key)
        : [...prev.visible, key],
    }));
  }, []);

  const reset = useCallback(() => {
    setState({ visible: [...defaultVisibleKeys], order: [...allKeys] });
  }, [defaultVisibleKeys, allKeys]);

  const isVisible = useCallback((key: T) => visible.has(key), [visible]);

  // কলামটিকে ক্রমের মধ্যে একধাপ আগে (-1) বা পরে (+1) সরায় — সীমানার বাইরে
  // গেলে কিছু করে না।
  const move = useCallback((key: T, direction: -1 | 1) => {
    setState((prev) => {
      const index = prev.order.indexOf(key);
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= prev.order.length) return prev;

      const nextOrder = [...prev.order];
      [nextOrder[index], nextOrder[targetIndex]] = [nextOrder[targetIndex], nextOrder[index]];
      return { ...prev, order: nextOrder };
    });
  }, []);

  return { visible, order: state.order, toggle, reset, isVisible, move };
};
