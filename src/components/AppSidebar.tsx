import {
  Brain, GraduationCap,
  Dog, Calendar, LayoutDashboard, Crown,
  UserPlus, CalendarClock, ChevronDown,
  UsersRound, BarChart3, Mail,
  LogOut, Sparkles, Scissors, AlertTriangle, ShieldCheck, BookOpen,
  Inbox, FileText, Ticket, PoundSterling, Bug, Activity, ArrowRightLeft,
  PawPrint, MessageSquare, PhoneForwarded, Settings, Search, Phone,
  BookOpen as HistoryBook, ShoppingCart, Package, HeartPulse, Ban, Gift,
  type LucideIcon,
} from "lucide-react";
import logo from "@/assets/logo-transparent.png";
import { useNewErrorReportsCount } from "@/hooks/useNewErrorReportsCount";
import { useNewAcademyEnquiriesCount } from "@/hooks/useNewAcademyEnquiriesCount";
import { NavLink } from "@/components/NavLink";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadSmsCount } from "@/hooks/useUnreadSmsCount";
import { Badge } from "@/components/ui/badge";
import { useUserRole } from "@/hooks/useUserRole";
import { useStaffIsCustomer } from "@/hooks/useStaffIsCustomer";
import { useUrgentPurchaseRequests } from "@/hooks/useUrgentPurchaseRequests";
import { useUnassignedInboxCount } from "@/hooks/useUnassignedInboxCount";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

type SidebarRole = "director" | "manager";
type BadgeKind = "messages" | "aiInbox" | "purchase" | "errors" | "academy";
type NavTone = "orange" | "green" | "blue" | "purple" | "teal" | "grey";

type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  roles?: SidebarRole[];
  badge?: BadgeKind;
};

type NavGroup = {
  label: string;
  tone: NavTone;
  items: NavItem[];
  collapsible?: boolean;
};

