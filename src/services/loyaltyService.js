import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'

const requireSupabase = () => {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.')
  }
  return supabase
}

// Traduce errores técnicos de PostgreSQL a mensajes para el usuario.
export const toFriendlyError = (error) => {
  if (error?.code === '23P01') {
    return new Error('Ese horario acaba de ser reservado por otra persona. Elige otro horario.')
  }
  if (error?.code === '23505') {
    return new Error('Ya existe un registro con esos datos.')
  }
  return error
}

export async function registerCustomer({ name, phone, email, qrNfcToken, alias }) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customers')
    .insert({
      name: name.trim(),
      phone: phone.trim(),
      alias: alias?.trim() || null,
      email: email?.trim() || null,
      qr_nfc_token: qrNfcToken,
    })
    .select()
    .single()

  if (error?.code === '23505') {
    throw new Error(
      /alias/.test(error.message)
        ? 'Ese alias ya lo usa otro cliente. Prueba con otro.'
        : /phone/.test(error.message)
          ? 'Ese celular ya tiene una tarjeta. Búscalo en la lista.'
          : error.message,
    )
  }
  if (error) throw error
  return data
}

export async function lookupCustomerCard(qrNfcToken) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('lookup_customer_card', {
    p_token: qrNfcToken,
  })
  if (error) throw error
  return data || []
}

export async function replaceCustomerCard({ customerId, oldToken, newToken, reason }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('replace_customer_card', {
    p_customer_id: customerId,
    p_old_token: oldToken,
    p_new_token: newToken,
    p_reason: reason,
  })
  if (error) throw error
  return data
}

export async function getCustomerLoyaltySummary(customerId) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_customer_loyalty_summary', {
    p_customer_id: customerId || null,
  })
  if (error) throw error
  return data?.[0] || null
}

export async function getCustomerLoyaltySummaries() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_customer_loyalty_summary', {
    p_customer_id: null,
  })
  if (error) throw error
  return data || []
}

export async function getCustomerById(customerId) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customers')
    .select('*, points_transactions(*)')
    .eq('id', customerId)
    .single()
  if (error) throw error
  return data
}

export async function listCustomers() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customers')
    .select('*, points_transactions(*)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function listActiveRewards() {
  const client = requireSupabase()
  const { data, error } = await client.from('rewards').select('*').eq('active', true).order('points_cost')
  if (error) throw error
  return data
}

export async function redeemReward(rewardId) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('redeem_reward', { p_reward_id: rewardId })
  if (error) throw error
  return data
}

export async function listCustomerRedemptions(customerId) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('reward_redemptions')
    .select('*, rewards(name)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function createAppointment({
  customerId,
  clientName,
  serviceType,
  appointmentDate,
  staffId = null,
  durationMinutes = 60,
  hairLength = null,
  clientNote = null,
}) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('appointments')
    .insert({
      hair_length: hairLength || null,
      client_note: clientNote?.trim() ? clientNote.trim().slice(0, 300) : null,
      customer_id: customerId || null,
      client_name: clientName.trim(),
      service_type: serviceType,
      appointment_date: appointmentDate,
      staff_id: staffId,
      duration_minutes: durationMinutes,
      source: 'Web',
    })
    .select()
    .single()

  if (error) throw toFriendlyError(error)
  return data
}

export async function listAppointments() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('appointments')
    .select('*, staff!staff_id(id, name), customers!customer_id(phone)')
    .order('appointment_date', { ascending: true })
  if (error) throw error
  return data
}

export async function listStaff() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('staff')
    .select('id, name, role, commission_percentage, is_owner, active, service_types')
    .order('name')
  if (error) throw error
  return data
}

export async function listServiceTypes() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('service_types')
    .select('name, duration_minutes, points, price, active, sort_order, audience, price_mode, description')
    .order('sort_order')
    .order('name')
  if (error) throw error
  return data
}

export async function getBarberPromotionStaff() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_barber_promotion_staff')
  if (error) throw error
  return data
}

