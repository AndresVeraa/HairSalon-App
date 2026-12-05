import { LogOut } from 'lucide-react'
import RoleSwitcher from './RoleSwitcher'
import { BrandLockup } from '../brand/BrandMark'

export default function ClientView({ onRoleChange, children, authenticated = false, bell = null }) {
  return (
    <div className="brand-shell min-h-screen bg-[#efe6d8] font-sans text-[#121212]">
      <header className="flex items-center justify-between bg-[#121212] px-5 py-3">
        <BrandLockup />
        {authenticated ? (
          <div className="flex items-center gap-2">
            <span data-guide="bell">{bell}</span>
            <button
              type="button"
              onClick={() => onRoleChange('logout')}
              aria-label="Cerrar sesión"
              className="grid h-11 w-11 place-items-center rounded-full border border-[#e4c88a]/30 text-[#e4c88a]"
            >
              <LogOut size={18} />
            </button>
          </div>
        ) : (
          <RoleSwitcher role="client" onRoleChange={onRoleChange} />
        )}
      </header>
      <main className="mx-auto max-w-xl px-3 pb-12 pt-4 lg:max-w-3xl">{children}</main>
    </div>
  )
}
