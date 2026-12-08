"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  FeedbackAnchor,
  FeedbackCategory,
  FeedbackPin,
  FeedbackSearchContext,
} from "@/lib/types";
import {
  IconCheck,
  IconClose,
  IconCommentPin,
  IconList,
  IconTarget,
  IconTrash,
} from "./Icons";

const AUTHOR_STORAGE_KEY = "corridor:feedback-author:v1";

interface FeedbackOverlayProps {
  apiBase: string;
  active: boolean;
  onExit: () => void;
  pins: FeedbackPin[];
  loadingPins: boolean;
  onPinsChange: (pins: FeedbackPin[]) => void;
  searchContext: FeedbackSearchContext;
  theme: "light" | "dark";
}

interface HighlightBox {
  top: number;
  left: number;
  width: number;
  height: number;
  label: string;
}

interface DraftPin {
  anchor: FeedbackAnchor;
  pinX: number;
  pinY: number;
  highlightRect?: { top: number; left: number; width: number; height: number };
}

interface PositionedPin {
  pin: FeedbackPin;
  indexNumber: number;
  x: number;
  y: number;
  inViewport: boolean;
}

const CATEGORIES: Array<{ id: FeedbackCategory; label: string }> = [
  { id: "idea", label: "Idea" },
  { id: "bug", label: "Bug" },
  { id: "route", label: "Route / Hub" },
  { id: "ux", label: "Design / UX" },
];

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  idea: "Idea",
  bug: "Bug",
  route: "Route / Hub",
  ux: "Design / UX",
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function resolveTargetElement(raw: HTMLElement): HTMLElement {
  // Prefer the closest semantic feedback region or meaningful interactive control
  const interactive = raw.closest(
    "button, a, select, input, .flight-card, .city-group-card, .composer-hub-box, .composer-presets-bar, .composer-dates-row, .composer-inline-controls, .metrics-strip, .client-filter-bar, [data-feedback-region]"
  ) as HTMLElement | null;

  if (interactive) {
    // Avoid picking tiny icons/spans inside buttons; use the button or container
    const rect = interactive.getBoundingClientRect();
    if (rect.width >= 20 && rect.height >= 20) return interactive;
  }

  let cur: HTMLElement | null = raw;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const rect = cur.getBoundingClientRect();
    if (rect.width >= 28 && rect.height >= 24 && rect.width <= window.innerWidth * 0.98) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return raw;
}

function escapeCssIdent(str: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(str);
  }
  return str.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
}

function buildStableSelector(el: HTMLElement): string {
  if (el.id) {
    return `#${escapeCssIdent(el.id)}`;
  }
  const regionAttr = el.getAttribute("data-feedback-region");
  if (regionAttr) {
    const sel = `[data-feedback-region="${regionAttr.replace(/"/g, '\\"')}"]`;
    if (document.querySelectorAll(sel).length === 1) {
      return sel;
    }
  }

  // Build concise path up to an element with id or data-feedback-region or body
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let depth = 0;
  while (cur && cur !== document.body && depth < 5) {
    if (cur.id) {
      parts.unshift(`#${escapeCssIdent(cur.id)}`);
      break;
    }
    const rAttr = cur.getAttribute("data-feedback-region");
    if (rAttr) {
      const candidate = `[data-feedback-region="${rAttr.replace(/"/g, '\\"')}"]`;
      if (document.querySelectorAll(candidate).length === 1) {
        parts.unshift(candidate);
        break;
      }
    }

    const tag = cur.tagName.toLowerCase();
    const parent: HTMLElement | null = cur.parentElement;
    if (parent) {
      const sameTagSiblings = Array.from(parent.children).filter(
        (c) => c.tagName === cur!.tagName
      );
      if (sameTagSiblings.length > 1) {
        const idx = sameTagSiblings.indexOf(cur) + 1;
        parts.unshift(`${tag}:nth-of-type(${idx})`);
      } else {
        parts.unshift(tag);
      }
    } else {
      parts.unshift(tag);
    }
    cur = parent;
    depth += 1;
  }
  return parts.join(" > ");
}

function extractSnippet(el: HTMLElement): string {
  const aria = el.getAttribute("aria-label") || el.getAttribute("title");
  const text = (aria || el.innerText || el.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 90);
}

