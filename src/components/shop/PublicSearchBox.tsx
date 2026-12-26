import { Search, X } from "lucide-react";

/** Large search box for the public shop. Results update as the visitor types. */
export function PublicSearchBox({ value, onChange, onSubmit }: { value: string; onChange: (value: string) => void; onSubmit?: () => void }) {
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); (document.activeElement as HTMLElement | null)?.blur(); }} className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label="Search the shop"
        placeholder="Search combs, brushes, tangles…"
        maxLength={60}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-14 w-full appearance-none rounded-full border border-border bg-card pl-12 pr-12 font-body text-base font-semibold shadow-[0_4px_18px_-10px_hsl(var(--foreground)/0.3)] outline-none transition placeholder:font-normal placeholder:text-muted-foreground focus:border-accent focus:ring-2 focus:ring-accent/30 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </form>
  );
}
