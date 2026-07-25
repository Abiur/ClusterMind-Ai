interface ServerRackIllustrationProps {
  className?: string;
}

/** Purely decorative isometric server-rack SVG for dashboard presentation flair. */
export default function ServerRackIllustration({ className }: ServerRackIllustrationProps) {
  const units = [0, 1, 2, 3, 4, 5];
  return (
    <svg viewBox="0 0 320 220" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* rack frame — isometric cabinet */}
      <g transform="translate(60,20)">
        <polygon points="0,10 120,-20 200,10 80,40" fill="#1f2020" stroke="#444748" strokeWidth="1" />
        <polygon points="0,10 0,170 80,200 80,40" fill="#161717" stroke="#343535" strokeWidth="1" />
        <polygon points="80,40 80,200 200,170 200,10" fill="#0d0e0f" stroke="#343535" strokeWidth="1" />

        {units.map((i) => {
          const y = 48 + i * 24;
          const active = i % 2 === 0;
          const color = active ? "#3ddc84" : "#8e9192";
          return (
            <g key={i}>
              <polygon
                points={`85,${y} 195,${y - 22} 195,${y - 12} 85,${y + 10}`}
                fill="#1b1c1c"
                stroke="#343535"
                strokeWidth="0.75"
              />
              <circle cx={100} cy={y + 3} r={2.2} fill={color}>
                <animate attributeName="opacity" values="1;0.3;1" dur={`${1.6 + i * 0.15}s`} repeatCount="indefinite" />
              </circle>
              <circle cx={108} cy={y + 1.5} r={2.2} fill={i % 3 === 0 ? "#e8b954" : "#3a3b3b"} />
              <rect x={120} y={y - 15} width={60} height={2} fill="#2a2b2b" />
              <rect x={120} y={y - 10} width={40} height={2} fill="#2a2b2b" />
            </g>
          );
        })}
      </g>

      {/* floating data particles for polish */}
      <g opacity="0.5">
        <circle cx="40" cy="60" r="1.6" fill="#3ddc84">
          <animate attributeName="cy" values="60;30;60" dur="4s" repeatCount="indefinite" />
        </circle>
        <circle cx="280" cy="90" r="1.6" fill="#e8b954">
          <animate attributeName="cy" values="90;60;90" dur="5s" repeatCount="indefinite" />
        </circle>
        <circle cx="260" cy="150" r="1.4" fill="#ffffff">
          <animate attributeName="cy" values="150;120;150" dur="3.5s" repeatCount="indefinite" />
        </circle>
      </g>
    </svg>
  );
}
