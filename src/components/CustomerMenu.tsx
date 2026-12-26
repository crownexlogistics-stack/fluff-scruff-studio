import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link, useNavigate } from "react-router-dom";
import { Menu, X, Scissors, Package, ShoppingBag, Gift, GraduationCap, Info, Phone, UserRound, LogIn, LogOut, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import { usePublicShop } from "@/components/shop/publicShopData";
import logo from "@/assets/logo-transparent.png";

const menuRowClass = "flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left font-body text-[15px] font-semibold text-foreground/85 transition-colors hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

function MenuItem({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return <><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-accent"><Icon className="h-4 w-4" aria-hidden="true" /></span><span className="flex-1">{label}</span></>;
}

/** One customer menu; Radix portals to body, traps focus and releases scroll on close. */
export function CustomerMenu() {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ top: 68, right: 24 });
  const trigger = useRef<HTMLButtonElement>(null);
  const { user, signOut } = useAuth();
  const { role } = useUserRole(user?.id);
  const { data } = usePublicShop();
  const navigate = useNavigate();
  const accountLink = !user ? null : role === "manager" || role === "director" ? "/admin" : role === "groomer" ? "/portal" : role === "customer" ? "/my-pets" : null;
  const changeOpen = (next: boolean) => {
    if (next) {
      const rect = trigger.current?.getBoundingClientRect();
      const header = trigger.current?.closest("nav")?.getBoundingClientRect();
      setAnchor({ top: Math.max(0, header?.bottom ?? 64) + 4, right: Math.max(8, window.innerWidth - (rect?.right ?? window.innerWidth - 24)) });
    }
    setOpen(next);
  };
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [open]);
  const row = (to: string, icon: LucideIcon, label: string) => <Link to={to} onClick={close} className={menuRowClass}><MenuItem icon={icon} label={label} /></Link>;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={changeOpen}>
      <DialogPrimitive.Trigger asChild>
        <button ref={trigger} type="button" className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/70 transition-colors hover:text-foreground" aria-label="Toggle menu"><Menu className="h-5 w-5" /></button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal container={document.body}>
        <DialogPrimitive.Overlay onClick={close} data-testid="customer-menu-overlay" className="fixed inset-0 z-[80] bg-foreground/30 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 duration-200 motion-reduce:animate-none sm:bg-transparent sm:backdrop-blur-none" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          style={{ "--menu-top": `${anchor.top}px`, "--menu-right": `${anchor.right}px` } as React.CSSProperties}
          className="customer-site fixed right-0 top-0 z-[81] flex h-[100dvh] w-[85%] max-w-[360px] flex-col overflow-hidden bg-background shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-right-8 data-[state=closed]:slide-out-to-right-8 duration-200 motion-reduce:animate-none sm:right-[var(--menu-right)] sm:top-[var(--menu-top)] sm:h-auto sm:max-h-[calc(100dvh-var(--menu-top)-8px)] sm:w-[280px] sm:max-w-none sm:rounded-3xl sm:border sm:border-border/50 sm:shadow-xl"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-border/40 px-5 py-4 sm:px-4">
            <div className="flex items-center gap-2.5"><img src={logo} alt="" className="h-9 w-9 object-contain" /><DialogPrimitive.Title className="font-heading text-sm text-foreground"><span className="sr-only">Main menu — </span>Fluff &amp; Scruff</DialogPrimitive.Title></div>
            <DialogPrimitive.Close asChild><button type="button" aria-label="Close menu" className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-secondary hover:text-foreground motion-reduce:transition-none"><X className="h-5 w-5" /></button></DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
            <div className="divide-y divide-border/40">
              {row("/#services", Scissors, "Services")}
              {row("/packages", Package, "Package Deals")}
              {(data?.products.length ?? 0) > 0 && row("/salon-shop", ShoppingBag, "Shop")}
              {row("/vouchers", Gift, "Gift Vouchers")}
              {row("/academy", GraduationCap, "Academy")}
              {row("/#about", Info, "About")}
              {row("/#contact", Phone, "Contact")}
              {accountLink && row(accountLink, UserRound, "My Account")}
            </div>
          </div>
          <div className="shrink-0 border-t border-border/40 bg-background p-4">
            <button type="button" onClick={() => { close(); navigate("/book"); }} className="mb-2 flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-5 py-3 font-body text-sm font-bold text-primary-foreground transition-all duration-200 hover:bg-accent/90 active:scale-[0.98] motion-reduce:transition-none">Book Now</button>
            {user ? <button onClick={async () => { close(); await signOut(); }} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl px-3 py-2 font-body text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/50 motion-reduce:transition-none"><LogOut className="h-4 w-4" /> Sign Out</button> : <Link to="/auth" onClick={close} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl px-3 py-2 font-body text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted/50 motion-reduce:transition-none"><LogIn className="h-4 w-4" /> Login</Link>}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
