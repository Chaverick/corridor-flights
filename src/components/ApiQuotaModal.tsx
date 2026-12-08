"use client";

import React from "react";
import type { LiveFlightSnapshot } from "@/lib/types";
import { IconClose, IconExternal, IconKey } from "./Icons";

export const REFRESH_WORKFLOW_URL =
  "https://github.com/Chaverick/corridor-flights/actions/workflows/refresh-flights.yml";

interface ApiQuotaModalProps {
  snapshot: LiveFlightSnapshot | null;
  onClose: () => void;
}

export function ApiQuotaModal({ snapshot, onClose }: ApiQuotaModalProps) {
  const account = snapshot?.account;
  const updatedText = snapshot?.updatedAt
    ? new Date(snapshot.updatedAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

  const indiaDates = snapshot?.corridors.india_to_nyc?.searchedDates ?? [];
  const nycDates = snapshot?.corridors.nyc_to_india?.searchedDates ?? [];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-sheet"
        style={{ maxWidth: 540 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2
            id="api-modal-title"
            className="modal-title"
            style={{ display: "flex", alignItems: "center", gap: 8 }}
          >
            <IconKey size={18} />
            <span>Live Google Flights &amp; SerpApi Quota</span>
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <IconClose size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="quota-summary-card">
            <div className="quota-summary-row">
              <span className="control-label">Data source</span>
              <span className="badge badge--sage">Live SerpApi · GitHub Actions</span>
            </div>

            {account && (
              <>
                <div className="quota-summary-row tabular">
                  <span>SerpApi plan ({account.planName})</span>
                  <strong>
                    {account.thisMonthUsage} / {account.searchesPerMonth} used
                  </strong>
                </div>
                <div className="quota-summary-row tabular">
                  <span>Remaining this month</span>
                  <strong style={{ color: "var(--sage)" }}>
                    {account.totalSearchesLeft} searches left
                  </strong>
                </div>
              </>
            )}

            <div className="quota-summary-row tabular">
              <span>Last live sync</span>
              <strong>{updatedText}</strong>
            </div>

            <div className="quota-summary-row tabular">
              <span>Loaded India → NYC dates</span>
              <strong>{indiaDates.length > 0 ? indiaDates.join(", ") : "—"}</strong>
            </div>

            <div className="quota-summary-row tabular">
              <span>Loaded NYC → India dates</span>
              <strong>{nycDates.length > 0 ? nycDates.join(", ") : "—"}</strong>
            </div>
          </div>

          <p className="form-help" style={{ fontSize: 13, lineHeight: 1.55 }}>
            Your <code>SERPAPI_API_KEY</code> is stored strictly as an encrypted GitHub
            Actions secret (never exposed in the browser). Live fares refresh automatically
            every 3 days (~60 calls/month out of 250), and filtering, sorting, hub toggles,
            and currency conversion on your phone cost <strong>0 API calls</strong>.
          </p>

          <p className="form-help" style={{ fontSize: 13, lineHeight: 1.55 }}>
            Want to fetch live Google Flights fares for <strong>specific custom dates</strong>{" "}
            (up to 5 dates at once, one-way or round-trip)? Trigger a live refresh directly
            from GitHub Actions — GitHub Pages updates automatically in ~45 seconds:
          </p>

          <div>
            <a
              href={REFRESH_WORKFLOW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
              style={{ textDecoration: "none" }}
            >
              <span>Fetch custom dates on GitHub Actions</span>
              <IconExternal size={13} />
            </a>
          </div>
        </div>

        <div className="modal-footer">
          <span className="form-help">Hosted on GitHub Pages · 0 external accounts</span>
          <button type="button" className="btn btn-subtle btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
