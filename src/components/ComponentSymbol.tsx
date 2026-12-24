import React from 'react';
import { ComponentSpec } from '../types/circuit';

interface ComponentSymbolProps {
  spec: ComponentSpec;
  isSelected?: boolean;
  isEnergized?: boolean;
  isOverloaded?: boolean;
  isWarning?: boolean;
  ledActive?: boolean;
}

export const ComponentSymbol: React.FC<ComponentSymbolProps> = ({
  spec,
  isSelected = false,
  isOverloaded = false,
  isWarning = false,
  ledActive = false,
}) => {
  const strokeColor = isOverloaded
    ? '#dc2626'
    : isWarning
    ? '#d97706'
    : isSelected
    ? '#0284c7'
    : 'currentColor';

  const strokeWidth = isSelected ? 2.2 : 1.75;

  switch (spec.symbol) {
    case 'resistor':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-40} y1={0} x2={-22} y2={0} />
          <polyline points="-22,0 -18,-8 -11,8 -4,-8 3,8 10,-8 17,8 22,0" />
          <line x1={22} y1={0} x2={40} y2={0} />
        </g>
      );

    case 'capacitor':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round">
          <line x1={-40} y1={0} x2={-5} y2={0} />
          <line x1={-5} y1={-14} x2={-5} y2={14} strokeWidth={2.4} />
          <line x1={5} y1={-14} x2={5} y2={14} strokeWidth={2.4} />
          <line x1={5} y1={0} x2={40} y2={0} />
        </g>
      );

    case 'capacitor_pol':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round">
          <line x1={-40} y1={0} x2={-5} y2={0} />
          <line x1={-5} y1={-14} x2={-5} y2={14} strokeWidth={2.4} />
          <path d="M 7 -14 Q 2 0 7 14" strokeWidth={2.2} />
          <line x1={5} y1={0} x2={40} y2={0} />
          <text x={-16} y={-9} fill={strokeColor} stroke="none" fontSize={10} fontWeight="bold">
            +
          </text>
        </g>
      );

    case 'inductor':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round">
          <line x1={-40} y1={0} x2={-24} y2={0} />
          <path d="M -24 0 A 6 6 0 0 1 -12 0 A 6 6 0 0 1 0 0 A 6 6 0 0 1 12 0 A 6 6 0 0 1 24 0" />
          <line x1={24} y1={0} x2={40} y2={0} />
        </g>
      );

    case 'diode':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-40} y1={0} x2={-10} y2={0} />
          <polygon points="-10,-11 -10,11 10,0" fill={strokeColor} fillOpacity={0.14} />
          <line x1={10} y1={-12} x2={10} y2={12} strokeWidth={2.2} />
          <line x1={10} y1={0} x2={40} y2={0} />
        </g>
      );

    case 'zener':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-40} y1={0} x2={-10} y2={0} />
          <polygon points="-10,-11 -10,11 10,0" fill={strokeColor} fillOpacity={0.14} />
          <polyline points="5,-13 10,-11 10,11 15,13" strokeWidth={2.1} />
          <line x1={10} y1={0} x2={40} y2={0} />
        </g>
      );

    case 'led': {
      const glow = spec.ledColor ?? '#10b981';
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {ledActive && (
            <circle cx={0} cy={0} r={21} fill={glow} fillOpacity={0.22} stroke="none" />
          )}
          <line x1={-40} y1={0} x2={-10} y2={0} />
          <polygon
            points="-10,-11 -10,11 10,0"
            fill={ledActive ? glow : strokeColor}
            fillOpacity={ledActive ? 0.65 : 0.14}
          />
          <line x1={10} y1={-12} x2={10} y2={12} strokeWidth={2.2} />
          <line x1={10} y1={0} x2={40} y2={0} />
          {/* Emission arrows */}
          <line x1={-2} y1={-14} x2={7} y2={-23} stroke={ledActive ? glow : strokeColor} strokeWidth={1.4} />
          <polyline points="2,-23 7,-23 7,-18" stroke={ledActive ? glow : strokeColor} strokeWidth={1.4} />
          <line x1={6} y1={-10} x2={15} y2={-19} stroke={ledActive ? glow : strokeColor} strokeWidth={1.4} />
          <polyline points="10,-19 15,-19 15,-14" stroke={ledActive ? glow : strokeColor} strokeWidth={1.4} />
        </g>
      );
    }

    case 'npn':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx={4} cy={0} r={22} strokeOpacity={0.45} />
          <line x1={-40} y1={0} x2={-6} y2={0} />
          <line x1={-6} y1={-13} x2={-6} y2={13} strokeWidth={2.6} />
          <line x1={-6} y1={-6} x2={20} y2={-22} />
          <line x1={20} y1={-22} x2={20} y2={-40} />
          <line x1={-6} y1={6} x2={20} y2={22} />
          <line x1={20} y1={22} x2={20} y2={40} />
          {/* Emitter arrow */}
          <polygon points="10,16 17,20 13,11" fill={strokeColor} stroke="none" />
        </g>
      );

    case 'mosfet_n':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx={4} cy={0} r={22} strokeOpacity={0.45} />
          <line x1={-40} y1={20} x2={-10} y2={20} />
          <line x1={-10} y1={-12} x2={-10} y2={20} />
          <line x1={-4} y1={-14} x2={-4} y2={-6} strokeWidth={2.3} />
          <line x1={-4} y1={-3} x2={-4} y2={5} strokeWidth={2.3} />
          <line x1={-4} y1={8} x2={-4} y2={16} strokeWidth={2.3} />
          <line x1={-4} y1={-10} x2={20} y2={-10} />
          <line x1={20} y1={-10} x2={20} y2={-40} />
          <line x1={-4} y1={12} x2={20} y2={12} />
          <line x1={20} y1={12} x2={20} y2={40} />
          <line x1={-4} y1={1} x2={20} y2={1} />
          <line x1={20} y1={1} x2={20} y2={12} />
        </g>
      );

    case 'regulator':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={-36} y={-20} width={72} height={40} rx={3} fill={strokeColor} fillOpacity={0.05} />
          <line x1={-60} y1={0} x2={-36} y2={0} />
          <line x1={36} y1={0} x2={60} y2={0} />
          <line x1={0} y1={20} x2={0} y2={40} />
          <text x={-30} y={4} fill={strokeColor} stroke="none" fontSize={9} fontFamily="JetBrains Mono, monospace">
            IN
          </text>
          <text x={15} y={4} fill={strokeColor} stroke="none" fontSize={9} fontFamily="JetBrains Mono, monospace">
            OUT
          </text>
          <text x={-9} y={15} fill={strokeColor} stroke="none" fontSize={8} fontFamily="JetBrains Mono, monospace">
            GND
          </text>
        </g>
      );

    case 'opamp':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="-32,-32 -32,32 34,0" fill={strokeColor} fillOpacity={0.05} />
          <line x1={-60} y1={-20} x2={-32} y2={-20} />
          <line x1={-60} y1={20} x2={-32} y2={20} />
          <line x1={34} y1={0} x2={60} y2={0} />
          <text x={-26} y={-16} fill={strokeColor} stroke="none" fontSize={11} fontWeight="bold">
            +
          </text>
          <text x={-25} y={24} fill={strokeColor} stroke="none" fontSize={12} fontWeight="bold">
            −
          </text>
        </g>
      );

    case 'dc_source':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round">
          <circle cx={0} cy={0} r={22} fill={strokeColor} fillOpacity={0.04} />
          <line x1={0} y1={-40} x2={0} y2={-22} />
          <line x1={0} y1={22} x2={0} y2={40} />
          <line x1={-6} y1={-10} x2={6} y2={-10} />
          <line x1={0} y1={-16} x2={0} y2={-4} />
          <line x1={-5} y1={11} x2={5} y2={11} />
        </g>
      );

    case 'gnd':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round">
          <line x1={0} y1={-20} x2={0} y2={0} />
          <line x1={-14} y1={0} x2={14} y2={0} strokeWidth={2.1} />
          <line x1={-9} y1={6} x2={9} y2={6} strokeWidth={1.8} />
          <line x1={-4} y1={12} x2={4} y2={12} strokeWidth={1.6} />
        </g>
      );

    case 'mcu':
    case 'fpga': {
      const isFpga = spec.symbol === 'fpga';
      const maxAbsY = spec.pins.reduce((m, p) => Math.max(m, Math.abs(p.dy)), 20);
      const halfH = Math.max(34, maxAbsY + 14);
      const halfW = 40;
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x={-halfW}
            y={-halfH}
            width={halfW * 2}
            height={halfH * 2}
            rx={3}
            fill={strokeColor}
            fillOpacity={0.05}
          />
          {isFpga ? (
            <g strokeOpacity={0.32} strokeWidth={1}>
              <rect x={-14} y={-12} width={28} height={24} rx={1.5} />
              <line x1={-14} y1={0} x2={14} y2={0} />
              <line x1={0} y1={-12} x2={0} y2={12} />
            </g>
          ) : (
            <path d={`M -6 ${-halfH} A 6 6 0 0 0 6 ${-halfH}`} strokeWidth={1.5} />
          )}
          <circle cx={-halfW + 7} cy={-halfH + 7} r={2} fill={strokeColor} stroke="none" />
          {spec.pins.map((pin) => {
            const isLeft = pin.dx < 0;
            const isRight = pin.dx > 0;
            const edgeX = isLeft ? -halfW : isRight ? halfW : pin.dx;
            const edgeY = isLeft || isRight ? pin.dy : pin.dy < 0 ? -halfH : halfH;
            const labelX = isLeft ? -halfW + 5 : isRight ? halfW - 5 : pin.dx;
            const labelY = isLeft || isRight ? pin.dy + 3 : pin.dy < 0 ? -halfH + 10 : halfH - 4;
            const anchor = isLeft ? 'start' : isRight ? 'end' : 'middle';
            return (
              <g key={pin.id}>
                <line x1={edgeX} y1={edgeY} x2={pin.dx} y2={pin.dy} />
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor={anchor}
                  fill={strokeColor}
                  stroke="none"
                  fontSize={7.5}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pin.name}
                </text>
              </g>
            );
          })}
          <text
            x={0}
            y={isFpga ? halfH - 5 : 3}
            textAnchor="middle"
            fill={strokeColor}
            stroke="none"
            fontSize={8}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {isFpga ? 'FPGA' : 'MCU'}
          </text>
        </g>
      );
    }

    case 'header_2p':
      return (
        <g stroke={strokeColor} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={-20} y={-30} width={34} height={60} rx={3} fill={strokeColor} fillOpacity={0.05} />
          <line x1={-40} y1={-20} x2={-20} y2={-20} />
          <line x1={-40} y1={20} x2={-20} y2={20} />
          <circle cx={-8} cy={-20} r={4} />
          <circle cx={-8} cy={20} r={4} />
        </g>
      );
  }
};
