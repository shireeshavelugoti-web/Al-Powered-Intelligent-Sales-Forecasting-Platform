import type { HTMLAttributes } from "react";

export function Skeleton({
  className,
  style,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={className ? `skeleton ${className}` : "skeleton"}
      style={style}
      {...props}
    />
  );
}
