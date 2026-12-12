import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Crown, MoreHorizontal, Palette, Scissors, Sparkles, Wind } from 'lucide-react'
import AdminView from './components/auth/AdminView'
import AutoConfirmSettings from './components/settings/AutoConfirmSettings'
import TelegramAlertSettings from './components/settings/TelegramAlertSettings'
import ClientView from './components/auth/ClientView'
import LoginView from './components/auth/LoginView'
import NewPasswordView from './components/auth/NewPasswordView'
import { parseCardScan } from './utils/cardLinks'
import { calculateDailyCash, calculateStaffSettlement } from './utils/settlementCalculations'
import { normalizeSettings, readSettings, settingsFromRemote, SETTINGS_STORAGE_KEY } from './utils/salonSettings'
import { PENDING_GENDER_KEY, readPendingGender } from './utils/gender'
import { calculateDateRangeStats } from './utils/statsCalculations'
import { getBusinessDateKey, getBusinessMonthStart } from './utils/businessTime'
import { downloadCsvReport, downloadExcelReport, printPdfReport } from './utils/reportExports'
import {
  appointmentStorageKey,
  readAppointments,
  readJsonArray,
  readServices,
  writeStorageArray,
  serviceStorageKey,
} from './utils/storageHelper'
import {
  addPointsTransaction,
  calculateBarberPromotion,
  createCustomer,
  getMembershipTier,
  LOYALTY_STORAGE_KEYS,
  WELCOME_POINTS,
} from './utils/loyaltyCalculations'
import { isLocalDemoEnabled, isSupabaseConfigured } from './lib/supabaseClient'
import { APPOINTMENT_STATUS, validateAppointmentRequest } from './utils/appointmentRules'
import { mapRemoteAppointment, mapRemoteCustomer, mapRemoteService } from './utils/remoteMappers'
import { getServiceDurationMinutes } from './utils/serviceRules'
import {
  claimPendingEnrollment,
  createEnrollmentInvitation,
  getCurrentProfile,
  consumeEmailLink,
  getCurrentSession,
  requestClientMagicLink,
  signIn,
  signOut,
  subscribeToAuthChanges,
} from './services/authService'
import {
  createAppointment,
  adjustCustomerPoints,
  getCustomerById,
  listServices,
  listCustomers,
  listAppointments,
  listStaff,
  listMyVisits,
  registerCustomerVisit,
  listServiceTypes,
  getBarberPromotionStaff,
  saveSalonConfiguration,
  getAppointmentSlotGrid,
  listBookableStaff,
  listStaffAccounts,
  resolveAppointmentCancellation,
  acceptAppointmentProposal,
  proposeAppointmentTime,
  setMyCardFinish,
  setMyCardPhoto,
  getMyReputation,
  getCustomerReputations,
  markAppointmentArrived,
  closeOpenAppointment,
  setMyGender,
  getBookingRules,
  getAppointmentStatus,
  getSalonAlerts,
  setTelegramToken,
  telegramLinkStart,
  telegramLinkFinish,
  setSalonAlertsEnabled,
  testSalonAlert,
  setAutoConfirm,
  uploadMyCardPhoto,
  getCardPhotoUrl,
  removeCardPhotoFile,
  setMyContact,
  linkStaffAccount,
  createWalkInAppointment,
  startAppointment,
  completeAppointmentWithService,
  completeStandaloneService,
  calculateServiceCheckout,
  listCustomerServiceHistory,
  lookupCustomerCard,
  getCustomerLoyaltySummary,
  getCustomerLoyaltySummaries,
  registerCustomer,
  updateAppointmentStatus,
  updateService,
} from './services/loyaltyService'

const ServiceForm = lazy(() => import('./components/services/ServiceForm'))
const EditServiceModal = lazy(() => import('./components/services/EditServiceModal'))
const ServiceList = lazy(() => import('./components/services/ServiceList'))
const VisualAppointmentCalendar = lazy(() => import('./components/appointments/VisualAppointmentCalendar'))
const WalkInForm = lazy(() => import('./components/appointments/WalkInForm'))
const CompleteAppointmentForm = lazy(() => import('./components/appointments/CompleteAppointmentForm'))
const MoneyReport = lazy(() => import('./components/stats/MoneyReport'))
const LoyaltyPanel = lazy(() => import('./components/loyalty/LoyaltyPanel'))
const ClientWallet = lazy(() => import('./components/loyalty/ClientWallet'))
const PublicEnrollmentCard = lazy(() => import('./components/auth/PublicEnrollmentCard'))
const PendingRedemptions = lazy(() => import('./components/loyalty/PendingRedemptions'))
const ClientAppointments = lazy(() => import('./components/client/ClientAppointments'))
const InstallHint = lazy(() => import('./components/client/InstallHint'))
const ClientHome = lazy(() => import('./components/client/ClientHome'))
const NotificationBell = lazy(() => import('./components/notifications/NotificationBell'))
const ArrivalsQueue = lazy(() => import('./components/checkin/ArrivalsQueue'))
const AdminToday = lazy(() => import('./components/admin/AdminToday'))
const QuickCharge = lazy(() => import('./components/checkin/QuickCharge'))
const AdminGuide = lazy(() => import('./components/admin/AdminGuide'))
const PENDING_CHECKIN_KEY = 'hairstyle_pending_checkin'
// Quien entra por el acceso del equipo (con contraseña) no es un cliente:
// no se intenta activar una Wallet para esa cuenta.
const TEAM_LOGIN_KEY = 'hairstyle_team_login'
const setTeamLogin = (value) => {
  try {
    if (value) window.localStorage.setItem(TEAM_LOGIN_KEY, '1')
    else window.localStorage.removeItem(TEAM_LOGIN_KEY)
  } catch {
    /* sin almacenamiento */
  }
}
const isTeamSession = (session) => {
  if (session?.user?.user_metadata?.team) return true
  try {
    return window.localStorage.getItem(TEAM_LOGIN_KEY) === '1'
  } catch {
    return false
  }
}
const RECOVERY_IN_URL =
  typeof window !== 'undefined' && /type=recovery/.test(window.location.hash + window.location.search)
const ClientAppointmentForm = lazy(() => import('./components/client/ClientAppointmentForm'))
const ClientRewards = lazy(() => import('./components/client/ClientRewards'))
const SettingsPanel = lazy(() => import('./components/settings/SettingsPanel'))

const icons = { Corte: Scissors, Peinado: Crown, Cepillado: Wind, Coloración: Palette, Tratamiento: Sparkles }

const demoPhotoUrl = (path) => path

