export default function BrandLogo({ variant = "light", size = "md" }) {
  const isLightText = variant === "light";
  const iconSize = size === "lg" ? 36 : size === "sm" ? 24 : 30;
  const titleSize =
    size === "lg" ? "1.35rem" : size === "sm" ? "0.95rem" : "1.12rem";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.65rem",
        userSelect: "none",
      }}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect
          width="40"
          height="40"
          rx="10"
          fill={isLightText ? "#243e2b" : "#132116"}
        />
        {/* Surcos agrícolas y horizonte */}
        <path
          d="M8 27C13 22 19 22 25 27C28 29.5 31 29.5 33 28"
          stroke="#68b07d"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M8 21C14 15.5 22 15.5 32 22"
          stroke="#d4a373"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        {/* Brote / Espiga geométrica */}
        <path
          d="M20 16V9M20 12C17.5 12 16 10.5 16 8.5C18 8.5 20 10 20 12ZM20 13.5C22.5 13.5 24 12 24 10C22 10 20 11.5 20 13.5Z"
          stroke="#f6f5f0"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          textAlign: "left",
          lineHeight: 1.15,
        }}
      >
        <span
          style={{
            fontSize: titleSize,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: isLightText ? "#f6f5f0" : "#132116",
          }}
        >
          Agro Gestión
        </span>
        <span
          style={{
            fontSize: "0.66rem",
            fontWeight: 600,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: isLightText ? "#8fb99a" : "#5a665d",
          }}
        >
          MB Software
        </span>
      </div>
    </div>
  );
}
