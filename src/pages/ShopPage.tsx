import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShoppingBag } from "lucide-react";
import { ProductsTab } from "@/components/shop/ProductsTab";
import { StockHistoryTab } from "@/components/shop/StockHistoryTab";
import { SalesTab } from "@/components/shop/SalesTab";
import { ReportsTab } from "@/components/shop/ReportsTab";
import { CustomerSearchesTab } from "@/components/shop/CustomerSearchesTab";

const TABS = ["products", "history", "sales", "reports", "searches"];

export default function ShopPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get("tab") ?? "") ? params.get("tab")! : "products";

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h1 className="font-heading text-3xl flex items-center gap-2"><ShoppingBag className="h-7 w-7 text-primary" />Shop</h1>
          <p className="text-muted-foreground">Products sold at reception: stock, sales and profit.</p>
        </div>
        <Tabs value={tab} onValueChange={(v) => setParams(v === "products" ? {} : { tab: v })}>
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="products">Products</TabsTrigger>
            <TabsTrigger value="history">Stock history</TabsTrigger>
            <TabsTrigger value="sales">Sales</TabsTrigger>
            <TabsTrigger value="reports">Reports</TabsTrigger>
            <TabsTrigger value="searches">Customer searches</TabsTrigger>
          </TabsList>
          <TabsContent value="products"><ProductsTab /></TabsContent>
          <TabsContent value="history"><StockHistoryTab /></TabsContent>
          <TabsContent value="sales"><SalesTab /></TabsContent>
          <TabsContent value="reports"><ReportsTab /></TabsContent>
          <TabsContent value="searches"><CustomerSearchesTab /></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
