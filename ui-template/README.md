# Restora UI Component Template

Shared React + Vite + Tailwind CSS v4 component library and live showcase for **Customer** and **Kitchen** frontends.

## Getting Started

```bash
npm install
npm run dev
```

Open the local Vite URL (default `http://localhost:5174`) to browse the interactive component gallery.

## Restora Color Palette

| Token | Hex | CSS Variable | Usage |
| --- | --- | --- | --- |
| Egg Yolk Orange | `#F5A623` | `--color-primary` | Primary accent — buttons, charts, active navigation |
| Deep Indigo | `#211B45` | `--color-dark` | Headings, logo, primary text, icons |
| Page Background | `#F7F6FA` | `--color-bg` | Main dashboard background |
| Pure White | `#FFFFFF` | `--color-surface` | Cards, tables, input fields |
| Soft Lavender | `#E9E5F5` | `--color-lavender-light` | Icon backgrounds, secondary panels |
| Border Lavender | `#E5E1F5` | `--color-lavender` | Card borders, dividers, input borders |
| Slate Gray | `#64748B` | `--color-muted` | Secondary text, descriptions, inactive icons |
| Success (Green) | `#16A34A` | `--color-success` | Success badges, alerts, toasts |
| Warning (Orange) | `#F5A623` | `--color-warning` | Warning badges, alerts, toasts |
| Error (Red) | `#DC2626` | `--color-error` | Error badges, alerts, toasts, danger actions |
| Information (Blue) | `#2563EB` | `--color-info` | Info badges, alerts, toasts |

## Reusable Components (`src/components/ui`)

- `Button` — Primary, Success (green for proceed/next/place order), Dark Indigo, Secondary, Outline, Ghost, and Danger variants (`sm`, `md`, `lg`, `loading`)
- `Badge` — Neutral, Accent, Indigo, Success, Warning, Danger, Info, and Outline status pills with optional status dots
- `Card`, `CardHeader`, `StatCard` — Surface, muted, and lavender cards + KPI stat cards
- `MenuItemCard`, `KitchenTicketCard` — Customer & Kitchen role card templates
- `FormField`, `Input`, `Select`, `Textarea` — Form controls with labels, hints, and validation error states
- `Alert` — Info, Success, Warning, and Error banners
- `SidebarNav`, `Tabs`, `Topbar` — Navigation primitives
- `Modal`, `ConfirmDialog` — Accessible portal dialogs with focus trap and `Escape` key handling
