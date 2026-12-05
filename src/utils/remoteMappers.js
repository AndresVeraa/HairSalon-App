export const mapRemoteService = (service) => ({
  ...service,
  client: service.client_name,
  customerId: service.customer_id || '',
  staff: service.staff?.name || 'Sin asignar',
  type: service.service_type,
  paymentMethod: service.payment_method,
  date: service.created_at,
})

export const mapRemoteAppointment = (appointment) => ({
  ...appointment,
  client: appointment.client_name,
  type: appointment.service_type,
  date: appointment.appointment_date,
  staffId: appointment.staff_id || '',
  staffName: appointment.staff?.name || 'Cualquier profesional',
  phone: appointment.customers?.phone || '',
})

export const mapRemoteCustomer = (customer, getMembershipTier) => ({
  ...customer,
  customer_id: customer.id,
  membership_tier: getMembershipTier(customer.total_points),
})
