import { createElement, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  Gift,
  Home,
  Menu,
  Scissors,
  Sparkles,
  Users,
} from 'lucide-react'

const clientScreens = [
  ['home', 'Inicio', Home],
  ['booking', 'Reservar', CalendarDays],
  ['rewards', 'Beneficios', Gift],
  ['account', 'Mi cuenta', CircleUserRound],
]

const adminScreens = [
  ['dashboard', 'Inicio', Home],
  ['agenda', 'Agenda', CalendarDays],
  ['customers', 'Clientes', Users],
  ['more', 'Más', Menu],
]

function WireCard({ children, className = '' }) {
  return <div className={`wire-card ${className}`}>{children}</div>
}

function WireButton({ children, primary = false, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`wire-button ${primary ? 'wire-button-primary' : ''}`}>
      {children}
    </button>
  )
}

function ClientPrototype({ screen, onScreenChange }) {
  return (
    <div className="wire-mobile-shell">
      <header className="wire-topbar">
        <div>
          <p className="wire-kicker">Hair Style</p>
          <p className="wire-muted">Área de cliente</p>
        </div>
        <CircleUserRound size={22} />
      </header>
      <main className="wire-content">
        {screen === 'home' && (
          <>
            <section className="wire-hero">
              <p className="wire-kicker">Buenos días, Laura</p>
              <h1>Tu experiencia, en un solo lugar.</h1>
              <p className="wire-muted">Consulta tus puntos y reserva tu próxima visita.</p>
            </section>
            <WireCard className="wire-wallet">
              <div className="wire-row wire-between">
                <span className="wire-kicker">Mi Wallet</span>
                <Scissors size={20} />
              </div>
              <strong className="wire-points">245</strong>
              <span className="wire-muted">puntos disponibles</span>
              <div className="wire-row wire-between wire-wallet-footer">
                <span>Nivel Oro</span>
                <span>55 puntos para Diamante</span>
              </div>
            </WireCard>
            <WireButton primary onClick={() => onScreenChange('booking')}>
              Reservar una cita <ChevronRight size={18} />
            </WireButton>
            <WireCard>
              <p className="wire-kicker">Próxima cita</p>
              <h2>Coloración</h2>
              <p className="wire-muted">Viernes 16 de octubre · 10:00 a. m.</p>
              <div className="wire-placeholder wire-placeholder-short" />
            </WireCard>
          </>
        )}
        {screen === 'booking' && (
          <>
            <button type="button" className="wire-back" onClick={() => onScreenChange('home')}>
              <ArrowLeft size={16} /> Volver
            </button>
            <section className="wire-hero">
              <p className="wire-kicker">Paso 1 de 3</p>
              <h1>¿Qué servicio deseas?</h1>
              <p className="wire-muted">Elige una opción para ver duración y horarios disponibles.</p>
            </section>
            {['Corte', 'Corte + barba', 'Coloración'].map((service, index) => (
              <WireCard key={service} className="wire-selectable">
                <div>
                  <h2>{service}</h2>
                  <p className="wire-muted">{index === 2 ? '90 min · desde $80.000' : '45 min · desde $25.000'}</p>
                </div>
                <ChevronRight size={18} />
              </WireCard>
            ))}
            <div className="wire-section-label">Próximos horarios disponibles</div>
            <div className="wire-slot-grid">
              {['09:00', '10:00', '11:30', '14:00'].map((slot) => (
                <button type="button" key={slot} className="wire-slot">
                  {slot}
                </button>
              ))}
            </div>
          </>
        )}
        {screen === 'rewards' && (
          <>
            <section className="wire-hero">
              <p className="wire-kicker">Tus beneficios</p>
              <h1>Más visitas, más beneficios.</h1>
            </section>
            <WireCard>
              <div className="wire-row wire-between">
                <div>
                  <p className="wire-kicker">Progreso</p>
                  <h2>3 de 4 visitas</h2>
                </div>
                <Sparkles size={24} />
              </div>
              <div className="wire-progress"><span /></div>
              <p className="wire-muted">Obtén 5% de descuento en tu cuarta visita.</p>
            </WireCard>
            <WireCard>
              <p className="wire-kicker">Nivel actual</p>
              <h2>Oro</h2>
              <p className="wire-muted">Acumula puntos con cada servicio completado.</p>
            </WireCard>
          </>
        )}
        {screen === 'account' && (
          <>
            <section className="wire-hero">
              <p className="wire-kicker">Mi cuenta</p>
              <h1>Laura Martínez</h1>
              <p className="wire-muted">laura@example.com</p>
            </section>
            {['Mis datos', 'Historial de citas', 'Ayuda y contacto'].map((item) => (
              <WireCard key={item} className="wire-selectable">
                <span>{item}</span>
                <ChevronRight size={18} />
              </WireCard>
            ))}
          </>
        )}
      </main>
      <WireNav items={clientScreens} active={screen} onChange={onScreenChange} />
    </div>
  )
}

