// The subset of @lib/react that DocPack uses, imported per component so the
// bundle doesn't pull in menus, command palette, sheets, etc. via the barrel file.
// The vite/tsconfig alias points "@lib/react" here; vendor/lib/react is untouched.
export { LibProvider, useReducedMotion } from "../vendor/lib/react/provider";
// Same as the library barrel: core tokens and glass must load before component CSS.
import "@lib/core/styles.css";
export { cx } from "../vendor/lib/react/utils";
export { Button } from "../vendor/lib/react/button/Button";
export { Checkbox } from "../vendor/lib/react/checkbox/Checkbox";
export { Switch } from "../vendor/lib/react/switch/Switch";
export { Dialog } from "../vendor/lib/react/dialog/Dialog";
export { NumberField } from "../vendor/lib/react/primitives/NumberField";
export { SegmentedControl } from "../vendor/lib/react/primitives/SegmentedControl";
export { Tooltip, TooltipProvider } from "../vendor/lib/react/primitives/Tooltip";
export { ToastProvider, useToast } from "../vendor/lib/react/toast/Toast";
export { StatCard } from "../vendor/lib/react/stat/StatCard";
