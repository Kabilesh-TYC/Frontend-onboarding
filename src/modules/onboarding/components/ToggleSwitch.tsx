import { BRAND } from "../../../theme/brand";
import SquishSwitch from "./SquishSwitch";

/**
 * The module's on/off switch: SquishSwitch in the app's colours (slate track off, blue on, white thumb), in the
 * sizes of antd's Switch it replaces. `label` sits beside it and toggles it too.
 */

const SIZES = { default: { width: 40, height: 22 }, small: { width: 32, height: 18 } } as const;

type Props = {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  size?: keyof typeof SIZES;
  label?: string;
  ariaLabel?: string;
  className?: string;
};

const ToggleSwitch = ({ checked, onChange, disabled, size = "default", label, ariaLabel, className }: Props) => {
  const { width, height } = SIZES[size];
  return (
    <SquishSwitch
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      label={label}
      ariaLabel={ariaLabel}
      className={className}
      trackColor="#cbd5e1"
      trackOnColor={BRAND[700]}
      thumbColor="#ffffff"
      thumbOnColor="#ffffff"
      width={width}
      height={height}
      radius={height / 2}
    />
  );
};

export default ToggleSwitch;
