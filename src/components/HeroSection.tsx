import { useEffect, useRef } from "react";
import { Heart, Home, PawPrint, Phone, Star } from "lucide-react";
import heroDog from "@/assets/hero-shop.jpg";

interface HeroSectionProps {
  onBook: () => void;
}

export function HeroSection({ onBook }: HeroSectionProps) {
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const els = sectionRef.current?.querySelectorAll<HTMLElement>("[data-hero-anim]");
    if (!els) return;
    requestAnimationFrame(() => {
      els.forEach((el) => {
        el.style.opacity = "1";
        el.style.transform = "translateY(0)";
      });
    });
  }, []);

  const animStyle = (delay: string, y = "20px"): React.CSSProperties => ({
    opacity: 0,
    transform: `translateY(${y})`,
    transition: `opacity 0.6s ease ${delay}, transform 0.6s ease ${delay}`,
  });

  return (
    <section ref={sectionRef} className="relative">
      {/* Hero image */}
      <div className="relative w-full h-[45vh] sm:h-[70vh] overflow-hidden">
        <img
          src={heroDog}
          alt="Beautifully groomed dog at Fluff & Scruff studio"
          className="w-full h-full object-cover"
          style={{ objectPosition: "center top" }}
        />
        <div
          className="absolute inset-x-0 bottom-0 pointer-events-none"
          style={{
            height: "30%",
            background: "linear-gradient(to bottom, transparent, #FFFAF4)",
          }}
        />
      </div>

      {/* Content below image */}
      <div className="relative z-10 px-6 text-center pt-4 pb-4 space-y-3">
        {/* Headline */}
        <h1
          data-hero-anim
          style={animStyle("0.2s")}
          className="font-heading leading-[1.15] text-[28px] sm:text-[52px] max-w-xl mx-auto"
        >
          Where every pup leaves
          <br />
          looking their absolute best
        </h1>

        {/* Star rating — plain text */}
        <p
          data-hero-anim
          style={{ ...animStyle("0.35s", "15px"), color: "#8B6F5C" }}
          className="font-body text-[13px]"
        >
          <span aria-hidden className="inline-flex align-[-0.125em]">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="h-[1em] w-[1em] mx-[0.04em]" fill="#FBBC04" color="#FBBC04" />
            ))}
          </span>{" "}
          4.9 from 69+ Google reviews
        </p>

        {/* Buttons */}
        <div
          data-hero-anim
          style={animStyle("0.5s", "15px")}
          className="flex flex-col sm:flex-row gap-3 max-w-[380px] sm:max-w-md mx-auto"
        >
          <button
            onClick={onBook}
            className="w-full font-heading text-lg text-white py-3.5 transition-all active:scale-[0.97]"
            style={{
              background: "hsl(var(--primary))",
              borderRadius: "30px",
              height: "56px",
              boxShadow: "0 4px 20px hsl(var(--primary) / 0.3)",
            }}
          >
            Book My Pup In
          </button>
          <a
            href="tel:01708606655"
            onClick={() => window.gtag?.("event", "contact_click", { event_category: "engagement", event_label: "phone" })}
            className="w-full flex items-center justify-center font-body font-bold text-base py-3 transition-all active:scale-[0.97]"
            style={{
              background: "transparent",
              border: "2px solid #2D1B0E",
              color: "#2D1B0E",
              borderRadius: "30px",
              height: "52px",
            }}
          >
            <Phone aria-hidden className="h-[1em] w-[1em] mr-[0.3em]" />
            Call Us
          </a>
        </div>

        {/* Trust icons */}
        <div
          data-hero-anim
          style={animStyle("0.7s", "10px")}
          className="flex items-center justify-center gap-6 pt-1"
        >
          {[
            { Icon: Home, label: "Family Run" },
            { Icon: PawPrint, label: "All Breeds" },
            { Icon: Heart, label: "Dogs First" },
          ].map((item) => (
            <div key={item.label} className="flex items-center gap-1.5">
              <span aria-hidden className="text-sm inline-flex h-5 w-[1.15em] items-center justify-center">
                <item.Icon className="h-[1em] w-[1em]" style={{ color: "hsl(var(--primary))" }} />
              </span>
              <span className="font-body text-xs" style={{ color: "#8B6F5C" }}>
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Divider */}
      <div className="mx-6" style={{ height: "1px", background: "#e8d8ca" }} />
    </section>
  );
}
