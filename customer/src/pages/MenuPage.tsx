import { Link } from "react-router-dom";
import logoUrl from "../assets/logo.webp";
import { MenuBrowser } from "../components/MenuBrowser.tsx";

export function MenuPage() {
  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <header className="site-header border-lavender sticky top-0 z-30 border-b shadow-soft">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" aria-label="Restora home">
            <img src={logoUrl} alt="Restora" className="h-8 w-auto max-w-[9rem] object-contain sm:h-9" />
          </Link>
          <Link to="/" className="btn btn-primary btn-sm">Home</Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div>
          <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">Fresh from our kitchen</p>
          <h1 className="text-heading mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Explore the Menu</h1>
          <p className="text-secondary mt-2 max-w-xl text-sm leading-6">
            Browse every dish or choose a few categories to find what you are craving.
          </p>
        </div>

        <MenuBrowser />
      </main>
    </div>
  );
}