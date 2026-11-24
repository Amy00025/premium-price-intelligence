"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** Remembers which dataset and training run the user is working with (per browser). */
interface Workspace {
  datasetId: string | null;
  runId: string | null;
  setDatasetId: (id: string | null) => void;
  setRunId: (id: string | null) => void;
  ready: boolean;
}

const Ctx = createContext<Workspace | null>(null);
const KEY = "ppi.workspace.v1";

function read(): { datasetId: string | null; runId: string | null } {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* storage unavailable */
  }
  return { datasetId: null, runId: null };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ datasetId: string | null; runId: string | null }>({ datasetId: null, runId: null });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setState(read());
    setReady(true);
  }, []);

  const persist = useCallback((next: { datasetId: string | null; runId: string | null }) => {
    setState(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<Workspace>(() => ({
    ...state,
    ready,
    setDatasetId: (id) => persist({ ...state, datasetId: id }),
    setRunId: (id) => persist({ ...state, runId: id }),
  }), [state, ready, persist]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return v;
}
