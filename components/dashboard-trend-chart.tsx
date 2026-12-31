'use client';

import { plural } from '@/lib/labels';
import { motion, useReducedMotion } from 'motion/react';
import { useRef, useState, type PointerEvent } from 'react';
import { getDashboardTrendPointIndex, getDashboardTrendPointX, type DashboardTrendPoint } from '@/lib/dashboard-trend';
import { getDashboardLineMotionProps, getDashboardPointMotionProps, getDashboardTraceTransition } from '@/components/motion-primitives';

type DashboardTrendChartProps = {
  data: DashboardTrendPoint[];
  periodLabel: string;
};

const chartWidth = 1000;
const chartHeight = 220;
const chartTop = 12;
const chartBottom = 202;

function linePoints(data: DashboardTrendPoint[], key: 'approaches' | 'interests', maximum: number) {
  return data.map((point, index) => {
    const x = getDashboardTrendPointX(index, data.length, chartWidth);
    const y = chartBottom - (point[key] / maximum) * (chartBottom - chartTop);
    return { x, y, value: point[key], label: point.label };
  });
}

function lineSegments(points: ReturnType<typeof linePoints>) {
  return points.slice(1).map((end, index) => ({ start: points[index], end, index }));
}

export function DashboardTrendChart({ data, periodLabel }: DashboardTrendChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);
  const prefersReducedMotion = useReducedMotion() === true;
  const lineMotionProps = getDashboardLineMotionProps(prefersReducedMotion);
  const pointMotionProps = getDashboardPointMotionProps(prefersReducedMotion);
  const approaches = data.reduce((total, point) => total + point.approaches, 0);
  const interests = data.reduce((total, point) => total + point.interests, 0);
  const peak = Math.max(approaches ? Math.max(...data.map((point) => point.approaches)) : 0,
    interests ? Math.max(...data.map((point) => point.interests)) : 0);
  const maximum = Math.max(4, Math.ceil(peak / 4) * 4);
  const approachPoints = linePoints(data, 'approaches', maximum);
  const interestPoints = linePoints(data, 'interests', maximum);
  const approachSegments = lineSegments(approachPoints);
  const interestSegments = lineSegments(interestPoints);
  const ticks = Array.from({ length: 5 }, (_, index) => maximum - (maximum / 4) * index);
  const lineTransition = getDashboardTraceTransition(prefersReducedMotion);
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!bounds?.width) return;
    const progress = (event.clientX - bounds.left) / bounds.width;
    setHoveredPointIndex(getDashboardTrendPointIndex(progress, data.length));
  };
  const highlightedPoint = hoveredPointIndex === null ? null : data[hoveredPointIndex];
  const lastRevealedSegment = hoveredPointIndex === null ? -1 : Math.min(hoveredPointIndex, data.length - 2);

  const total = approaches + interests;
  const header = <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h2 id="dashboard-trend-heading" className="text-headline font-semibold text-ink">Ritmo de prospecção</h2>
      <p className="mt-0.5 text-caption text-ink-3">Abordagens e interesses · {periodLabel.toLowerCase()}.</p>
    </div>
    <p className="flex flex-wrap items-center gap-x-4 text-caption font-semibold tabular-nums text-ink" aria-label="Totais do gráfico">
      <span>Abordagens: {approaches}</span>
      <span>Interesses: {interests}</span>
    </p>
  </div>;
  const table = <ul className="sr-only" aria-label="Dados do gráfico">
    {data.map((point) => <li key={point.label}>{point.label}: {plural(point.approaches, 'abordagem', 'abordagens')} e {plural(point.interests, 'interesse', 'interesses')}</li>)}
  </ul>;

  // One or two records do not make a line: the totals say it without taking the screen.
  if (total < 3) {
    return <section className="rounded-card bg-surface-1 p-4 shadow-raised md:p-5" data-testid="dashboard-trend-motion" aria-labelledby="dashboard-trend-heading">
      {header}
      <p className="mt-2 text-caption text-ink-3">{total === 0 ? 'Nenhuma movimentação registrada neste período.' : 'O gráfico aparece a partir de 3 registros no período.'}</p>
      {table}
    </section>;
  }

  return <section className="rounded-card bg-surface-1 p-4 shadow-raised md:p-5" data-testid="dashboard-trend-motion" aria-labelledby="dashboard-trend-heading">
    {header}

    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-caption text-ink-2" aria-label="Legenda do gráfico">
      <span className="inline-flex items-center gap-2"><span className="h-0.5 w-5 rounded-full bg-brand-ink" aria-hidden="true" />Abordagens</span>
      <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-ink-3" aria-hidden="true" />Interesses</span>
    </div>

    <p className="mt-2 min-h-5 text-caption text-ink-3" aria-live="polite">
      {hoveredPointIndex !== null && highlightedPoint
        ? `${highlightedPoint.label}: ${plural(highlightedPoint.approaches, 'abordagem', 'abordagens')} · ${plural(highlightedPoint.interests, 'interesse', 'interesses')}`
        : 'Passe o cursor pelo gráfico para traçar os resultados.'}
    </p>

    <figure className="mt-3" aria-labelledby="dashboard-trend-heading">
      <div className="relative h-[190px] pl-9 sm:h-[220px] sm:pl-11" onPointerMove={handlePointerMove} onPointerLeave={() => setHoveredPointIndex(null)}>
        <div className="pointer-events-none absolute inset-y-0 left-0 flex flex-col justify-between pb-0.5 pt-0 text-caption tabular-nums text-ink-3" aria-hidden="true">
          {ticks.map((tick) => <span key={tick}>{Math.round(tick)}</span>)}
        </div>
        <svg ref={svgRef} className="h-full w-full cursor-crosshair overflow-visible" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks.map((tick, index) => {
            const y = chartTop + ((chartBottom - chartTop) * index / 4);
            return <line key={tick} x1="0" y1={y} x2={chartWidth} y2={y} style={{ stroke: 'var(--ui-line)' }} strokeWidth="1" />;
          })}
          {data.map((point, index) => {
            const x = getDashboardTrendPointX(index, data.length, chartWidth);
            const isHighlighted = index === hoveredPointIndex;
            return <line key={point.label} x1={x} y1={chartTop} x2={x} y2={chartBottom} style={{ stroke: isHighlighted ? 'var(--ui-ink-4)' : 'transparent' }} strokeWidth={isHighlighted ? '1.5' : '1'} />;
          })}
          <polyline points={interestPoints.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" style={{ stroke: 'var(--ui-ink-3)' }} strokeDasharray="6 5" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          <polyline points={approachPoints.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" style={{ stroke: 'var(--ui-brand-ink)' }} strokeOpacity="0.75" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {interestSegments.map(({ start, end, index }) => <motion.path {...lineMotionProps} key={`interest-segment-${index}`} initial={false} animate={{ pathLength: !prefersReducedMotion && index <= lastRevealedSegment ? 1 : 0 }} transition={lineTransition} d={`M ${start.x} ${start.y} L ${end.x} ${end.y}`} fill="none" style={{ stroke: 'var(--ui-ink-3)' }} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid={`dashboard-interests-segment-${index}`} />)}
          {approachSegments.map(({ start, end, index }) => <motion.path {...lineMotionProps} key={`approach-segment-${index}`} initial={false} animate={{ pathLength: !prefersReducedMotion && index <= lastRevealedSegment ? 1 : 0 }} transition={lineTransition} d={`M ${start.x} ${start.y} L ${end.x} ${end.y}`} fill="none" style={{ stroke: 'var(--ui-brand-ink)' }} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid={`dashboard-approaches-segment-${index}`} />)}
          {interestPoints.map((point, index) => <motion.circle {...pointMotionProps} animate={{ scale: !prefersReducedMotion && index === hoveredPointIndex ? 1.35 : 1 }} key={`interest-${point.label}`} cx={point.x} cy={point.y} r="4.5" style={{ fill: 'var(--ui-ink-3)', stroke: 'var(--ui-surface-1)' }} strokeWidth="1.5" vectorEffect="non-scaling-stroke" data-testid={`dashboard-interests-point-${index}`}><title>{`${point.label}: ${point.value} interesses`}</title></motion.circle>)}
          {approachPoints.map((point, index) => <motion.circle {...pointMotionProps} animate={{ scale: !prefersReducedMotion && index === hoveredPointIndex ? 1.7 : 1 }} key={`approach-${point.label}`} cx={point.x} cy={point.y} r="2.5" style={{ fill: 'var(--ui-brand-ink)', stroke: 'var(--ui-surface-1)' }} strokeWidth="1" vectorEffect="non-scaling-stroke"><title>{`${point.label}: ${plural(point.value, 'abordagem', 'abordagens')}`}</title></motion.circle>)}
        </svg>
      </div>
      <div className="ml-9 mt-2 grid gap-1 text-center text-caption text-ink-3 sm:ml-11" style={{ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }} aria-hidden="true">
        {data.map((point) => <span className="min-w-0 [overflow-wrap:anywhere]" key={point.label}>{point.label}</span>)}
      </div>
      {table}
    </figure>
  </section>;
}
