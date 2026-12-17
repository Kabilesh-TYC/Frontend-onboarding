const InputField = ({
  disabled,
  type,
  value,
  onChange,
  icon,
  placeholder,
  error,
  className,
  ...props
}: any) => (
  <div className="relative">
    <div className="absolute inset-y-0 left-0 flex items-center pl-3">
      {icon}
    </div>
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      className={`w-full pl-10 pr-4 text-white py-3 rounded-lg border ${
        error ? "border-red-500" : "border-gray-300"
      } focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all ${className}`}
      {...props}
    />
    {/* {error && (
      <p className="mt-1 text-sm text-red-500" role="alert">
        {error}
      </p>
    )} */}
  </div>
);


export default InputField
