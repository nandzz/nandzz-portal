"use client";

import { useEffect, useRef } from "react";

// Lets a control elsewhere on the owner's profile (the Getting started
// checklist) open the existing owner tools — photo picker, Edit info, Style —
// without threading open-state through the server page. Dispatch runs
// synchronously inside the caller's click, so user activation survives (the
// avatar file picker needs it).
export type OwnerAction = "avatar" | "editInfo" | "style";

const EVENT = "nandzz:profile-owner-action";

export function requestOwnerAction(action: OwnerAction) {
  window.dispatchEvent(new CustomEvent<OwnerAction>(EVENT, { detail: action }));
}

export function useOwnerAction(action: OwnerAction, handler: () => void, enabled = true) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    const onAction = (e: Event) => {
      if ((e as CustomEvent<OwnerAction>).detail === action) handlerRef.current();
    };
    window.addEventListener(EVENT, onAction);
    return () => window.removeEventListener(EVENT, onAction);
  }, [action, enabled]);
}

// "Shared your link" has no server trace, so it's remembered per browser.
// Any owner share (top bar or checklist) marks it.
const sharedKey = (profileId: string) => `nandzz:getting-started:shared:${profileId}`;
export const dismissedKey = (profileId: string) => `nandzz:getting-started:dismissed:${profileId}`;
export const SHARED_EVENT = "nandzz:profile-shared";

export function markProfileShared(profileId: string) {
  try {
    localStorage.setItem(sharedKey(profileId), "1");
  } catch {}
  window.dispatchEvent(new Event(SHARED_EVENT));
}

export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function readProfileShared(profileId: string): boolean {
  return readFlag(sharedKey(profileId));
}
