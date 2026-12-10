import { compactFcfa, niceMax } from "@/lib/dashboard";
import { formatFcfa, formatLitres } from "@/lib/format";

type Point = { date: string; amount: number; liters: number };

/**
 * Chiffre d'affaires carburant par jour (une seule série, barres).
 * Survol : infobulle native par barre ; un tableau équivalent est fourni sous le graphique.
 */
export function SalesChart({ data, highlight }: { data: Point[]; highlight: string }) {
  const W = 420, H = 200, padL = 40, padR = 8, padT = 12, padB = 28;
  const max = niceMax(Math.max(...data.map((d) => d.amount)));
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const slot = plotW / data.length;
  const barW = Math.max(4, Math.min(28, slot - 6));
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const label = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img"
        aria-label={`Chiffre d'affaires carburant par jour, du ${label(data[0].date)} au ${label(data[data.length - 1].date)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={12} fill="#666666">{compactFcfa(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - barW) / 2;
          const top = y(d.amount);
          const h = Math.max(0, padT + plotH - top);
          const r = Math.min(4, h / 2, barW / 2);
          const isHl = d.date === highlight;
          return (
            <g key={d.date}>
              {/* zone de survol plus large que la barre */}
              <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent">
                <title>{`${label(d.date)} : ${formatFcfa(d.amount)} · ${formatLitres(d.liters)}`}</title>
              </rect>
              {h > 0 && (
                <path
                  d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                  fill={isHl ? "#257de0" : "#8fbcef"} pointerEvents="none"
                />
              )}
              {(i % 2 === data.length % 2 || isHl) && (
                <text x={padL + i * slot + slot / 2} y={H - 10} textAnchor="middle" fontSize={12}
                  fill={isHl ? "#191919" : "#666666"} fontWeight={isHl ? 600 : 400}>{label(d.date)}</text>
              )}
            </g>
          );
        })}
        <line x1={padL} x2={W - padR} y1={padT + plotH} y2={padT + plotH} stroke="#9ca3af" strokeWidth={1} />
      </svg>
      <details className="text-sm">
        <summary className="cursor-pointer text-blue-700">Voir les chiffres</summary>
        <table className="mt-2 w-full">
          <thead><tr className="text-left text-slate-500"><th>Jour</th><th className="text-right">Litres</th><th className="text-right">Montant</th></tr></thead>
          <tbody>
            {[...data].reverse().map((d) => (
              <tr key={d.date} className="border-t">
                <td className="py-1">{label(d.date)}</td>
                <td className="text-right">{formatLitres(d.liters)}</td>
                <td className="text-right">{formatFcfa(d.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