// Guarda personal, catálogo y profesional de la promoción. Nada se borra:
// quitar = desactivar, para no romper el historial de servicios y citas.
export async function saveSalonConfiguration({ staff, serviceCatalog }, previous = { staff: [], serviceCatalog: [] }) {
  const client = requireSupabase()
  let promotionStaffId = null

  for (const member of staff) {
    const row = {
      name: member.name.trim(),
      role: member.role || (member.appliesBarberPromotion ? 'Barbería' : 'Peluquería'),
      commission_percentage: Number(member.percentage),
      is_owner: Boolean(member.isOwner),
      active: member.active !== false,
      service_types: Array.isArray(member.services) ? member.services : [],
    }
    const { data, error } = member.id
      ? await client.from('staff').update(row).eq('id', member.id).select('id').single()
      : await client.from('staff').insert(row).select('id').single()
    if (error) throw toFriendlyError(error)
    if (member.appliesBarberPromotion) promotionStaffId = data.id
  }
  const keptStaffIds = new Set(staff.map((member) => member.id).filter(Boolean))
  for (const member of previous.staff.filter((item) => item.id && !keptStaffIds.has(item.id))) {
    const { error } = await client.from('staff').update({ active: false }).eq('id', member.id)
    if (error) throw error
  }
  if (promotionStaffId) {
    const { error } = await client.rpc('set_barber_promotion_staff', { p_staff_id: promotionStaffId })
    if (error) throw error
  }

  const rows = serviceCatalog.map((item, index) => ({
    name: item.name.trim(),
    duration_minutes: Number(item.durationMinutes),
    points: Number(item.points),
    price: Number(item.price) || 0,
    active: item.active !== false,
    sort_order: (index + 1) * 10,
    audience: item.audience || 'todos',
    price_mode: item.priceMode || 'fijo',
    description: item.description?.trim() || null,
  }))
  const keptNames = new Set(rows.map((row) => row.name))
  for (const removed of previous.serviceCatalog.filter((item) => !keptNames.has(item.name))) {
    rows.push({
      name: removed.name,
      duration_minutes: removed.durationMinutes,
      points: removed.points,
      price: Number(removed.price) || 0,
      active: false,
      sort_order: 1000,
    })
  }
  if (rows.length) {
    const { error } = await client.from('service_types').upsert(rows, { onConflict: 'name' })
    if (error) throw toFriendlyError(error)
  }
}

export async function listAvailableAppointmentSlots({ date, durationMinutes, staffId = null }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_available_appointment_slots', {
    p_date: date,
    p_duration_minutes: durationMinutes,
    p_staff_id: staffId,
  })
  if (error) throw error
  return data || []
}

export async function createWalkInAppointment({ customerId, clientName, serviceType, staffId, durationMinutes }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_walk_in_appointment', {
    p_customer_id: customerId,
    p_client_name: clientName,
    p_service_type: serviceType,
    p_staff_id: staffId,
    p_duration_minutes: durationMinutes,
  })
  if (error) throw error
  return data
}

export async function startAppointment(appointmentId) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('start_appointment', {
    p_appointment_id: appointmentId,
  })
  if (error) throw error
  return data
}

export async function completeAppointmentWithService({
  appointmentId,
  price,
  expectedFinalAmount,
  paymentMethod,
  notes,
  operationId,
}) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('complete_appointment_checkout', {
    p_appointment_id: appointmentId,
    p_price: price,
    p_expected_final_amount: expectedFinalAmount,
    p_payment_method: paymentMethod,
    p_notes: notes || null,
    p_operation_id: operationId,
  })
  if (error) throw error
  return data
}

export async function completeStandaloneService({
  operationId,
  customerId,
  clientName,
  staffId,
  serviceType,
  originalPrice,
  expectedFinalAmount,
  paymentMethod,
  notes,
}) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('complete_standalone_service_checkout', {
    p_operation_id: operationId,
    p_customer_id: customerId || null,
    p_client_name: clientName,
    p_staff_id: staffId,
    p_service_type: serviceType,
    p_original_price: originalPrice,
    p_expected_final_amount: expectedFinalAmount,
    p_payment_method: paymentMethod,
    p_notes: notes || null,
  })
  if (error) throw error
  return data
}

export async function calculateServiceCheckout({ customerId, staffId, serviceType, originalPrice }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('calculate_service_checkout', {
    p_customer_id: customerId || null,
    p_staff_id: staffId,
    p_service_type: serviceType,
    p_original_price: originalPrice,
  })
  if (error) throw error
  return data?.[0] || null
}

export async function listCustomerServiceHistory() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_customer_service_history')
  if (error) throw error
  return data || []
}

export async function updateAppointmentStatus(appointmentId, status) {
  const client = requireSupabase()
  const { data, error } = await client.from('appointments').update({ status }).eq('id', appointmentId).select().single()
  if (error) throw error
  return data
}

export async function adjustCustomerPoints(customerId, pointsDelta, reason) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('adjust_customer_points', {
    p_customer_id: customerId,
    p_points_delta: pointsDelta,
    p_reason: reason,
  })
  if (error) throw error
  return data
}

