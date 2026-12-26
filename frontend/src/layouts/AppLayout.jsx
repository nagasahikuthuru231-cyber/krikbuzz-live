import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LogOut, Shield } from 'lucide-react';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function AppLayout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const nav = 'rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 hover:text-white';

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" aria-label="Krikbuzz Live home"><Logo /></Link>
          <nav className="flex items-center gap-1">
            <NavLink to="/match/demo" className={nav}>Live</NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={nav}><span className="inline-flex items-center gap-1"><Shield size={14} />Admin</span></NavLink>
            )}
            {user ? (
              <button
                onClick={() => { logout(); navigate('/'); }}
                className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm hover:bg-white/5"
              >
                <LogOut size={14} /> {user.name.split(' ')[0]}
              </button>
            ) : (
              <>
                <NavLink to="/login" className={nav}>Log in</NavLink>
                <Link to="/signup" className="btn-lime ml-1 !px-3 !py-1.5 text-sm">Sign up</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