const navGroups: NavGroup[] = [
  {
    label: "TODAY",
    tone: "orange",
    items: [
      { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
      { title: "Bookings", url: "/bookings", icon: Calendar },
      { title: "Messages", url: "/messages", icon: Inbox, badge: "messages" },
      { title: "Shared Inbox", url: "/admin/inbox", icon: Mail },
      { title: "AI Inbox", url: "/ai-inbox", icon: PhoneForwarded, badge: "aiInbox" },
      { title: "Phone Intakes", url: "/phone-intakes", icon: Phone },
      { title: "Specialty Grooming", url: "/specialty-grooming", icon: Scissors },
    ],
  },
  {
    label: "SALES & MONEY",
    tone: "green",
    items: [
      { title: "Finance", url: "/finance", icon: PoundSterling },
      { title: "Services", url: "/services", icon: Scissors },
      { title: "Add-Ons", url: "/add-ons", icon: Sparkles },
      { title: "Package Deals", url: "/admin/packages", icon: Package },
      { title: "Package Health", url: "/admin/packages/health", icon: HeartPulse },
      { title: "Gift Vouchers", url: "/gift-vouchers", icon: Gift },
      { title: "Shop", url: "/shop", icon: ShoppingCart },
      { title: "Breeds", url: "/breeds", icon: Dog, roles: ["director"] },
    ],
  },
  {
    label: "MARKETING & CUSTOMERS",
    tone: "blue",
    collapsible: true,
    items: [
      { title: "Customers", url: "/marketing/customers", icon: UsersRound },
      { title: "Blacklist", url: "/blacklist", icon: Ban },
      { title: "Coupons", url: "/admin/coupons", icon: Ticket },
      { title: "Email Marketing", url: "/marketing/email", icon: Mail },
      { title: "SMS Marketing", url: "/marketing/sms", icon: MessageSquare },
      { title: "Booking Analytics", url: "/marketing/analytics", icon: BarChart3 },
      { title: "Enquiries", url: "/admin/academy", icon: GraduationCap, roles: ["director", "manager"], badge: "academy" },
    ],
  },
  {
    label: "TEAM",
    tone: "purple",
    collapsible: true,
    items: [
      { title: "Manage Staff", url: "/staff", icon: UserPlus },
      { title: "Booking Priority", url: "/staff/priority", icon: Crown },
      { title: "Work Schedule", url: "/staff/schedule", icon: CalendarClock },
      { title: "Placements", url: "/placements", icon: GraduationCap },
      { title: "Purchase Orders", url: "/purchase-orders", icon: ShoppingCart, badge: "purchase" },
      { title: "Incident Reports", url: "/staff/incidents", icon: AlertTriangle },
      { title: "Risk Assessments", url: "/staff/risk-assessments", icon: ShieldCheck },
      { title: "Room Rules", url: "/staff/rules", icon: BookOpen },
    ],
  },
  {
    label: "AI",
    tone: "teal",
    collapsible: true,
    items: [
      { title: "Conversations", url: "/admin/scruff/conversations", icon: MessageSquare },
      { title: "Handoffs", url: "/admin/scruff/handoffs", icon: PhoneForwarded },
      { title: "Settings", url: "/admin/scruff/settings", icon: Settings },
      { title: "Control Panel", url: "/admin/ai-receptionist", icon: Phone, roles: ["director"] },
      { title: "Director Assistant", url: "/admin/director-assistant", icon: Brain, roles: ["director"] },
    ],
  },
  {
    label: "SYSTEM",
    tone: "grey",
    items: [
      { title: "Users", url: "/admin/users", icon: Crown, roles: ["director"] },
      { title: "Terms & Conditions", url: "/admin/terms", icon: FileText, roles: ["director"] },
      { title: "Activity Log", url: "/admin/activity-log", icon: Activity, roles: ["director"] },
      { title: "Duplicate Report", url: "/admin/duplicate-report", icon: Search, roles: ["director"] },
      { title: "Error Reports", url: "/admin/error-reports", icon: Bug, roles: ["director"], badge: "errors" },
      { title: "System Health", url: "/admin/health", icon: Activity, roles: ["director"] },
      { title: "Tests", url: "/admin/tests", icon: Activity, roles: ["director"] },
      { title: "Wix Migration", url: "/admin/migration", icon: ArrowRightLeft, roles: ["director"] },
      { title: "Historical Data", url: "/admin/historical", icon: HistoryBook, roles: ["director"] },
    ],
  },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { user, signOut } = useAuth();
  const { role } = useUserRole(user?.id);
  const { totalUnread } = useUnreadSmsCount();
  const newErrorCount = useNewErrorReportsCount();
  const newAcademyCount = useNewAcademyEnquiriesCount();
  const { hasCustomerBookings } = useStaffIsCustomer(user?.email ?? undefined);
  const urgentPurchaseCount = useUrgentPurchaseRequests();
  const aiInboxUnread = useUnassignedInboxCount();

  const badgeCount = (badge?: BadgeKind) => {
    switch (badge) {
      case "messages": return totalUnread;
      case "aiInbox": return aiInboxUnread;
      case "purchase": return urgentPurchaseCount;
      case "errors": return newErrorCount;
      case "academy": return newAcademyCount;
      default: return 0;
    }
  };

  const renderItem = (item: NavItem, tone: NavTone) => {
    const count = badgeCount(item.badge);
    return (
      <SidebarMenuItem key={item.title}>
        <SidebarMenuButton asChild>
          <NavLink
            to={item.url}
            end={item.url === "/admin"}
            className="h-10 gap-3 p-1.5 hover:bg-sidebar-accent/50 transition-colors group-data-[collapsible=icon]:gap-0"
            activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
          >
            <span
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4"
              style={{
                color: `hsl(var(--admin-nav-${tone}))`,
                backgroundColor: `hsl(var(--admin-nav-${tone}) / 0.12)`,
              }}
            >
              <item.icon className="h-4 w-4" />
            </span>
            {!collapsed && <span className="flex-1">{item.title}</span>}
            {count > 0 && (
              <Badge variant="destructive" className="ml-auto h-5 min-w-5 px-1.5 text-[10px] font-bold rounded-full">
                {count > 99 ? "99+" : count}
              </Badge>
            )}
          </NavLink>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };


  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-4">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Fluff & Scruff" className="h-10 w-auto brightness-0 invert opacity-90" />
          {!collapsed && (
            <div>
              <h1 className="font-heading text-lg font-bold text-sidebar-primary-foreground leading-tight">
                Fluff & Scruff
              </h1>
              <p className="text-xs text-sidebar-foreground/60">Studio</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent
        style={{
          "--admin-nav-orange": "var(--primary)",
          "--admin-nav-green": "145 45% 65%",
          "--admin-nav-blue": "210 65% 72%",
          "--admin-nav-purple": "265 50% 76%",
          "--admin-nav-teal": "175 45% 68%",
          "--admin-nav-grey": "var(--sidebar-foreground)",
        } as React.CSSProperties}
      >
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((item) => !item.roles || item.roles.includes(role as SidebarRole));
          if (visibleItems.length === 0) return null;

          const menu = (
            <SidebarGroupContent>
              <SidebarMenu>
                {visibleItems.map((item) => renderItem(item, group.tone))}
              </SidebarMenu>
            </SidebarGroupContent>
          );
          const labelStyle = { color: `hsl(var(--admin-nav-${group.tone}) / 0.85)` };

          return (
            <SidebarGroup key={group.label}>
              {group.collapsible ? (
                <Collapsible defaultOpen className="group/admin-nav">
                  <SidebarGroupLabel className="text-sidebar-foreground/50 text-xs uppercase tracking-wider p-0" style={labelStyle}>
                    <CollapsibleTrigger className="flex w-full items-center justify-between px-2 py-1.5 hover:bg-sidebar-accent/30 rounded-md transition-colors">
                      <span>{!collapsed && group.label}</span>
                      {!collapsed && (
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=open]/admin-nav:rotate-180" />
                      )}
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                  <CollapsibleContent>{menu}</CollapsibleContent>
                </Collapsible>
              ) : (
                <>
                  <SidebarGroupLabel className="text-sidebar-foreground/50 text-xs uppercase tracking-wider" style={labelStyle}>
                    {group.label}
                  </SidebarGroupLabel>
                  {menu}
                </>
              )}
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="p-3 border-t border-sidebar-border">
        <SidebarMenu>
          {hasCustomerBookings && role !== "director" && role !== "manager" && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <NavLink
                  to="/my-pets"
                  className="hover:bg-sidebar-accent/50 transition-colors text-sidebar-foreground/70 hover:text-sidebar-foreground"
                  activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                >
                  <PawPrint className="mr-2 h-4 w-4" />
                  {!collapsed && <span>My Dog's Bookings</span>}
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={async () => { await signOut(); window.location.href = "/"; }}
              className="hover:bg-sidebar-accent/50 transition-colors text-sidebar-foreground/70 hover:text-sidebar-foreground"
            >
              <LogOut className="mr-2 h-4 w-4" />
              {!collapsed && <span>Sign Out</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