export async function listServices() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('services')
    .select('*, staff!staff_id(name)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function updateService(serviceId, values) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('services')
    .update({
      client_name: values.clientName.trim(),
      service_type: values.serviceType,
      price: values.price,
      payment_method: values.paymentMethod,
      notes: values.notes || null,
      created_at: values.date,
    })
    .eq('id', serviceId)
    .select()
    .single()
  if (error) throw error
  return data
}

// ---------- Visitas con el NFC/QR de la barbería ----------
export async function registerCustomerVisit(code, source = 'Enlace') {
  const client = requireSupabase()
  const { data, error } = await client.rpc('register_customer_visit', { p_code: code, p_source: source })
  if (error) throw error
  return data?.[0]
}

export async function listMyVisits() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customer_visits')
    .select('id, visit_date, source, created_at')
    .order('visit_date', { ascending: false })
    .limit(50)
  if (error) throw error
  return data
}

export async function listTodayVisits(today) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customer_visits')
    .select('id, source, created_at, customers(name)')
    .eq('visit_date', today)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function getCheckinCode() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_checkin_code')
  if (error) throw error
  return data
}

export async function rotateCheckinCode() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('rotate_checkin_code')
  if (error) throw error
  return data
}

// Clientes que escanearon hoy y aún no tienen servicio registrado.
export async function listPendingVisits(today) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('customer_visits')
    .select('id, source, created_at, customer_id, customers(name)')
    .eq('visit_date', today)
    .is('service_id', null)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data
}

export async function completeVisitCheckout({ visitId, staffId, serviceType, paymentMethod, operationId }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('complete_visit_checkout', {
    p_visit_id: visitId,
    p_staff_id: staffId,
    p_service_type: serviceType,
    p_payment_method: paymentMethod,
    p_operation_id: operationId,
  })
  if (error) throw toFriendlyError(error)
  return data
}

// Todas las horas del día con su disponibilidad (las ocupadas vienen con available = false).
export async function getAppointmentSlotGrid({ date, durationMinutes, staffId = null, serviceType = null }) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_appointment_slot_grid', {
    p_date: date,
    p_duration_minutes: durationMinutes,
    p_staff_id: staffId,
    p_service_type: serviceType,
  })
  if (error) throw error
  return data || []
}

export async function listBookableStaff() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_bookable_staff')
  if (error) throw error
  return data || []
}

// Próximas citas del cliente con sesión (RLS: solo las suyas).
export async function listMyAppointments(customerId) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('appointments')
    .select(
      'id, service_type, appointment_date, duration_minutes, status, staff_id, request_state, proposed_date, proposed_by, proposal_note',
    )
    .eq('customer_id', customerId)
    .gte('appointment_date', new Date(Date.now() - 60 * 60 * 1000).toISOString())
    .in('status', ['Pendiente', 'Confirmada', 'En espera', 'En atención'])
    .order('appointment_date', { ascending: true })
  if (error) throw error
  // El cliente no lee la tabla de personal: los nombres vienen de list_bookable_staff.
  const staff = await listBookableStaff().catch(() => [])
  const names = new Map(staff.map((member) => [member.id, member.name]))
  return (data || []).map((item) => ({ ...item, staff: { name: names.get(item.staff_id) || '' } }))
}

// Canjes que el salón debe entregar.
export async function listPendingRedemptions() {
  const client = requireSupabase()
  const { data, error } = await client
    .from('reward_redemptions')
    .select('id, points_cost, created_at, status, customers(name), rewards(name, discount_percentage)')
    .eq('status', 'Pendiente')
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function resolveRedemption(redemptionId, action) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('resolve_reward_redemption', {
    p_redemption_id: redemptionId,
    p_action: action,
  })
  if (error) throw error
  return data
}

// Cuentas del equipo: qué correo usa cada persona para entrar.
export async function listStaffAccounts() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_staff_accounts')
  if (error) throw error
  return data || []
}

export async function linkStaffAccount(staffId, email) {
  const client = requireSupabase()
  const { data, error } = await client.rpc('link_staff_account', { p_staff_id: staffId, p_email: email })
  if (error) throw error
  return data
}

// ------------------------------------------------- Solicitudes y avisos
const rpcOrThrow = async (name, params) => {
  const client = requireSupabase()
  const { data, error } = await client.rpc(name, params)
  if (error) throw error
  return data
}
export const getMyNotifications = () => rpcOrThrow('get_my_notifications', { p_limit: 30 }).then((rows) => rows || [])
export const markNotificationsRead = (ids) => rpcOrThrow('mark_notifications_read', { p_ids: ids })
export const requestAppointmentCancellation = (appointmentId, reason) =>
  rpcOrThrow('request_appointment_cancellation', { p_appointment_id: appointmentId, p_reason: reason || null })
