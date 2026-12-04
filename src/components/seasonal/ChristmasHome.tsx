import { useNavigate } from "react-router-dom";
import type { ReactNode } from "react";

export function ChristmasBanner() {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate("/book?christmas=1")}
      className="festive-banner relative w-full overflow-hidden text-festive-snow font-heading text-sm sm:text-lg py-3 px-4 text-center hover:brightness-110 transition-all"
    >
      <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-2xl hidden sm:inline animate-bounce">🎄</span>
      <span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 text-2xl hidden sm:inline animate-bounce">🎁</span>
      🎄 Christmas &amp; New Year Special is here — just +£10 ❄️{" "}
      <span className="underline ml-1 font-body font-bold">Book your treat →</span>
    </button>
  );
}

/** Layers falling snow and festive touches over the untouched original hero. */
export function ChristmasHeroWrap({ children }: { children: ReactNode }) {
  const flakes = [
    ["4%", "text-xl", "0s", "9s"], ["12%", "text-3xl", "2.5s", "12s"], ["21%", "text-lg", "5s", "8s"],
    ["30%", "text-2xl", "1.2s", "11s"], ["41%", "text-xl", "6.5s", "10s"], ["52%", "text-3xl", "3.4s", "13s"],
    ["63%", "text-lg", "0.8s", "9s"], ["72%", "text-2xl", "4.6s", "12s"], ["83%", "text-xl", "2s", "10s"],
    ["93%", "text-3xl", "7s", "11s"],
  ];
  const corners = [
    ["🎄", "bottom-[6%] left-[3%] text-6xl", "0.3s"],
    ["🎁", "bottom-[6%] right-[5%] text-5xl", "1.5s"],
    ["⭐", "top-[10%] right-[8%] text-4xl", "0.8s"],
    ["🔔", "top-[12%] left-[6%] text-4xl", "1.9s"],
  ];
  return (
    <div className="relative overflow-hidden">
      {children}
      <div aria-hidden className="festive-hero-tint pointer-events-none absolute inset-0 z-10" />
      {flakes.map(([left, size, delay, duration], i) => (
        <span
          key={i}
          aria-hidden
          className={`festive-snowflake pointer-events-none absolute top-0 z-10 select-none text-festive-snow ${size}`}
          style={{ left, animationDelay: delay, animationDuration: duration }}
        >
          ❄
        </span>
      ))}
      {corners.map(([e, pos, delay], i) => (
        <span
          key={i}
          aria-hidden
          className={`festive-sway pointer-events-none absolute z-10 select-none drop-shadow-lg ${pos}`}
          style={{ animationDelay: delay }}
        >
          {e}
        </span>
      ))}
    </div>
  );
}

export function ChristmasSpotlight() {
  const navigate = useNavigate();
  const items = [
    ["🧴", "Bath with Christmas scented shampoo"],
    ["🌸", "Christmas scented perfume"],
    ["🧣", "Christmas bandana to take home"],
    ["📸", "A Christmas picture of your pup"],
  ];
  return (
    <section className="px-4 sm:px-6 pt-10">
      <div className="festive-card relative max-w-4xl mx-auto overflow-hidden text-festive-snow p-6 sm:p-10 rounded-[28px]">
        <span aria-hidden className="absolute -top-3 -right-1 text-7xl sm:text-8xl opacity-20 select-none">❄️</span>
        <span aria-hidden className="absolute -bottom-5 -left-2 text-7xl opacity-20 select-none">🎄</span>
        <p className="font-body text-xs uppercase tracking-[0.25em] text-festive-gold mb-2">🎄 Seasonal treat · Christmas &amp; New Year</p>
        <h2 className="font-heading text-2xl sm:text-4xl mb-2">The Christmas &amp; New Year Special</h2>
        <p className="font-body text-sm sm:text-base opacity-90 mb-5">
          Add it to a Full Groom, Bath &amp; Brush or Puppy Special for just <strong className="text-festive-gold">+£10</strong>.
        </p>
        <ul className="grid sm:grid-cols-2 gap-2 mb-6 font-body text-sm">
          {items.map(([icon, label]) => (
            <li key={label} className="flex items-center gap-2"><span>{icon}</span>{label}</li>
          ))}
        </ul>
        <button
          onClick={() => navigate("/book?christmas=1")}
          className="font-heading text-lg bg-festive-red text-festive-snow px-8 py-3 rounded-[30px] hover:brightness-110 active:scale-[0.97] transition-all"
        >
          🎄 Book Christmas Treat
        </button>
      </div>
    </section>
  );
}
