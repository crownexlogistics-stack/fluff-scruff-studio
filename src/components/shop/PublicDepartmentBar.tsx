type Props = {
  departments: { name: string; count: number }[];
  total: number;
  selected: string | null;
  onSelect: (department: string | null) => void;
};

/** "All" plus one chip per department that has products. Scrolls sideways on a phone, a side list on desktop. */
export function PublicDepartmentBar({ departments, total, selected, onSelect }: Props) {
  const items = [{ name: null as string | null, label: "All", count: total }, ...departments.map((d) => ({ name: d.name, label: d.name, count: d.count }))];
  return (
    <nav aria-label="Departments" className="-mx-4 lg:mx-0">
      <p className="mb-3 hidden text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground lg:block">Departments</p>
      <ul className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const active = item.name === selected;
          return (
            <li key={item.label} className="shrink-0">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(item.name)}
                className={`flex min-h-11 w-full items-center justify-between gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:rounded-2xl lg:border-transparent ${
                  active
                    ? "border-foreground bg-foreground text-background lg:border-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted lg:bg-transparent"
                }`}
              >
                <span>{item.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-background/20" : "bg-muted text-muted-foreground"}`}>{item.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
