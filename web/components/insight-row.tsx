import { CircleAlert, CircleCheck, Eye } from "lucide-react";
import type { Insight } from "@/lib/data";

const TONES = {
  alert: { icon: CircleAlert, color: "var(--color-bad)", word: "Needs attention" },
  watch: { icon: Eye, color: "var(--color-warn)", word: "Room to improve" },
  good: { icon: CircleCheck, color: "var(--color-good)", word: "Going well" },
};

export function InsightRow({ insight }: { insight: Insight }) {
  const { icon: Icon, color, word } = TONES[insight.tone];
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <Icon size={18} className="mt-0.5 shrink-0" style={{ color }} aria-label={word} />
      <div className="min-w-0">
        <div className="font-medium">{insight.title}</div>
        <p className="mt-0.5 text-sm text-sub">{insight.detail}</p>
        {insight.action && <p className="mt-1 text-sm">{insight.action}</p>}
      </div>
    </li>
  );
}
