import styles from './sparkline.module.css';

export interface SparklineProps {
  values: readonly number[];
  width?: number;
  height?: number;
  /** Cor da linha (token CSS ou cor literal). */
  color?: string;
  /** Texto acessível (o gráfico em si é decorativo). */
  label?: string;
}

/** Gráfico de linha mínimo em SVG (sem eixos): mostra a tendência de uma série curta. */
export function Sparkline({ values, width = 120, height = 28, color = 'var(--ink)', label }: SparklineProps) {
  const pad = 2;
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const stepX = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((v, i) => `${(pad + i * stepX).toFixed(1)},${(height - pad - ((v - min) / span) * (height - pad * 2)).toFixed(1)}`).join(' ');

  return (
    <svg className={styles.spark} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} className={styles.base} />
      {values.length > 1 && <polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {values.length === 1 && <circle cx={width / 2} cy={height / 2} r={2} fill={color} />}
    </svg>
  );
}