function AdminPrototype({ screen, onScreenChange }) {
  return (
    <div className="wire-admin-shell">
      <aside className="wire-sidebar">
        <div className="wire-brand-mark">HS</div>
        <p className="wire-kicker">Administración</p>
        {adminScreens.map(([key, label, icon]) => (
          <button
            type="button"
            key={key}
            onClick={() => onScreenChange(key)}
            className={`wire-side-link ${screen === key ? 'wire-side-link-active' : ''}`}
          >
            {createElement(icon, { size: 18 })} {label}
          </button>
        ))}
      </aside>
      <div className="wire-admin-main">
        <header className="wire-topbar">
          <div>
            <p className="wire-kicker">Hair Style · Administración</p>
            <p className="wire-muted">Sábado, 10 de octubre</p>
          </div>
          <CircleUserRound size={22} />
        </header>
        <main className="wire-content">
          {screen === 'dashboard' && (
            <>
              <section className="wire-hero">
                <p className="wire-kicker">Resumen del día</p>
                <h1>Buenos días, administrador.</h1>
              </section>
              <div className="wire-stat-grid">
                <WireCard><span className="wire-muted">Citas hoy</span><strong>8</strong></WireCard>
                <WireCard><span className="wire-muted">Pendientes</span><strong>3</strong></WireCard>
                <WireCard><span className="wire-muted">Clientes nuevos</span><strong>2</strong></WireCard>
              </div>
              <WireButton primary onClick={() => onScreenChange('agenda')}>Ver agenda <ChevronRight size={18} /></WireButton>
              <WireCard>
                <p className="wire-kicker">Acciones rápidas</p>
                <div className="wire-row wire-wrap"><WireButton>Nueva cita</WireButton><WireButton>Registrar servicio</WireButton></div>
              </WireCard>
            </>
          )}
          {screen === 'agenda' && (
            <>
              <section className="wire-hero">
                <p className="wire-kicker">Agenda</p>
                <h1>Citas de hoy</h1>
                <p className="wire-muted">Vista diaria · Todos los estilistas</p>
              </section>
              {['09:00 · Laura · Corte', '10:30 · Andrés · Coloración', '12:00 · Camila · Corte + barba'].map((item) => (
                <WireCard key={item} className="wire-appointment">
                  <span className="wire-status-dot" />
                  <div><h2>{item.split(' · ').slice(1).join(' · ')}</h2><p className="wire-muted">{item.split(' · ')[0]} · Confirmada</p></div>
                  <ChevronRight size={18} />
                </WireCard>
              ))}
            </>
          )}
          {screen === 'customers' && (
            <>
              <section className="wire-hero">
                <p className="wire-kicker">Clientes</p>
                <h1>Directorio de clientes</h1>
              </section>
              <div className="wire-input">Buscar por nombre o correo...</div>
              {['Laura Martínez', 'Andrés Gómez', 'Camila Rojas'].map((name) => (
                <WireCard key={name} className="wire-selectable"><div><h2>{name}</h2><p className="wire-muted">Nivel Oro · 245 puntos</p></div><ChevronRight size={18} /></WireCard>
              ))}
            </>
          )}
          {screen === 'more' && (
            <>
              <section className="wire-hero"><p className="wire-kicker">Más opciones</p><h1>Herramientas administrativas</h1></section>
              {['Servicios', 'Fidelización', 'Reportes', 'Auditoría', 'Configuración'].map((item) => (
                <WireCard key={item} className="wire-selectable"><span>{item}</span><ChevronRight size={18} /></WireCard>
              ))}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

function WireNav({ items, active, onChange }) {
  return (
    <nav className="wire-bottom-nav">
      {items.map(([key, label, icon]) => (
        <button type="button" key={key} onClick={() => onChange(key)} className={active === key ? 'wire-nav-active' : ''}>
          {createElement(icon, { size: 18 })}<span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

export default function WireframePrototype() {
  const [role, setRole] = useState('client')
  const [screen, setScreen] = useState('home')

  const changeRole = (nextRole) => {
    setRole(nextRole)
    setScreen(nextRole === 'client' ? 'home' : 'dashboard')
  }

  return (
    <div className="wireframe-page">
      <div className="wireframe-toolbar">
        <div>
          <p className="wire-kicker">Prototipo navegable</p>
          <h1>Wireframe HairSalon-App</h1>
          <p className="wire-muted">Baja fidelidad · Flujo UX para validación antes del diseño visual final</p>
        </div>
        <div className="wire-role-switch">
          <button type="button" className={role === 'client' ? 'active' : ''} onClick={() => changeRole('client')}>Cliente</button>
          <button type="button" className={role === 'admin' ? 'active' : ''} onClick={() => changeRole('admin')}>Administrador</button>
        </div>
      </div>
      {role === 'client' ? <ClientPrototype screen={screen} onScreenChange={setScreen} /> : <AdminPrototype screen={screen} onScreenChange={setScreen} />}
    </div>
  )
}
