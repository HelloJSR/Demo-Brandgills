import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { RichText } from "@/components/ui/RichText";
import type { CreatorService } from "@brandgills/shared";

const EQUIPMENT_ICON: Record<string, IconName> = {
  Camera: "image",
  iPhone: "phone",
  Android: "phone",
};

/** `country` is the VIEWER's country — prices are shown in their currency. */
export function ServicePackageCard({ service, footer, country }: { service: CreatorService; footer?: ReactNode; country: string | null }) {
  const deliverableLines = (service.deliverables ?? "")
    .split(/[,\n]/)
    .map((d) => d.trim())
    .filter(Boolean);

  return (
    <div className="card rate-card">
      <div className="rate-card-top">
        {service.category ? <span className="badge badge-gold-outline rate-card-category">{service.category}</span> : <span />}
        <b className="rate-card-price">{fmtCurrencyLocalized(service.price, country)}</b>
      </div>
      <h3>{service.name}</h3>
      <div className="rate-card-mid">
        {service.turnaround_days && (
          <span className="rate-card-turnaround">
            <Icon name="clock" size={11} /> {service.turnaround_days} day delivery
          </span>
        )}
        {service.description && <RichText text={service.description} className="rate-card-desc" />}
        {service.platforms.length > 0 && (
          <div className="flex gap-8 mt-8" style={{ flexWrap: "nowrap", overflowX: "auto" }}>
            {service.platforms.map((p) => (
              <span key={p} style={{ flexShrink: 0 }}>
                <PlatformBadge name={p} />
              </span>
            ))}
          </div>
        )}
        {deliverableLines.length > 0 && (
          <>
            <div className="rate-card-deliverables-label">Deliverables</div>
            <ul className="rate-card-deliverables">
              {deliverableLines.map((d) => (
                <li key={d}>
                  <Icon name="checkCircle" size={12} /> {d}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {(service.equipment.length > 0 || service.gear_specs || service.addon_label) && (
        <div className="rate-card-gear">
          <div className="rate-card-gear-head">
            <span>Addon &amp; Gear Specs</span>
            {service.addon_label && (
              <span className="rate-card-addon-pill">
                +{service.addon_label}
                {service.addon_price ? ` (${fmtCurrencyLocalized(service.addon_price, country)})` : ""}
              </span>
            )}
          </div>
          {service.equipment.length > 0 && (
            <div className="flex gap-8 mt-8" style={{ flexWrap: "nowrap", overflowX: "auto" }}>
              {service.equipment.map((e) => (
                <span className="rate-card-equipment-tag" key={e} style={{ flexShrink: 0 }}>
                  {EQUIPMENT_ICON[e] && <Icon name={EQUIPMENT_ICON[e]} size={11} />}
                  {e}
                </span>
              ))}
            </div>
          )}
          {service.gear_specs && <div className="rate-card-gear-specs">&ldquo;{service.gear_specs}&rdquo;</div>}
        </div>
      )}
      {footer && <div className="rate-card-footer">{footer}</div>}
    </div>
  );
}
