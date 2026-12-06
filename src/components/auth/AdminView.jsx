import { BrandLockup } from '../brand/BrandMark'
import { LogOut } from 'lucide-react'
import Navbar from '../layout/Navbar'
import RoleSwitcher from './RoleSwitcher'

// Celular: barra superior corta + barra inferior con 5 secciones.
// Computador: menú lateral oscuro + contenido.
export default function AdminView({
  view,
  onViewChange,
  onRoleChange,
  children,
  authenticated = false,
  bell = null,
  canManage = true,
}) {
  const logout = authenticated ? (
    <button
      type="button"
      onClick={() => onRoleChange('logout')}
      aria-label="Cerrar sesión"
      className="grid h-11 w-11 place-items-center rounded-full border border-[#e4c88a]/30 text-[#e4c88a]"
    >
      <LogOut size={18} />
    </button>
  ) : (
    <RoleSwitcher role="admin" onRoleChange={onRoleChange} />
  )

  return (
    <div className="brand-shell min-h-screen bg-[#f7f2ea] font-sans text-[#121212] lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col bg-[#121212] px-4 py-7 lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-screen">
        <div className="mb-7 flex items-center justify-between gap-2 px-1">
          <BrandLockup size={34} textClass="text-[21px]" />
          <div className="sidebar-bell hidden lg:block" data-guide="bell">
            {bell}
          </div>
        </div>
        <Navbar view={view} onChange={onViewChange} variant="side" canManage={canManage} />
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-2">
          <span className="text-xs text-[#b9ae9c]">Salón &amp; Barbería</span>
          {logout}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between bg-[#121212] px-5 py-3 lg:hidden">
          <BrandLockup />
          <div className="flex items-center gap-2">
            <span data-guide="bell">{bell}</span>
            {logout}
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 pb-28 pt-5 lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
      </div>
      <Navbar view={view} onChange={onViewChange} canManage={canManage} />
    </div>
  )
}
