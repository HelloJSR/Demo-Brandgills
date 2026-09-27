"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Icon } from "@/components/icons/Icon";

/** Password field with a show / hide (eye) button. Accepts every normal input prop. */
export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <span className={`pw-field${className ? ` ${className}` : ""}`}>
      <input {...props} type={show ? "text" : "password"} />
      <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} title={show ? "Hide password" : "Show password"} tabIndex={-1}>
        <Icon name={show ? "eyeOff" : "eye"} size={15} />
      </button>
    </span>
  );
}
