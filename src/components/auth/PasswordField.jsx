import { useState } from "react";
import Input from "../ui/Input";
import { EyeIcon, EyeOffIcon, LockIcon } from "../ui/Icons";

/** Password field with an accessible show/hide toggle. */
export default function PasswordField({ value, onChange, disabled = false }) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="mt-4">
      <label htmlFor="password" className="mb-2 block text-[14px] font-bold text-white">
        Password
      </label>
      <Input
        id="password"
        name="password"
        type={isVisible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Enter your password"
        autoComplete="current-password"
        autoCapitalize="off"
        spellCheck={false}
        required
        disabled={disabled}
        className="text-[16px]"
        style={{ minHeight: 46 }}
        leadingIcon={<LockIcon className="h-4 w-4" />}
        trailing={
          <button
            type="button"
            onClick={() => setIsVisible((visible) => !visible)}
            aria-label={isVisible ? "Hide password" : "Show password"}
            aria-pressed={isVisible}
            disabled={disabled}
            className="grid h-11 w-11 place-items-center rounded-[9px] text-muted transition-colors hover:bg-surface2 disabled:cursor-not-allowed focus-visible:outline-[3px] focus-visible:outline-[#4e8064] focus-visible:outline-offset-[3px] sm:h-10 sm:w-10"
          >
            {isVisible ? <EyeOffIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
          </button>
        }
      />
    </div>
  );
}
