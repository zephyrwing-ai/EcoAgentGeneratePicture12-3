import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children">;

function iconProps(props: IconProps): SVGProps<SVGSVGElement> {
  return {
    "aria-hidden": true,
    fill: "none",
    focusable: false,
    stroke: "currentColor",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    strokeWidth: 1.8,
    viewBox: "0 0 24 24",
    ...props
  };
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="M12 3v11" />
      <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
      <path d="M5 16.5v2.25A2.25 2.25 0 0 0 7.25 21h9.5A2.25 2.25 0 0 0 19 18.75V16.5" />
    </svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="m14.5 5-7 7 7 7" />
    </svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="m9.5 5 7 7-7 7" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="M12 8v5" />
      <path d="M12 16.75v.25" />
      <path d="M10.3 3.85 2.75 17a2.1 2.1 0 0 0 1.82 3.15h14.86A2.1 2.1 0 0 0 21.25 17L13.7 3.85a1.95 1.95 0 0 0-3.4 0Z" />
    </svg>
  );
}

export function RetryIcon(props: IconProps) {
  return (
    <svg {...iconProps(props)}>
      <path d="M20 7v5h-5" />
      <path d="M19.2 12a7.5 7.5 0 1 0-1.05 5" />
    </svg>
  );
}
