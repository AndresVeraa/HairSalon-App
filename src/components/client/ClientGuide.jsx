import GuideTour from '../guide/GuideTour'

// Guía del cliente: tarjeta, personalizar, racha, agendar, escanear, puntos,
// pestañas, citas y avisos.
const STEPS = [
  {
    target: 'card',
    title: 'Tu tarjeta',
    text: 'Aquí ves tus sellos: cada corte suma uno y con 4 el siguiente sale a mitad de precio. Tócala para girarla: atrás está tu nombre, tu QR personal, tus cortes y tus puntos.',
  },
  {
    target: 'personalize',
    title: 'Hazla tuya',
    text: 'Cambia el color de tu tarjeta y agrega tu alias: así te saludamos en el salón.',
  },
  {
    target: 'streak',
    title: 'Tu racha',
    text: 'Si vuelves a cortarte antes de 35 días, la llama crece. Te avisamos cuando esté por apagarse.',
  },
  {
    target: 'book',
    title: 'Agenda tu cita',
    text: 'Elige quién te atiende, el servicio y una hora libre. El salón la confirma y te llega un aviso.',
  },
  {
    target: 'scan',
    title: 'Al llegar al salón',
    text: 'Toca aquí y escanea el QR del mostrador. Tu barbero sabe que llegaste y, si te toca, se aplica tu 50%.',
  },
  {
    target: 'points',
    title: 'Tus puntos',
    text: 'Ganas puntos en cada servicio. Desde 40 puntos los cambias por descuentos, cejas, lavados o productos.',
  },
  {
    target: 'tabs',
    title: 'Todo en un toque',
    text: 'Tarjeta, Agendar, Premios para canjear tus puntos e Historial con todos tus servicios.',
  },
  {
    target: 'appointments',
    title: 'Tus citas',
    text: 'Aquí ves tus citas. Puedes pedir cancelarlas o aceptar otra hora si el salón te la propone.',
  },
  {
    target: 'bell',
    title: 'Avisos',
    text: 'La campana te muestra cuando el salón confirma, cambia o cancela tu cita.',
  },
]

export default function ClientGuide({ onClose }) {
  return <GuideTour steps={STEPS} storageKey="hairstyle_client_guide_done" onClose={onClose} />
}
