import type { ReactNode } from "react";
import { useWebGL } from "./provider";

export interface WebGLGateProps {
  /** Rendered when WebGL is unavailable, switched off, or during SSR. */
  fallback: ReactNode;
  children: ReactNode;
}

/** Renders 3D children only where WebGL can actually run. */
export function WebGLGate({ fallback, children }: WebGLGateProps) {
  return <>{useWebGL() ? children : fallback}</>;
}
