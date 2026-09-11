import { Icon } from "@/components/icons/Icon";
import { fmtCurrency } from "@/lib/format";
import type { CreatorService } from "@brandgills/shared";

export function ServicePackageCard({ service }: { service: CreatorService }) {
  const deliverableLines = (service.deliverables ?? "")
    .split(/[,\n]/)
    .map((d) => d.trim())
    .filter(Boolean);

  return (
    <div className="card rate-card">
      <div className="rate-card-top">
        {service.category ? <span className="badge badge-neutral">{service.category}</span> : <span />}
        <b className="rate-card-price">{fmtCurrency(service.price)}</b>
      </div>
      <h3>{service.name}</h3>
      {service.turnaround_days && (
        <span className="rate-card-turnaround">
          <Icon name="clock" size={11} /> {service.turnaround_days} day delivery
        </span>
      )}
      {service.platforms.length > 0 && (
        <div className="flex gap-8 mt-8" style={{ flexWrap: "wrap" }}>
          {service.platforms.map((p) => (
            <span className="badge-platform" key={p}>
              {p}
            </span>
          ))}
        </div>
      )}
      {deliverableLines.length > 0 && (
        <ul className="rate-card-deliverables">
          {deliverableLines.map((d) => (
            <li key={d}>
              <Icon name="checkCircle" size={12} /> {d}
            </li>
          ))}
        </ul>
      )}
      {(service.equipment.length > 0 || service.gear_specs || service.addon_label) && (
        <div className="rate-card-gear">
          <div className="rate-card-gear-head">
            <span>Addon &amp; Gear Specs</span>
            {service.addon_label && (
              <span className="badge badge-success">
                +{service.addon_label}
                {service.addon_price ? ` (${fmtCurrency(service.addon_price)})` : ""}
              </span>
            )}
          </div>
          {service.equipment.length > 0 && (
            <div className="flex gap-8 mt-8" style={{ flexWrap: "wrap" }}>
              {service.equipment.map((e) => (
                <span className="badge badge-neutral" key={e}>
                  {e}
                </span>
              ))}
            </div>
          )}
          {service.gear_specs && <div className="rate-card-gear-specs">&ldquo;{service.gear_specs}&rdquo;</div>}
        </div>
      )}
    </div>
  );
}
