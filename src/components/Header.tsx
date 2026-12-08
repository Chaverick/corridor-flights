"use client";

import React from "react";
import type { SerpApiAccountInfo } from "@/lib/types";
import { IconCommentPin, IconKey, IconMoon, IconSun } from "./Icons";

interface HeaderProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  account: SerpApiAccountInfo | null;
  monthlyLimit: number;
  onOpenQuotaModal: () => void;
  feedbackMode: boolean;
  openFeedbackCount: number;
  onToggleFeedbackMode: () => void;
}

export function Header({
  theme,
  onToggleTheme,
  account,
  monthlyLimit,
  onOpenQuotaModal,
  feedbackMode,
  openFeedbackCount,
  onToggleFeedbackMode,
}: HeaderProps) {
  const quotaLabel = account
    ? `Live · ${account.totalSearchesLeft} / ${account.searchesPerMonth} left`
    : `Live · ${monthlyLimit} cap`;

  return (
    <header className="top-header" data-feedback-region="Header">
      <div className="top-header-inner">
        <div className="brand-group">
          <span className="brand-mark" aria-hidden="true">
            <span className="brand-dot" />
          </span>
          <span className="brand-name">Corridor</span>
          <span className="brand-tagline">Country-to-city live Google Flights</span>
        </div>

        <div className="header-controls">
          <button
            type="button"
            id="toggle-feedback-mode-btn"
            data-feedback-ui="true"
            className={`feedback-header-btn ${feedbackMode ? "feedback-header-btn--active" : ""}`}
            onClick={onToggleFeedbackMode}
            title="Click anywhere on the page to leave a pinned comment"
            aria-pressed={feedbackMode}
          >
            <IconCommentPin size={13} />
            <span>{feedbackMode ? "Exit feedback" : "Feedback"}</span>
            {openFeedbackCount > 0 && !feedbackMode && (
              <span className="feedback-count-badge tabular">{openFeedbackCount}</span>
            )}
          </button>

          <button
            type="button"
            id="open-api-settings-btn"
            className="status-pill status-pill--clickable status-pill--sage tabular"
            onClick={onOpenQuotaModal}
            title="Live SerpApi quota & optional personal API key settings"
          >
            <IconKey size={13} />
            <span>{quotaLabel}</span>
          </button>

          <button
            type="button"
            id="theme-toggle-btn"
            className="theme-btn"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? <IconSun size={14} /> : <IconMoon size={14} />}
            <span>{theme === "dark" ? "Paper" : "Dark"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