function describeElement(el: HTMLElement): string {
  const ownRegion = el.getAttribute("data-feedback-region");
  const parentRegion = el
    .closest("[data-feedback-region]")
    ?.getAttribute("data-feedback-region");

  if (ownRegion) return ownRegion;

  const snippet = extractSnippet(el);
  if (parentRegion) {
    if (
      snippet &&
      snippet.length <= 42 &&
      !parentRegion.toLowerCase().includes(snippet.toLowerCase())
    ) {
      return `${parentRegion} · ${snippet}`;
    }
    return parentRegion;
  }

  if (el.closest("header")) return "Header";
  if (el.closest("footer")) return "Footer";
  if (snippet) return snippet.slice(0, 48);
  return el.tagName.toLowerCase();
}

function computePopoverStyle(pinX: number, pinY: number): React.CSSProperties {
  if (typeof window === "undefined") return {};
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw < 640) {
    // Handled via mobile bottom-sheet CSS class
    return {};
  }
  const cardW = 344;
  const cardH = 340;
  let left = pinX + 20;
  if (left + cardW > vw - 16) {
    left = pinX - cardW - 20;
  }
  left = clamp(left, 16, vw - cardW - 16);
  const top = clamp(pinY - 36, 70, vh - cardH - 84);
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
}

export function FeedbackOverlay({
  apiBase,
  active,
  onExit,
  pins,
  loadingPins,
  onPinsChange,
  searchContext,
  theme,
}: FeedbackOverlayProps) {
  const [showPinsOnPage, setShowPinsOnPage] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerFilter, setDrawerFilter] = useState<"open" | "resolved">("open");
  const [hoverBox, setHoverBox] = useState<HighlightBox | null>(null);
  const [draftPin, setDraftPin] = useState<DraftPin | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [flashRect, setFlashRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const [commentText, setCommentText] = useState<string>("");
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [authorName, setAuthorName] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(AUTHOR_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [positionedPins, setPositionedPins] = useState<PositionedPin[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isPicking = active && !draftPin && !drawerOpen && !selectedPinId;

  const openPins = useMemo(() => pins.filter((p) => p.status === "open"), [pins]);
  const resolvedPins = useMemo(() => pins.filter((p) => p.status === "resolved"), [pins]);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) ?? null,
    [pins, selectedPinId]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Recompute on-page pin screen positions
  const recomputePositions = useCallback(() => {
    if (!active || !showPinsOnPage) {
      setPositionedPins([]);
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const visibleList = pins.filter((p) => p.status === "open" || p.id === selectedPinId);
    const out: PositionedPin[] = [];

    visibleList.forEach((pin, idx) => {
      let x = 0;
      let y = 0;
      let matched = false;

      if (pin.anchor.type === "element" && pin.anchor.selector) {
        try {
          const el = document.querySelector(pin.anchor.selector) as HTMLElement | null;
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              x = rect.left + rect.width * (pin.anchor.relX ?? 0.5);
              y = rect.top + rect.height * (pin.anchor.relY ?? 0.5);
              matched = true;
            }
          }
        } catch {
          matched = false;
        }
      } else if (pin.anchor.type === "page") {
        x = (pin.anchor.docXPercent / 100) * vw;
        y = pin.anchor.docY - window.scrollY;
        matched = true;
      }

      if (matched) {
        const inViewport = x >= -24 && x <= vw + 24 && y >= 48 && y <= vh - 24;
        out.push({
          pin,
          indexNumber: idx + 1,
          x: clamp(x, 18, vw - 18),
          y,
          inViewport,
        });
      }
    });

    setPositionedPins(out);
  }, [active, showPinsOnPage, pins, selectedPinId]);

  useEffect(() => {
    if (!active) return;
    let raf = requestAnimationFrame(recomputePositions);
    const handleUpdate = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(recomputePositions);
    };
    window.addEventListener("scroll", handleUpdate, { passive: true });
    window.addEventListener("resize", handleUpdate, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", handleUpdate);
      window.removeEventListener("resize", handleUpdate);
    };
  }, [active, recomputePositions]);

  // Body cursor state while actively picking an element
  useEffect(() => {
    if (isPicking) {
      document.body.setAttribute("data-feedback-picking", "true");
    } else {
      document.body.removeAttribute("data-feedback-picking");
    }
    return () => {
      document.body.removeAttribute("data-feedback-picking");
    };
  }, [isPicking]);

  // Hover highlight + capture-phase click interception while picking
  useEffect(() => {
    if (!isPicking) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-feedback-ui="true"]')) {
        setHoverBox(null);
        return;
      }
      const el = resolveTargetElement(target);
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        setHoverBox(null);
        return;
      }
      setHoverBox({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        label: describeElement(el),
      });
    };

    const handleClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-feedback-ui="true"]')) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const el = resolveTargetElement(target);
      const rect = el.getBoundingClientRect();
      const relX =
        rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0.04, 0.96) : 0.5;
      const relY =
        rect.height > 0 ? clamp((e.clientY - rect.top) / rect.height, 0.06, 0.94) : 0.5;
      const docWidth = Math.max(1, document.documentElement.scrollWidth);
      const docXPercent = clamp((e.pageX / docWidth) * 100, 2, 98);

      const anchor: FeedbackAnchor = {
        type: "element",
        selector: buildStableSelector(el),
        regionLabel: describeElement(el),
        elementSnippet: extractSnippet(el) || undefined,
        relX: Number(relX.toFixed(3)),
        relY: Number(relY.toFixed(3)),
        docXPercent: Number(docXPercent.toFixed(2)),
        docY: Math.max(0, Math.round(e.pageY)),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      };

      setHoverBox(null);
      setActionError(null);
      setDraftPin({
        anchor,
        pinX: e.clientX,
        pinY: e.clientY,
        highlightRect: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
      });

      if (window.innerWidth >= 640) {
        window.setTimeout(() => textareaRef.current?.focus(), 40);
      }
    };

    document.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("click", handleClickCapture, { capture: true });

    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("click", handleClickCapture, { capture: true });
    };
  }, [isPicking]);

  // Escape key closes step-by-step
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (draftPin) {
        setDraftPin(null);
        setCommentText("");
        setActionError(null);
      } else if (selectedPinId) {
        setSelectedPinId(null);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else {
        onExit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, draftPin, selectedPinId, drawerOpen, onExit]);

  const handleOpenGeneralFeedback = () => {
    setHoverBox(null);
    setSelectedPinId(null);
    setDrawerOpen(false);
    setActionError(null);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setDraftPin({
      anchor: {
        type: "page",
        regionLabel: "General page feedback",
        docXPercent: 50,
        docY: Math.round(window.scrollY + Math.min(240, vh * 0.3)),
        viewportWidth: vw,
        viewportHeight: vh,
      },
      pinX: Math.round(vw / 2),
      pinY: Math.round(Math.min(220, vh * 0.28)),
    });
    if (vw >= 640) {
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draftPin) return;
    const trimmed = commentText.trim();
    if (!trimmed) {
      setActionError("Please write a short note before posting.");
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const cleanAuthor = authorName.trim();
      if (cleanAuthor) {
        try {
          window.localStorage.setItem(AUTHOR_STORAGE_KEY, cleanAuthor);
        } catch {
          // ignore storage failure
        }
      }

      const res = await fetch(`${apiBase}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author: cleanAuthor || "Anonymous",
          category,
          comment: trimmed,
          anchor: draftPin.anchor,
          searchContext,
          pageUrl: window.location.pathname + window.location.search,
          theme,
        }),
      });

      const data = (await res.json()) as { ok?: boolean; pin?: FeedbackPin; error?: string };
      if (!res.ok || !data.pin) {
        throw new Error(data.error || "Could not save feedback. Please try again.");
      }

      onPinsChange([data.pin, ...pins]);
      setDraftPin(null);
      setCommentText("");
      setShowPinsOnPage(true);
      setSelectedPinId(data.pin.id);
      showToast("Feedback pinned to page");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save feedback.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleResolve = async (pin: FeedbackPin) => {
    const nextStatus = pin.status === "open" ? "resolved" : "open";
    try {
      const res = await fetch(`${apiBase}/api/feedback`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pin.id, status: nextStatus }),
      });
      const data = (await res.json()) as { ok?: boolean; pin?: FeedbackPin };
      if (!res.ok || !data.pin) return;
      onPinsChange(pins.map((p) => (p.id === pin.id ? data.pin! : p)));
      if (nextStatus === "resolved" && selectedPinId === pin.id) {
        setSelectedPinId(null);
      }
      showToast(nextStatus === "resolved" ? "Marked resolved" : "Reopened comment");
    } catch {
      showToast("Could not update status");
    }
  };

  const handleDeletePin = async (pinId: string) => {
    try {
      const res = await fetch(`${apiBase}/api/feedback?id=${encodeURIComponent(pinId)}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      onPinsChange(pins.filter((p) => p.id !== pinId));
      if (selectedPinId === pinId) setSelectedPinId(null);
      showToast("Comment removed");
    } catch {
      showToast("Could not delete comment");
    }
  };

  const handleLocatePin = (pin: FeedbackPin) => {
    setDrawerOpen(false);
    setDraftPin(null);
    setShowPinsOnPage(true);

    if (pin.anchor.type === "element" && pin.anchor.selector) {
      try {
        const el = document.querySelector(pin.anchor.selector) as HTMLElement | null;
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          window.setTimeout(() => {
            const rect = el.getBoundingClientRect();
            setFlashRect({
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            });
            setSelectedPinId(pin.id);
            recomputePositions();
            window.setTimeout(() => setFlashRect(null), 1600);
          }, 360);
          return;
        }
      } catch {
        // fallback below
      }
    }

    if (pin.anchor.type === "page") {
      window.scrollTo({
        top: Math.max(0, pin.anchor.docY - 180),
        behavior: "smooth",
      });
      window.setTimeout(() => {
        setSelectedPinId(pin.id);
        recomputePositions();
      }, 360);
      return;
    }

    // Target element isn't currently mounted (e.g. a flight card from another search)
    setSelectedPinId(pin.id);
    showToast("Element isn't on screen right now — showing saved comment");
  };

  if (!active) return null;

  const selectedPositioned = positionedPins.find((p) => p.pin.id === selectedPinId);
  const viewerPopoverStyle = selectedPositioned
    ? computePopoverStyle(selectedPositioned.x, selectedPositioned.y)
    : computePopoverStyle(
        typeof window !== "undefined" ? window.innerWidth / 2 : 500,
        140
      );

  const drawerList = drawerFilter === "open" ? openPins : resolvedPins;

  return (
    <>
      {/* Live hover outline when choosing a spot on the screen */}
      {isPicking && hoverBox && (
        <div
          className="feedback-hover-outline"
          style={{
            top: `${hoverBox.top}px`,
            left: `${hoverBox.left}px`,
            width: `${hoverBox.width}px`,
            height: `${hoverBox.height}px`,
          }}
          aria-hidden="true"
        >
          <span className="feedback-hover-tag">{hoverBox.label}</span>
        </div>
      )}

      {/* Element highlight while composing a comment or locating a pin */}
      {(draftPin?.highlightRect || flashRect) && (
        <div
          className="feedback-selected-outline"
          style={{
            top: `${(draftPin?.highlightRect ?? flashRect)!.top}px`,
            left: `${(draftPin?.highlightRect ?? flashRect)!.left}px`,
            width: `${(draftPin?.highlightRect ?? flashRect)!.width}px`,
            height: `${(draftPin?.highlightRect ?? flashRect)!.height}px`,
          }}
          aria-hidden="true"
        />
      )}

      {/* Existing pins rendered directly on the page */}
      {showPinsOnPage &&
        positionedPins.map(({ pin, indexNumber, x, y, inViewport }) => {
          if (!inViewport) return null;
          const isSelected = pin.id === selectedPinId;
          return (
            <button
              key={pin.id}
              type="button"
              data-feedback-ui="true"
              className={`feedback-pin-marker ${
                pin.status === "resolved" ? "feedback-pin-marker--resolved" : ""
              } ${isSelected ? "feedback-pin-marker--active" : ""}`}
              style={{ left: `${x}px`, top: `${y}px` }}
              onClick={() => {
                setDraftPin(null);
                setDrawerOpen(false);
                setSelectedPinId(isSelected ? null : pin.id);
              }}
              title={`${pin.author}: ${pin.comment}`}
              aria-label={`View comment ${indexNumber} by ${pin.author}`}
            >
              <span className="tabular">{indexNumber}</span>
            </button>
          );
        })}

      {/* Dropped draft pin while typing a new comment */}
      {draftPin && (
        <div
          data-feedback-ui="true"
          className="feedback-pin-marker feedback-pin-marker--draft"
          style={{ left: `${draftPin.pinX}px`, top: `${draftPin.pinY}px` }}
          aria-hidden="true"
        >
          <span>+</span>
        </div>
      )}

      {/* Anchored New Comment Composer Popover */}
      {draftPin && (
        <div
          data-feedback-ui="true"
          role="dialog"
          aria-label="Leave pinned feedback"
          className="feedback-popover"
          style={computePopoverStyle(draftPin.pinX, draftPin.pinY)}
        >
          <div className="feedback-popover-head">
            <div className="feedback-target-pill" title={draftPin.anchor.regionLabel}>
              <IconTarget size={12} />
              <span>{draftPin.anchor.regionLabel}</span>
            </div>
            <div className="feedback-popover-head-actions">
              <button
                type="button"
                className="feedback-link-btn"
                onClick={() => {
                  setDraftPin(null);
                  setActionError(null);
                }}
              >
                Repick spot
              </button>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Cancel comment"
                onClick={() => {
                  setDraftPin(null);
                  setCommentText("");
                  setActionError(null);
                }}
              >
                <IconClose size={14} />
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="feedback-form">
            <div className="feedback-cat-row" role="group" aria-label="Feedback category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`feedback-cat-chip ${
                    category === cat.id ? "feedback-cat-chip--on" : ""
                  }`}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <textarea
              ref={textareaRef}
              id="feedback-comment-input"
              className="feedback-textarea"
              rows={3}
              maxLength={2000}
              placeholder="What caught your eye here? Bug, missing airport, pricing quirk, or idea…"
              value={commentText}
              onChange={(e) => {
                setCommentText(e.target.value);
                if (actionError) setActionError(null);
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
            />

            <div className="feedback-author-row">
              <input
                type="text"
                id="feedback-author-input"
                className="feedback-author-input"
                maxLength={60}
                placeholder="Your name (optional)"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
              />
            </div>

            {searchContext.route && (
              <p className="feedback-context-note">
                Attaches current search: {searchContext.route}
                {searchContext.date ? ` · ${searchContext.date}` : ""}
              </p>
            )}

            {actionError && <p className="feedback-error-text">{actionError}</p>}

            <div className="feedback-form-actions">
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => {
                  setDraftPin(null);
                  setCommentText("");
                  setActionError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                id="feedback-submit-btn"
                className="btn btn-primary btn-sm"
                disabled={submitting || !commentText.trim()}
              >
                {submitting ? "Posting…" : "Post comment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Viewing an existing pin's comment popover */}
      {selectedPin && !draftPin && (
        <div
          data-feedback-ui="true"
          role="dialog"
          aria-label="Pinned feedback comment"
          className="feedback-popover feedback-popover--viewer"
          style={viewerPopoverStyle}
        >
          <div className="feedback-popover-head">
            <div className="feedback-target-pill" title={selectedPin.anchor.regionLabel}>
              <IconCommentPin size={12} />
              <span>{selectedPin.anchor.regionLabel}</span>
            </div>
            <button
              type="button"
              className="modal-close-btn"
              aria-label="Close comment"
              onClick={() => setSelectedPinId(null)}
            >
              <IconClose size={14} />
            </button>
          </div>

          <div className="feedback-viewer-meta">
            <strong>{selectedPin.author}</strong>
            <span className={`feedback-cat-badge feedback-cat-badge--${selectedPin.category}`}>
              {CATEGORY_LABELS[selectedPin.category]}
            </span>
            <span className="feedback-time-text">
              {formatRelativeTime(selectedPin.createdAt)}
            </span>
          </div>

          <p className="feedback-viewer-comment">{selectedPin.comment}</p>

          {selectedPin.searchContext?.route && (
            <div className="feedback-viewer-context">
              <span>{selectedPin.searchContext.route}</span>
              {selectedPin.searchContext.date && (
                <span> · {selectedPin.searchContext.date}</span>
              )}
              {selectedPin.searchContext.stops && (
                <span> · {selectedPin.searchContext.stops}</span>
              )}
            </div>
          )}

          <div className="feedback-viewer-actions">
            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={() => void handleToggleResolve(selectedPin)}
            >
              <IconCheck size={13} />
              <span>{selectedPin.status === "open" ? "Resolve" : "Reopen"}</span>
            </button>
            <button
              type="button"
              className="btn btn-subtle btn-sm feedback-delete-btn"
              onClick={() => void handleDeletePin(selectedPin.id)}
              title="Delete comment"
            >
              <IconTrash size={13} />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* All Feedback Slide-Over Drawer */}
      {drawerOpen && (
        <div
          data-feedback-ui="true"
          className="feedback-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            data-feedback-ui="true"
            className="feedback-drawer"
            role="dialog"
            aria-label="All page feedback"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="feedback-drawer-head">
              <div>
                <h2 className="feedback-drawer-title">Page feedback</h2>
                <p className="feedback-drawer-sub">
                  Pinned comments saved across all devices
                </p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close feedback list"
                onClick={() => setDrawerOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="feedback-drawer-tabs">
              <button
                type="button"
                className={`segmented-btn ${drawerFilter === "open" ? "segmented-btn--on" : ""}`}
                onClick={() => setDrawerFilter("open")}
              >
                Open ({openPins.length})
              </button>
              <button
                type="button"
                className={`segmented-btn ${
                  drawerFilter === "resolved" ? "segmented-btn--on" : ""
                }`}
                onClick={() => setDrawerFilter("resolved")}
              >
                Resolved ({resolvedPins.length})
              </button>
            </div>

            <div className="feedback-drawer-list">
              {loadingPins ? (
                <p className="feedback-drawer-empty">Loading feedback…</p>
              ) : drawerList.length === 0 ? (
                <div className="feedback-drawer-empty">
                  <p>
                    {drawerFilter === "open"
                      ? "No open comments yet. Close this drawer and click anywhere on the page to drop a pin."
                      : "No resolved comments yet."}
                  </p>
                  {drawerFilter === "open" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setDrawerOpen(false)}
                    >
                      Pin a spot on the page
                    </button>
                  )}
                </div>
              ) : (
                drawerList.map((pin) => (
                  <article key={pin.id} className="feedback-list-card">
                    <div className="feedback-list-card-top">
                      <button
                        type="button"
                        className="feedback-target-pill feedback-target-pill--btn"
                        onClick={() => handleLocatePin(pin)}
                        title="Jump to pinned spot on page"
                      >
                        <IconTarget size={11} />
                        <span>{pin.anchor.regionLabel}</span>
                      </button>
                      <span className={`feedback-cat-badge feedback-cat-badge--${pin.category}`}>
                        {CATEGORY_LABELS[pin.category]}
                      </span>
                    </div>

                    <p className="feedback-list-comment">{pin.comment}</p>

                    {pin.searchContext?.route && (
                      <p className="feedback-list-context">
                        {pin.searchContext.route}
                        {pin.searchContext.date ? ` · ${pin.searchContext.date}` : ""}
                        {pin.searchContext.stops ? ` · ${pin.searchContext.stops}` : ""}
                      </p>
                    )}

                    <div className="feedback-list-foot">
                      <span className="feedback-list-author">
                        {pin.author} · {formatRelativeTime(pin.createdAt)}
                      </span>
                      <div className="feedback-list-actions">
                        <button
                          type="button"
                          className="feedback-link-btn"
                          onClick={() => handleLocatePin(pin)}
                        >
                          Locate
                        </button>
                        <button
                          type="button"
                          className="feedback-link-btn"
                          onClick={() => void handleToggleResolve(pin)}
                        >
                          {pin.status === "open" ? "Resolve" : "Reopen"}
                        </button>
                        <button
                          type="button"
                          className="feedback-link-btn feedback-link-btn--danger"
                          onClick={() => void handleDeletePin(pin.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Bottom Floating Pin-Mode Toolbar */}
      <div
        data-feedback-ui="true"
        className="feedback-dock"
        role="region"
        aria-label="Feedback mode controls"
      >
        <div className="feedback-dock-status">
          <span
            className={`feedback-dock-dot ${isPicking ? "feedback-dock-dot--pulse" : ""}`}
            aria-hidden="true"
          />
          <span className="feedback-dock-hint">
            {draftPin
              ? "Write your comment"
              : "Click any part of the screen to pin a comment"}
          </span>
        </div>

        <div className="feedback-dock-actions">
          <button
            type="button"
            id="feedback-general-btn"
            className="feedback-dock-btn"
            onClick={handleOpenGeneralFeedback}
          >
            General note
          </button>

          <button
            type="button"
            id="feedback-toggle-pins-btn"
            className={`feedback-dock-btn ${showPinsOnPage ? "feedback-dock-btn--on" : ""}`}
            onClick={() => setShowPinsOnPage((v) => !v)}
            title="Show or hide existing comment pins on the page"
          >
            Pins ({openPins.length})
          </button>

          <button
            type="button"
            id="feedback-list-btn"
            className={`feedback-dock-btn ${drawerOpen ? "feedback-dock-btn--on" : ""}`}
            onClick={() => {
              setDraftPin(null);
              setSelectedPinId(null);
              setDrawerOpen((v) => !v);
            }}
          >
            <IconList size={13} />
            <span>All ({pins.length})</span>
          </button>

          <button
            type="button"
            id="feedback-exit-btn"
            className="feedback-dock-done"
            onClick={() => {
              setDraftPin(null);
              setSelectedPinId(null);
              setDrawerOpen(false);
              onExit();
            }}
          >
            Done
          </button>
        </div>
      </div>

      {/* Confirmation toast */}
      {toast && (
        <div data-feedback-ui="true" className="feedback-toast" role="status">
          <IconCheck size={13} />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}
