import { Search } from 'lucide-react'
import ServiceItem from './ServiceItem'

export default function ServiceList({
  services,
  searchTerm,
  onSearch,
  onRemove,
  onEdit,
  getIcon,
  allowRemove,
  allowEdit,
}) {
  return (
    <>
      <h2 className="font-sans text-[17px] font-extrabold">Servicios registrados</h2>
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#5a534a]" size={20} aria-hidden="true" />
        <input
          type="text"
          aria-label="Buscar servicio por cliente"
          placeholder="Buscar cliente…"
          className="h-12 w-full min-w-0 rounded-2xl border border-[#e2d8c8] bg-white pl-12 pr-4 text-base outline-none focus:border-[#8b5e3c]"
          value={searchTerm}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <div className="grid gap-4 pb-12">
        {services.map((service) => (
          <ServiceItem
            key={service.id}
            service={service}
            icon={getIcon(service.type)}
            onRemove={onRemove}
            onEdit={onEdit}
            allowRemove={allowRemove}
            allowEdit={allowEdit}
          />
        ))}
      </div>
    </>
  )
}
