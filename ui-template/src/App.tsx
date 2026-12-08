import { useState } from "react";
import { Toaster, toast } from "sonner";
import logoUrl from "./assets/logo.webp";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  FormField,
  Input,
  KitchenTicketCard,
  MenuItemCard,
  Modal,
  Select,
  SidebarNav,
  StatCard,
  Tabs,
  Textarea,
  Topbar,
  type NavItemConfig,
} from "./components/ui/index.ts";
import { cn } from "./utils/cn.ts";

const paletteTokens = [
  { name: "Egg Yolk Orange", hex: "#F5A623", swatchClass: "bg-primary" },
  { name: "Deep Indigo", hex: "#211B45", swatchClass: "bg-dark" },
  { name: "Page Background", hex: "#F7F6FA", swatchClass: "bg-app border border-lavender" },
  { name: "Pure White", hex: "#FFFFFF", swatchClass: "bg-surface border border-lavender" },
  { name: "Soft Lavender", hex: "#E9E5F5", swatchClass: "bg-lavender-light border border-lavender" },
  { name: "Border Lavender", hex: "#E5E1F5", swatchClass: "bg-lavender" },
  { name: "Slate Gray", hex: "#64748B", swatchClass: "bg-[#64748B]" },
  { name: "Success", hex: "#16A34A", swatchClass: "bg-[#16A34A]" },
  { name: "Warning", hex: "#F5A623", swatchClass: "bg-[#F5A623]" },
  { name: "Error", hex: "#DC2626", swatchClass: "bg-[#DC2626]" },
  { name: "Information", hex: "#2563EB", swatchClass: "bg-[#2563EB]" },
] as const;

const navSections: NavItemConfig[] = [
  { id: "all", code: "00", label: "All" },
  { id: "palette", code: "01", label: "Palette & Type" },
  { id: "buttons", code: "02", label: "Buttons & Badges" },
  { id: "cards", code: "03", label: "Cards" },
  { id: "navigation", code: "04", label: "Navigation" },
  { id: "forms", code: "05", label: "Forms" },
  { id: "tables", code: "06", label: "Tables & Loaders" },
  { id: "overlays", code: "07", label: "Modals & Toasts" },
];

const sampleOrders = [
  { id: "#1045", table: "T3", items: "Margherita Pizza, Lemonade", total: "$32.00", status: "Preparing", tone: "warning" as const },
  { id: "#1044", table: "T7", items: "Chicken Alfredo Pasta", total: "$28.00", status: "Served", tone: "success" as const },
  { id: "#1043", table: "T1", items: "Caesar Salad, Iced Tea", total: "$22.00", status: "Delivered", tone: "neutral" as const },
  { id: "#1042", table: "T5", items: "Truffle Pasta", total: "$18.50", status: "Cancelled", tone: "danger" as const },
];

