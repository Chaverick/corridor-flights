"use client";

import React from "react";
import type { InsightAction, OptimalInsight } from "@/lib/insights";

interface OptimalInsightsProps {
  insights: OptimalInsight[];
  onApplyAction: (action: InsightAction) => void;
}

export function OptimalInsights({ insights, onApplyAction }: OptimalInsightsProps) {
  if (insights.length === 0) return null;

  return (
    <section
      className="insights-panel"
      aria-label="Optimal flight tradeoffs and savings"
      data-feedback-region="Optimal tradeoff insights"
    >
      <div className="insights-panel-head">
        <div className="insights-title-row">
          <span className="insights-kicker">Optimal tradeoffs</span>
          <span className="insights-sub">
            Live comparisons across stops, dates, hubs &amp; duration (0 extra calls)
          </span>
        </div>
      </div>

      <div className="insights-grid">
        {insights.map((item) => (
          <article
            key={item.id}
            className={`insight-card insight-card--${item.tone}`}
          >
            <div className="insight-card-top">
              <span className={`insight-badge insight-badge--${item.tone}`}>
                {item.badge}
              </span>
              {item.action && (
                <button
                  type="button"
                  className="insight-action-btn"
                  onClick={() => onApplyAction(item.action!)}
                >
                  {item.action.label}
                </button>
              )}
            </div>
            <h3 className="insight-headline tabular">{item.headline}</h3>
            <p className="insight-detail tabular">{item.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
