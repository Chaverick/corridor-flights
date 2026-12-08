"use client";

import React, { useState } from "react";
import type {
  MonthlyQuotaState,
  SerpApiAccountInfo,
  UserApiSettings,
} from "@/lib/types";
import { IconClose, IconExternal, IconKey } from "./Icons";

interface ApiQuotaModalProps {
  account: SerpApiAccountInfo | null;
  accountError: string | null;
  checkingAccount: boolean;
  serverMonthlyLimit: number;
  apiSettings: UserApiSettings;
  localQuota: MonthlyQuotaState;
  onSaveSettings: (next: UserApiSettings) => void;
  onCheckAccount: (overridePersonalKey?: string) => void;
  onClose: () => void;
}

export function ApiQuotaModal({
  account,
  accountError,
  checkingAccount,
  serverMonthlyLimit,
  apiSettings,
  localQuota,
  onSaveSettings,
  onCheckAccount,
  onClose,
}: ApiQuotaModalProps) {
  const [personalKey, setPersonalKey] = useState(apiSettings.personalApiKey);
  const [personalLimit, setPersonalLimit] = useState(String(apiSettings.personalMonthlyLimit));

  const usingPersonal = personalKey.trim().length > 8;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLimit = Math.max(1, Math.min(10000, Math.round(Number(personalLimit) || 250)));
    const next: UserApiSettings = {
      personalApiKey: personalKey.trim(),
      personalMonthlyLimit: parsedLimit,
    };
    onSaveSettings(next);
    onCheckAccount(next.personalApiKey);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-modal-title"
      onClick={onClose}
    >
      <form
        className="modal-sheet"
        style={{ maxWidth: 550 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSave}
      >
        <div className="modal-header">
          <h2
            id="api-modal-title"
            className="modal-title"
            style={{ display: "flex", alignItems: "center", gap: 8 }}
          >
            <IconKey size={18} />
            <span>Live SerpApi Quota &amp; Key</span>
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
              <span className="control-label">Live backend</span>
              <span className="badge badge--sage">
                {usingPersonal
                  ? "Cloudflare Worker · Personal key"
                  : "Cloudflare Worker · Shared key"}
              </span>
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
              <span>Enforced monthly cap</span>
              <strong>
                {usingPersonal
                  ? `${localQuota.callsUsed} / ${Number(personalLimit) || 250} (this browser)`
                  : `${serverMonthlyLimit} / month (server cap)`}
              </strong>
            </div>

            {accountError && (
              <div className="form-help" style={{ color: "var(--accent)" }}>
                {accountError}
              </div>
            )}

            <div style={{ marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-subtle btn-xs"
                disabled={checkingAccount}
                onClick={() => onCheckAccount(personalKey.trim())}
              >
                {checkingAccount ? "Checking…" : "Refresh live balance (0 calls)"}
              </button>
            </div>
          </div>

          <p className="form-help" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
            Your shared key is encrypted inside Cloudflare Workers and cached for 45 minutes
            at the edge (repeat or overlapping date queries cost <strong>0 calls</strong>). If
            someone else uses this link, they can optionally enter their own free SerpApi key
            below to use their own 250/month allowance.
          </p>

          <div className="form-field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <label htmlFor="personal-serpapi-key" className="form-label">
                Personal SerpApi key (optional override)
              </label>
              <a
                href="https://serpapi.com/manage-api-key"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 12,
                  color: "var(--accent)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  textDecoration: "none",
                }}
              >
                Get free key <IconExternal size={11} />
              </a>
            </div>
            <input
              id="personal-serpapi-key"
              type="password"
              autoComplete="off"
              className="field-input tabular"
              placeholder="Leave blank to use default connected key…"
              value={personalKey}
              onChange={(e) => setPersonalKey(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="personal-monthly-limit" className="form-label">
              Personal monthly call cap (when using personal key)
            </label>
            <input
              id="personal-monthly-limit"
              type="number"
              min={1}
              max={10000}
              className="field-input tabular"
              value={personalLimit}
              onChange={(e) => setPersonalLimit(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-footer">
          {personalKey.trim().length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setPersonalKey("")}
            >
              Use default key
            </button>
          ) : (
            <span className="form-help">45-min edge cache · 0 calls on repeats</span>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" id="save-api-settings-btn" className="btn btn-primary btn-sm">
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
