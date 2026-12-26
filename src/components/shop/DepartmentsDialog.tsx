import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export type ShopDepartment = { id: string; name: string; sort_order: number; is_hidden: boolean };
const KEY = ["shop", "departments"];

export function useShopDepartments() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<ShopDepartment[]> => {
      const { data, error } = await supabase
        .from("shop_departments").select("id,name,sort_order,is_hidden").order("sort_order").order("name").order("id");
      if (error) throw error;
      return data;
    },
  });
}

const friendly = (e: unknown) => {
  const message = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/duplicate|unique/i.test(message)) return "A department with that name already exists.";
  if (/check constraint/i.test(message)) return "Department names need 1 to 40 characters.";
  return message || "Something went wrong. Please try again.";
};

/** Add, rename, reorder and hide shop departments. Departments are never deleted, so products keep theirs. */
export function DepartmentsDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: departments = [], isLoading } = useShopDepartments();
  const [newName, setNewName] = useState("");
  const done = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["shop", "public-catalogue"] });
  };

  const add = useMutation({
    mutationFn: async () => {
      const name = newName.trim();
      if (!name) throw new Error("Please type a department name.");
      const next = Math.max(0, ...departments.map((d) => d.sort_order)) + 1;
      const { error } = await supabase.from("shop_departments").insert({ name, sort_order: next });
      if (error) throw error;
    },
    onSuccess: () => { setNewName(""); toast.success("Department added"); done(); },
    onError: (e) => toast.error(friendly(e)),
  });

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<ShopDepartment, "name" | "is_hidden">> }) => {
      const { error } = await supabase.from("shop_departments").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Department updated"); done(); },
    onError: (e) => { toast.error(friendly(e)); done(); },
  });

  const move = useMutation({
    mutationFn: async ({ index, by }: { index: number; by: -1 | 1 }) => {
      const order = [...departments];
      const [item] = order.splice(index, 1);
      order.splice(index + by, 0, item);
      for (const [i, d] of order.entries()) {
        if (d.sort_order === i + 1) continue;
        const { error } = await supabase.from("shop_departments").update({ sort_order: i + 1 }).eq("id", d.id);
        if (error) throw error;
      }
    },
    onSuccess: done,
    onError: (e) => { toast.error(friendly(e)); done(); },
  });

  const rename = (d: ShopDepartment, value: string) => {
    const name = value.trim();
    if (name && name !== d.name) update.mutate({ id: d.id, patch: { name } });
  };
  const busy = add.isPending || update.isPending || move.isPending;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Shop departments</DialogTitle>
          <DialogDescription>Customers only see departments that are shown and have at least one product on the website.</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {isLoading && <li className="text-sm text-muted-foreground">Loading…</li>}
          {departments.map((d, i) => (
            <li key={d.id} data-testid={`shop-department-${d.name}`} className="flex items-center gap-2 rounded-xl border bg-card p-2">
              <div className="flex flex-col">
                <Button type="button" size="icon" variant="ghost" className="h-6 w-7" aria-label={`Move ${d.name} up`} disabled={busy || i === 0} onClick={() => move.mutate({ index: i, by: -1 })}><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button type="button" size="icon" variant="ghost" className="h-6 w-7" aria-label={`Move ${d.name} down`} disabled={busy || i === departments.length - 1} onClick={() => move.mutate({ index: i, by: 1 })}><ArrowDown className="h-3.5 w-3.5" /></Button>
              </div>
              <Input
                key={d.name}
                aria-label={`Name of ${d.name}`}
                defaultValue={d.name}
                maxLength={40}
                className="min-w-0 flex-1"
                onBlur={(e) => rename(d, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
              />
              <div className="flex shrink-0 items-center gap-1.5">
                <Switch id={`shop-dept-shown-${d.id}`} checked={!d.is_hidden} disabled={busy} onCheckedChange={(on) => update.mutate({ id: d.id, patch: { is_hidden: !on } })} />
                <Label htmlFor={`shop-dept-shown-${d.id}`} className="text-xs">Shown</Label>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex items-end gap-2 border-t pt-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="shop-new-department">New department</Label>
            <Input
              id="shop-new-department" maxLength={40} value={newName} placeholder="Coat Care"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add.mutate(); } }}
            />
          </div>
          <Button type="button" disabled={busy || !newName.trim()} onClick={() => add.mutate()}><Plus className="mr-1.5 h-4 w-4" />Add</Button>
        </div>
        <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
