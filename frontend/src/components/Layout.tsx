import { useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 font-bold ${isActive ? 'bg-ink text-paper' : 'hover:bg-sun/50'}`;

function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Any navigation closes the menu: after choosing a link, logging out, or the browser's Back.
  const { key } = useLocation();
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    setOpen(false);
  }
  return (
    <header className="border-b-2 border-ink bg-card">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            setOpen(false);
            buttonRef.current?.focus();
          }
        }}
      >
        <Link to="/" className="mr-auto font-display text-2xl font-black text-accent">
          Box Office
        </Link>
        {/* Below md the links fold into this menu; from md up the button is hidden and the links
            are always shown. The list's open state is a data attribute that the classes read. */}
        <button
          ref={buttonRef}
          type="button"
          className="btn btn-secondary md:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen(!open)}
        >
          Menu
        </button>
        <div
          id={menuId}
          data-open={open}
          className="hidden w-full flex-col items-stretch gap-1 data-[open=true]:flex md:flex md:w-auto md:flex-row md:items-center md:gap-2"
        >
          {user ? (
            <>
              <NavLink to="/" end className={linkClass}>
                Events
              </NavLink>
              <NavLink to="/bookings" className={linkClass}>
                My bookings
              </NavLink>
              {user.role === 'ADMIN' && (
                <NavLink to="/admin" className={linkClass}>
                  Admin
                </NavLink>
              )}
              <span className="px-2 text-sm font-semibold text-ink-soft">{user.name}</span>
              <button type="button" className="btn btn-secondary" onClick={logout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Log in
              </NavLink>
              <NavLink to="/register" className={linkClass}>
                Register
              </NavLink>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

export function Layout() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-sun focus:p-2"
      >
        Skip to content
      </a>
      <Navbar />
      <main id="main" className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </>
  );
}
