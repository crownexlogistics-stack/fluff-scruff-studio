import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DepartmentsDialog, useShopDepartments } from "./DepartmentsDialog";

type Values = { departmentId: string | null; description: string; keywords: string };
const EMPTY: Values = { departmentId: null, description: "", keywords: "" };
const NONE = "none";

/** What customers see on the website shop for one product: department, description and search keywords. */
export function useWebsiteDetails(product: { id: string } | null) {
  const qc = useQueryClient();
  const productId = product?.id ?? null;
  const [values, setValues] = useState<Values>(EMPTY);
  const [dirty, setDirty] = useState(false);

  const saved = useQuery({
    queryKey: ["shop", "website-details", productId],
    enabled: Boolean(productId),
    queryFn: async (): Promise<Values> => {
      const { data, error } = await supabase
        .from("shop_products").select("department_id,description,keywords").eq("id", productId).maybeSingle();
      if (error) throw error;
      return { departmentId: data?.department_id ?? null, description: data?.description ?? "", keywords: data?.keywords ?? "" };
    },
  });

  useEffect(() => {
    if (saved.data && !dirty) setValues(saved.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.data]);

  const change = (patch: Partial<Values>) => { setDirty(true); setValues((v) => ({ ...v, ...patch })); };

  /** Called straight after the product itself is saved. Does nothing when nothing was changed. */
  const save = async (id: string) => {
    if (!dirty) return;
    const { error } = await supabase.from("shop_products").update({
      department_id: values.departmentId,
      description: values.description.trim() || null,
      keywords: values.keywords.trim() || null,
    }).eq("id", id);
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["shop", "website-details", id] });
    qc.invalidateQueries({ queryKey: ["shop", "public-catalogue"] });
  };

  return { values, change, save, loading: Boolean(productId) && saved.isLoading };
}

export function WebsiteDetailsFields({ values, change, loading }: Pick<ReturnType<typeof useWebsiteDetails>, "values" | "change" | "loading">) {
  const { data: departments = [] } = useShopDepartments();
  const [managing, setManaging] = useState(false);

  return (
    <fieldset disabled={loading} className="space-y-3 rounded-2xl border bg-muted/30 p-4">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold"><Globe className="h-4 w-4" aria-hidden="true" />Website details</legend>
      <p className="text-xs text-muted-foreground">Shown to customers on the website shop when "Show on website" is on.</p>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="shop-department">Department</Label>
          <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setManaging(true)}>Manage departments</Button>
        </div>
        <Select value={values.departmentId ?? NONE} onValueChange={(v) => change({ departmentId: v === NONE ? null : v })}>
          <SelectTrigger id="shop-department" aria-label="Department"><SelectValue placeholder="No department" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>No department</SelectItem>
            {departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}{d.is_hidden ? " (hidden)" : ""}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="shop-description">Description</Label>
        <Textarea id="shop-description" rows={3} maxLength={600} value={values.description} onChange={(e) => change({ description: e.target.value })} placeholder="A sentence or two about what it does and which coats it suits." />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="shop-keywords">Keywords</Label>
        <Input id="shop-keywords" maxLength={300} value={values.keywords} onChange={(e) => change({ keywords: e.target.value })} placeholder="matted fur, tangles, knots, shedding" />
        <p className="text-xs text-muted-foreground">Words customers might type when searching, separated by commas. Not displayed on the page.</p>
      </div>
      {managing && <DepartmentsDialog onClose={() => setManaging(false)} />}
    </fieldset>
  );
}