export default function App() {
  const [services, setServices] = useState(() => (isLocalDemoEnabled ? readServices() : []))
  const [appointments, setAppointments] = useState(() => (isLocalDemoEnabled ? readAppointments() : []))
  const [reputations, setReputations] = useState({})
  // Botones de citas: una sola acción a la vez por cita (evita dobles y triples toques).
  const actionsInFlight = useRef(new Set())
  const guardAction =
    (fn, idOf) =>
    async (...args) => {
      const id = idOf(...args)
      if (actionsInFlight.current.has(id)) return undefined
      actionsInFlight.current.add(id)
      try {
        return await fn(...args)
      } finally {
        actionsInFlight.current.delete(id)
      }
    }
  const [staffMembers, setStaffMembers] = useState([])
  const [view, setView] = useState('list')
  const [showWalkIn, setShowWalkIn] = useState(false)
  const [staffAccounts, setStaffAccounts] = useState({})
  const [clientTab, setClientTab] = useState(null)
  const [quickCharge, setQuickCharge] = useState(null) // { scan, customerId }
  const [adminGuide, setAdminGuide] = useState(false)
  const [passwordRecovery, setPasswordRecovery] = useState(RECOVERY_IN_URL)
  const [searchTerm, setSearchTerm] = useState('')
  const [editingService, setEditingService] = useState(null)
  const [serviceDraft, setServiceDraft] = useState(null)
  const [pendingAppointmentId, setPendingAppointmentId] = useState(null)
  const [customers, setCustomers] = useState(() =>
    isLocalDemoEnabled ? readJsonArray(window.localStorage, LOYALTY_STORAGE_KEYS.customers) : [],
  )
  const [customerServiceHistory, setCustomerServiceHistory] = useState([])
  const [pointsLedger, setPointsLedger] = useState(() =>
    isLocalDemoEnabled ? readJsonArray(window.localStorage, LOYALTY_STORAGE_KEYS.points) : [],
  )
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [role, setRole] = useState(isLocalDemoEnabled ? 'admin' : null)
  const [walletCustomerId, setWalletCustomerId] = useState(null)
  const [settings, setSettings] = useState(() => readSettings())
  const [remoteServiceTypes, setRemoteServiceTypes] = useState([])
  const [promotionStaffId, setPromotionStaffId] = useState(null)
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [statsStartDate, setStatsStartDate] = useState(() => getBusinessMonthStart())
  const [statsEndDate, setStatsEndDate] = useState(() => getBusinessDateKey())
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured)
  const sessionGeneration = useRef(0)
  const [authError, setAuthError] = useState('')
  const [clientAuthError, setClientAuthError] = useState('')
  const [appointmentMessage, setAppointmentMessage] = useState('')
  const [appointmentLoading, setAppointmentLoading] = useState(false)
  const [walkInLoading, setWalkInLoading] = useState(false)
  const [walkInError, setWalkInError] = useState('')
  const [serviceSaveError, setServiceSaveError] = useState('')
  const [appointmentActionLoadingId, setAppointmentActionLoadingId] = useState(null)
  const [appointmentActionError, setAppointmentActionError] = useState(null)
  const [completionLoading, setCompletionLoading] = useState(false)
  const [completionAppointment, setCompletionAppointment] = useState(null)
  const [completionError, setCompletionError] = useState('')
  const [adjustmentLoading, setAdjustmentLoading] = useState(false)
  const [adjustmentMessage, setAdjustmentMessage] = useState('')
  const searchParams = new URLSearchParams(window.location.search)
  const enrollmentMode = searchParams.get('registro') === '1'
  // Enlace grabado en el QR/NFC de la tarjeta: /?tarjeta=<token>
  const linkedCard = parseCardScan(window.location.href)
  const initialCardToken = linkedCard.type === 'card' ? linkedCard.token : ''

  // Visita pendiente del NFC/QR de la barbería. Se guarda en el navegador para
  // sobrevivir al enlace de inicio de sesión del correo (válida 6 horas).
  const [pendingCheckin, setPendingCheckin] = useState(() => {
    if (linkedCard.type === 'checkin') {
      const value = { code: linkedCard.code, source: linkedCard.source, savedAt: Date.now() }
      try {
        window.localStorage.setItem(PENDING_CHECKIN_KEY, JSON.stringify(value))
      } catch {
        /* almacenamiento no disponible: se registra solo si ya hay sesión */
      }
      return value
    }
    try {
      const stored = JSON.parse(window.localStorage.getItem(PENDING_CHECKIN_KEY) || 'null')
      return stored && Date.now() - stored.savedAt < 6 * 60 * 60 * 1000 ? stored : null
    } catch {
      return null
    }
  })
  const [checkinResult, setCheckinResult] = useState(null)
  const [visits, setVisits] = useState([])

  // Con la sesión iniciada, el enlace de la tarjeta ya cumplió su función.
  useEffect(() => {
    if (session && /[?&](tarjeta|registro|visita)=/.test(window.location.search)) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [session])

  useEffect(() => {
    if (isLocalDemoEnabled) writeStorageArray(window.localStorage, serviceStorageKey, services)
  }, [services])
  useEffect(() => {
    if (isLocalDemoEnabled) writeStorageArray(window.localStorage, appointmentStorageKey, appointments)
  }, [appointments])
  useEffect(() => {
    if (isLocalDemoEnabled) writeStorageArray(window.localStorage, LOYALTY_STORAGE_KEYS.customers, customers)
  }, [customers])
  useEffect(() => {
    if (isLocalDemoEnabled) writeStorageArray(window.localStorage, LOYALTY_STORAGE_KEYS.points, pointsLedger)
  }, [pointsLedger])

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined
    let active = true
    const synchronizeSession = async (nextSession) => {
      const generation = ++sessionGeneration.current
      setAuthError('')
      setSession(nextSession)
      setProfile(null)
      setCustomers([])
      setCustomerServiceHistory([])
      setServices([])
      setAppointments([])
      setStaffMembers([])
      setAuthLoading(Boolean(nextSession))
      if (!nextSession) {
        setRole(null)
        setAuthLoading(false)
        return
      }
      if (generation !== sessionGeneration.current) return
      try {
        let nextProfile
        try {
          nextProfile = await getCurrentProfile()
        } catch (error) {
          if (error.code === 'PGRST116' && isTeamSession(nextSession)) {
            // Cuenta del equipo sin activar: la dueña la vincula en Ajustes › Equipo.
            nextProfile = null
          } else if (error.code === 'PGRST116') {
            await claimPendingEnrollment()
            nextProfile = await getCurrentProfile()
          } else {
            throw error
          }
        }
        if (!active || generation !== sessionGeneration.current) return
        setProfile(nextProfile)
      } catch (error) {
        if (active && generation === sessionGeneration.current) setAuthError(error.message)
      } finally {
        if (active && generation === sessionGeneration.current) setAuthLoading(false)
      }
    }
    consumeEmailLink()
      .catch((error) => active && setAuthError(error.message))
      .then(() => getCurrentSession())
      .then((currentSession) => synchronizeSession(currentSession))
      .catch((error) => {
        if (active) setAuthError(error.message)
        if (active) setAuthLoading(false)
      })
    const unsubscribe = subscribeToAuthChanges((nextSession, event) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      queueMicrotask(() => synchronizeSession(nextSession))
    })
    return () => {
      active = false
      sessionGeneration.current += 1
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'client' || !profile?.customer_id) return undefined
    let active = true
    const run = async () => {
      if (pendingCheckin) {
        try {
          const result = await registerCustomerVisit(pendingCheckin.code, pendingCheckin.source)
          if (active) setCheckinResult({ ok: true, already: result?.already_registered, total: result?.total_visits })
        } catch (error) {
          if (active) setCheckinResult({ ok: false, message: error.message })
        } finally {
          try {
            window.localStorage.removeItem(PENDING_CHECKIN_KEY)
          } catch {
            /* sin almacenamiento */
          }
          if (active) setPendingCheckin(null)
        }
      }
      try {
        const nextVisits = await listMyVisits()
        if (active) setVisits(nextVisits)
      } catch (error) {
        if (active) setAuthError(error.message)
      }
    }
    run()
    return () => {
      active = false
    }
  }, [profile?.role, profile?.customer_id, pendingCheckin])

  useEffect(() => {
    if (!isSupabaseConfigured || !profile?.customer_id) return undefined
    let active = true
    Promise.all([getCustomerById(profile.customer_id), getCustomerLoyaltySummary(profile.customer_id)])
      .then(
        ([customer, summary]) =>
          active &&
          setCustomers([
            {
              ...mapRemoteCustomer(customer, getMembershipTier),
              ...(summary ? { total_points: summary.total_points } : {}),
              total_cuts: summary?.total_cuts || 0,
              promotion_visits: summary?.promotion_visits || 0,
              promotion_used: summary?.promotion_used || false,
            },
          ]),
      )
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    listCustomerServiceHistory()
      .then((history) => active && setCustomerServiceHistory(history))
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    return () => {
      active = false
    }
  }, [profile?.customer_id, profile?.id])

  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return undefined
    let active = true
    Promise.all([listCustomers(), getCustomerLoyaltySummaries()])
      .then(([remoteCustomers, summaries]) => {
        if (!active) return
        const summaryByCustomerId = new Map(summaries.map((summary) => [summary.customer_id, summary]))
        setCustomers(
          remoteCustomers.map((customer) => ({
            ...mapRemoteCustomer(customer, getMembershipTier),
            total_cuts: summaryByCustomerId.get(customer.id)?.total_cuts || 0,
            promotion_visits: summaryByCustomerId.get(customer.id)?.promotion_visits || 0,
            promotion_used: summaryByCustomerId.get(customer.id)?.promotion_used || false,
          })),
        )
      })
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    return () => {
      active = false
    }
  }, [profile?.id, profile?.role])

  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return undefined
    let active = true
    Promise.all([listStaff(), getBarberPromotionStaff()])
      .then(([members, promotionStaff]) => {
        if (!active) return
        setStaffMembers(members)
        setPromotionStaffId(promotionStaff)
      })
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    return () => {
      active = false
    }
  }, [profile?.id, profile?.role])

  useEffect(() => {
    if (!isSupabaseConfigured || !profile?.role) return undefined
    let active = true
    listServiceTypes()
      .then((types) => active && setRemoteServiceTypes(types))
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    return () => {
      active = false
    }
  }, [profile?.id, profile?.role])

  // En producción el personal y el catálogo vienen de Supabase; en demo, del navegador.
  const effectiveSettings = useMemo(
    () =>
      isSupabaseConfigured && remoteServiceTypes.length
        ? settingsFromRemote({ staff: staffMembers, serviceTypes: remoteServiceTypes, promotionStaffId })
        : settings,
    [settings, staffMembers, remoteServiceTypes, promotionStaffId],
  )
  const activeStaff = useMemo(
    () => effectiveSettings.staff.filter((member) => member.active !== false),
    [effectiveSettings],
  )
  // La cuenta enlazada a una persona del equipo personaliza la vista (quién atiende, mi agenda, mi plata).
  const myStaff = useMemo(
    () => staffMembers.find((member) => member.id === profile?.staff_id) || null,
    [staffMembers, profile?.staff_id],
  )
  // La dueña (o la cuenta general del salón) ve todo; barberos y estilistas, lo suyo.
  const isManager = !myStaff || Boolean(myStaff.is_owner)
  useEffect(() => {
    if (!isManager && view === 'settings') setView('list')
  }, [isManager, view])
  // Reputación de los clientes con citas abiertas (para el equipo).
  const reputationKey = useMemo(
    () =>
      [...new Set(appointments.filter((item) => item.customer_id).map((item) => item.customer_id))].sort().join(','),
    [appointments],
  )
  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin' || !reputationKey) return undefined
    let active = true
    getCustomerReputations(reputationKey.split(','))
      .then((map) => active && setReputations(map))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [reputationKey, profile?.role])
  // Guía del panel: una vez por celular, la primera vez que entra alguien del equipo.
  useEffect(() => {
    if (profile?.role !== 'admin') return undefined
    let done = true
    try {
      done = window.localStorage.getItem('hairstyle_admin_guide_done') === '1'
    } catch {
      /* sin almacenamiento */
    }
    if (done) return undefined
    const timer = window.setTimeout(() => {
      setView('list')
      setAdminGuide(true)
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [profile?.role])
  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return undefined
    let active = true
    listStaffAccounts()
      .then((rows) => active && setStaffAccounts(Object.fromEntries(rows.map((row) => [row.staff_id, row.email]))))
      .catch(() => active && setStaffAccounts({}))
    return () => {
      active = false
    }
  }, [profile?.id, profile?.role])
  const activeRemoteStaff = useMemo(() => staffMembers.filter((member) => member.active !== false), [staffMembers])

  useEffect(() => {
    if (!profile?.role) return
    setRole(profile.role)
    setView(profile.role === 'client' ? 'wallet' : 'list')
  }, [profile?.id, profile?.role])

  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return undefined
    let active = true
    listServices()
      .then((remoteServices) => active && setServices(remoteServices.map(mapRemoteService)))
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
    return () => {
      active = false
    }
  }, [profile?.id, profile?.role])

  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return undefined
    let active = true
    // Las citas que reservan los clientes llegan solas: se recargan al abrir
    // la vista, con cada aviso y cada 60 s mientras la pestaña está visible.
    let lastLoad = 0
    const load = () => {
      // Varias señales a la vez (dos campanas, tiempo real) cuentan como una sola recarga.
      if (Date.now() - lastLoad < 3000) return
      lastLoad = Date.now()
      listAppointments()
        .then((remoteAppointments) => active && setAppointments(remoteAppointments.map(mapRemoteAppointment)))
        .catch((error) => {
          if (active) setAuthError(error.message)
        })
    }
    load()
    // Respaldo cada 60 s: los avisos en tiempo real ya recargan al instante.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 60000)
    window.addEventListener('hairstyle:aviso', load)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('hairstyle:aviso', load)
    }
  }, [profile?.id, profile?.role, view])

  const cash = useMemo(() => calculateDailyCash(services), [services])
  const staff = useMemo(() => calculateStaffSettlement(services, new Date(), activeStaff), [services, activeStaff])
  const report = useMemo(
    () => calculateDateRangeStats(services, statsStartDate, statsEndDate),
    [services, statsStartDate, statsEndDate],
  )
  const filteredServices = useMemo(
    () =>
      services.filter((service) =>
        String(service.client || '')
          .toLowerCase()
          .includes(searchTerm.toLowerCase()),
      ),
    [services, searchTerm],
  )

  const refreshCustomer = async (customerId) => {
    const generation = sessionGeneration.current
    const [remoteCustomer, summary] = await Promise.all([
      getCustomerById(customerId),
      getCustomerLoyaltySummary(customerId),
    ])
    if (generation !== sessionGeneration.current) return null
    const updatedCustomer = {
      ...mapRemoteCustomer(remoteCustomer, getMembershipTier),
      ...(summary ? { total_points: summary.total_points } : {}),
      total_cuts: summary?.total_cuts || 0,
      promotion_visits: summary?.promotion_visits || 0,
      promotion_used: summary?.promotion_used || false,
    }
    setCustomers((current) => {
      const exists = current.some((customer) => customer.customer_id === customerId)
      return exists
        ? current.map((customer) => (customer.customer_id === customerId ? updatedCustomer : customer))
        : [updatedCustomer, ...current]
    })
    setSelectedCustomer((current) => (current?.customer_id === customerId ? updatedCustomer : current))
    return updatedCustomer
  }

  const saveService = async (formData) => {
    const generation = sessionGeneration.current
    setServiceSaveError('')
    const formValues = {
      client: formData.get('client'),
      type: formData.get('type'),
      price: Math.round(Number.parseFloat(formData.get('price') || 0)),
      paymentMethod: formData.get('paymentMethod'),
      staff: formData.get('staff'),
      notes: formData.get('notes') || '',
      customerId: formData.get('customerId') || '',
      date: formData.get('date') ? new Date(formData.get('date')).toISOString() : new Date().toISOString(),
      operationId: formData.get('operationId') || crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
    }
    const originalPrice = formValues.price
    const promotion = isSupabaseConfigured
      ? {
          visitNumber: 0,
          originalPrice,
          discountPercentage: 0,
          discountAmount: 0,
          finalPrice: originalPrice,
        }
      : formValues.customerId
        ? calculateBarberPromotion(services, formValues.customerId, formValues)
        : {
            visitNumber: 0,
            originalPrice: formValues.price,
            discountPercentage: 0,
            discountAmount: 0,
            finalPrice: formValues.price,
          }
    const values = {
      ...formValues,
      originalPrice,
      price: isSupabaseConfigured ? originalPrice : promotion.finalPrice,
      ...promotion,
    }
    if (editingService) {
      if (isSupabaseConfigured) {
        try {
          await updateService(editingService.id, {
            clientName: formValues.client,
            serviceType: formValues.type,
            price: promotion.finalPrice,
            paymentMethod: formValues.paymentMethod,
            notes: formValues.notes,
            date: formValues.date,
          })
          if (generation !== sessionGeneration.current) return
        } catch (error) {
          setServiceSaveError(error.message)
          throw error
        }
      }
      setServices((current) =>
        current.map((service) => (service.id === editingService.id ? { ...service, ...values } : service)),
      )
      setEditingService(null)
    } else {
      let savedValues = { ...values, id: Date.now() }
      if (isSupabaseConfigured) {
        try {
          const selectedStaff = staffMembers.find((staff) => staff.id === values.staff || staff.name === values.staff)
          if (!selectedStaff) throw new Error('Selecciona un profesional válido.')
          const remoteService = await completeStandaloneService({
            operationId: formValues.operationId,
            customerId: values.customerId || null,
            clientName: values.client,
            staffId: selectedStaff.id,
            serviceType: values.type,
            originalPrice: values.originalPrice || values.price,
            expectedFinalAmount: formData.get('expectedFinalAmount'),
            paymentMethod: values.paymentMethod,
            notes: values.notes,
          })
          if (generation !== sessionGeneration.current) return
          savedValues = {
            ...values,
            ...remoteService,
            id: remoteService.id,
            client: remoteService.client_name,
            customerId: remoteService.customer_id || '',
            staff: selectedStaff.name,
            type: remoteService.service_type,
            paymentMethod: remoteService.payment_method,
            price: remoteService.price,
            date: remoteService.created_at,
          }
        } catch (error) {
          setServiceSaveError(error.message)
          throw error
        }
      }
      setServices((current) => [savedValues, ...current])
      if (isSupabaseConfigured && values.customerId) {
        try {
          await refreshCustomer(values.customerId)
        } catch (error) {
          setAuthError(`Servicio registrado, pero no se pudo actualizar la fidelización: ${error.message}`)
        }
      }
      const customer = customers.find((item) => item.customer_id === values.customerId)
      if (customer && !isSupabaseConfigured) {
        const result = addPointsTransaction(customer, values, values.staff)
        setCustomers((current) =>
          current.map((item) => (item.customer_id === customer.customer_id ? result.customer : item)),
        )
        setPointsLedger((current) => [result.transaction, ...current])
      }
      if (pendingAppointmentId !== null) {
        if (isSupabaseConfigured) {
          try {
            await updateAppointmentStatus(pendingAppointmentId, APPOINTMENT_STATUS.COMPLETED)
          } catch (error) {
            setServiceSaveError(error.message)
            throw error
          }
        }
        setAppointments((current) => current.filter((appointment) => appointment.id !== pendingAppointmentId))
        setPendingAppointmentId(null)
      }
    }
    setView('list')
  }

  const removeService = (id) => {
    if (isSupabaseConfigured) {
      setAuthError('Los servicios productivos no se eliminan desde la interfaz. Registra un ajuste auditado.')
      return
    }
    if (window.confirm('¿Deseas eliminar este registro?'))
      setServices((current) => current.filter((service) => service.id !== id))
  }

  const getIcon = (type) => {
    const Icon = icons[type] || MoreHorizontal
    return <Icon className="w-6 h-6" />
  }

  const confirmAppointmentRaw = async (appointment) => {
    const generation = sessionGeneration.current
    setAppointmentActionLoadingId(appointment.id)
    setAppointmentActionError(null)
    try {
      if (isSupabaseConfigured) {
        const updated = await updateAppointmentStatus(appointment.id, APPOINTMENT_STATUS.CONFIRMED)
        if (generation !== sessionGeneration.current) return
        setAppointments((current) =>
          current.map((item) => (item.id === updated.id ? { ...item, ...updated, status: updated.status } : item)),
        )
      } else {
        setAppointments((current) =>
          current.map((item) =>
            item.id === appointment.id ? { ...item, status: APPOINTMENT_STATUS.CONFIRMED } : item,
          ),
        )
      }
    } catch (error) {
      setAppointmentActionError({ appointmentId: appointment.id, message: error.message })
    } finally {
      setAppointmentActionLoadingId(null)
    }
  }

  // Solicitudes sobre la cita (cancelación, cambio de hora): el servidor devuelve la fila actualizada.
  const runAppointmentRequest = async (appointment, action) => {
    setAppointmentActionError(null)
    setAppointmentActionLoadingId(appointment.id)
    try {
      const row = await action()
      if (row?.id) {
        setAppointments((current) =>
          current.map((item) =>
            item.id === row.id
              ? mapRemoteAppointment({ ...item, ...row, staff: item.staff, customers: item.customers })
              : item,
          ),
        )
      }
    } catch (error) {
      setAppointmentActionError({ appointmentId: appointment.id, message: error.message })
    } finally {
      setAppointmentActionLoadingId(null)
    }
  }

  const updateAppointmentWorkflowStatusRaw = async (appointment, status) => {
    const generation = sessionGeneration.current
    setAppointmentActionLoadingId(appointment.id)
    setAppointmentActionError(null)
    try {
      let updated
      if (isSupabaseConfigured && status === 'En atención') {
        updated = await startAppointment(appointment.id)
      } else {
        updated = isSupabaseConfigured
          ? await updateAppointmentStatus(appointment.id, status)
          : {
              ...appointment,
              status,
              ...(status === 'En atención' ? { started_at: appointment.started_at || new Date().toISOString() } : {}),
            }
      }
      if (generation !== sessionGeneration.current) return
      setAppointments((current) => current.map((item) => (item.id === appointment.id ? { ...item, ...updated } : item)))
    } catch (error) {
      setAppointmentActionError({ appointmentId: appointment.id, message: error.message })
    } finally {
      setAppointmentActionLoadingId(null)
    }
  }

  const walkInRef = useRef(false)
  const registerWalkIn = async (details) => {
    // Un toque = una llegada, aunque se toque varias veces seguidas.
    if (walkInRef.current) return
    walkInRef.current = true
    try {
      await registerWalkInOnce(details)
    } finally {
      walkInRef.current = false
    }
  }
  const registerWalkInOnce = async (details) => {
    const generation = sessionGeneration.current
    setWalkInLoading(true)
    setWalkInError('')
    try {
      const availableStaff = staffMembers.length
        ? staffMembers
        : activeStaff.map((staff, index) => ({ id: `local-${index}`, name: staff.name }))
      if (isSupabaseConfigured) {
        const created = await createWalkInAppointment(details)
        if (generation !== sessionGeneration.current) return
        setAppointments((current) => [
          mapRemoteAppointment({ ...created, staff: availableStaff.find((staff) => staff.id === created.staff_id) }),
          ...current,
        ])
      } else {
        setAppointments((current) => [
          {
            id: Date.now(),
            client: details.clientName,
            client_name: details.clientName,
            type: details.serviceType,
            service_type: details.serviceType,
            date: new Date().toISOString(),
            status: 'En espera',
            appointment_type: 'Walk-in',
            staffId: details.staffId,
            staffName: availableStaff.find((staff) => staff.id === details.staffId)?.name || 'Sin asignar',
            duration_minutes: details.durationMinutes,
          },
          ...current,
        ])
      }
      setShowWalkIn(false)
    } catch (error) {
      setWalkInError(error.message)
    } finally {
      setWalkInLoading(false)
    }
  }

  const completeAppointment = async (details) => {
    const generation = sessionGeneration.current
    setCompletionLoading(true)
    setCompletionError('')
    try {
      if (isSupabaseConfigured) {
        const service = await completeAppointmentWithService(details)
        if (generation !== sessionGeneration.current) return
        setServices((current) => [
          mapRemoteService({ ...service, staff: staffMembers.find((staff) => staff.id === service.staff_id) }),
          ...current,
        ])
        if (service.customer_id) {
          try {
            await refreshCustomer(service.customer_id)
          } catch (error) {
            setAuthError(`Atención cerrada, pero no se pudo actualizar la fidelización: ${error.message}`)
          }
        }
        if (generation !== sessionGeneration.current) return
      } else {
        const appointment = appointments.find((item) => item.id === details.appointmentId)
        if (!appointment) throw new Error('La atención seleccionada ya no está disponible.')
        const customer = customers.find(
          (item) => item.customer_id === (appointment.customer_id || appointment.customerId),
        )
        const serviceValues = {
          customerId: customer?.customer_id || '',
          type: appointment.type || appointment.service_type,
          staff: appointment.staffName || 'Sin asignar',
          price: Number(details.price),
        }
        const promotion = customer
          ? calculateBarberPromotion(services, customer.customer_id, serviceValues)
          : {
              finalPrice: serviceValues.price,
              originalPrice: serviceValues.price,
              discountPercentage: 0,
              discountAmount: 0,
            }
        const completedService = {
          id: Date.now(),
          client: appointment.client || appointment.client_name,
          customerId: serviceValues.customerId,
          staff: serviceValues.staff,
          type: serviceValues.type,
          price: promotion.finalPrice,
          originalPrice: promotion.originalPrice,
          discountPercentage: promotion.discountPercentage,
          discountAmount: promotion.discountAmount,
          paymentMethod: details.paymentMethod,
          notes: details.notes,
          date: new Date().toISOString(),
          appointmentId: appointment.id,
        }
        setServices((current) => [completedService, ...current])
        if (customer) {
          const result = addPointsTransaction(customer, completedService, serviceValues.staff)
          setCustomers((current) =>
            current.map((item) => (item.customer_id === customer.customer_id ? result.customer : item)),
          )
          setPointsLedger((current) => [result.transaction, ...current])
        }
      }
      setAppointments((current) =>
        current.map((item) =>
          item.id === details.appointmentId
            ? { ...item, status: APPOINTMENT_STATUS.COMPLETED, completed_at: new Date().toISOString() }
            : item,
        ),
      )
      setCompletionAppointment(null)
    } catch (error) {
      setCompletionError(error.message)
      throw error
    } finally {
      setCompletionLoading(false)
    }
  }

  const rejectAppointmentRaw = async (appointmentId) => {
    const generation = sessionGeneration.current
    setAppointmentActionLoadingId(appointmentId)
    setAppointmentActionError(null)
    if (isSupabaseConfigured) {
      try {
        const updated = await updateAppointmentStatus(appointmentId, APPOINTMENT_STATUS.REJECTED)
        if (generation !== sessionGeneration.current) return
        setAppointments((current) =>
          current.map((item) => (item.id === updated.id ? { ...item, ...updated, status: updated.status } : item)),
        )
      } catch (error) {
        setAppointmentActionError({ appointmentId, message: error.message })
      } finally {
        setAppointmentActionLoadingId(null)
      }
      return
    }
    setAppointments((current) => current.filter((appointment) => appointment.id !== appointmentId))
    setAppointmentActionLoadingId(null)
  }

  // Botones de asistencia en "Hoy": devuelven la cita actualizada o lanzan el error.
  const runTodayAction = async (appointment, call) => {
    if (actionsInFlight.current.has(appointment.id)) return appointment
    actionsInFlight.current.add(appointment.id)
    setAppointmentActionLoadingId(appointment.id)
    try {
      const updated = isSupabaseConfigured ? await call() : null
      const merged = updated || appointment
      setAppointments((current) => current.map((item) => (item.id === appointment.id ? { ...item, ...merged } : item)))
      return merged
    } finally {
      actionsInFlight.current.delete(appointment.id)
      setAppointmentActionLoadingId(null)
    }
  }
  const todayActions = {
    onConfirm: (appointment) =>
      runTodayAction(appointment, () => updateAppointmentStatus(appointment.id, APPOINTMENT_STATUS.CONFIRMED)),
    onReject: (appointmentId) => {
      const appointment = appointments.find((item) => item.id === appointmentId)
      return runTodayAction(appointment, () => updateAppointmentStatus(appointmentId, APPOINTMENT_STATUS.REJECTED))
    },
    onArrived: (appointment) => runTodayAction(appointment, () => markAppointmentArrived(appointment.id)),
    onNoShow: (appointment) => runTodayAction(appointment, () => updateAppointmentStatus(appointment.id, 'No asistió')),
    onStart: (appointment) => runTodayAction(appointment, () => startAppointment(appointment.id)),
    onClose: (appointment, outcome) => runTodayAction(appointment, () => closeOpenAppointment(appointment.id, outcome)),
  }

  // «Terminar y cobrar» abre el formulario de cobro arriba de la pantalla en la que esté (Hoy o Agenda).
  const openCompletion = (appointment) => {
    setCompletionAppointment(appointment)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const completionForm = completionAppointment && (
    <CompleteAppointmentForm
      key={completionAppointment.id}
      appointment={completionAppointment}
      onSubmit={completeAppointment}
      onCancel={() => setCompletionAppointment(null)}
      loading={completionLoading}
      error={completionError}
      onCalculate={isSupabaseConfigured ? calculateServiceCheckout : undefined}
      catalog={remoteServiceTypes}
    />
  )

  const createLoyaltyCustomer = async (formData) => {
    const generation = sessionGeneration.current
    const customer = createCustomer({
      name: formData.get('name'),
      phone: formData.get('phone'),
      email: formData.get('email') || '',
    })
    let savedCustomer = customer
    if (isSupabaseConfigured) {
      try {
        const remoteCustomer = await registerCustomer({
          name: customer.name,
          phone: customer.phone,
          email: customer.email,
          alias: formData.get('alias') || '',
          qrNfcToken: customer.nfc_qr_token,
        })
        savedCustomer = {
          ...customer,
          ...remoteCustomer,
          customer_id: remoteCustomer.id,
          nfc_qr_token: remoteCustomer.qr_nfc_token,
          total_points: remoteCustomer.total_points,
          membership_tier: getMembershipTier(remoteCustomer.total_points),
        }
        if (generation !== sessionGeneration.current) return
      } catch (error) {
        setAuthError(error.message)
        return
      }
    }
    setCustomers((current) => [savedCustomer, ...current])
    if (!isSupabaseConfigured) {
      setPointsLedger((current) => [
        {
          transaction_id: `welcome_${savedCustomer.customer_id}`,
          customer_id: savedCustomer.customer_id,
          points_earned: WELCOME_POINTS,
          service_type: 'Bono de bienvenida',
          staff_name: 'Sistema',
          date: savedCustomer.created_at,
        },
        ...current,
      ])
    }
    setSelectedCustomer(savedCustomer)
  }

  const handleAdjustPoints = async ({ pointsDelta, reason }) => {
    if (!selectedCustomer || !Number.isInteger(pointsDelta) || pointsDelta === 0) {
      setAdjustmentMessage('El ajuste debe ser un número entero distinto de cero.')
      return
    }
    setAdjustmentLoading(true)
    setAdjustmentMessage('')
    try {
      await adjustCustomerPoints(selectedCustomer.customer_id, pointsDelta, reason)
      await refreshCustomer(selectedCustomer.customer_id)
      setAdjustmentMessage('Ajuste registrado correctamente.')
    } catch (error) {
      setAdjustmentMessage(error.message)
    } finally {
      setAdjustmentLoading(false)
    }
  }

  const handleRoleChange = (nextRole) => {
    if (nextRole === 'logout' && isSupabaseConfigured) {
      setSession(null)
      setProfile(null)
      setCustomers([])
      setCustomerServiceHistory([])
      setRole(null)
      setView('wallet')
      signOut().catch((error) => setAuthError(error.message))
      return
    }
    setRole(nextRole)
    setView(nextRole === 'client' ? 'wallet' : 'list')
  }

  const handleViewChange = (nextView) => {
    setEditingService(null)
    setServiceDraft(null)
    setPendingAppointmentId(null)
    setSelectedCustomer(null)
    setView(nextView)
  }

  const handleLogin = async (credentials) => {
    setAuthError('')
    setAuthLoading(true)
    setTeamLogin(true)
    try {
      await signIn(credentials)
    } catch (error) {
      setAuthError(error.message)
      setAuthLoading(false)
    }
  }

  // mode: 'card' (tarjeta escaneada), 'create' (tarjeta nueva) o 'email' (ya tiene Wallet)
  const handleRequestMagicLink = async ({ mode, token, name, email, phone, alias }) => {
    setClientAuthError('')
    setTeamLogin(false)
    try {
      if (mode === 'card' || mode === 'create') {
        // La invitación se valida en claim_pending_enrollment cuando el correo
        // ya fue verificado por el magic link.
        await createEnrollmentInvitation({
          email,
          qrNfcToken: token,
          name,
          phone,
          alias,
          purpose: mode === 'create' ? 'Self-enrollment' : 'Link-existing-card',
        })
        await requestClientMagicLink(email)
      } else {
        // Cliente que ya tiene Wallet: solo inicia sesión, nunca crea usuarios.
        await requestClientMagicLink(email, { allowSignUp: false })
      }
    } catch (error) {
      setClientAuthError(
        /failed to fetch|networkerror|load failed/i.test(error.message)
          ? 'No pudimos conectar con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.'
          : error.message,
      )
      throw error
    }
  }

  // Sexo del cliente (ordena los servicios). Se guarda una vez; si lo eligió al registrarse,
  // se aplica solo al entrar por primera vez.
  const saveMyGender = async (gender) => {
    await setMyGender(gender)
    try {
      window.localStorage.removeItem(PENDING_GENDER_KEY)
    } catch {
      // sin almacenamiento local
    }
    setCustomers((current) => current.map((item, index) => (index === 0 ? { ...item, gender } : item)))
  }

  const myGender = role === 'client' ? customers[0]?.gender : 'n/a'
  const myCustomerId = role === 'client' ? customers[0]?.id : null
  useEffect(() => {
    if (!isSupabaseConfigured || !myCustomerId || myGender) return
    const pending = readPendingGender()
    if (pending) saveMyGender(pending).catch(() => {})
  }, [myCustomerId, myGender])

  const clientBookingRef = useRef(false)
  const handleClientAppointment = async (details) => {
    if (clientBookingRef.current) return false
    clientBookingRef.current = true
    setAppointmentLoading(true)
    setAppointmentMessage('')
    try {
      const validationError = validateAppointmentRequest(details.appointmentDate)
      if (validationError) throw new Error(validationError)
      const appointmentDate = new Date(details.appointmentDate)
      const created = await createAppointment({
        ...details,
        appointmentDate: appointmentDate.toISOString(),
        durationMinutes: getServiceDurationMinutes(details.serviceType, effectiveSettings.serviceCatalog),
      })
      // La confirmación automática corre en la base: se lee el estado final.
      const confirmed = created?.status === 'Confirmada' || (await getAppointmentStatus(created?.id)) === 'Confirmada'
      setAppointmentMessage(
        confirmed
          ? '¡Listo! Tu cita quedó confirmada. La ves arriba, en «Mis citas».'
          : 'Listo, pediste tu cita. El salón la confirmará pronto; la ves arriba, en «Mis citas».',
      )
      window.dispatchEvent(new CustomEvent('hairstyle:aviso'))
      return true
    } catch (error) {
      setAppointmentMessage(error.message)
      return false
    } finally {
      clientBookingRef.current = false
      setAppointmentLoading(false)
    }
  }

  const loadAppointmentAvailability = ({ date, durationMinutes, staffId, serviceType }) =>
    getAppointmentSlotGrid({ date, durationMinutes, staffId, serviceType })

  const confirmAppointment = guardAction(confirmAppointmentRaw, (appointment) => appointment.id)
  const rejectAppointment = guardAction(rejectAppointmentRaw, (appointmentId) => appointmentId)
  const updateAppointmentWorkflowStatus = guardAction(
    updateAppointmentWorkflowStatusRaw,
    (appointment) => appointment.id,
  )

  if (!isSupabaseConfigured && !isLocalDemoEnabled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#121212] px-4 text-center text-[#f7f2ea]">
        <div className="max-w-lg rounded-3xl bg-[#1d1d1d] p-8">
          <h1 className="text-2xl font-black">Configuración pendiente</h1>
          <p className="mt-3 text-sm text-[#a59e92]">
            Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env y reinicia Vite. El modo local solo
            está disponible si VITE_ENABLE_LOCAL_DEMO=true.
          </p>
        </div>
      </div>
    )
  }

  if (isSupabaseConfigured && authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#121212] text-[#e4c88a]">
        Cargando sesión...
      </div>
    )
  }

  if (isSupabaseConfigured && session && passwordRecovery) {
    return (
      <NewPasswordView
        onDone={() => {
          window.history.replaceState({}, '', window.location.pathname)
          setPasswordRecovery(false)
        }}
      />
    )
  }

  if (isSupabaseConfigured && !session) {
    return (
      <LoginView
        onSubmit={handleLogin}
        onRequestMagicLink={handleRequestMagicLink}
        error={authError}
        clientError={clientAuthError}
        loading={authLoading}
        enrollmentMode={enrollmentMode}
        initialCardToken={initialCardToken}
        checkinMode={Boolean(pendingCheckin)}
        onCheckinScanned={(value) => {
          try {
            window.localStorage.setItem(PENDING_CHECKIN_KEY, JSON.stringify(value))
          } catch {
            /* sin almacenamiento */
          }
          setPendingCheckin(value)
        }}
      />
    )
  }

  if (isSupabaseConfigured && session && !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#121212] px-4 text-center text-[#f7f2ea]">
        <div className="max-w-md rounded-3xl bg-[#1d1d1d] p-8">
          {isTeamSession(session) ? (
            <>
              <h1 className="font-serif text-3xl font-bold italic">Tu cuenta está creada</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#cfc6b8]">
                Falta un paso: dile a Luz Marina que te active en <strong>Ajustes › Equipo</strong>, escribiendo el
                correo <strong className="text-[#e4c88a]">{session.user?.email}</strong> en tu nombre y tocando
                “Vincular”. Después cierra sesión y vuelve a entrar.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-serif text-3xl font-bold italic">No pudimos abrir tu Wallet</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#cfc6b8]">
                El enlace del correo vence a los 30 minutos y sirve una sola vez. Cierra sesión y vuelve a pedirlo con{' '}
                <strong className="text-[#e4c88a]">{session.user?.email}</strong> desde “Crear mi Wallet” o “Ya tengo
                Wallet”.
              </p>
              {authError && <p className="mt-4 text-sm font-bold text-red-300">{authError}</p>}
            </>
          )}
          <button
            type="button"
            onClick={() => handleRoleChange('logout')}
            className="mt-6 rounded-xl bg-[#c9a15c] px-4 py-3 text-xs font-black uppercase text-[#121212]"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    )
  }

  const content = (
    <Suspense
      fallback={
        <div role="status" className="rounded-2xl bg-white p-5 text-sm font-bold text-slate-500">
          Cargando módulo...
        </div>
      }
    >
      <>
        {role && authError && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl bg-red-50 p-4 text-sm font-bold text-red-800"
          >
            <span>{authError}</span>
            <button type="button" onClick={() => setAuthError('')} className="shrink-0 underline">
              Cerrar aviso
            </button>
          </div>
        )}
        {role === 'admin' && view === 'list' && (
          <div className="space-y-6 animate-in fade-in duration-500">
            {completionForm}
            <AdminToday
              {...todayActions}
              onComplete={openCompletion}
              reputations={reputations}
              actionLoadingId={appointmentActionLoadingId}
              myName={myStaff?.name || ''}
              isManager={isManager}
              onGuide={() => setAdminGuide(true)}
              appointments={appointments}
              cash={cash}
              staff={staff}
              onGoAgenda={() => handleViewChange('appointments')}
              onRegister={() => (isSupabaseConfigured ? setQuickCharge({}) : handleViewChange('add'))}
              onScanCard={isSupabaseConfigured ? () => setQuickCharge({ scan: true }) : undefined}
              arrivals={
                isSupabaseConfigured ? (
                  <ArrivalsQueue
                    defaultStaffId={myStaff?.id || ''}
                    staffMembers={activeRemoteStaff}
                    catalog={remoteServiceTypes}
                    onCompleted={(service) => {
                      if (!service?.id) return
                      setServices((current) => [
                        mapRemoteService({
                          ...service,
                          staff: staffMembers.find((member) => member.id === service.staff_id),
                        }),
                        ...current.filter((item) => item.id !== service.id),
                      ])
                    }}
                  />
                ) : null
              }
            />
            <ServiceList
              services={filteredServices}
              searchTerm={searchTerm}
              onSearch={setSearchTerm}
              onRemove={removeService}
              allowRemove={isLocalDemoEnabled}
              onEdit={(service) => {
                setEditingService(service)
              }}
              allowEdit={!isSupabaseConfigured}
              getIcon={getIcon}
            />
          </div>
        )}
        {role === 'admin' && view === 'loyalty' && (
          <LoyaltyPanel
            customers={customers}
            onLookup={lookupCustomerCard}
            onCreate={createLoyaltyCustomer}
            onSelect={setSelectedCustomer}
            selectedCustomer={selectedCustomer}
            onCloseProfile={() => setSelectedCustomer(null)}
            onAdjustPoints={isSupabaseConfigured ? handleAdjustPoints : undefined}
            adjustmentLoading={adjustmentLoading}
            adjustmentMessage={adjustmentMessage}
            onCustomerUpdated={refreshCustomer}
            onRegisterService={(customer) =>
              isSupabaseConfigured
                ? setQuickCharge({ customerId: customer?.customer_id || customer?.id || '' })
                : handleViewChange('add')
            }
          >
            {isSupabaseConfigured && <PendingRedemptions />}
          </LoyaltyPanel>
        )}
        {role === 'admin' && view === 'settings' && isManager && isSupabaseConfigured && (
          <div className="mb-5">
            <AutoConfirmSettings loadRules={getBookingRules} onToggle={setAutoConfirm} />
            <div className="mt-5">
              <TelegramAlertSettings
                api={{
                  load: getSalonAlerts,
                  saveToken: setTelegramToken,
                  linkStart: telegramLinkStart,
                  linkFinish: telegramLinkFinish,
                  setEnabled: setSalonAlertsEnabled,
                  test: testSalonAlert,
                }}
              />
            </div>
          </div>
        )}
        {role === 'admin' && view === 'settings' && isManager && (
          <SettingsPanel
            key={JSON.stringify(effectiveSettings) + JSON.stringify(staffAccounts)}
            accounts={staffAccounts}
            onLinkAccount={
              isSupabaseConfigured
                ? async (staffId, email) => {
                    const saved = await linkStaffAccount(staffId, email)
                    return saved
                  }
                : undefined
            }
            extraTabs={
              isSupabaseConfigured ? [{ id: 'nfc', label: 'NFC y QR', content: <PublicEnrollmentCard /> }] : []
            }
            settings={effectiveSettings}
            remote={isSupabaseConfigured}
            saving={settingsSaving}
            onSave={async (nextSettings) => {
              if (!isSupabaseConfigured) {
                const stored = { ...nextSettings, serviceTypes: nextSettings.serviceCatalog.map((item) => item.name) }
                setSettings(normalizeSettings(stored))
                window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(stored))
                setView('list')
                return
              }
              setSettingsSaving(true)
              try {
                await saveSalonConfiguration(nextSettings, effectiveSettings)
                const [nextStaff, nextTypes, nextPromotionStaff] = await Promise.all([
                  listStaff(),
                  listServiceTypes(),
                  getBarberPromotionStaff(),
                ])
                setStaffMembers(nextStaff)
                setRemoteServiceTypes(nextTypes)
                setPromotionStaffId(nextPromotionStaff)
                setView('list')
              } finally {
                setSettingsSaving(false)
              }
            }}
          />
        )}
        {role === 'client' && view === 'wallet' && isSupabaseConfigured && (
          <ClientHome
            customer={customers[0]}
            visits={visits}
            history={customerServiceHistory}
            checkinResult={checkinResult}
            onDismissCheckin={() => setCheckinResult(null)}
            onScanCheckin={(value) => setPendingCheckin(value)}
            installHint={<InstallHint />}
            appointments={
              <ClientAppointments
                customer={customers[0]}
                refreshKey={appointmentMessage}
                loadAvailability={loadAppointmentAvailability}
              />
            }
            openTab={clientTab}
            onSaveContact={async (phone, alias) => {
              await setMyContact(phone, alias)
              await refreshCustomer(customers[0]?.id)
            }}
            onSaveFinish={async (finish) => {
              if (!isLocalDemoEnabled) await setMyCardFinish(finish)
              setCustomers((current) =>
                current.map((item, index) => (index === 0 ? { ...item, card_finish: finish } : item)),
              )
            }}
            onSavePhoto={async (blob) => {
              const previous = customers[0]?.photo_path
              const path = isLocalDemoEnabled ? URL.createObjectURL(blob) : await uploadMyCardPhoto(blob)
              if (!isLocalDemoEnabled) {
                await setMyCardPhoto(path)
                if (previous) removeCardPhotoFile(previous).catch(() => {})
              }
              setCustomers((current) =>
                current.map((item, index) => (index === 0 ? { ...item, photo_path: path } : item)),
              )
            }}
            onRemovePhoto={async () => {
              const previous = customers[0]?.photo_path
              if (!isLocalDemoEnabled) {
                await setMyCardPhoto(null)
                if (previous) removeCardPhotoFile(previous).catch(() => {})
              }
              setCustomers((current) =>
                current.map((item, index) => (index === 0 ? { ...item, photo_path: null } : item)),
              )
            }}
            loadPhotoUrl={isLocalDemoEnabled ? demoPhotoUrl : getCardPhotoUrl}
            loadReputation={isSupabaseConfigured ? getMyReputation : undefined}
            rewards={<ClientRewards customer={customers[0]} onCustomerUpdated={refreshCustomer} />}
            booking={
              <ClientAppointmentForm
                customer={customers[0]}
                serviceTypes={effectiveSettings.serviceTypes}
                serviceCatalog={effectiveSettings.serviceCatalog}
                loadAvailability={loadAppointmentAvailability}
                loadStaff={listBookableStaff}
                onSubmit={handleClientAppointment}
                onSaveGender={isSupabaseConfigured ? saveMyGender : undefined}
                loading={appointmentLoading}
                message={appointmentMessage}
              />
            }
          />
        )}
        {role === 'client' && view === 'wallet' && !isSupabaseConfigured && (
          <ClientWallet customers={customers} customerId={walletCustomerId} onCustomerChange={setWalletCustomerId} />
        )}
        {role === 'admin' && view === 'stats' && (
          <MoneyReport
            myName={myStaff?.name || ''}
            isOwner={isManager}
            services={report.filteredServices}
            income={report.income}
            dailyData={report.dailyData}
            maxDaily={report.maxDaily}
            startDate={statsStartDate}
            endDate={statsEndDate}
            onStartDateChange={setStatsStartDate}
            onEndDateChange={setStatsEndDate}
            staff={activeStaff.map((member) => ({
              ...member,
              percentage: member.percentage > 1 ? member.percentage / 100 : member.percentage,
            }))}
            onCsv={() => downloadCsvReport(report.filteredServices, statsStartDate, statsEndDate)}
            onExcel={() => downloadExcelReport(report.filteredServices, statsStartDate, statsEndDate)}
            onPdf={() => {
              try {
                printPdfReport(report.filteredServices, statsStartDate, statsEndDate, report.income)
              } catch (error) {
                window.alert(error.message)
              }
            }}
          />
        )}
        {role === 'admin' && adminGuide && view === 'list' && (
          <Suspense fallback={null}>
            <AdminGuide isManager={isManager} onClose={() => setAdminGuide(false)} />
          </Suspense>
        )}
        {role === 'admin' && quickCharge && (
          <Suspense fallback={null}>
            <QuickCharge
              customers={customers}
              staffMembers={activeRemoteStaff}
              catalog={remoteServiceTypes}
              myStaffId={myStaff?.id || ''}
              startScanning={Boolean(quickCharge.scan)}
              presetCustomerId={quickCharge.customerId || ''}
              onClose={() => setQuickCharge(null)}
              onFullForm={() => {
                setQuickCharge(null)
                handleViewChange('add')
              }}
              onDone={(service, customerId) => {
                if (service?.id) {
                  setServices((current) => [
                    mapRemoteService({
                      ...service,
                      staff: staffMembers.find((member) => member.id === service.staff_id),
                    }),
                    ...current.filter((item) => item.id !== service.id),
                  ])
                }
                if (customerId) refreshCustomer(customerId).catch(() => {})
              }}
            />
          </Suspense>
        )}
        {role === 'admin' && view === 'add' && (
          <ServiceForm
            initialService={serviceDraft}
            customers={customers}
            staffMembers={isSupabaseConfigured ? activeRemoteStaff : activeStaff.map((member) => member.name)}
            serviceTypes={effectiveSettings.serviceTypes}
            onLookup={isSupabaseConfigured ? lookupCustomerCard : undefined}
            onCalculate={isSupabaseConfigured ? calculateServiceCheckout : undefined}
            error={serviceSaveError}
            onSubmit={saveService}
            onCancel={() => {
              setServiceDraft(null)
              setPendingAppointmentId(null)
              setView('list')
            }}
          />
        )}
        {editingService && (
          <EditServiceModal
            service={editingService}
            customers={customers}
            staffMembers={isSupabaseConfigured ? activeRemoteStaff : activeStaff.map((member) => member.name)}
            serviceTypes={effectiveSettings.serviceTypes}
            onSubmit={saveService}
            onCancel={() => setEditingService(null)}
          />
        )}
        {role === 'admin' && view === 'appointments' && (
          <div className="space-y-6 animate-in fade-in">
            {showWalkIn && (
              <WalkInForm
                customers={customers}
                staffMembers={
                  isSupabaseConfigured
                    ? activeRemoteStaff
                    : activeStaff.map((staff, index) => ({ id: `local-${index}`, name: staff.name }))
                }
                serviceTypes={effectiveSettings.serviceTypes}
                onLookup={isSupabaseConfigured ? lookupCustomerCard : undefined}
                onSubmit={registerWalkIn}
                loading={walkInLoading}
                error={walkInError}
              />
            )}
            {completionForm}
            <div className="flex justify-end">
              {isLocalDemoEnabled && !isSupabaseConfigured && (
                <button
                  onClick={() =>
                    setAppointments((current) => [
                      {
                        id: Date.now(),
                        client: 'Cliente Simulada',
                        type: 'Coloración',
                        date: new Date().toISOString(),
                        source: 'WhatsApp Bot',
                        status: APPOINTMENT_STATUS.PENDING,
                      },
                      ...current,
                    ])
                  }
                  className="bg-green-500 text-white px-5 py-2.5 rounded-2xl font-black text-xs uppercase"
                >
                  Crear cita simulada (demo)
                </button>
              )}
            </div>
            <VisualAppointmentCalendar
              loadAvailability={isSupabaseConfigured ? loadAppointmentAvailability : undefined}
              onResolveCancel={(appointment, accept) =>
                runAppointmentRequest(appointment, () => resolveAppointmentCancellation(appointment.id, accept))
              }
              onAcceptProposal={(appointment) =>
                runAppointmentRequest(appointment, () => acceptAppointmentProposal(appointment.id))
              }
              onPropose={(appointment, slot, note) =>
                runAppointmentRequest(appointment, () => proposeAppointmentTime(appointment.id, slot, note))
              }
              defaultStaffId={myStaff?.id || ''}
              appointments={appointments}
              onConfirm={confirmAppointment}
              onReject={rejectAppointment}
              onStart={(appointment) => updateAppointmentWorkflowStatus(appointment, 'En atención')}
              onComplete={openCompletion}
              onNoShow={(appointment) => updateAppointmentWorkflowStatus(appointment, 'No asistió')}
              onArrived={(appointment) => runTodayAction(appointment, () => markAppointmentArrived(appointment.id))}
              reputations={reputations}
              onWalkIn={() => setShowWalkIn((value) => !value)}
              actionLoadingId={appointmentActionLoadingId}
              actionError={appointmentActionError}
            />
          </div>
        )}
      </>
    </Suspense>
  )
  return role === 'admin' ? (
    <AdminView
      view={view}
      onViewChange={handleViewChange}
      canManage={isManager}
      onRoleChange={handleRoleChange}
      authenticated={isSupabaseConfigured}
      bell={isSupabaseConfigured ? <NotificationBell forSalon onOpen={() => handleViewChange('appointments')} /> : null}
    >
      {content}
    </AdminView>
  ) : (
    <ClientView
      onRoleChange={handleRoleChange}
      authenticated={isSupabaseConfigured}
      bell={
        isSupabaseConfigured ? (
          <NotificationBell onOpen={() => setClientTab({ tab: 'tarjeta', at: Date.now() })} />
        ) : null
      }
    >
      {content}
    </ClientView>
  )
}
