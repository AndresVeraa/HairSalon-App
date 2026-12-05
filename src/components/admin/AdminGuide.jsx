import GuideTour from '../guide/GuideTour'

// Guía del panel del salón. Los pasos que no aplican a la cuenta (por ejemplo
// Ajustes para barberos) se saltan solos porque su elemento no está en pantalla.
const steps = (isManager) => [
  {
    target: 'scan-card',
    title: 'Escanear tarjeta',
    text: 'Cuando llegue un cliente, escanea el QR de su tarjeta o su celular. Se abre su ficha con sellos y puntos, y registras el servicio en dos toques: servicio y Efectivo o Nequi.',
  },
  {
    target: 'register',
    title: 'Registrar sin tarjeta',
    text: 'Para quien no tiene tarjeta, o para buscar al cliente por nombre, celular o alias. El 50% y los sellos se aplican solos.',
  },
  {
    target: 'arrivals',
    title: 'Llegadas de hoy',
    text: 'Aquí aparece quien escaneó el QR del mostrador. Elige quién atiende, el servicio y cómo pagó: queda registrado.',
  },
  {
    target: 'agenda',
    title: 'Agenda de hoy',
    text: 'Las citas del día. Toca el contador para ver la agenda completa, confirmar citas o proponer otra hora.',
  },
  {
    target: 'summary',
    title: isManager ? 'Lo del día' : 'Lo tuyo hoy',
    text: isManager
      ? 'Clientes atendidos y lo ganado hoy, separado en efectivo y Nequi.'
      : 'Cuántos atendiste hoy y cuánto te toca según tu porcentaje.',
  },
  {
    target: 'team',
    title: isManager ? 'La nómina del día' : 'Tu nómina',
    text: isManager
      ? 'Lo que le toca a cada uno según su porcentaje. Luz Marina recibe lo de ella y lo que queda de las comisiones.'
      : 'Tus servicios de hoy y tu parte. En Plata › Mi plata ves la semana o el mes y lo descargas.',
  },
  {
    target: 'nav',
    title: 'Las secciones',
    text: isManager
      ? 'Hoy, Agenda, Clientes (fichas, puntos y tarjetas), Plata (reportes y cierre) y Ajustes (equipo, precios, porcentajes y el QR del mostrador).'
      : 'Hoy, Agenda, Clientes (fichas y puntos) y Plata, donde ves tu nómina.',
  },
  {
    target: 'bell',
    title: 'Avisos',
    text: 'Te avisa de citas nuevas, cancelaciones y cambios de hora. Toca para ir a la agenda.',
  },
]

export default function AdminGuide({ isManager = true, onClose }) {
  return <GuideTour steps={steps(isManager)} storageKey="hairstyle_admin_guide_done" onClose={onClose} />
}
