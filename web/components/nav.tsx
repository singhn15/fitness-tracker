"use client";

import { Activity, Dumbbell, Lightbulb, Moon, Sun, TrendingUp } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Today", icon: Sun },
  { href: "/trends", label: "Trends", icon: TrendingUp },
  { href: "/training", label: "Training", icon: Dumbbell },
  { href: "/sleep", label: "Sleep", icon: Moon },
  { href: "/activities", label: "Activities", icon: Activity },
  { href: "/insights", label: "Insights", icon: Lightbulb },
];

export function Nav() {
  const path = usePathname();
  return (
    <MotionConfig reducedMotion="user">
      <nav aria-label="Main" className="flex justify-between md:flex-col md:gap-1">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] transition-colors md:flex-none md:flex-row md:gap-3 md:px-3 md:text-sm ${active ? "text-ink" : "text-sub hover:text-ink"}`}>
              {active && (
                <motion.span layoutId="nav" className="absolute inset-0 rounded-xl bg-raised"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }} />
              )}
              <Icon size={18} aria-hidden className="relative" />
              <span className="relative">{label}</span>
            </Link>
          );
        })}
      </nav>
    </MotionConfig>
  );
}
