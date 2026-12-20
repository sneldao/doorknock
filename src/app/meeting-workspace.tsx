"use client";

// Thin React mount for the shared meeting workspace — the same ES module the
// Anna bundle runs, backed by this browser profile's localStorage.

import { useEffect, useRef } from "react";
import { mountWorkspace } from "../../anna/bundle/workspace.js";
import { browserMeetingStore } from "../../anna/bundle/meeting-store.js";
import "../../anna/bundle/workspace.css";

export type ResearchRequest = { subject: string; meetingAt: string; kind: string };
export type WorkspaceHandle = {
  prefill(seed: Record<string, unknown>): void;
  importBrief(payload: {
    briefing: {
      keyDevelopments?: { headline?: string; sourceUrls?: string[]; evidenceQuote?: string }[];
      openQuestions?: string[];
      livingLayout?: string[];
      tablePlan?: { left: number; right: number; question: number; tool: "scope" | "budget" | "blocker" };
    };
    sources: string[];
    subject?: string;
    meetingAt?: string;
    kind?: string;
  }): number;
  current(): { subject?: string } | null;
  applyLiving(snapshot: unknown): boolean;
  saveLiving(): Promise<boolean>;
};

export function MeetingWorkspace({
  onResearch,
  onLiving,
  handleRef,
}: {
  onResearch: (req: ResearchRequest) => void;
  onLiving: (draft: unknown, dirty: boolean) => void;
  handleRef: React.MutableRefObject<WorkspaceHandle | null>;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // keep the latest callbacks without remounting
  const researchRef = useRef(onResearch);
  const livingRef = useRef(onLiving);

  useEffect(() => {
    researchRef.current = onResearch;
    livingRef.current = onLiving;
  }, [onResearch, onLiving]);

  useEffect(() => {
    if (!rootRef.current) return;
    const mount = mountWorkspace as (
      el: HTMLElement,
      opts: {
        store: { list(): Promise<unknown[]>; save(d: unknown): Promise<void>; remove(id: string): Promise<void> };
        storageLabel: string;
        onResearch(req: ResearchRequest): void;
        onLiving(draft: unknown, dirty: boolean): void;
      },
    ) => WorkspaceHandle & { destroy(): void };
    const handle = mount(rootRef.current, {
      store: browserMeetingStore(),
      storageLabel: "this browser profile · visible to anyone using it",
      onResearch: (req) => researchRef.current(req),
      onLiving: (draft, dirty) => livingRef.current(draft, dirty),
    });
    handleRef.current = handle;
    return () => {
      handleRef.current = null;
      handle.destroy();
    };
    // mount once per element — the workspace keeps its own state
  }, [handleRef]);

  return <div ref={rootRef} />;
}
