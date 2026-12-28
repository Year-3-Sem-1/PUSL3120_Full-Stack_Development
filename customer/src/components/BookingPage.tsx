import type { ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";

interface BookingPageProps {
  /** Where to come back to after logging in. */
  path: string;
  title: string;
  intro: string;
  children: ReactNode;
}

/** The layout of the booking pages, which are only for logged-in customers. */
export function BookingPage({ path, title, intro, children }: BookingPageProps) {
  const { status } = useAuth();
  if (status === "unauthenticated") return <Navigate to="/login" replace state={{ from: path }} />;

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <header className="site-header border-lavender border-b shadow-soft">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Restora home">
            <img src={logoUrl} alt="Restora" className="h-8 w-auto sm:h-9" />
          </Link>
          <Link to="/" className="btn btn-secondary btn-sm">
            Home
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="text-heading text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="text-secondary mt-2 text-sm leading-6">{intro}</p>
        {status === "authenticated" ? children : null}
      </main>
    </div>
  );
}

export function Message({ text }: { text: string }) {
  return (
    <p role="status" className="text-secondary py-12 text-center text-sm">
      {text}
    </p>
  );
}
