import type { ReactNode } from "react";
import { useWebGL } from "./provider";

export interface WebGLGateProps {
  /** Rendered when WebGL is unavailable, switched off, or during SSR. */
  fallback: ReactNode;
  /** The 3D content, rendered only when WebGL is available and allowed. */
  children: ReactNode;
}

/** Renders 3D children only where WebGL can actually run. */
export function WebGLGate({ fallback, children }: WebGLGateProps) {
  return <>{useWebGL() ? children : fallback}</>;
}
