type Node = any;
type IconName = 'play'|'pause'|'plus'|'minus'|'check'|'x'|'down'|'right'|'eye'|'eye-off'|'lock'|'unlock'|'copy'|'trash'|'snow'|'tree'|'flame'|'star'|'monitor'|'alert'|'info'|'search'|'dots'|'heart'|'layers'|'sliders'|'refresh'|'user'|'gauge';
type Tone = 'success'|'warning'|'danger'|'info';
export interface ButtonProps { variant?: 'primary'|'secondary'|'quiet'|'destructive'; size?: 'md'|'sm'; icon?: IconName; loading?: boolean; disabled?: boolean; onClick?: () => void; children?: Node }
export interface IconButtonProps { icon: IconName; label: string; variant?: 'quiet'|'secondary'|'primary'; size?: 'md'|'sm'; pressed?: boolean; disabled?: boolean; onClick?: () => void }
export interface ToggleProps { label?: string; checked?: boolean; defaultChecked?: boolean; onChange?: (checked: boolean) => void; disabled?: boolean }
export interface CheckboxProps { label?: string; checked?: boolean; defaultChecked?: boolean; indeterminate?: boolean; onChange?: (checked: boolean) => void; disabled?: boolean }
export interface RadioProps { value: string; label?: string; checked?: boolean; onChange?: (value: string) => void; disabled?: boolean }
export interface SelectProps { label: string; options: { value: string; label: string }[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; disabled?: boolean }
export interface SliderProps { label: string; min?: number; max?: number; step?: number; value?: number; defaultValue?: number; unit?: string; onChange?: (value: number) => void; disabled?: boolean }
export interface NumberFieldProps { label: string; value?: number; defaultValue?: number; min?: number; max?: number; step?: number; unit?: string; onChange?: (value: number) => void; disabled?: boolean }
export interface ColorPickerProps { label: string; swatches?: { name: string; value: string }[]; value?: string; defaultValue?: string; onChange?: (hex: string) => void; disabled?: boolean }
export interface TabsProps { items: { id: string; label: string; disabled?: boolean }[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; label?: string }
export interface TooltipProps { content: Node; open?: boolean; children: Node }
export interface MenuItem { label?: string; icon?: IconName; shortcut?: string; danger?: boolean; disabled?: boolean; separator?: boolean; onSelect?: () => void }
export interface MenuProps { items: MenuItem[]; onClose?: () => void }
export interface ContextMenuProps { items: MenuItem[]; defaultPoint?: { x: number; y: number }; children?: Node }
export interface DialogProps { title: string; description?: string; children?: Node; actions?: Node; open?: boolean; inline?: boolean }
export interface SheetProps { title: string; children?: Node; actions?: Node; open?: boolean; inline?: boolean; onClose?: () => void }
export interface ToastProps { tone?: Tone; title?: string; children?: Node; action?: Node; onClose?: () => void }
export interface EmptyStateProps { icon?: IconName; title: string; description?: string; action?: Node }
export interface ErrorStateProps { title: string; description?: string; details?: string; onRetry?: () => void; retryLabel?: string }
export interface ProgressProps { value?: number; label?: string; tone?: 'success'|'danger' }
export interface SceneCardProps { title: string; subtitle?: string; image?: string; icon?: IconName; active?: boolean; favorite?: boolean; selected?: boolean; onSelect?: () => void }
export interface LayerRowProps { name: string; icon?: IconName; depth?: number; selected?: boolean; visible?: boolean; locked?: boolean; onSelect?: () => void; onVisibleChange?: (visible: boolean) => void; onLockChange?: (locked: boolean) => void }
export interface PropertyInspectorProps { title: string; subtitle?: string; sections?: { title: string; children?: Node; defaultOpen?: boolean }[] }
export interface PerformanceMeterProps { label: string; value: number; max: number; unit?: string; warnAt?: number; critAt?: number }
export interface DisplayCardProps { name: string; resolution?: string; scene?: string; primary?: boolean; enabled?: boolean; selected?: boolean; onEnabledChange?: (enabled: boolean) => void }
export interface ProfileSwitcherProps { profiles: { id: string; name: string }[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; defaultOpen?: boolean }