export const resolveAppointmentCancellation = (appointmentId, accept) =>
  rpcOrThrow('resolve_appointment_cancellation', { p_appointment_id: appointmentId, p_accept: accept })
export const proposeAppointmentTime = (appointmentId, newDate, note) =>
  rpcOrThrow('propose_appointment_time', { p_appointment_id: appointmentId, p_new_date: newDate, p_note: note || null })
export const acceptAppointmentProposal = (appointmentId) =>
  rpcOrThrow('accept_appointment_proposal', { p_appointment_id: appointmentId })
export const setMyPhone = (phone) => rpcOrThrow('set_my_phone', { p_phone: phone })
export const confirmCustomerPresent = (customerId) =>
  rpcOrThrow('confirm_customer_present', { p_customer_id: customerId })
export async function listCardAlerts() {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_card_alerts')
  if (error) throw error
  return data || []
}
export const setMyContact = (phone, alias) => rpcOrThrow('set_my_contact', { p_phone: phone, p_alias: alias || null })
export const setMyCardFinish = (finish) => rpcOrThrow('set_my_card_finish', { p_finish: finish })

// Tarjeta: pines y foto (bucket privado card-photos, carpeta del usuario).
export const setMyCardPhoto = (path) => rpcOrThrow('set_my_card_photo', { p_path: path })

export async function uploadMyCardPhoto(blob) {
  const client = requireSupabase()
  const { data: userData, error: userError } = await client.auth.getUser()
  if (userError || !userData?.user) throw new Error('Vuelve a entrar para subir tu foto.')
  const path = `${userData.user.id}/card-${Date.now()}.jpg`
  const { error } = await client.storage
    .from('card-photos')
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error('No se pudo subir la foto. Revisa tu conexión e intenta de nuevo.')
  return path
}

export async function getCardPhotoUrl(path) {
  if (!path) return ''
  const client = requireSupabase()
  const { data, error } = await client.storage.from('card-photos').createSignedUrl(path, 60 * 60)
  if (error) return ''
  return data?.signedUrl || ''
}

export async function removeCardPhotoFile(path) {
  if (!path) return
  const client = requireSupabase()
  await client.storage.from('card-photos').remove([path])
}

// Reputación y confirmación automática de citas.
export const getMyReputation = () => rpcOrThrow('get_my_reputation')
export async function getCustomerReputations(customerIds) {
  const ids = [...new Set((customerIds || []).filter(Boolean))]
  if (!ids.length) return {}
  const rows = await rpcOrThrow('get_customer_reputations', { p_ids: ids })
  return Object.fromEntries((rows || []).map((row) => [row.customer_id, row.reputation]))
}
export const markAppointmentArrived = (appointmentId) =>
  rpcOrThrow('mark_appointment_arrived', { p_appointment_id: appointmentId })
// Sexo del cliente: solo ordena los servicios («Para ti» primero).
export const setMyGender = (gender) => rpcOrThrow('set_my_gender', { p_gender: gender })
export const closeOpenAppointment = (appointmentId, outcome) =>
  rpcOrThrow('close_open_appointment', { p_appointment_id: appointmentId, p_outcome: outcome })
export const runAppointmentRules = () => rpcOrThrow('run_appointment_rules')
export async function getBookingRules() {
  const client = requireSupabase()
  const { data, error } = await client.from('booking_rules').select('*').eq('id', 1).maybeSingle()
  if (error) throw error
  return data
}
export const setAutoConfirm = (on) => rpcOrThrow('set_auto_confirm', { p_on: on })

// Estado actual de una cita (p. ej. si se confirmó sola al crearla).
export async function getAppointmentStatus(appointmentId) {
  if (!appointmentId) return null
  const client = requireSupabase()
  const { data, error } = await client.from('appointments').select('status').eq('id', appointmentId).maybeSingle()
  if (error) return null
  return data?.status || null
}

// Avisos por WhatsApp a la dueña (CallMeBot).
// Avisos de citas nuevas por Telegram (el token nunca vuelve al navegador).
export const getSalonAlerts = () => rpcOrThrow('get_salon_alerts')
export const setTelegramToken = (token) => rpcOrThrow('set_telegram_token', { p_token: token })
export const telegramLinkStart = () => rpcOrThrow('telegram_link_start')
export const telegramLinkFinish = () => rpcOrThrow('telegram_link_finish')
export const setSalonAlertsEnabled = (enabled) => rpcOrThrow('set_salon_alerts_enabled', { p_enabled: enabled })
export const testSalonAlert = () => rpcOrThrow('test_whatsapp_alert')
