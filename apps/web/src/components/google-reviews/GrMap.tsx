// Locations on a simple map: each pin sits where the store is (from Google's
// latitude and longitude) and is coloured by its rating. Click opens Google Maps.

export interface MapPoint {
  id: string;
  title: string;
  lat: number;
  lng: number;
  rating: number | null;
}

const tone = (r: number | null) => (r == null ? "none" : r >= 4.5 ? "great" : r >= 4 ? "good" : r >= 3.5 ? "ok" : "low");

export function GrMap({ points }: { points: MapPoint[] }) {
  if (!points.length)
    return (
      <div className="gr-map empty">
        <p>Pins appear here for locations that come from Google (they carry the map position).</p>
      </div>
    );
  const W = 600,
    H = 300,
    pad = 50;
  const lats = points.map((p) => p.lat),
    lngs = points.map((p) => p.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const spanLat = Math.max(maxLat - minLat, 0.01),
    spanLng = Math.max(maxLng - minLng, 0.01);
  const x = (lng: number) => pad + ((lng - minLng) / spanLng) * (W - pad * 2) + (maxLng === minLng ? (W - pad * 2) / 2 : 0);
  const y = (lat: number) => H - pad - ((lat - minLat) / spanLat) * (H - pad * 2) - (maxLat === minLat ? (H - pad * 2) / 2 : 0);
  return (
    <div className="gr-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Map of your locations">
        <defs>
          <pattern id="grMapGrid" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M30 0H0V30" className="gr-map-grid" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#grMapGrid)" />
        {points.map((p) => (
          <a key={p.id} href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">
            <g transform={`translate(${x(p.lng)} ${y(p.lat)})`} className={`gr-pin ${tone(p.rating)}`}>
              <circle r="16" className="gr-pin-halo" />
              <path d="M0 0c-7-9-11-14-11-20a11 11 0 0 1 22 0c0 6-4 11-11 20z" transform="translate(0 2)" />
              <text y="-15" textAnchor="middle" className="gr-pin-r">
                {p.rating ? p.rating.toFixed(1) : "–"}
              </text>
              <text y="22" textAnchor="middle" className="gr-pin-t">
                {p.title.length > 22 ? `${p.title.slice(0, 21)}…` : p.title}
              </text>
            </g>
          </a>
        ))}
      </svg>
      <div className="gr-map-legend">
        <span>
          <i className="great" /> 4.5+
        </span>
        <span>
          <i className="good" /> 4.0+
        </span>
        <span>
          <i className="ok" /> 3.5+
        </span>
        <span>
          <i className="low" /> Below 3.5
        </span>
      </div>
    </div>
  );
}
