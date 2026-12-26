import { useNavigate, Link } from "react-router-dom";
import { CustomerMenu } from "@/components/CustomerMenu";

interface CustomerHeaderProps {
  user: any;
  signOut: () => Promise<void>;
}

export function CustomerHeader({ user, signOut }: CustomerHeaderProps) {
  const navigate = useNavigate();

  return (
    <nav className="sticky top-0 z-50 bg-background border-b border-border/10">
      <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
        {/* Left: F&S circle */}
        <Link to="/" className="shrink-0">
          <div className="w-10 h-10 rounded-full bg-foreground flex items-center justify-center">
            <span className="text-background font-heading text-xs font-bold leading-none">F&S</span>
          </div>
        </Link>

        {/* Centre + Right */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/book")}
            className="font-bold font-body text-sm px-5 py-2 bg-accent text-accent-foreground hover:bg-accent/90 transition-all active:scale-[0.96]"
            style={{ borderRadius: '30px' }}
          >
            📅 Book Now
          </button>

          <CustomerMenu />
        </div>
      </div>

    </nav>
  );
}