export function App() {
  const [activeSection, setActiveSection] = useState("all");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [demoNavId, setDemoNavId] = useState("menu");
  const [roleTab, setRoleTab] = useState("customer");
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmTone, setConfirmTone] = useState<"primary" | "danger">("primary");
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [customerName, setCustomerName] = useState("Amaya Perera");
  const [orderType, setOrderType] = useState("dine-in");
  const [notes, setNotes] = useState("");
  const [invalidEmail, setInvalidEmail] = useState("not-an-email");
  const [menuQty, setMenuQty] = useState(1);
  const [ticketStatus, setTicketStatus] = useState<"preparing" | "hold" | "ready">("preparing");
  const [checkedTicketItems, setCheckedTicketItems] = useState<string[]>(["item-2"]);

  const showSection = (id: string) => activeSection === "all" || activeSection === id;

  const copyHex = async (hex: string, name: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      toast.success(`${name} (${hex}) copied`);
    } catch {
      toast.info(`${name}: ${hex}`);
    }
  };

  const triggerLoadingDemo = () => {
    setLoadingBtn(true);
    window.setTimeout(() => {
      setLoadingBtn(false);
      toast.success("Done");
    }, 900);
  };

  return (
    <div className="bg-app min-h-screen lg:flex">
      {mobileNavOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className="modal-overlay fixed inset-0 z-40 lg:hidden"
        />
      ) : null}

      <aside
        className={cn(
          "bg-surface border-lavender fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r px-4 py-5 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-3 px-1">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto object-contain" />
          <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setMobileNavOpen(false)}>
            Close
          </Button>
        </div>

        <SidebarNav
          className="mt-6 flex-1 overflow-y-auto"
          items={navSections}
          activeId={activeSection}
          onSelect={(id) => {
            setActiveSection(id);
            setMobileNavOpen(false);
          }}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          breadcrumb="Restora / UI Template"
          title="UI Components"
          className="sticky top-0 z-30"
          right={
            <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setMobileNavOpen(true)}>
              Menu
            </Button>
          }
        />

        <main className="flex-1 space-y-10 p-4 sm:p-6 lg:p-10">
          {/* Palette & Typography */}
          {showSection("palette") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Palette & Typography</h2>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {paletteTokens.map((token) => (
                  <button
                    key={`${token.name}-${token.hex}`}
                    type="button"
                    onClick={() => copyHex(token.hex, token.name)}
                    className="surface-card flex items-center gap-3 p-3 text-left transition-colors hover:border-strong"
                  >
                    <span className={cn("h-10 w-10 shrink-0 rounded-xl", token.swatchClass)} />
                    <div className="min-w-0">
                      <p className="text-heading truncate text-xs font-extrabold">{token.name}</p>
                      <p className="font-mono-code text-secondary text-xs">{token.hex}</p>
                    </div>
                  </button>
                ))}
              </div>

              <Card className="space-y-3">
                <h1 className="text-heading text-2xl font-extrabold tracking-tight">Heading 1</h1>
                <h2 className="text-heading text-xl font-extrabold tracking-tight">Heading 2</h2>
                <h3 className="text-heading text-lg font-extrabold tracking-tight">Heading 3</h3>
                <p className="text-body text-sm">Body text (#211B45)</p>
                <p className="text-secondary text-xs">Secondary text (#64748B)</p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <span className="monogram h-9 w-9 text-xs">AP</span>
                  <span className="monogram monogram-dark h-9 w-9 text-xs">KT</span>
                  <span className="monogram monogram-accent h-9 w-9 text-xs">RS</span>
                  <span className="kbd">ESC</span>
                </div>
              </Card>
            </section>
          ) : null}

          {/* Buttons & Badges */}
          {showSection("buttons") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Buttons & Badges</h2>

              <Card className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary">Primary</Button>
                  <Button variant="success">Place Order</Button>
                  <Button variant="dark">Dark Indigo</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="danger">Danger</Button>
                </div>
                <div className="border-lavender flex flex-wrap items-center gap-2 border-t pt-4">
                  <Button size="sm">Small</Button>
                  <Button size="md">Medium</Button>
                  <Button size="lg">Large</Button>
                  <Button variant="dark" loading={loadingBtn} onClick={triggerLoadingDemo}>
                    {loadingBtn ? "Loading..." : "Loading"}
                  </Button>
                  <Button disabled>Disabled</Button>
                </div>
              </Card>

              <Card className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="info" dot="info">Order Placed</Badge>
                  <Badge variant="warning" dot="warning">Preparing</Badge>
                  <Badge variant="success" dot="success">Ready for Pickup</Badge>
                  <Badge variant="danger" dot="danger">Cancelled</Badge>
                  <Badge variant="neutral">Dine-in</Badge>
                  <Badge variant="accent">Chef’s Pick</Badge>
                  <Badge variant="dark">Table 04</Badge>
                  <Badge variant="outline" dot="muted">Sold Out</Badge>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Alert tone="info" title="Order Placed">Table 04 placed a new order (#ORD-408).</Alert>
                  <Alert tone="success" title="Ready for Pickup">Order #ORD-409 is ready at the pass.</Alert>
                  <Alert tone="warning" title="Prep Delay">Ticket #ORD-405 is over the 15m target.</Alert>
                  <Alert tone="error" title="Cancelled">Order #ORD-412 was cancelled by the guest.</Alert>
                </div>
              </Card>
            </section>
          ) : null}

          {/* Cards */}
          {showSection("cards") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Cards</h2>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Total Orders"
                  value={124}
                  trend="12%"
                  trendDirection="up"
                  sparkline={[14, 24, 19, 32, 28, 42]}
                  icon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
                      <path d="M7 2v20" />
                      <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
                    </svg>
                  }
                />
                <StatCard
                  label="Total Customers"
                  value={98}
                  trend="8%"
                  trendDirection="up"
                  sparkline={[10, 18, 16, 26, 24, 34]}
                  icon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  }
                />
                <StatCard
                  label="Total Revenue"
                  value="$2,480"
                  trend="14%"
                  trendDirection="up"
                  sparkline={[12, 20, 18, 29, 25, 38]}
                  icon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect width="16" height="20" x="4" y="2" rx="2" />
                      <path d="M12 10v6" />
                      <path d="M14.5 11.5a2 2 0 0 0-2-1.5h-1a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3h-1a2 2 0 0 1-2-1.5" />
                    </svg>
                  }
                />
                <StatCard
                  label="Avg. Order Time"
                  value="18 min"
                  trend="6%"
                  trendDirection="down"
                  sparkline={[28, 20, 26, 18, 22, 16]}
                  icon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                  }
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <MenuItemCard
                  category="Main Course"
                  dietary="Vegetarian"
                  prepTime="15 min"
                  unitPrice={18.5}
                  title="Truffle Mushroom Pasta"
                  description="Fresh tagliatelle, roasted wild mushrooms, parmesan cream, and black truffle oil."
                  quantity={menuQty}
                  onQuantityChange={setMenuQty}
                  onAdd={() => toast.success(`Added ${menuQty}× Truffle Mushroom Pasta`)}
                />

                <KitchenTicketCard
                  orderId="#1045"
                  tableLabel="Table 03"
                  serverName="Kasun"
                  station="Main Kitchen"
                  elapsed="12:40"
                  status={ticketStatus}
                  checkedIds={checkedTicketItems}
                  onToggleItem={(id) =>
                    setCheckedTicketItems((prev) =>
                      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
                    )
                  }
                  items={[
                    { id: "item-1", qty: 2, name: "Truffle Mushroom Pasta", note: "Allergy: No parmesan" },
                    { id: "item-2", qty: 1, name: "Classic Tiramisu" },
                  ]}
                  onHold={() => {
                    const next = ticketStatus === "hold" ? "preparing" : "hold";
                    setTicketStatus(next);
                    toast.info(next === "hold" ? "On hold" : "Resumed");
                  }}
                  onReady={() => {
                    setTicketStatus("ready");
                    toast.success("Marked ready");
                  }}
                />
              </div>

              {/* Top Dishes + Highlight Card */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Top Dishes"
                    icon={<span className="text-accent text-base">★</span>}
                    action={
                      <button type="button" className="text-accent text-xs font-bold hover:underline">
                        View All →
                      </button>
                    }
                  />
                  <ul className="divide-lavender mt-4 divide-y">
                    {[
                      { name: "Margherita Pizza", orders: "48 orders", total: "$720", tag: "MP" },
                      { name: "Chicken Alfredo Pasta", orders: "42 orders", total: "$630", tag: "CA" },
                      { name: "Caesar Salad", orders: "36 orders", total: "$540", tag: "CS" },
                    ].map((dish) => (
                      <li key={dish.name} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                        <div className="flex items-center gap-3">
                          <span className="bg-lavender-light text-heading flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold">
                            {dish.tag}
                          </span>
                          <div>
                            <p className="text-heading text-sm font-bold">{dish.name}</p>
                            <p className="text-secondary text-xs">{dish.orders}</p>
                          </div>
                        </div>
                        <span className="text-heading text-sm font-extrabold tabular-nums">{dish.total}</span>
                      </li>
                    ))}
                  </ul>
                </Card>

                <Card tone="lavender" className="flex items-center justify-between gap-4">
                  <div className="max-w-xs">
                    <h3 className="text-heading text-lg font-extrabold leading-snug">
                      Run Your Restaurant Smarter with Restora
                    </h3>
                    <p className="text-secondary mt-2 text-xs leading-5">
                      Streamline orders, manage tables, and keep kitchen queues moving effortlessly.
                    </p>
                    <Button variant="primary" size="sm" className="mt-4 rounded-full px-5">
                      Explore Features →
                    </Button>
                  </div>
                  <svg
                    width="76"
                    height="76"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#211B45"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="hidden shrink-0 sm:block"
                    aria-hidden="true"
                  >
                    <path d="M3 18h18" />
                    <path d="M5 18a7 7 0 0 1 14 0" />
                    <path d="M12 11V9" />
                    <circle cx="12" cy="8" r="1" />
                    <path d="M2 21h20" />
                  </svg>
                </Card>
              </div>
            </section>
          ) : null}

          {/* Navigation */}
          {showSection("navigation") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Navigation</h2>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <div className="max-w-xs">
                    <SidebarNav
                      items={[
                        { id: "menu", code: "01", label: "Menu" },
                        { id: "orders", code: "02", label: "Orders" },
                        { id: "reserve", code: "03", label: "Reservations" },
                      ]}
                      activeId={demoNavId}
                      onSelect={setDemoNavId}
                    />
                  </div>
                </Card>

                <Card className="flex items-start">
                  <Tabs
                    value={roleTab}
                    onChange={setRoleTab}
                    options={[
                      { id: "customer", label: "Customer", count: 12 },
                      { id: "kitchen", label: "Kitchen", count: 5 },
                      { id: "completed", label: "Done", count: 24 },
                    ]}
                  />
                </Card>
              </div>
            </section>
          ) : null}

          {/* Forms */}
          {showSection("forms") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Forms</h2>

              <Card>
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField label="Name" htmlFor="demo-name">
                    <Input id="demo-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                  </FormField>

                  <FormField label="Order Type" htmlFor="demo-type">
                    <Select id="demo-type" value={orderType} onChange={(e) => setOrderType(e.target.value)}>
                      <option value="dine-in">Dine-in</option>
                      <option value="takeaway">Takeaway</option>
                      <option value="delivery">Delivery</option>
                    </Select>
                  </FormField>

                  <FormField label="Invalid Input" htmlFor="demo-email" error="Enter a valid email address.">
                    <Input id="demo-email" invalid value={invalidEmail} onChange={(e) => setInvalidEmail(e.target.value)} />
                  </FormField>

                  <FormField label="Disabled Input" htmlFor="demo-disabled">
                    <Input id="demo-disabled" disabled value="Table 04" />
                  </FormField>

                  <div className="md:col-span-2">
                    <FormField label="Notes" htmlFor="demo-notes">
                      <Textarea
                        id="demo-notes"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Allergies or special instructions..."
                      />
                    </FormField>
                  </div>
                </div>
              </Card>
            </section>
          ) : null}

          {/* Tables & Loaders */}
          {showSection("tables") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Tables & Loaders</h2>

              <Card className="p-5 sm:p-6">
                <CardHeader
                  title="Recent Orders"
                  icon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                      <path d="M3 6h18" />
                      <path d="M16 10a4 4 0 0 1-8 0" />
                    </svg>
                  }
                  action={
                    <button type="button" className="text-accent text-xs font-bold hover:underline">
                      View All →
                    </button>
                  }
                />

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="table-head">
                      <tr>
                        <th className="py-3 pr-4">Order #</th>
                        <th className="px-4 py-3">Table</th>
                        <th className="px-4 py-3">Items</th>
                        <th className="px-4 py-3">Total</th>
                        <th className="py-3 pl-4 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sampleOrders.map((order) => (
                        <tr key={order.id} className="table-row">
                          <td className="text-heading py-3.5 pr-4 text-xs font-extrabold whitespace-nowrap">
                            <span className="inline-flex items-center gap-2">
                              <span className="status-dot status-dot-warning" aria-hidden="true" />
                              {order.id}
                            </span>
                          </td>
                          <td className="text-heading px-4 py-3.5 text-xs font-semibold whitespace-nowrap">{order.table}</td>
                          <td className="text-secondary px-4 py-3.5 text-xs">{order.items}</td>
                          <td className="text-heading px-4 py-3.5 text-xs font-bold tabular-nums whitespace-nowrap">{order.total}</td>
                          <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                            <Badge variant={order.tone}>{order.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2.5">
                  <span className="skeleton h-4 w-2/3" />
                  <span className="skeleton h-4 w-full" />
                  <span className="skeleton h-4 w-1/2" />
                </div>
                <div className="flex items-center">
                  <div className="loading-bar" role="progressbar" aria-label="Loading" />
                </div>
              </Card>
            </section>
          ) : null}

          {/* Modals & Toasts */}
          {showSection("overlays") ? (
            <section className="space-y-4">
              <h2 className="text-heading text-lg font-extrabold tracking-tight">Modals & Toasts</h2>

              <Card className="flex flex-wrap gap-2.5">
                <Button variant="primary" onClick={() => setModalOpen(true)}>
                  Open Modal
                </Button>
                <Button
                  variant="dark"
                  onClick={() => {
                    setConfirmTone("primary");
                    setConfirmOpen(true);
                  }}
                >
                  Confirm Dialog
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirmTone("danger");
                    setConfirmOpen(true);
                  }}
                >
                  Danger Confirm
                </Button>
                <Button variant="secondary" onClick={() => toast.success("Order placed")}>
                  Success Toast
                </Button>
                <Button variant="outline" onClick={() => toast.error("Request failed")}>
                  Error Toast
                </Button>
              </Card>
            </section>
          ) : null}
        </main>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Customize Item" size="md">
        <div className="space-y-4">
          <FormField label="Instructions" htmlFor="modal-notes">
            <Textarea id="modal-notes" placeholder="Extra sauce on the side..." />
          </FormField>
          <div className="border-lavender flex justify-end gap-2 border-t pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                toast.success("Saved");
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        tone={confirmTone}
        title={confirmTone === "danger" ? "Cancel order?" : "Mark order ready?"}
        message={
          confirmTone === "danger"
            ? "This removes the ticket from the kitchen queue."
            : "This notifies the server for pickup."
        }
        confirmLabel={confirmTone === "danger" ? "Cancel order" : "Mark ready"}
        onConfirm={() => {
          setConfirmOpen(false);
          toast.success(confirmTone === "danger" ? "Order cancelled" : "Marked ready");
        }}
      />

      <Toaster
        position="top-right"
        theme="light"
        closeButton={false}
        offset={20}
        icons={{ success: null, info: null, warning: null, error: null, loading: null }}
        toastOptions={{
          duration: 3500,
          classNames: {
            toast: "toast-surface px-4 py-3",
            title: "toast-title",
            description: "toast-description",
            success: "toast-success",
            error: "toast-error",
            info: "toast-info",
            warning: "toast-warning",
          },
        }}
      />
    </div>
  );
}

export default App;
