import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const base = ({ size = 16, ...rest }: IconProps) => ({ viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor', 'aria-hidden': true, ...rest });

export const ProducerIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3 12l8-8v5h10v6H11v5z" />
  </svg>
);

export const ExchangeIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M7 6h10V2l6 6-6 6v-4H7zm10 12H7v4l-6-6 6-6v4h10z" />
  </svg>
);

export const QueueIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M2 5h5v14H2zm7 0h5v14H9zm7 0h6v14h-6z" />
  </svg>
);

export const ConsumerIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 3a4.5 4.5 0 110 9 4.5 4.5 0 010-9zm0 11c4.9 0 9 2 9 4.5V21H3v-2.5C3 16 7.1 14 12 14z" />
  </svg>
);

/** Aplicação externa: janela com barra de título. */
export const AppIcon = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3 4h18a1 1 0 011 1v14a1 1 0 01-1 1H3a1 1 0 01-1-1V5a1 1 0 011-1zm1 5v9h16V9H4zm1-3v1.5h2V6H5zm3 0v1.5h2V6H8z" />
  </svg>
);

export const LogoIcon = (p: IconProps) => (
  <svg {...base({ ...p, viewBox: '0 0 32 32' })}>
    <rect x="1.5" y="1.5" width="29" height="29" rx="5" fill="#ff7a1a" stroke="#0f0f0f" strokeWidth="3" />
    <path d="M9 8h5v8h5V8h5v17H9z" fill="#0f0f0f" />
    <rect x="18" y="19" width="3" height="3" fill="#ff7a1a" />
  </svg>
);
