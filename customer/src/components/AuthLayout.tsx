import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import logoUrl from "../assets/logo.webp";
import { cn } from "../utils/cn.ts";

interface AuthLayoutProps {
  eyebrow: string;
  asideTitle: string;
  asideCopy: string;
  points: string[];
  children: ReactNode;
  footer: ReactNode;
  wide?: boolean;
}

export function AuthLayout({
  eyebrow,
  asideTitle,
  asideCopy,
  points,
  children,
  footer,
  wide = false,
}: AuthLayoutProps) {
  return (
    <div className="bg-app min-h-dvh sm:px-6 sm:py-8 lg:px-10">
      <div
        className={cn(
          "surface-card mx-auto grid min-h-dvh w-full overflow-hidden sm:min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.02fr_1fr]",
          wide ? "max-w-6xl" : "max-w-5xl",
        )}
      >
        <aside className="auth-aside hidden flex-col justify-between p-10 lg:flex xl:p-14">
          <div>
            <div className="bg-surface inline-flex rounded-2xl px-4 py-3">
              <img src={logoUrl} alt="Restora" className="h-20 w-auto max-w-[18rem] object-contain" />
            </div>

            <p className="text-inverse-60 mt-10 text-[0.68rem] font-extrabold uppercase tracking-[0.3em]">{eyebrow}</p>
            <h1 className="text-inverse mt-4 max-w-md text-4xl font-extrabold leading-[1.08] tracking-tight xl:text-5xl">
              {asideTitle}
            </h1>
            <p className="text-inverse-70 mt-5 max-w-md text-sm leading-7">{asideCopy}</p>
          </div>

          <ol className="mt-10 space-y-3">
            {points.map((point, index) => (
              <li
                key={point}
                className="border-inverse-15 bg-inverse-10 flex items-start gap-3 rounded-2xl border p-4"
              >
                <span className="badge badge-on-dark font-mono-code">{String(index + 1).padStart(2, "0")}</span>
                <span className="text-inverse-75 text-sm leading-6">{point}</span>
              </li>
            ))}
          </ol>
        </aside>

        <section className="bg-surface flex flex-col px-4 py-6 sm:px-10 sm:py-10 lg:px-12 xl:px-16">
          <div className="flex items-center justify-between gap-3 lg:hidden">
            <Link to="/" className="flex items-center" aria-label="Restora home">
              <img src={logoUrl} alt="Restora" className="h-8 w-auto max-w-[9rem] object-contain" />
            </Link>
            <Link to="/" className="text-secondary text-xs font-bold">
              Back to home
            </Link>
          </div>

          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6 sm:py-8">
            <div className="hidden justify-end lg:flex">
              <Link to="/" className="text-secondary text-xs font-bold">
                Back to home
              </Link>
            </div>
            {children}
            <div className="mt-8">{footer}</div>
          </div>
        </section>
      </div>
    </div>
  );
}
