"use client";

import { useEffect } from "react";

// Site-wide: replaces the browser's own "Please fill out this field." bubble with a
// message in the BrandGills style under the field, outlines the field in red and
// focuses the first one that needs attention. The message goes away as soon as the
// field is valid. Works for every form that uses normal required / type / min /
// pattern attributes — including the custom pickers (CountrySelect, SearchSelect,
// DatePicker) that carry their value in an invisible input.

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const errors = new Map<Control, { box: HTMLElement; mark: HTMLElement | null }>();
let lastFocus = 0;

function messageFor(el: Control): string {
  const v = el.validity;
  const isChoice = el instanceof HTMLSelectElement || el.classList.contains("country-select-value");
  if (v.valueMissing && el.classList.contains("date-picker-value")) return "Please choose a date.";
  if (v.valueMissing) {
    if (el instanceof HTMLInputElement && el.type === "checkbox") return "Please tick this box to continue.";
    if (el instanceof HTMLInputElement && el.type === "radio") return "Please choose one option.";
    if (el instanceof HTMLInputElement && el.type === "file") return "Please add a file.";
    return isChoice ? "Please choose an option." : "This field is required.";
  }
  if (v.typeMismatch) {
    if (el instanceof HTMLInputElement && el.type === "email") return "Enter a valid email address, like name@company.com.";
    if (el instanceof HTMLInputElement && el.type === "url") return "Enter a full web address, starting with https://.";
  }
  if (v.tooShort && "minLength" in el) return `Use at least ${el.minLength} characters (now ${el.value.length}).`;
  if (v.tooLong && "maxLength" in el) return `Use at most ${el.maxLength} characters.`;
  if (v.rangeUnderflow && el instanceof HTMLInputElement) return `Must be ${el.min} or more.`;
  if (v.rangeOverflow && el instanceof HTMLInputElement) return `Must be ${el.max} or less.`;
  if (v.stepMismatch) return "Enter a valid value.";
  if (v.patternMismatch) return el.title || "This doesn't look right — check the format.";
  if (v.customError) return el.validationMessage;
  return el.validationMessage || "Please check this field.";
}

/** Where the message goes, which element gets the red outline, and what to focus. */
function anchorOf(el: Control): { box: HTMLElement; mark: HTMLElement | null; focus: HTMLElement } {
  const picker = el.closest<HTMLElement>(".country-select, .date-picker");
  if (picker) {
    const trigger = picker.querySelector<HTMLElement>(".country-select-trigger, .date-picker-trigger");
    return { box: picker, mark: trigger, focus: trigger ?? picker };
  }
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
    const label = el.closest<HTMLElement>("label");
    return { box: label ?? el, mark: null, focus: el };
  }
  const wrap = el.closest<HTMLElement>(".input-icon-wrap, .reg-phone, .agf-phone, .password-wrap");
  return { box: wrap ?? el, mark: el, focus: el };
}

function clear(el: Control) {
  const e = errors.get(el);
  if (!e) return;
  const next = e.box.nextElementSibling;
  if (next?.classList.contains("form-err")) next.remove();
  e.mark?.classList.remove("is-invalid");
  el.removeAttribute("aria-invalid");
  errors.delete(el);
}

function show(el: Control) {
  clear(el);
  const { box, mark, focus } = anchorOf(el);
  const msg = document.createElement("div");
  msg.className = "form-err";
  msg.setAttribute("role", "alert");
  const icon = document.createElement("i");
  icon.textContent = "!";
  icon.setAttribute("aria-hidden", "true");
  msg.append(icon, document.createTextNode(messageFor(el)));
  box.insertAdjacentElement("afterend", msg);
  mark?.classList.add("is-invalid");
  el.setAttribute("aria-invalid", "true");
  errors.set(el, { box, mark });
  // Only the first field of a submit gets the focus.
  if (Date.now() - lastFocus > 400) {
    lastFocus = Date.now();
    focus.scrollIntoView({ block: "center", behavior: "smooth" });
    focus.focus({ preventScroll: true });
  }
}

/** Drops messages whose field is now valid (or gone) — custom pickers set their value without an input event. */
function recheck() {
  for (const el of Array.from(errors.keys())) {
    if (!el.isConnected || el.validity.valid) clear(el);
    else {
      // Still wrong but for a different reason (e.g. filled in, now too short): update the text.
      const next = errors.get(el)!.box.nextElementSibling;
      if (next?.classList.contains("form-err")) next.lastChild!.textContent = messageFor(el);
    }
  }
}

export function FormValidation() {
  useEffect(() => {
    const onInvalid = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
      e.preventDefault(); // no native bubble
      show(el);
    };
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      if (!errors.size) return;
      clearTimeout(t);
      t = setTimeout(recheck, 60);
    };
    document.addEventListener("invalid", onInvalid, true);
    for (const type of ["input", "change", "click", "keyup"]) document.addEventListener(type, later, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      for (const type of ["input", "change", "click", "keyup"]) document.removeEventListener(type, later, true);
      clearTimeout(t);
    };
  }, []);
  return null;
}
