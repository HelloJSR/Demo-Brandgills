import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { PackageDescription } from "@/components/creator/PackageDescription";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { CreatorService } from "@brandgills/shared";

const EQUIPMENT_ICON: Record<string, IconName> = {
  Camera: "image",
  iPhone: "phone",
  Android: "phone",
};

const MAX_PLATFORMS = 2;
const MAX_DELIVERABLES = 3;
const MAX_EQUIPMENT = 3;

/** Stands in for a missing field so every card keeps the same fixed layout. */
function Placeholder({ children }: { children: ReactNode }) {
  return (
    <div className="rate-card-placeholder">
      <Icon name="info" size={12} />
      <span>{children}</span>
    </div>
  );
}

/** `country` is the VIEWER's country — prices are shown in their currency. */
export function ServicePackageCard({ service, footer, country }: { service: CreatorService; footer?: ReactNode; country: string | null }) {
  const deliverableLines = (service.deliverables ?? "")
    .split(/[,\n]/)
    .map((d) => d.trim())
    .filter(Boolean);
  const hiddenPlatforms = service.platforms.length - MAX_PLATFORMS;
  // Three rows fit the slot: more than three shows two plus a "+N more" row.
  const shownDeliverables = deliverableLines.length > MAX_DELIVERABLES ? deliverableLines.slice(0, MAX_DELIVERABLES - 1) : deliverableLines;
  const hiddenDeliverables = deliverableLines.length - shownDeliverables.length;
  const hiddenEquipment = service.equipment.length - MAX_EQUIPMENT;
  const description = service.description?.trim();
  const gearSpecs = service.gear_specs?.trim();

  return (
    <div className="card rate-card">
      <div className="rate-card-top">
        {service.category ? <span className="badge badge-gold-outline rate-card-category">{service.category}</span> : <span />}
        <b className="rate-card-price">{fmtCurrencyLocalized(service.price, country)}</b>
      </div>
      <h3 className="rate-card-title" title={service.name}>
        {service.name}
      </h3>
      <div className="rate-card-mid">
        <div className="rate-card-slot rate-card-slot-meta">
          {service.turnaround_days ? (
            <span className="rate-card-turnaround">
              <Icon name="clock" size={11} /> {service.turnaround_days} day delivery
            </span>
          ) : (
            <span className="rate-card-turnaround rate-card-missing">
              <Icon name="clock" size={11} /> Delivery time not updated
            </span>
          )}
        </div>

        <div className="rate-card-slot rate-card-slot-desc">
          {description ? <PackageDescription text={description} /> : <Placeholder>Description not added yet</Placeholder>}
        </div>

        <div className="rate-card-slot rate-card-slot-platforms">
          {service.platforms.length > 0 ? (
            <div className="rate-card-chips">
              {service.platforms.slice(0, MAX_PLATFORMS).map((p) => (
                <PlatformBadge key={p} name={p} />
              ))}
              {hiddenPlatforms > 0 && (
                <span className="rate-card-more-chip" title={service.platforms.slice(MAX_PLATFORMS).join(", ")}>
                  +{hiddenPlatforms}
                </span>
              )}
            </div>
          ) : (
            <Placeholder>Platforms not updated</Placeholder>
          )}
        </div>

        <div className="rate-card-deliverables-label">Deliverables</div>
        <div className="rate-card-slot rate-card-slot-deliverables">
          {deliverableLines.length > 0 ? (
            <ul className="rate-card-deliverables">
              {shownDeliverables.map((d) => (
                <li key={d} title={d}>
                  <Icon name="checkCircle" size={12} /> <span>{d}</span>
                </li>
              ))}
              {hiddenDeliverables > 0 && <li className="rate-card-more-line">+{hiddenDeliverables} more</li>}
            </ul>
          ) : (
            <Placeholder>Deliverables not updated</Placeholder>
          )}
        </div>
      </div>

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
        <div className="rate-card-slot rate-card-slot-equipment">
          {service.equipment.length > 0 ? (
            <div className="rate-card-chips">
              {service.equipment.slice(0, MAX_EQUIPMENT).map((e) => (
                <span className="rate-card-equipment-tag" key={e}>
                  {EQUIPMENT_ICON[e] && <Icon name={EQUIPMENT_ICON[e]} size={11} />}
                  {e}
                </span>
              ))}
              {hiddenEquipment > 0 && (
                <span className="rate-card-more-chip" title={service.equipment.slice(MAX_EQUIPMENT).join(", ")}>
                  +{hiddenEquipment}
                </span>
              )}
            </div>
          ) : (
            <Placeholder>Equipment not updated</Placeholder>
          )}
        </div>
        <div className="rate-card-slot rate-card-slot-specs">
          {gearSpecs ? (
            <div className="rate-card-gear-specs" title={gearSpecs}>
              &ldquo;{gearSpecs}&rdquo;
            </div>
          ) : (
            <Placeholder>Gear details not added yet</Placeholder>
          )}
        </div>
      </div>
      {footer && <div className="rate-card-footer">{footer}</div>}
    </div>
  );
}
